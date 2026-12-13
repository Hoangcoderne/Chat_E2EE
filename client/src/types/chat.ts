export interface MyIdentity {
  userId: string;
  username: string;
  privateKey: CryptoKey;
  signingPrivateKey: CryptoKey;
}

export interface Contact {
  _id: string;
  username: string;
  online: boolean;
  status: 'accepted' | 'blocked' | 'pending';
  isBlocker: boolean;
  unreadCount: number;
  previewText?: string;
}

export interface GroupMemberEntry {
  userId: { _id: string; username: string } | string;
  encryptedGroupKey?: string;
  keyIv?: string;
  keyHolderId?: string;
}

export interface Group {
  _id: string;
  name: string;
  creator: { _id: string; username?: string } | string;
  admins: Array<{ _id: string; username?: string } | string>;
  members: GroupMemberEntry[];
  unreadCount: number;
  previewText?: string;
  createdAt?: string;
}

export interface ReactionEntry {
  userId: string;
  emoji: string;
}

export interface ReplyRef {
  messageId: string | null;
  senderName: string;
  plaintext: string;
}

export interface RawReplyTo {
  messageId?: string;
  senderName?: string;
  encryptedContent?: string;
  iv?: string;
}

export interface DecryptedMessage {
  /** Stable React key (either server _id or local temp id) */
  clientKey: string;
  id: string | null;
  isTemp?: boolean;
  type: 'sent' | 'received' | 'system' | 'group-event';
  text: string;
  timestamp: string;
  signatureValid: boolean | null;
  reactions: ReactionEntry[];
  replyTo: ReplyRef | null;
  isRead: boolean;
  groupId: string | null;
  senderName?: string;
  readByUsers?: string[];
  isChannelNotice?: boolean;
}

export interface FriendRequestItem {
  fromId: string;
  fromUser: string;
}

export interface NotificationItem {
  _id?: string;
  content: string;
  type?: string;
}

export interface ToastNotice {
  id: string;
  text: string;
  tone?: 'neutral' | 'error' | 'success';
  actionLabel?: string;
  onAction?: () => void;
}

export interface ActiveDMChat {
  partnerId: string;
  partnerUsername: string;
  partnerPublicKey: CryptoKey | null;
  partnerSigningPublicKey: CryptoKey | null;
  sharedSecret: CryptoKey | null;
  isBlocked: boolean;
  isBlocker: boolean;
}

export type SentinelMode = 'idle' | 'loading' | 'start' | 'stuck' | 'error';
