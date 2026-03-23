export type Platform = "instagram" | "threads";

export interface IgConversation {
  id: string;
  platform: Platform;
  accountId: number;
  accountNickname: string;
  participantName: string;
  participantHandle: string;
  participantAvatar?: string;
  snippet: string;
  unreadCount: number;
  lastMessageAt: string;
}

export interface IgMessage {
  id: string;
  conversationId: string;
  platform: Platform;
  accountId: number;
  senderId: string;
  senderName: string;
  text: string;
  imageUrl?: string;
  isFromMe: boolean;
  sentAt: string;
}

export interface IgPost {
  id: string;
  platform: Platform;
  accountId: number;
  text: string;
  imageUrl?: string;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
}

export interface LoginResult {
  type: "success" | "two_factor" | "challenge";
  twoFactorInfo?: {
    twoFactorIdentifier: string;
    totpTwoFactorOn: boolean;
  };
}

export interface IgServiceState {
  username: string;
  userId: string;
}
