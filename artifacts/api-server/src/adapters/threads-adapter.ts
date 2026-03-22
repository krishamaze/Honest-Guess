import { ThreadsAPI } from "threads-api";
import type { Thread, Post as ThreadsPost } from "threads-api";
import type {
  PlatformAdapter,
  PlatformCredentials,
  Conversation,
  Message,
  Post,
} from "./platform-adapter";

export class ThreadsAdapter implements PlatformAdapter {
  platform = "threads" as const;
  private api: ThreadsAPI;
  private userId: string = "";

  constructor() {
    this.api = new ThreadsAPI();
  }

  async login(credentials: PlatformCredentials): Promise<void> {
    const api = new ThreadsAPI({
      username: credentials.username,
      password: credentials.password,
    });
    await api.login();
    this.api = api;
    const id = await this.api.getUserIDfromUsername(credentials.username);
    this.userId = id ?? "";
    if (!this.userId) {
      throw new Error("Could not resolve user ID after login. Check credentials.");
    }
  }

  async validateCredentials(credentials: PlatformCredentials): Promise<boolean> {
    try {
      const adapter = new ThreadsAdapter();
      await adapter.login(credentials);
      return adapter.userId !== "";
    } catch {
      return false;
    }
  }

  async getConversations(_limit = 20): Promise<{ conversations: Conversation[]; nextCursor?: string }> {
    return { conversations: [] };
  }

  async getMessages(_conversationId: string, _limit = 50): Promise<{ messages: Message[]; nextCursor?: string }> {
    return { messages: [] };
  }

  async sendMessage(_conversationId: string, _text: string): Promise<Message> {
    throw new Error("Threads direct messaging is not supported by the available API.");
  }

  async sendNewMessage(_recipientHandle: string, _text: string): Promise<Conversation> {
    throw new Error("Threads direct messaging is not supported by the available API.");
  }

  async getPosts(limit = 20): Promise<{ posts: Post[]; nextCursor?: string }> {
    if (!this.userId) return { posts: [] };
    const threads: Thread[] = await this.api.getUserProfileThreads(this.userId);
    const posts: Post[] = threads.slice(0, limit).map((thread) => {
      const threadPost: ThreadsPost | undefined = thread.thread_items?.[0]?.post;
      return {
        id: threadPost?.id ?? thread.id ?? "",
        text: threadPost?.caption?.text ?? "",
        imageUrl: threadPost?.image_versions2?.candidates?.[0]?.url ?? undefined,
        likesCount: threadPost?.like_count ?? 0,
        commentsCount: threadPost?.text_post_app_info?.direct_reply_count ?? 0,
        createdAt: threadPost?.taken_at ? new Date(threadPost.taken_at * 1000) : new Date(),
      };
    });
    return { posts };
  }

  async createPost(text: string, _imageBase64?: string): Promise<Post> {
    const id = await this.api.publish({ text });
    return {
      id: id ?? Date.now().toString(),
      text,
      imageUrl: undefined,
      likesCount: 0,
      commentsCount: 0,
      createdAt: new Date(),
    };
  }

  async deletePost(postId: string): Promise<void> {
    await this.api.delete(postId);
  }
}
