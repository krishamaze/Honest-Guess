import { ThreadsAPI } from "threads-api";
import type {
  PlatformAdapter,
  PlatformCredentials,
  Conversation,
  Message,
  Post,
} from "./platform-adapter";

interface ThreadItem {
  post?: {
    id?: string;
    caption?: { text?: string };
    image_versions2?: { candidates?: { url?: string }[] };
    like_count?: number;
    text_post_app_info?: { direct_reply_count?: number };
    taken_at?: number;
  };
}

interface ThreadEntry {
  thread_items?: ThreadItem[];
}

export class ThreadsAdapter implements PlatformAdapter {
  platform = "threads" as const;
  private api: ThreadsAPI;
  private userId: string = "";
  private credentials: PlatformCredentials | null = null;

  constructor() {
    this.api = new ThreadsAPI();
  }

  async login(credentials: PlatformCredentials): Promise<void> {
    this.credentials = credentials;
    const api = new ThreadsAPI({
      username: credentials.username,
      password: credentials.password,
    });
    await api.login();
    this.api = api;
    const id = await this.api.getUserIDfromUsername(credentials.username);
    this.userId = id ?? "";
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
    return {
      conversations: [],
    };
  }

  async getMessages(_conversationId: string, _limit = 50): Promise<{ messages: Message[]; nextCursor?: string }> {
    return { messages: [] };
  }

  async sendMessage(_conversationId: string, _text: string): Promise<Message> {
    throw new Error("Threads direct messaging is not yet supported by the available API.");
  }

  async sendNewMessage(_recipientHandle: string, _text: string): Promise<Conversation> {
    throw new Error("Threads direct messaging is not yet supported by the available API.");
  }

  async getPosts(limit = 20): Promise<{ posts: Post[]; nextCursor?: string }> {
    if (!this.userId) return { posts: [] };
    const response = await this.api.getUserThreads(this.userId);
    const threads: ThreadEntry[] = (response?.data?.mediaData?.threads as ThreadEntry[] | undefined) ?? [];
    const posts: Post[] = threads.slice(0, limit).map((thread) => {
      const post = thread.thread_items?.[0]?.post;
      return {
        id: post?.id ?? "",
        text: post?.caption?.text ?? "",
        imageUrl: post?.image_versions2?.candidates?.[0]?.url ?? undefined,
        likesCount: post?.like_count ?? 0,
        commentsCount: post?.text_post_app_info?.direct_reply_count ?? 0,
        createdAt: post?.taken_at ? new Date(post.taken_at * 1000) : new Date(),
      };
    });
    return { posts };
  }

  async createPost(text: string, imageBase64?: string): Promise<Post> {
    const result = await this.api.publish({ text });
    return {
      id: result?.media?.id ?? Date.now().toString(),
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
