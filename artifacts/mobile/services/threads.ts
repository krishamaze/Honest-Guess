// Threads service — React Native side.
// Threads API calls run in the Node.js thread (nodejs-assets/nodejs-project/main.js)
// via the bridge. Session token is stored in AsyncStorage on the RN side.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { bridge } from "./bridge";
import type { IgPost } from "../types/instagram";

const SESSION_KEY = "threads_session";

type ThreadsSession = {
  username: string;
  userId: string;
  token: string;
  deviceId: string;
};

class ThreadsService {
  private _username = "";
  private _userId = "";
  private _token = "";
  private _deviceId = "";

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
      const session = JSON.parse(raw) as ThreadsSession;
      if (session.username !== username) return false;
      this._username = session.username;
      this._userId = session.userId;
      this._token = session.token;
      this._deviceId = session.deviceId;
      return true;
    } catch {
      return false;
    }
  }

  async login(username: string, password: string): Promise<void> {
    const result = (await bridge.call("TH_LOGIN", { username, password })) as {
      userId: string;
      sessionData: ThreadsSession;
    };
    const { sessionData } = result;
    this._username = sessionData.username;
    this._userId = sessionData.userId;
    this._token = sessionData.token;
    this._deviceId = sessionData.deviceId;
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
  }

  async logout(_username: string): Promise<void> {
    await AsyncStorage.removeItem(SESSION_KEY);
    this._username = "";
    this._userId = "";
    this._token = "";
    this._deviceId = "";
  }

  async getPosts(limit = 20): Promise<IgPost[]> {
    if (!this._userId) return [];
    const result = (await bridge.call("TH_GET_POSTS", {
      username: this._username,
      limit,
      userId: this._userId,
      token: this._token,
      deviceId: this._deviceId,
    })) as { posts: IgPost[] };
    return result.posts;
  }

  async createPost(text: string): Promise<IgPost> {
    const result = (await bridge.call("TH_CREATE_POST", {
      username: this._username,
      text,
      userId: this._userId,
      token: this._token,
      deviceId: this._deviceId,
    })) as { post: IgPost };
    return result.post;
  }

  async deletePost(postId: string): Promise<void> {
    await bridge.call("TH_DELETE_POST", {
      username: this._username,
      postId,
      userId: this._userId,
      token: this._token,
      deviceId: this._deviceId,
    });
  }
}

export const threadsService = new ThreadsService();
