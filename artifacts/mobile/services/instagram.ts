// Instagram service — React Native side.
// All actual API calls run in the Node.js thread (nodejs-assets/nodejs-project/main.js)
// via the bridge. This file keeps the same public interface as before so no screen
// code needs to change.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { bridge } from "./bridge";

export type { LoginResult, IgConversation, IgMessage, IgPost } from "../types/instagram";
import type { LoginResult, IgConversation, IgMessage, IgPost } from "../types/instagram";

function sessionKey(username: string) {
  return `ig_session:${username}`;
}

class InstagramService {
  private _username = "";
  private _userId = "";

  get username() {
    return this._username;
  }

  get userId() {
    return this._userId;
  }

  isLoggedIn() {
    return Boolean(this._userId);
  }

  async loginBySession(username: string): Promise<boolean> {
    try {
      const raw = await AsyncStorage.getItem(sessionKey(username));
      if (!raw) return false;
      const sessionData = JSON.parse(raw) as unknown;
      const result = (await bridge.call("IG_RESTORE_SESSION", {
        username,
        sessionData,
      })) as { ok: boolean; userId: string };
      this._username = username;
      this._userId = result.userId;
      return true;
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
      this._userId = raw.userId ?? "";
    }

    if (raw.type === "success") return { type: "success" };
    if (raw.type === "two_factor" && raw.twoFactorInfo) {
      return { type: "two_factor", twoFactorInfo: raw.twoFactorInfo };
    }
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
    this._userId = result.userId;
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
    try {
      await bridge.call("IG_LOGOUT", { username });
    } catch {}
    await AsyncStorage.removeItem(sessionKey(username));
    this._username = "";
    this._userId = "";
  }

  async getInbox(limit = 30): Promise<IgConversation[]> {
    const result = (await bridge.call("IG_GET_INBOX", {
      username: this._username,
      limit,
    })) as { threads: IgConversation[] };
    return result.threads;
  }

  async getMessages(threadId: string, limit = 50): Promise<IgMessage[]> {
    const result = (await bridge.call("IG_GET_MESSAGES", {
      username: this._username,
      threadId,
      limit,
      userId: this._userId,
    })) as { messages: IgMessage[] };
    return result.messages;
  }

  async sendMessage(threadId: string, text: string): Promise<IgMessage> {
    const result = (await bridge.call("IG_SEND_MESSAGE", {
      username: this._username,
      threadId,
      text,
      userId: this._userId,
    })) as { message: IgMessage };
    return result.message;
  }

  async sendNewMessage(recipientHandle: string, text: string): Promise<IgConversation> {
    const result = (await bridge.call("IG_SEND_NEW_MESSAGE", {
      username: this._username,
      recipientHandle,
      text,
      userId: this._userId,
    })) as { conversation: IgConversation };
    return result.conversation;
  }

  async getMyPosts(limit = 20): Promise<IgPost[]> {
    const result = (await bridge.call("IG_GET_MY_POSTS", {
      username: this._username,
      limit,
      userId: this._userId,
    })) as { posts: IgPost[] };
    return result.posts;
  }

  async createPost(caption: string, imageUri?: string): Promise<IgPost> {
    if (!imageUri) {
      throw new Error("Instagram requires an image for posts. Use Threads for text-only posts.");
    }
    // Read image as base64 to pass across the bridge into Node.js (which does the actual upload)
    const resp = await fetch(imageUri);
    const blob = await resp.blob();
    const imageBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = reader.result as string;
        resolve(dataUrl.split(",")[1] ?? "");
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

    const result = (await bridge.call("IG_CREATE_POST", {
      username: this._username,
      caption,
      imageBase64,
    })) as { post: IgPost };
    return result.post;
  }

  async deletePost(postId: string): Promise<void> {
    await bridge.call("IG_DELETE_POST", { username: this._username, postId });
  }
}

export const igService = new InstagramService();
