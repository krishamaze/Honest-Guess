import { IgApiClient } from "instagram-private-api";
import type {
  PlatformAdapter,
  PlatformCredentials,
  Conversation,
  Message,
  Post,
} from "./platform-adapter";

interface IgMediaItem {
  image_versions2?: { candidates?: { url?: string }[] };
}

export class InstagramAdapter implements PlatformAdapter {
  platform = "instagram" as const;
  private client: IgApiClient;
  private username: string = "";

  constructor() {
    this.client = new IgApiClient();
  }

  private reset(username: string) {
    this.client = new IgApiClient();
    this.client.state.generateDevice(username);
    this.username = username;
  }

  async login(credentials: PlatformCredentials): Promise<void> {
    this.reset(credentials.username);
    await this.client.simulate.preLoginFlow();
    await this.client.account.login(credentials.username, credentials.password);
    await this.client.simulate.postLoginFlow();
  }

  async validateCredentials(credentials: PlatformCredentials): Promise<boolean> {
    try {
      const adapter = new InstagramAdapter();
      await adapter.login(credentials);
      return true;
    } catch {
      return false;
    }
  }

  async getConversations(limit = 20): Promise<{ conversations: Conversation[]; nextCursor?: string }> {
    const inbox = this.client.feed.directInbox();
    const threads = await inbox.items();
    const conversations: Conversation[] = threads.slice(0, limit).map((t) => {
      const user = t.users?.[0];
      const lastItem = t.items?.[0];
      let snippet = "";
      if (lastItem) {
        if (lastItem.item_type === "text") snippet = lastItem.text ?? "";
        else if (lastItem.item_type === "media") snippet = "📷 Photo";
        else snippet = `${lastItem.item_type}`;
      }
      const lastSeenAt = t.last_seen_at as Record<string, unknown> | null | undefined;
      const hasUnread = !lastSeenAt || Object.keys(lastSeenAt).length === 0;
      return {
        id: t.thread_id,
        participantName: user?.full_name || user?.username || "Unknown",
        participantHandle: user?.username || "",
        participantAvatar: user?.profile_pic_url,
        snippet,
        unreadCount: hasUnread ? 1 : 0,
        lastMessageAt: lastItem?.timestamp ? new Date(Number(lastItem.timestamp) / 1000) : new Date(),
      };
    });
    return { conversations };
  }

  async getMessages(conversationId: string, limit = 50): Promise<{ messages: Message[]; nextCursor?: string }> {
    const thread = this.client.feed.directThread({ thread_id: conversationId, oldest_cursor: "" });
    const items = await thread.items();
    const myUserId = this.client.state.cookieUserId;
    const messages: Message[] = items.slice(0, limit).map((item) => {
      const rawItem = item as unknown as Record<string, unknown>;
      const mediaItem = rawItem["media"] as IgMediaItem | undefined;
      return {
        id: item.item_id,
        conversationId,
        senderId: item.user_id?.toString() ?? "",
        senderName: item.user_id?.toString() === myUserId ? "You" : "Them",
        text: item.item_type === "text" ? (item.text ?? "") : `[${item.item_type}]`,
        imageUrl:
          item.item_type === "media"
            ? (mediaItem?.image_versions2?.candidates?.[0]?.url ?? undefined)
            : undefined,
        isFromMe: item.user_id?.toString() === myUserId,
        sentAt: item.timestamp ? new Date(Number(item.timestamp) / 1000) : new Date(),
      };
    });
    return { messages };
  }

  async sendMessage(conversationId: string, text: string): Promise<Message> {
    const myUserId = this.client.state.cookieUserId;
    const result = await this.client.directThread.broadcast({
      item: "text",
      form: { text },
      threadIds: [conversationId],
    });
    const itemId = result.payload?.item_id ?? result.message_metadata?.[0]?.item_id ?? Date.now().toString();
    return {
      id: itemId,
      conversationId,
      senderId: myUserId,
      senderName: "You",
      text,
      isFromMe: true,
      sentAt: new Date(),
    };
  }

  async sendNewMessage(recipientHandle: string, text: string): Promise<Conversation> {
    const user = await this.client.user.searchExact(recipientHandle);
    const result = await this.client.directThread.broadcast({
      item: "text",
      form: { text },
      userIds: [user.pk],
    });
    const threadId = result.payload?.thread_id ?? result.message_metadata?.[0]?.thread_id ?? "";
    return {
      id: threadId,
      participantName: user.full_name || user.username,
      participantHandle: user.username,
      participantAvatar: user.profile_pic_url,
      snippet: text,
      unreadCount: 0,
      lastMessageAt: new Date(),
    };
  }

  async getPosts(limit = 20): Promise<{ posts: Post[]; nextCursor?: string }> {
    const userFeed = this.client.feed.user(this.client.state.cookieUserId);
    const items = await userFeed.items();
    const posts: Post[] = items.slice(0, limit).map((item) => ({
      id: item.id ?? item.pk?.toString() ?? "",
      text: item.caption?.text ?? "",
      imageUrl: item.image_versions2?.candidates?.[0]?.url ?? undefined,
      likesCount: item.like_count ?? 0,
      commentsCount: item.comment_count ?? 0,
      createdAt: item.taken_at ? new Date(item.taken_at * 1000) : new Date(),
    }));
    return { posts };
  }

  async createPost(text: string, imageBase64?: string): Promise<Post> {
    if (imageBase64) {
      const imgBuffer = Buffer.from(imageBase64, "base64");
      const result = await this.client.publish.photo({
        file: imgBuffer,
        caption: text,
      });
      return {
        id: result.media.id,
        text,
        imageUrl: result.media.image_versions2?.candidates?.[0]?.url ?? undefined,
        likesCount: 0,
        commentsCount: 0,
        createdAt: new Date(),
      };
    } else {
      throw new Error("Instagram requires an image to create a post. Use Threads for text-only posts.");
    }
  }

  async deletePost(postId: string): Promise<void> {
    await this.client.media.delete({ mediaId: postId });
  }
}
