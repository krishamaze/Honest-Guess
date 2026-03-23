// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ThreadsAPI } = require("threads-api") as { ThreadsAPI: new (opts?: Record<string, string>) => ThreadsAPIClient };

interface ThreadsAPIClient {
  login: () => Promise<void>;
  getUserIDfromUsername: (username: string) => Promise<string | null>;
  getUserProfileThreads: (userId: string) => Promise<ThreadsFeedItem[]>;
  publish: (opts: { text: string }) => Promise<string | null>;
  delete: (postId: string) => Promise<void>;
  getSessionState?: () => Record<string, string>;
}

interface ThreadsFeedItem {
  id?: string;
  thread_items?: Array<{
    post?: {
      id?: string;
      caption?: { text?: string };
      image_versions2?: { candidates?: Array<{ url?: string }> };
      like_count?: number;
      text_post_app_info?: { direct_reply_count?: number };
      taken_at?: number;
    };
  }>;
}
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { IgPost } from "../types/instagram";

const SESSION_KEY = "threads_session";

class ThreadsService {
  private api: ThreadsAPIClient;
  private _username = "";
  private _userId = "";

  constructor() {
    this.api = new ThreadsAPI();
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
      const raw = await AsyncStorage.getItem(SESSION_KEY);
      if (!raw) return false;
      const session = JSON.parse(raw) as {
        token: string;
        deviceId: string;
        userId: string;
        username: string;
      };
      if (session.username !== username) return false;
      this.api = new ThreadsAPI({
        token: session.token,
        deviceId: session.deviceId,
        userId: session.userId,
      });
      this._username = session.username;
      this._userId = session.userId;
      return true;
    } catch {
      return false;
    }
  }

  async login(username: string, password: string): Promise<void> {
    const api = new ThreadsAPI({ username, password });
    await api.login();
    this.api = api;
    const userId = await api.getUserIDfromUsername(username);
    if (!userId) throw new Error("Could not resolve Threads user ID after login.");
    this._username = username;
    this._userId = userId;
    const state = api.getSessionState?.() as Record<string, string> | undefined;
    await AsyncStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        username,
        userId,
        token: state?.token ?? "",
        deviceId: state?.deviceId ?? "",
      })
    );
  }

  async logout(username: string): Promise<void> {
    await AsyncStorage.removeItem(SESSION_KEY);
    this._username = "";
    this._userId = "";
    this.api = new ThreadsAPI();
  }

  async getPosts(limit = 20): Promise<IgPost[]> {
    if (!this._userId) return [];
    const threads = await this.api.getUserProfileThreads(this._userId);
    return threads.slice(0, limit).map((thread: ThreadsFeedItem) => {
      const post = thread.thread_items?.[0]?.post;
      return {
        id: post?.id ?? thread.id ?? "",
        platform: "threads" as const,
        accountId: 0,
        text: post?.caption?.text ?? "",
        imageUrl: post?.image_versions2?.candidates?.[0]?.url ?? undefined,
        likesCount: post?.like_count ?? 0,
        commentsCount: post?.text_post_app_info?.direct_reply_count ?? 0,
        createdAt: post?.taken_at ? new Date(post.taken_at * 1000).toISOString() : new Date().toISOString(),
      };
    });
  }

  async createPost(text: string): Promise<IgPost> {
    const id = await this.api.publish({ text });
    return {
      id: id ?? Date.now().toString(),
      platform: "threads" as const,
      accountId: 0,
      text,
      likesCount: 0,
      commentsCount: 0,
      createdAt: new Date().toISOString(),
    };
  }

  async deletePost(postId: string): Promise<void> {
    await this.api.delete(postId);
  }
}

export const threadsService = new ThreadsService();
