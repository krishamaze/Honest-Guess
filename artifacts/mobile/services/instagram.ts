import { IgApiClient, IgLoginTwoFactorRequiredError, IgCheckpointError, type DirectThreadRepositoryBroadcastResponseRootObject, type DirectThreadRepositoryBroadcastResponsePayload } from "instagram-private-api";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type { LoginResult, IgConversation, IgMessage, IgPost } from "../types/instagram";
import type { LoginResult, IgConversation, IgMessage, IgPost } from "../types/instagram";

function sessionKey(username: string) {
  return `ig_session:${username}`;
}

class InstagramService {
  private ig: IgApiClient;
  private _username = "";
  private _userId = "";

  constructor() {
    this.ig = new IgApiClient();
  }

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
      this.ig = new IgApiClient();
      this.ig.state.generateDevice(username);
      await this.ig.state.deserialize(JSON.parse(raw));
      const user = await this.ig.account.currentUser();
      this._username = user.username;
      this._userId = user.pk.toString();
      return true;
    } catch {
      return false;
    }
  }

  async login(username: string, password: string): Promise<LoginResult> {
    this.ig = new IgApiClient();
    this.ig.state.generateDevice(username);
    await this.ig.simulate.preLoginFlow();

    try {
      const loggedInUser = await this.ig.account.login(username, password);
      this._username = loggedInUser.username;
      this._userId = loggedInUser.pk.toString();
      await this._saveSession(username);
      process.nextTick(async () => {
        try {
          await this.ig.simulate.postLoginFlow();
        } catch {}
      });
      return { type: "success" };
    } catch (err) {
      if (err instanceof IgLoginTwoFactorRequiredError) {
        const { two_factor_info } = err.response.body;
        return {
          type: "two_factor",
          twoFactorInfo: {
            twoFactorIdentifier: two_factor_info.two_factor_identifier,
            totpTwoFactorOn: two_factor_info.totp_two_factor_on,
          },
        };
      }
      if (err instanceof IgCheckpointError) {
        await this.ig.challenge.auto(true);
        return { type: "challenge" };
      }
      throw err;
    }
  }

  async twoFactorLogin(params: {
    username: string;
    verificationCode: string;
    twoFactorIdentifier: string;
    totpTwoFactorOn: boolean;
  }): Promise<void> {
    const loggedInUser = await this.ig.account.twoFactorLogin({
      username: params.username,
      verificationCode: params.verificationCode,
      twoFactorIdentifier: params.twoFactorIdentifier,
      verificationMethod: params.totpTwoFactorOn ? "0" : "1",
      trustThisDevice: "1",
    });
    this._username = loggedInUser.username;
    this._userId = loggedInUser.pk.toString();
    await this._saveSession(params.username);
  }

  async sendChallengeCode(code: string): Promise<void> {
    await this.ig.challenge.sendSecurityCode(code);
    const user = await this.ig.account.currentUser();
    this._username = user.username;
    this._userId = user.pk.toString();
    await this._saveSession(user.username);
  }

  async logout(username: string): Promise<void> {
    try {
      await this.ig.account.logout();
    } catch {}
    await AsyncStorage.removeItem(sessionKey(username));
    this._username = "";
    this._userId = "";
    this.ig = new IgApiClient();
  }

  async getInbox(limit = 30): Promise<IgConversation[]> {
    const inbox = this.ig.feed.directInbox();
    const threads = await inbox.items();

    return threads.slice(0, limit).map((t) => {
      const user = t.users?.[0];
      const lastItem = t.items?.[0];
      let snippet = "";
      if (lastItem) {
        if (lastItem.item_type === "text") snippet = lastItem.text ?? "";
        else if (lastItem.item_type === "media") snippet = "📷 Photo";
        else snippet = `[${lastItem.item_type}]`;
      }
      const lastSeenAt = t.last_seen_at as Record<string, unknown> | null | undefined;
      const hasUnread = !lastSeenAt || Object.keys(lastSeenAt).length === 0;

      return {
        id: t.thread_id,
        platform: "instagram" as const,
        accountId: 0,
        accountNickname: this._username,
        participantName: user?.full_name || user?.username || "Unknown",
        participantHandle: user?.username || "",
        participantAvatar: user?.profile_pic_url,
        snippet,
        unreadCount: hasUnread ? 1 : 0,
        lastMessageAt: lastItem?.timestamp
          ? new Date(Number(lastItem.timestamp) / 1000).toISOString()
          : new Date().toISOString(),
      };
    });
  }

  async getMessages(threadId: string, limit = 50): Promise<IgMessage[]> {
    const thread = this.ig.feed.directThread({ thread_id: threadId, oldest_cursor: "" });
    const items = await thread.items();

    return items.slice(0, limit).map((item) => {
      const raw = item as unknown as Record<string, unknown>;
      const mediaItem = raw["media"] as
        | { image_versions2?: { candidates?: { url?: string }[] } }
        | undefined;
      return {
        id: item.item_id,
        conversationId: threadId,
        platform: "instagram" as const,
        accountId: 0,
        senderId: item.user_id?.toString() ?? "",
        senderName: item.user_id?.toString() === this._userId ? "You" : "Them",
        text: item.item_type === "text" ? (item.text ?? "") : `[${item.item_type}]`,
        imageUrl:
          item.item_type === "media"
            ? (mediaItem?.image_versions2?.candidates?.[0]?.url ?? undefined)
            : undefined,
        isFromMe: item.user_id?.toString() === this._userId,
        sentAt: item.timestamp
          ? new Date(Number(item.timestamp) / 1000).toISOString()
          : new Date().toISOString(),
      };
    });
  }

  private _broadcastItemId(result: DirectThreadRepositoryBroadcastResponseRootObject | DirectThreadRepositoryBroadcastResponsePayload): string {
    const payload = (result as DirectThreadRepositoryBroadcastResponseRootObject).payload;
    if (payload) return payload.item_id ?? Date.now().toString();
    return (result as DirectThreadRepositoryBroadcastResponsePayload).item_id ?? Date.now().toString();
  }

  private _broadcastThreadId(result: DirectThreadRepositoryBroadcastResponseRootObject | DirectThreadRepositoryBroadcastResponsePayload): string {
    const root = result as DirectThreadRepositoryBroadcastResponseRootObject;
    if (root.message_metadata?.[0]?.thread_id) return root.message_metadata[0].thread_id;
    const payload = root.payload ?? (result as DirectThreadRepositoryBroadcastResponsePayload);
    return payload.thread_id ?? Date.now().toString();
  }

  async sendMessage(threadId: string, text: string): Promise<IgMessage> {
    const result = await this.ig.entity.directThread([threadId]).broadcastText(text);
    return {
      id: this._broadcastItemId(result),
      conversationId: threadId,
      platform: "instagram" as const,
      accountId: 0,
      senderId: this._userId,
      senderName: "You",
      text,
      isFromMe: true,
      sentAt: new Date().toISOString(),
    };
  }

  async sendNewMessage(recipientHandle: string, text: string): Promise<IgConversation> {
    const user = await this.ig.user.searchExact(recipientHandle);
    const thread = this.ig.entity.directThread([]);
    thread.userIds = [user.pk.toString()];
    const result = await thread.broadcastText(text);
    const threadId = this._broadcastThreadId(result);
    return {
      id: threadId,
      platform: "instagram" as const,
      accountId: 0,
      accountNickname: this._username,
      participantName: user.full_name || user.username,
      participantHandle: user.username,
      participantAvatar: user.profile_pic_url,
      snippet: text,
      unreadCount: 0,
      lastMessageAt: new Date().toISOString(),
    };
  }

  async getMyPosts(limit = 20): Promise<IgPost[]> {
    const userFeed = this.ig.feed.user(this._userId);
    const items = await userFeed.items();
    return items.slice(0, limit).map((item) => ({
      id: item.id ?? item.pk?.toString() ?? "",
      platform: "instagram" as const,
      accountId: 0,
      text: item.caption?.text ?? "",
      imageUrl: item.image_versions2?.candidates?.[0]?.url ?? undefined,
      likesCount: item.like_count ?? 0,
      commentsCount: item.comment_count ?? 0,
      createdAt: item.taken_at ? new Date(item.taken_at * 1000).toISOString() : new Date().toISOString(),
    }));
  }

  async createPost(caption: string, imageUri?: string): Promise<IgPost> {
    if (!imageUri) {
      throw new Error("Instagram requires an image for posts. Use Threads for text-only posts.");
    }
    const resp = await fetch(imageUri);
    const blob = await resp.blob();
    const arrayBuffer = await blob.arrayBuffer();
    const file = Buffer.from(arrayBuffer);
    const result = await this.ig.publish.photo({ file, caption });
    return {
      id: result.media.id,
      platform: "instagram" as const,
      accountId: 0,
      text: caption,
      imageUrl: result.media.image_versions2?.candidates?.[0]?.url ?? undefined,
      likesCount: 0,
      commentsCount: 0,
      createdAt: new Date().toISOString(),
    };
  }

  async deletePost(postId: string): Promise<void> {
    await this.ig.media.delete({ mediaId: postId });
  }

  private async _saveSession(username: string): Promise<void> {
    const session = await this.ig.state.serialize();
    delete session.constants;
    await AsyncStorage.setItem(sessionKey(username), JSON.stringify(session));
  }
}

export const igService = new InstagramService();
