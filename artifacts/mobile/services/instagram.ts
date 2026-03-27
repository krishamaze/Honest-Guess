// Instagram service — RN side.
// All Instagram API calls run in the Node.js thread via the bridge.
//
// Fix 1: Promise mutex on loginBySession prevents concurrent duplicate restore calls
//         (InboxScreen + PostsScreen both mount simultaneously).
// Fix 2: loginBySession returns 'ok' | 'checkpoint' | false so callers can
//         route to the challenge screen instead of looping.
// Fix 6: Listens for BRIDGE_CRASHED to force re-auth on next API call.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { bridge } from "./bridge";

export type { LoginResult, IgConversation, IgMessage, IgPost } from "../types/instagram";
import type { LoginResult, IgConversation, IgMessage, IgPost } from "../types/instagram";

// Return type for loginBySession — 'checkpoint' tells callers to show the
// security-code screen rather than treating it as a generic error.
export type SessionRestoreResult = "ok" | "checkpoint" | false;

function sessionKey(username: string) {
  return `ig_session:${username}`;
}

class InstagramService {
  private _username = "";
  private _userId   = "";
  // Fix 1: in-flight restore promises keyed by username
  private _restorePromises = new Map<string, Promise<SessionRestoreResult>>();

  get username() { return this._username; }
  get userId()   { return this._userId; }

  isLoggedIn() { return Boolean(this._userId); }

  // Fix 1: if a restore is already running for this username return the same
  // Promise — prevents double-init and the MQTT/client split-brain race.
  async loginBySession(username: string): Promise<SessionRestoreResult> {
    const existing = this._restorePromises.get(username);
    if (existing) return existing;

    const promise = this._doLoginBySession(username);
    this._restorePromises.set(username, promise);
    promise.finally(() => this._restorePromises.delete(username));
    return promise;
  }

  private async _doLoginBySession(username: string): Promise<SessionRestoreResult> {
    try {
      const raw = await AsyncStorage.getItem(sessionKey(username));
      if (!raw) return false;
      const sessionData = JSON.parse(raw) as unknown;
      const result = (await bridge.call("IG_RESTORE_SESSION", {
        username,
        sessionData,
      })) as { type: "success"; ok: boolean; userId: string } | { type: "checkpoint" };

      // Fix 2: propagate checkpoint to caller instead of swallowing it
      if (result.type === "checkpoint") return "checkpoint";

      this._username = username;
      this._userId   = result.userId;
      return "ok";
    } catch {
      return false;
    }
  }

  async login(username: string, password: string): Promise<LoginResult> {
    type LoginRaw = {
      type: "success" | "two_factor" | "challenge";
      userId?: string;
      sessionData?: unknown;
      twoFactorInfo?: { twoFactorIdentifier: string; totpTwoFactorOn: boolean };
    };
    const raw = (await bridge.call("IG_LOGIN", { username, password })) as LoginRaw;

    if (raw.type === "success" && raw.sessionData) {
      await AsyncStorage.setItem(sessionKey(username), JSON.stringify(raw.sessionData));
      this._username = username;
      this._userId   = raw.userId ?? "";
    }

    if (raw.type === "success")       return { type: "success" };
    if (raw.type === "two_factor" && raw.twoFactorInfo)
      return { type: "two_factor", twoFactorInfo: raw.twoFactorInfo };
    return { type: "challenge" };
  }

  async twoFactorLogin(params: {
    username: string;
    verificationCode: string;
    twoFactorIdentifier: string;
    totpTwoFactorOn: boolean;
  }): Promise<void> {
    const result = (await bridge.call("IG_TWO_FACTOR", {
      username: params.username,
      code: params.verificationCode,
      twoFactorIdentifier: params.twoFactorIdentifier,
      totpTwoFactorOn: params.totpTwoFactorOn,
    })) as { userId: string; sessionData: unknown };
    await AsyncStorage.setItem(sessionKey(params.username), JSON.stringify(result.sessionData));
    this._username = params.username;
    this._userId   = result.userId;
  }

  async sendChallengeCode(code: string): Promise<void> {
    const result = (await bridge.call("IG_CHALLENGE", {
      username: this._username,
      code,
    })) as { userId: string; sessionData: unknown };
    await AsyncStorage.setItem(sessionKey(this._username), JSON.stringify(result.sessionData));
    this._userId = result.userId;
  }

  async logout(username: string): Promise<void> {
    try { await bridge.call("IG_LOGOUT", { username }); } catch {}
    await AsyncStorage.removeItem(sessionKey(username));
    this._username = "";
    this._userId   = "";
  }

  async getInbox(limit = 30): Promise<IgConversation[]> {
    const result = (await bridge.call("IG_GET_INBOX", {
      username: this._username, limit,
    })) as { threads: IgConversation[] };
    return result.threads;
  }

  async getMessages(threadId: string, limit = 50): Promise<IgMessage[]> {
    const result = (await bridge.call("IG_GET_MESSAGES", {
      username: this._username, threadId, limit, userId: this._userId,
    })) as { messages: IgMessage[] };
    return result.messages;
  }

  async sendMessage(threadId: string, text: string): Promise<IgMessage> {
    const result = (await bridge.call("IG_SEND_MESSAGE", {
      username: this._username, threadId, text, userId: this._userId,
    })) as { message: IgMessage };
    return result.message;
  }

  async sendNewMessage(recipientHandle: string, text: string): Promise<IgConversation> {
    const result = (await bridge.call("IG_SEND_NEW_MESSAGE", {
      username: this._username, recipientHandle, text, userId: this._userId,
    })) as { conversation: IgConversation };
    return result.conversation;
  }

  async getMyPosts(limit = 20): Promise<IgPost[]> {
    const result = (await bridge.call("IG_GET_MY_POSTS", {
      username: this._username, limit, userId: this._userId,
    })) as { posts: IgPost[] };
    return result.posts;
  }

  async createPost(caption: string, imageUri?: string): Promise<IgPost> {
    if (!imageUri) throw new Error("Instagram requires an image for posts.");
    const { default: FileSystem } = await import("expo-file-system");
    const imageBase64 = await FileSystem.readAsStringAsync(imageUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const result = (await bridge.call("IG_CREATE_POST", {
      username: this._username, caption, imageBase64,
    })) as { post: IgPost };
    return result.post;
  }

  async deletePost(postId: string): Promise<void> {
    await bridge.call("IG_DELETE_POST", { username: this._username, postId });
  }

  // Subscribe to real-time incoming messages. Returns unsubscribe fn.
  onNewMessage(
    handler: (payload: { username: string; threadId: string; message: IgMessage }) => void,
  ): () => void {
    return bridge.on("IG_NEW_MESSAGE", handler as (p: unknown) => void);
  }

  // Fix 6: called by BRIDGE_CRASHED handler — forces re-auth on next API call
  _handleBridgeCrash() {
    this._userId = ""; // isLoggedIn() → false → screens trigger loginBySession again
    // _username intentionally kept so loginBySession can re-authenticate silently
    this._restorePromises.clear();
  }
}

export const igService = new InstagramService();

// Fix 7 (RN side): persist debounced session updates from Node.js
bridge.on("IG_SESSION_UPDATE", (payload) => {
  const { username, sessionData } = payload as { username: string; sessionData: unknown };
  if (username && sessionData) {
    AsyncStorage.setItem(`ig_session:${username}`, JSON.stringify(sessionData)).catch(() => {});
  }
});

// Fix 6: on Node.js thread crash, force re-auth so next load attempt recovers silently
bridge.on("BRIDGE_CRASHED", () => {
  igService._handleBridgeCrash();
});
