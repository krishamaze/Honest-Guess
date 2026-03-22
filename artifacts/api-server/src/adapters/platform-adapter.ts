export type Platform = "instagram" | "threads";

export interface Conversation {
  id: string;
  participantName: string;
  participantHandle: string;
  participantAvatar?: string;
  snippet: string;
  unreadCount: number;
  lastMessageAt: Date;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  imageUrl?: string;
  isFromMe: boolean;
  sentAt: Date;
}

export interface Post {
  id: string;
  text: string;
  imageUrl?: string;
  likesCount: number;
  commentsCount: number;
  createdAt: Date;
}

export interface PlatformCredentials {
  username: string;
  password: string;
}

export interface PlatformAdapter {
  platform: Platform;
  login(credentials: PlatformCredentials): Promise<void>;
  validateCredentials(credentials: PlatformCredentials): Promise<boolean>;
  getConversations(limit?: number, cursor?: string): Promise<{ conversations: Conversation[]; nextCursor?: string }>;
  getMessages(conversationId: string, limit?: number, cursor?: string): Promise<{ messages: Message[]; nextCursor?: string }>;
  sendMessage(conversationId: string, text: string, imageBase64?: string): Promise<Message>;
  sendNewMessage(recipientHandle: string, text: string): Promise<Conversation>;
  getPosts(limit?: number, cursor?: string): Promise<{ posts: Post[]; nextCursor?: string }>;
  createPost(text: string, imageBase64?: string): Promise<Post>;
  deletePost(postId: string): Promise<void>;
}
