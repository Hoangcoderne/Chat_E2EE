// client/src/store/useChatStore.ts
import { create } from 'zustand';
import type { Socket } from 'socket.io-client';
import {
  authFetch,
  getAccessToken,
  loadKeyFromDB,
  logout,
  setOnSessionExpired,
  tryRefreshToken,
  decryptReplyTo,
} from '../lib/auth';
import {
  decryptMessage,
  deriveSharedSecret,
  encryptMessage,
  importPublicKey,
  importSigningPublicKey,
  signMessage,
  verifySignature,
} from '../lib/crypto/keyManager';
import {
  clearGroupKeyCache,
  deleteCachedGroupKey,
  encryptGroupKeyForMember,
  getCachedGroupKey,
  getGroupKey,
  setCachedGroupKey,
} from '../lib/crypto/groupCrypto';
import {
  createHistoryPaginationState,
  fetchFirstHistoryPage,
  fetchOlderHistoryPage,
  registerSeenMessageId,
  resetPagination,
  type HistoryPaginationState,
} from '../lib/historyPagination';
import { disconnectSocket, getSocket } from '../lib/socket';
import { clearNotification, notifyNewMessage } from '../lib/notifications';
import type {
  ActiveDMChat,
  Contact,
  DecryptedMessage,
  FriendRequestItem,
  Group,
  MyIdentity,
  NotificationItem,
  RawReplyTo,
  ReactionEntry,
  ReplyRef,
  SentinelMode,
  ToastNotice,
} from '../types/chat';

interface RawDMMessage {
  _id?: string;
  sender: string | { _id: string };
  recipient?: string;
  encryptedContent: string;
  iv: string;
  signature?: string | null;
  replyTo?: RawReplyTo | null;
  reactions?: ReactionEntry[];
  timestamp: string;
  read?: boolean;
}

interface RawGroupMessage {
  _id?: string;
  type?: 'system' | 'message';
  systemText?: string;
  sender: { _id: string; username?: string } | string;
  encryptedContent: string;
  iv: string;
  signature?: string | null;
  replyTo?: RawReplyTo | null;
  reactions?: ReactionEntry[];
  readBy?: Array<{ _id?: string; username?: string } | string>;
  timestamp: string;
}

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'danger' | 'neutral';
  onConfirm: () => Promise<void> | void;
}

interface ChatStore {
  // Session & connection
  initialized: boolean;
  initializing: boolean;
  initError: string | null;
  myIdentity: MyIdentity | null;
  socketConnected: boolean;

  // Sidebar data
  activeTab: 'friends' | 'groups';
  contacts: Contact[];
  groups: Group[];
  friendRequests: FriendRequestItem[];
  notifications: NotificationItem[];

  // Active conversation
  activeDM: ActiveDMChat | null;
  activeGroupId: string | null;
  activeGroupKeyReady: boolean;
  loadingMessages: boolean;
  messages: DecryptedMessage[];
  sentinelMode: SentinelMode;
  hasMoreHistory: boolean;
  typingLabel: string | null;
  currentReply: ReplyRef | null;
  pendingForward: { text: string; targetId: string } | null;

  // Scroll coordination
  streamUpdateType: 'reset' | 'append' | 'prepend' | 'self-append';
  streamVersion: number;
  highlightMessageId: string | null;

  // Mobile layout
  mobileView: 'sidebar' | 'chat';

  // Modals & UI feedback
  createGroupOpen: boolean;
  manageGroupId: string | null;
  forwardSourceText: string | null;
  confirmDialog: ConfirmDialogState | null;
  toasts: ToastNotice[];
  searchUsername: string;

  // Actions
  setActiveTab: (tab: 'friends' | 'groups') => void;
  setSearchUsername: (val: string) => void;
  setCreateGroupOpen: (open: boolean) => void;
  setManageGroupId: (groupId: string | null) => void;
  setForwardSourceText: (text: string | null) => void;
  setCurrentReply: (reply: ReplyRef | null) => void;
  openConfirm: (dialog: ConfirmDialogState) => void;
  closeConfirm: () => void;
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: (id: string) => void;
  setHighlightMessageId: (id: string | null) => void;

  initSession: () => Promise<'ok' | 'redirect-login'>;
  cleanupSession: () => void;
  logoutUser: () => Promise<void>;

  loadContacts: () => Promise<void>;
  loadGroups: () => Promise<void>;
  loadRequestsAndNotifications: () => Promise<void>;

  selectContact: (contactId: string) => Promise<void>;
  selectGroup: (groupId: string) => Promise<void>;
  goBackToSidebar: () => void;

  loadOlderDMMessages: () => Promise<boolean>;
  sendTextMessage: (rawText: string) => Promise<boolean>;
  deleteMessage: (msgId: string, groupId: string | null) => Promise<void>;
  toggleReaction: (msgId: string, emoji: string, groupId: string | null) => Promise<void>;
  forwardMessage: (text: string, targets: Array<{ id: string; name: string; isGroup: boolean }>) => Promise<void>;

  sendFriendRequestOrOpen: (username: string) => void;
  acceptFriendRequest: (requesterId: string) => void;
  clearNotificationItem: (notifId?: string) => void;

  blockContact: (targetId: string) => Promise<void>;
  unblockContact: (targetId: string) => Promise<void>;
  unfriendContact: (targetId: string) => Promise<void>;

  createGroup: (name: string, memberIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  addMembersToGroup: (groupId: string, groupName: string, memberIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  removeMemberFromGroup: (groupId: string, userId: string, username: string) => Promise<{ ok: boolean; error?: string }>;
  leaveGroup: (groupId: string) => Promise<void>;

  handleTypingInput: () => void;
  stopTypingNow: () => void;
}

const pagination: HistoryPaginationState = createHistoryPaginationState();
let localSeq = 0;
let socketBound = false;
let visibilityBound = false;
let typingTimer: number | null = null;
let isTyping = false;
const groupTypers = new Map<string, string>();
let currentGroupLoadToken = 0;

function nextClientKey(prefix = 'msg'): string {
  localSeq += 1;
  return `${prefix}-${localSeq}`;
}

function getSenderId(sender: string | { _id: string }): string {
  return typeof sender === 'string' ? sender : sender._id;
}

function normalizeContact(raw: Partial<Contact> & { _id: string; username: string }): Contact {
  return {
    _id: String(raw._id),
    username: raw.username,
    online: Boolean(raw.online),
    status: raw.status || 'accepted',
    isBlocker: Boolean(raw.isBlocker),
    unreadCount: raw.unreadCount ?? 0,
    previewText: raw.unreadCount && raw.unreadCount > 0 ? 'Có tin nhắn mới' : raw.previewText,
  };
}

function normalizeGroup(raw: Group): Group {
  return {
    ...raw,
    _id: String(raw._id),
    unreadCount: raw.unreadCount ?? 0,
  };
}

async function decryptDMRow(
  msg: RawDMMessage,
  userId: string,
  sharedSecret: CryptoKey,
  partnerSigningPublicKey: CryptoKey | null
): Promise<DecryptedMessage> {
  const id = msg._id ? String(msg._id) : null;
  try {
    const decryptedText = await decryptMessage(
      { ciphertext: msg.encryptedContent, iv: msg.iv },
      sharedSecret
    );
    const type: 'sent' | 'received' = String(getSenderId(msg.sender)) === userId ? 'sent' : 'received';

    let signatureValid: boolean | null = null;
    if (msg.signature && type === 'received' && partnerSigningPublicKey) {
      signatureValid = await verifySignature(decryptedText, msg.signature, partnerSigningPublicKey);
    }

    const replyTo = await decryptReplyTo(msg.replyTo, sharedSecret);
    return {
      clientKey: id || nextClientKey('dm'),
      id,
      type,
      text: decryptedText,
      timestamp: msg.timestamp,
      signatureValid,
      reactions: msg.reactions || [],
      replyTo,
      isRead: type === 'sent' && Boolean(msg.read),
      groupId: null,
    };
  } catch {
    return {
      clientKey: id || nextClientKey('dm-err'),
      id,
      type: 'received',
      text: '[Không thể giải mã tin nhắn]',
      timestamp: msg.timestamp || new Date().toISOString(),
      signatureValid: false,
      reactions: [],
      replyTo: null,
      isRead: false,
      groupId: null,
    };
  }
}

export const useChatStore = create<ChatStore>((set, get) => {
  function pushToastInternal(toast: Omit<ToastNotice, 'id'>) {
    const id = nextClientKey('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, toast.actionLabel ? 6000 : 3500);
  }

  function updateGroupTypingLabel() {
    if (groupTypers.size === 0) {
      set({ typingLabel: null });
      return;
    }
    const names = [...groupTypers.values()];
    const label =
      names.length === 1
        ? `${names[0]} đang soạn tin`
        : `${names.slice(0, 2).join(', ')}${names.length > 2 ? ` và ${names.length - 2} người khác` : ''} đang soạn tin`;
    set({ typingLabel: label });
  }

  function startHandshake(targetUsername: string) {
    const me = get().myIdentity;
    if (!targetUsername || !me) return;
    if (targetUsername === me.username) {
      pushToastInternal({ text: 'Không thể tự nhắn tin với chính mình', tone: 'error' });
      return;
    }
    getSocket().emit('request_public_key', { username: targetUsername });
  }

  async function loadDMHistory(partnerId: string, sharedSecret: CryptoKey, partnerSigningKey: CryptoKey | null) {
    const me = get().myIdentity;
    if (!me) return;

    set({ loadingMessages: true, sentinelMode: 'idle', hasMoreHistory: false });
    const socket = getSocket();

    // Emit mark_read BEFORE fetching history so server marks messages read & emits messages_read
    socket.emit('mark_read', { partnerId });

    const result = await fetchFirstHistoryPage<RawDMMessage, DecryptedMessage>({
      pg: pagination,
      partnerId,
      authFetch,
      decryptBatch: (rows) =>
        Promise.all(rows.map((row) => decryptDMRow(row, me.userId, sharedSecret, partnerSigningKey))),
      isStillActive: () => get().activeDM?.partnerId === partnerId && get().activeGroupId === null,
    });

    if (result.status === 'aborted') return;

    if (result.status === 'error') {
      set({ loadingMessages: false, sentinelMode: 'error' });
      return;
    }

    // Preserve any realtime messages that arrived while history was loading
    const existingRealtime = get().messages.filter((m) => m.type === 'sent' || m.type === 'received');
    const merged: DecryptedMessage[] = [...result.items];
    const seen = new Set(merged.map((m) => m.id).filter(Boolean) as string[]);
    for (const rt of existingRealtime) {
      if (rt.id && seen.has(rt.id)) continue;
      if (rt.id) {
        seen.add(rt.id);
        registerSeenMessageId(pagination, rt.id);
      }
      merged.push(rt);
    }

    set((s) => ({
      messages: merged,
      loadingMessages: false,
      hasMoreHistory: result.hasMore,
      sentinelMode: result.sentinelMode,
      streamUpdateType: 'reset',
      streamVersion: s.streamVersion + 1,
      contacts: s.contacts.map((c) =>
        c._id === partnerId ? { ...c, unreadCount: 0, previewText: undefined } : c
      ),
    }));
  }

  async function loadGroupHistoryInternal(groupId: string) {
    const me = get().myIdentity;
    if (!me) return;
    const token = ++currentGroupLoadToken;

    set({ loadingMessages: true, messages: [], activeGroupKeyReady: false });

    try {
      const groupKey = await getGroupKey(groupId, me.privateKey);
      if (token !== currentGroupLoadToken || get().activeGroupId !== groupId) return;
      if (!groupKey) {
        set({
          loadingMessages: false,
          activeGroupKeyReady: false,
          messages: [
            {
              clientKey: nextClientKey('sys'),
              id: null,
              type: 'system',
              text: 'Không thể tải khoá nhóm. Hãy thử mở lại',
              timestamp: new Date().toISOString(),
              signatureValid: null,
              reactions: [],
              replyTo: null,
              isRead: false,
              groupId,
            },
          ],
        });
        return;
      }

      set({ activeGroupKeyReady: true });

      const res = await authFetch(`/api/groups/${groupId}/history`);
      if (!res || token !== currentGroupLoadToken || get().activeGroupId !== groupId) return;
      const data = await res.json();
      const rawMessages: RawGroupMessage[] = Array.isArray(data) ? data : data.messages || [];

      const decoded: DecryptedMessage[] = [];
      for (const msg of rawMessages) {
        if (msg.type === 'system' && msg.systemText) {
          decoded.push({
            clientKey: msg._id ? String(msg._id) : nextClientKey('gevt'),
            id: msg._id ? String(msg._id) : null,
            type: 'group-event',
            text: msg.systemText,
            timestamp: msg.timestamp,
            signatureValid: null,
            reactions: [],
            replyTo: null,
            isRead: false,
            groupId,
          });
          continue;
        }

        try {
          const text = await decryptMessage({ ciphertext: msg.encryptedContent, iv: msg.iv }, groupKey);
          const senderId = String(getSenderId(msg.sender));
          const senderName = typeof msg.sender === 'object' ? msg.sender.username : undefined;
          const isMine = senderId === me.userId;
          const replyTo = await decryptReplyTo(msg.replyTo, groupKey);
          const viewers = (msg.readBy || [])
            .filter((u) => {
              const uid = typeof u === 'string' ? u : u._id;
              return uid && String(uid) !== me.userId;
            })
            .map((u) => (typeof u === 'string' ? u : u.username || String(u._id)));

          decoded.push({
            clientKey: msg._id ? String(msg._id) : nextClientKey('gm'),
            id: msg._id ? String(msg._id) : null,
            type: isMine ? 'sent' : 'received',
            text,
            timestamp: msg.timestamp,
            signatureValid: null,
            reactions: msg.reactions || [],
            replyTo,
            isRead: false,
            groupId,
            senderName: isMine ? me.username : senderName,
            readByUsers: isMine ? viewers : undefined,
          });
        } catch {
          decoded.push({
            clientKey: msg._id ? String(msg._id) : nextClientKey('gm-err'),
            id: msg._id ? String(msg._id) : null,
            type: 'system',
            text: '[Không thể giải mã tin nhắn]',
            timestamp: msg.timestamp || new Date().toISOString(),
            signatureValid: null,
            reactions: [],
            replyTo: null,
            isRead: false,
            groupId,
          });
        }
      }

      if (token !== currentGroupLoadToken || get().activeGroupId !== groupId) return;

      set((s) => ({
        messages: decoded,
        loadingMessages: false,
        streamUpdateType: 'reset',
        streamVersion: s.streamVersion + 1,
        groups: s.groups.map((g) =>
          g._id === groupId ? { ...g, unreadCount: 0, previewText: undefined } : g
        ),
      }));

      getSocket().emit('mark_group_read', { groupId });
    } catch (err) {
      console.error('loadGroupHistory error:', err);
      if (token === currentGroupLoadToken) {
        set({ loadingMessages: false });
      }
    }
  }

  function bindSocketListeners(socket: Socket) {
    if (socketBound) return;
    socketBound = true;

    socket.on('connect', () => {
      socket.auth = { token: getAccessToken() };
      set({ socketConnected: true });

      const userId = sessionStorage.getItem('userId');
      if (!userId) return;
      socket.emit('join_user');
      const cachedGroupIds: string[] = JSON.parse(sessionStorage.getItem('myGroupIds') || '[]');
      if (cachedGroupIds.length) socket.emit('join_groups', cachedGroupIds);
    });

    socket.on('disconnect', () => {
      set({ socketConnected: false });
    });

    socket.on('response_public_key', async (data: {
      userId: string;
      publicKey: string;
      username: string;
      signingPublicKey?: string;
    }) => {
      try {
        const me = get().myIdentity;
        if (!me) return;

        const { userId, publicKey, username, signingPublicKey } = data;
        const partnerKeyObj = await importPublicKey(publicKey);
        const sharedKey = await deriveSharedSecret(me.privateKey, partnerKeyObj);
        const partnerSigningKey = signingPublicKey ? await importSigningPublicKey(signingPublicKey) : null;

        const contact = get().contacts.find((c) => c._id === userId);
        groupTypers.clear();

        set({
          activeGroupId: null,
          activeGroupKeyReady: false,
          currentReply: null,
          typingLabel: null,
          messages: [],
          activeDM: {
            partnerId: userId,
            partnerUsername: username || contact?.username || '',
            partnerPublicKey: partnerKeyObj,
            partnerSigningPublicKey: partnerSigningKey,
            sharedSecret: sharedKey,
            isBlocked: false,
            isBlocker: false,
          },
          mobileView: 'chat',
        });

        clearNotification();
        await loadDMHistory(userId, sharedKey, partnerSigningKey);

        if (get().activeDM?.partnerId !== userId) return;

        // Flush pending forward if waiting for this partner's handshake
        const pending = get().pendingForward;
        if (pending && pending.targetId === userId) {
          set({ pendingForward: null });
          const sig = await signMessage(pending.text, me.signingPrivateKey);
          const enc = await encryptMessage(pending.text, sharedKey);
          socket.emit('send_message', {
            recipientId: userId,
            encryptedContent: enc.ciphertext,
            iv: enc.iv,
            signature: sig,
          });
          set((s) => ({
            messages: [
              ...s.messages,
              {
                clientKey: nextClientKey('temp'),
                id: null,
                isTemp: true,
                type: 'sent',
                text: pending.text,
                timestamp: new Date().toISOString(),
                signatureValid: null,
                reactions: [],
                replyTo: null,
                isRead: false,
                groupId: null,
              },
            ],
            streamUpdateType: 'self-append',
            streamVersion: s.streamVersion + 1,
          }));
        }
      } catch (err) {
        console.error('Handshake error:', err);
        pushToastInternal({ text: 'Không thể thiết lập kênh mã hoá với người này', tone: 'error' });
      }
    });

    socket.on('receive_message', async (payload: {
      messageId: string;
      senderId: string;
      encryptedContent: string;
      iv: string;
      signature?: string | null;
      replyTo?: RawReplyTo | null;
      timestamp: string;
    }) => {
      const { activeDM } = get();
      if (activeDM && activeDM.partnerId === payload.senderId && activeDM.sharedSecret) {
        try {
          const decryptedText = await decryptMessage(
            { ciphertext: payload.encryptedContent, iv: payload.iv },
            activeDM.sharedSecret
          );
          let signatureValid: boolean | null = null;
          if (payload.signature && activeDM.partnerSigningPublicKey) {
            signatureValid = await verifySignature(
              decryptedText,
              payload.signature,
              activeDM.partnerSigningPublicKey
            );
          }
          const replyTo = await decryptReplyTo(payload.replyTo, activeDM.sharedSecret);
          registerSeenMessageId(pagination, payload.messageId);

          set((s) => ({
            messages: [
              ...s.messages,
              {
                clientKey: payload.messageId || nextClientKey('recv'),
                id: payload.messageId,
                type: 'received',
                text: decryptedText,
                timestamp: payload.timestamp || new Date().toISOString(),
                signatureValid,
                reactions: [],
                replyTo,
                isRead: false,
                groupId: null,
              },
            ],
            streamUpdateType: 'append',
            streamVersion: s.streamVersion + 1,
          }));

          if (!document.hidden) {
            socket.emit('mark_read', { partnerId: payload.senderId });
          } else {
            const sender = get().contacts.find((c) => c._id === payload.senderId);
            notifyNewMessage(sender?.username || 'Tin nhắn mới');
          }
        } catch {
          set((s) => ({
            messages: [
              ...s.messages,
              {
                clientKey: nextClientKey('recv-err'),
                id: payload.messageId || null,
                type: 'received',
                text: '[Không thể giải mã tin nhắn]',
                timestamp: payload.timestamp || new Date().toISOString(),
                signatureValid: false,
                reactions: [],
                replyTo: null,
                isRead: false,
                groupId: null,
              },
            ],
            streamUpdateType: 'append',
            streamVersion: s.streamVersion + 1,
          }));
        }
      } else {
        set((s) => ({
          contacts: s.contacts.map((c) =>
            c._id === payload.senderId
              ? { ...c, unreadCount: (c.unreadCount || 0) + 1, previewText: 'Có tin nhắn mới' }
              : c
          ),
        }));
        const sender = get().contacts.find((c) => c._id === payload.senderId);
        notifyNewMessage(sender?.username || 'Tin nhắn mới');
      }
    });

    socket.on('message_sent_sync', async (payload: {
      senderSocketId: string;
      messageId: string;
      recipientId: string;
      encryptedContent: string;
      iv: string;
      timestamp: string;
      replyTo?: RawReplyTo | null;
    }) => {
      if (payload.senderSocketId === socket.id) {
        if (get().activeDM?.partnerId === payload.recipientId && payload.messageId) {
          registerSeenMessageId(pagination, payload.messageId);
        }
        set((s) => {
          let matched = false;
          const next = s.messages.map((m) => {
            if (!matched && m.isTemp) {
              matched = true;
              return { ...m, isTemp: false, id: payload.messageId, timestamp: payload.timestamp || m.timestamp };
            }
            return m;
          });
          return { messages: next };
        });
        return;
      }

      // Another device of the same user sent a message
      const { activeDM } = get();
      if (activeDM && activeDM.partnerId === payload.recipientId && activeDM.sharedSecret) {
        try {
          const text = await decryptMessage(
            { ciphertext: payload.encryptedContent, iv: payload.iv },
            activeDM.sharedSecret
          );
          const replyTo = await decryptReplyTo(payload.replyTo, activeDM.sharedSecret);
          registerSeenMessageId(pagination, payload.messageId);
          set((s) => ({
            messages: [
              ...s.messages,
              {
                clientKey: payload.messageId || nextClientKey('sync'),
                id: payload.messageId,
                type: 'sent',
                text,
                timestamp: payload.timestamp || new Date().toISOString(),
                signatureValid: null,
                reactions: [],
                replyTo,
                isRead: false,
                groupId: null,
              },
            ],
            streamUpdateType: 'append',
            streamVersion: s.streamVersion + 1,
          }));
        } catch {
          set((s) => ({
            messages: [
              ...s.messages,
              {
                clientKey: nextClientKey('sync-err'),
                id: null,
                type: 'system',
                text: 'Tin nhắn từ thiết bị khác không thể giải mã',
                timestamp: new Date().toISOString(),
                signatureValid: null,
                reactions: [],
                replyTo: null,
                isRead: false,
                groupId: null,
              },
            ],
            streamUpdateType: 'append',
            streamVersion: s.streamVersion + 1,
          }));
        }
      }
    });

    socket.on('messages_read', ({ by }: { by: string }) => {
      const { activeDM, activeGroupId } = get();
      if (!activeDM || activeDM.partnerId !== by || activeGroupId) return;
      set((s) => ({
        messages: s.messages.map((m) => (m.type === 'sent' ? { ...m, isRead: true } : m)),
      }));
    });

    socket.on('user_typing', ({ userId }: { userId: string }) => {
      const { activeDM } = get();
      if (activeDM?.partnerId !== userId) return;
      set({ typingLabel: `${activeDM.partnerUsername} đang soạn tin` });
    });

    socket.on('user_stop_typing', ({ userId }: { userId: string }) => {
      if (get().activeDM?.partnerId !== userId) return;
      set({ typingLabel: null });
    });

    socket.on('user_status_change', ({ userId, status }: { userId: string; status: string }) => {
      set((s) => ({
        contacts: s.contacts.map((c) =>
          c._id === userId ? { ...c, online: status === 'online' } : c
        ),
      }));
    });

    // Friend events
    socket.on('receive_friend_request', (data: FriendRequestItem) => {
      set((s) => {
        if (s.friendRequests.some((r) => r.fromId === data.fromId)) return s;
        return { friendRequests: [...s.friendRequests, data] };
      });
      pushToastInternal({ text: `${data.fromUser} gửi lời mời kết bạn` });
    });

    socket.on('request_accepted', (data: {
      accepterId: string;
      accepterName: string;
      notification?: NotificationItem;
    }) => {
      set((s) => {
        const exists = s.contacts.some((c) => c._id === data.accepterId);
        const contacts = exists
          ? s.contacts
          : [...s.contacts, normalizeContact({ _id: data.accepterId, username: data.accepterName, online: true })];
        const notifications = data.notification
          ? [data.notification, ...s.notifications]
          : s.notifications;
        return { contacts, notifications };
      });
      startHandshake(data.accepterName);
    });

    socket.on('start_handshake_init', (data: { targetId: string; targetUsername: string }) => {
      set((s) => {
        const exists = s.contacts.some((c) => c._id === data.targetId);
        const contacts = exists
          ? s.contacts
          : [...s.contacts, normalizeContact({ _id: data.targetId, username: data.targetUsername, online: true })];
        return { contacts, activeTab: 'friends' };
      });
      get().selectContact(data.targetId);
    });

    socket.on('request_sent_success', (notif: NotificationItem) => {
      set((s) => ({ notifications: [notif, ...s.notifications] }));
      pushToastInternal({ text: notif.content, tone: 'success' });
    });

    // Block / unfriend events
    socket.on('you_have_been_blocked', ({ blockerId }: { blockerId: string }) => {
      set((s) => ({
        contacts: s.contacts.map((c) =>
          c._id === blockerId ? { ...c, status: 'blocked', isBlocker: false } : c
        ),
      }));
      if (get().activeDM?.partnerId === blockerId) {
        get().selectContact(blockerId);
      }
    });

    socket.on('you_have_been_unblocked', ({ unblockerId }: { unblockerId: string }) => {
      set((s) => ({
        contacts: s.contacts.map((c) =>
          c._id === unblockerId ? { ...c, status: 'accepted', isBlocker: false } : c
        ),
      }));
      if (get().activeDM?.partnerId === unblockerId) {
        get().selectContact(unblockerId);
      }
    });

    socket.on('you_have_been_unfriended', ({ unfrienderId }: { unfrienderId: string }) => {
      const wasActive = get().activeDM?.partnerId === unfrienderId;
      if (wasActive) resetPagination(pagination, null);
      set((s) => ({
        contacts: s.contacts.filter((c) => c._id !== unfrienderId),
        ...(wasActive
          ? {
              activeDM: null,
              messages: [],
              currentReply: null,
              typingLabel: null,
            }
          : {}),
      }));
      if (wasActive) {
        pushToastInternal({ text: 'Người dùng này đã huỷ kết bạn với bạn' });
      }
    });

    socket.on('system_message', ({ text }: { text: string }) => {
      set((s) => ({
        messages: [
          ...s.messages,
          {
            clientKey: nextClientKey('sys'),
            id: null,
            type: 'system',
            text,
            timestamp: new Date().toISOString(),
            signatureValid: null,
            reactions: [],
            replyTo: null,
            isRead: false,
            groupId: null,
          },
        ],
        streamUpdateType: 'append',
        streamVersion: s.streamVersion + 1,
      }));
    });

    socket.on('message_deleted', ({ messageId }: { messageId: string }) => {
      set((s) => ({
        messages: s.messages.filter((m) => m.id !== messageId),
      }));
    });

    socket.on('reaction_updated', ({ messageId, reactions }: { messageId: string; reactions: ReactionEntry[] }) => {
      set((s) => ({
        messages: s.messages.map((m) => (m.id === messageId ? { ...m, reactions } : m)),
      }));
    });

    // Group events
    socket.on('receive_group_message', async (payload: {
      groupId: string;
      senderId: string;
      senderName: string;
      encryptedContent: string;
      iv: string;
      reactions?: ReactionEntry[];
      timestamp: string;
      messageId: string;
      replyTo?: RawReplyTo | null;
    }) => {
      const { groupId, senderName, encryptedContent, iv, reactions, timestamp, messageId, replyTo } = payload;

      if (get().activeGroupId !== groupId) {
        set((s) => ({
          groups: s.groups.map((g) =>
            g._id === groupId
              ? { ...g, unreadCount: (g.unreadCount || 0) + 1, previewText: `${senderName}: tin nhắn mới` }
              : g
          ),
        }));
        notifyNewMessage(senderName);
        return;
      }

      const me = get().myIdentity;
      if (!me) return;
      try {
        const groupKey = await getGroupKey(groupId, me.privateKey);
        if (!groupKey) return;
        const text = await decryptMessage({ ciphertext: encryptedContent, iv }, groupKey);
        const replyToDecrypted = await decryptReplyTo(replyTo, groupKey);

        set((s) => ({
          messages: [
            ...s.messages,
            {
              clientKey: messageId || nextClientKey('grecv'),
              id: messageId,
              type: 'received',
              text,
              timestamp: timestamp || new Date().toISOString(),
              signatureValid: null,
              reactions: reactions || [],
              replyTo: replyToDecrypted,
              isRead: false,
              groupId,
              senderName,
            },
          ],
          streamUpdateType: 'append',
          streamVersion: s.streamVersion + 1,
        }));

        if (!document.hidden) {
          socket.emit('mark_group_read', { groupId });
        } else {
          notifyNewMessage(senderName);
        }
      } catch {
        set((s) => ({
          messages: [
            ...s.messages,
            {
              clientKey: nextClientKey('gerr'),
              id: null,
              type: 'system',
              text: '[Không thể giải mã tin nhắn nhóm]',
              timestamp: new Date().toISOString(),
              signatureValid: null,
              reactions: [],
              replyTo: null,
              isRead: false,
              groupId,
            },
          ],
          streamUpdateType: 'append',
          streamVersion: s.streamVersion + 1,
        }));
      }
    });

    socket.on('group_message_sent_sync', async (payload: {
      senderSocketId: string;
      messageId: string;
      groupId: string;
      encryptedContent: string;
      iv: string;
      timestamp: string;
      replyTo?: RawReplyTo | null;
    }) => {
      if (payload.senderSocketId === socket.id) {
        set((s) => {
          let matched = false;
          const next = s.messages.map((m) => {
            if (!matched && m.isTemp) {
              matched = true;
              return { ...m, isTemp: false, id: payload.messageId, timestamp: payload.timestamp || m.timestamp };
            }
            return m;
          });
          return { messages: next };
        });
        return;
      }

      const me = get().myIdentity;
      if (get().activeGroupId === payload.groupId && me) {
        try {
          const groupKey = await getGroupKey(payload.groupId, me.privateKey);
          if (!groupKey) return;
          const text = await decryptMessage(
            { ciphertext: payload.encryptedContent, iv: payload.iv },
            groupKey
          );
          const replyToDecrypted = await decryptReplyTo(payload.replyTo, groupKey);
          set((s) => ({
            messages: [
              ...s.messages,
              {
                clientKey: payload.messageId || nextClientKey('gsync'),
                id: payload.messageId,
                type: 'sent',
                text,
                timestamp: payload.timestamp || new Date().toISOString(),
                signatureValid: null,
                reactions: [],
                replyTo: replyToDecrypted,
                isRead: false,
                groupId: payload.groupId,
                readByUsers: [],
              },
            ],
            streamUpdateType: 'append',
            streamVersion: s.streamVersion + 1,
          }));
        } catch {
          // ignore sync decrypt error
        }
      }
    });

    socket.on('group_invited', async ({ groupId, groupName }: { groupId: string; groupName: string }) => {
      socket.emit('join_groups', [groupId]);
      await get().loadGroups();
      set({ activeTab: 'groups' });
      if (get().activeGroupId !== groupId) {
        pushToastInternal({
          text: `Bạn được thêm vào nhóm ${groupName}`,
          actionLabel: 'Mở nhóm',
          onAction: () => {
            get().selectGroup(groupId);
          },
        });
      }
    });

    socket.on('group_read_update', ({ groupId, username }: { groupId: string; username: string }) => {
      if (get().activeGroupId !== groupId) return;
      set((s) => {
        let lastSentIdx = -1;
        for (let i = s.messages.length - 1; i >= 0; i--) {
          if (s.messages[i].type === 'sent') {
            lastSentIdx = i;
            break;
          }
        }
        if (lastSentIdx < 0) return s;
        const target = s.messages[lastSentIdx];
        const existing = target.readByUsers || [];
        if (existing.includes(username)) return s;
        const next = [...s.messages];
        next[lastSentIdx] = { ...target, readByUsers: [...existing, username] };
        return { messages: next };
      });
    });

    socket.on('group_kicked', ({ groupId }: { groupId: string }) => {
      deleteCachedGroupKey(groupId);
      const wasActive = get().activeGroupId === groupId;
      if (wasActive) resetPagination(pagination, null);
      set((s) => ({
        groups: s.groups.filter((g) => g._id !== groupId),
        ...(wasActive
          ? {
              activeGroupId: null,
              activeGroupKeyReady: false,
              manageGroupId: null,
              messages: [],
              currentReply: null,
            }
          : {}),
      }));
      if (wasActive) {
        pushToastInternal({ text: 'Bạn đã bị xoá khỏi nhóm này' });
      }
    });

    socket.on('group_member_added', ({
      groupId,
      newMemberNames,
    }: {
      groupId: string;
      memberCount?: number;
      newMemberNames?: string[];
    }) => {
      get().loadGroups();
      if (get().activeGroupId === groupId && newMemberNames?.length) {
        set((s) => ({
          messages: [
            ...s.messages,
            ...newMemberNames.map((name) => ({
              clientKey: nextClientKey('gevt'),
              id: null,
              type: 'group-event' as const,
              text: `${name} đã tham gia nhóm`,
              timestamp: new Date().toISOString(),
              signatureValid: null,
              reactions: [],
              replyTo: null,
              isRead: false,
              groupId,
            })),
          ],
          streamUpdateType: 'append',
          streamVersion: s.streamVersion + 1,
        }));
      }
    });

    socket.on('group_member_removed', ({
      groupId,
      removedUserId,
      removedName,
      leavingName,
    }: {
      groupId: string;
      removedUserId: string;
      removedName?: string;
      leavingName?: string;
    }) => {
      get().loadGroups();
      const me = get().myIdentity;
      if (get().activeGroupId === groupId && me && removedUserId !== me.userId) {
        const systemText = leavingName
          ? `${leavingName} đã rời khỏi nhóm`
          : `${removedName || 'Thành viên'} đã bị xoá khỏi nhóm`;
        set((s) => ({
          messages: [
            ...s.messages,
            {
              clientKey: nextClientKey('gevt'),
              id: null,
              type: 'group-event',
              text: systemText,
              timestamp: new Date().toISOString(),
              signatureValid: null,
              reactions: [],
              replyTo: null,
              isRead: false,
              groupId,
            },
          ],
          streamUpdateType: 'append',
          streamVersion: s.streamVersion + 1,
        }));
      }
    });

    socket.on('group_user_typing', ({ userId, username }: { userId: string; username: string }) => {
      if (!get().activeGroupId) return;
      groupTypers.set(userId, username);
      updateGroupTypingLabel();
    });

    socket.on('group_user_stop_typing', ({ userId }: { userId: string }) => {
      groupTypers.delete(userId);
      updateGroupTypingLabel();
    });

    socket.on('error', (msg: string) => {
      pushToastInternal({ text: typeof msg === 'string' ? msg : 'Đã xảy ra lỗi kết nối', tone: 'error' });
    });

    if (!visibilityBound && typeof document !== 'undefined') {
      visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        const { activeDM, activeGroupId } = get();
        if (activeDM && !activeDM.isBlocked) {
          socket.emit('mark_read', { partnerId: activeDM.partnerId });
        }
        if (activeGroupId) {
          socket.emit('mark_group_read', { groupId: activeGroupId });
        }
      });
    }
  }

  return {
    initialized: false,
    initializing: false,
    initError: null,
    myIdentity: null,
    socketConnected: false,

    activeTab: 'friends',
    contacts: [],
    groups: [],
    friendRequests: [],
    notifications: [],

    activeDM: null,
    activeGroupId: null,
    activeGroupKeyReady: false,
    loadingMessages: false,
    messages: [],
    sentinelMode: 'idle',
    hasMoreHistory: false,
    typingLabel: null,
    currentReply: null,
    pendingForward: null,

    streamUpdateType: 'reset',
    streamVersion: 0,
    highlightMessageId: null,

    mobileView: 'sidebar',

    createGroupOpen: false,
    manageGroupId: null,
    forwardSourceText: null,
    confirmDialog: null,
    toasts: [],
    searchUsername: '',

    setActiveTab: (activeTab) => set({ activeTab }),
    setSearchUsername: (searchUsername) => set({ searchUsername }),
    setCreateGroupOpen: (createGroupOpen) => set({ createGroupOpen }),
    setManageGroupId: (manageGroupId) => set({ manageGroupId }),
    setForwardSourceText: (forwardSourceText) => set({ forwardSourceText }),
    setCurrentReply: (currentReply) => set({ currentReply }),
    openConfirm: (confirmDialog) => set({ confirmDialog }),
    closeConfirm: () => set({ confirmDialog: null }),
    pushToast: pushToastInternal,
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    setHighlightMessageId: (highlightMessageId) => set({ highlightMessageId }),

    initSession: async () => {
      if (get().initializing || get().initialized) return 'ok';
      set({ initializing: true, initError: null });

      const userId = sessionStorage.getItem('userId');
      const username = sessionStorage.getItem('username');
      if (!userId || !username) {
        set({ initializing: false });
        return 'redirect-login';
      }

      const refreshed = await tryRefreshToken();
      if (!refreshed) {
        set({ initializing: false });
        return 'redirect-login';
      }

      setOnSessionExpired(() => {
        pushToastInternal({ text: 'Phiên đăng nhập đã hết hạn', tone: 'error' });
        get().logoutUser();
      });

      try {
        const privateKey = await loadKeyFromDB('my-private-key');
        if (!privateKey) throw new Error('Không tìm thấy khoá riêng trên thiết bị');

        const signingPrivateKey = await loadKeyFromDB('my-signing-key');
        if (!signingPrivateKey) throw new Error('Không tìm thấy khoá ký số trên thiết bị');

        set({
          myIdentity: { userId, username, privateKey, signingPrivateKey },
        });

        const socket = getSocket();
        bindSocketListeners(socket);
        socket.auth = { token: getAccessToken() };
        socket.connect();

        await Promise.all([
          get().loadContacts(),
          get().loadRequestsAndNotifications(),
          get().loadGroups(),
        ]);

        set({ initialized: true, initializing: false });
        return 'ok';
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Không thể khởi tạo phiên mã hoá';
        set({ initializing: false, initError: message });
        await logout(false);
        return 'redirect-login';
      }
    },

    cleanupSession: () => {
      resetPagination(pagination, null);
      disconnectSocket();
      socketBound = false;
      clearGroupKeyCache();
      set({
        initialized: false,
        initializing: false,
        socketConnected: false,
        activeDM: null,
        activeGroupId: null,
        messages: [],
      });
    },

    logoutUser: async () => {
      get().cleanupSession();
      await logout(true);
    },

    loadContacts: async () => {
      const res = await authFetch('/api/chat/contacts');
      if (!res || !res.ok) return;
      const data: Contact[] = await res.json();
      set({ contacts: data.map(normalizeContact) });
    },

    loadGroups: async () => {
      const res = await authFetch('/api/groups');
      if (!res || !res.ok) return;
      const data: Group[] = await res.json();
      const normalized = data.map(normalizeGroup);
      const ids = normalized.map((g) => g._id);
      sessionStorage.setItem('myGroupIds', JSON.stringify(ids));
      if (ids.length) {
        getSocket().emit('join_groups', ids);
      }
      set({ groups: normalized });
    },

    loadRequestsAndNotifications: async () => {
      const [reqRes, notifRes] = await Promise.all([
        authFetch('/api/chat/requests'),
        authFetch('/api/chat/notifications'),
      ]);
      const updates: Partial<ChatStore> = {};
      if (reqRes && reqRes.ok) {
        const data = await reqRes.json();
        if (Array.isArray(data)) updates.friendRequests = data;
      }
      if (notifRes && notifRes.ok) {
        const data = await notifRes.json();
        if (Array.isArray(data)) updates.notifications = data;
      }
      set(updates);
    },

    selectContact: async (contactId: string) => {
      const contact = get().contacts.find((c) => c._id === contactId);
      if (!contact) return;

      get().stopTypingNow();
      set({ currentReply: null, typingLabel: null, activeGroupId: null, activeGroupKeyReady: false });

      if (contact.status === 'blocked') {
        resetPagination(pagination, null);
        set({
          activeDM: {
            partnerId: contact._id,
            partnerUsername: contact.username,
            partnerPublicKey: null,
            partnerSigningPublicKey: null,
            sharedSecret: null,
            isBlocked: true,
            isBlocker: contact.isBlocker,
          },
          messages: [
            {
              clientKey: nextClientKey('sys'),
              id: null,
              type: 'system',
              text: 'Không thể thiết lập khoá mã hoá vì cuộc trò chuyện đang bị chặn',
              timestamp: new Date().toISOString(),
              signatureValid: null,
              reactions: [],
              replyTo: null,
              isRead: false,
              groupId: null,
            },
          ],
          hasMoreHistory: false,
          sentinelMode: 'idle',
          mobileView: 'chat',
        });
      } else {
        set({
          activeDM: {
            partnerId: contact._id,
            partnerUsername: contact.username,
            partnerPublicKey: null,
            partnerSigningPublicKey: null,
            sharedSecret: null,
            isBlocked: false,
            isBlocker: false,
          },
          loadingMessages: true,
          messages: [],
          mobileView: 'chat',
        });
        startHandshake(contact.username);
      }

      if (window.innerWidth <= 768) {
        history.pushState({ chatOpen: true }, '');
      }
    },

    selectGroup: async (groupId: string) => {
      const group = get().groups.find((g) => g._id === groupId);
      if (!group) return;

      get().stopTypingNow();
      resetPagination(pagination, null);
      clearNotification();
      groupTypers.clear();

      set({
        activeDM: null,
        activeGroupId: groupId,
        currentReply: null,
        typingLabel: null,
        hasMoreHistory: false,
        sentinelMode: 'idle',
        mobileView: 'chat',
      });

      if (window.innerWidth <= 768) {
        history.pushState({ chatOpen: true }, '');
      }

      await loadGroupHistoryInternal(groupId);
    },

    goBackToSidebar: () => {
      get().stopTypingNow();
      resetPagination(pagination, null);
      groupTypers.clear();
      set({
        mobileView: 'sidebar',
        activeDM: null,
        activeGroupId: null,
        activeGroupKeyReady: false,
        currentReply: null,
        typingLabel: null,
        messages: [],
      });
    },

    loadOlderDMMessages: async () => {
      const { activeDM, myIdentity } = get();
      if (!activeDM || !activeDM.sharedSecret || !myIdentity) return false;

      const result = await fetchOlderHistoryPage<RawDMMessage, DecryptedMessage>({
        pg: pagination,
        partnerId: activeDM.partnerId,
        authFetch,
        decryptBatch: (rows) =>
          Promise.all(
            rows.map((r) =>
              decryptDMRow(r, myIdentity.userId, activeDM.sharedSecret!, activeDM.partnerSigningPublicKey)
            )
          ),
        isStillActive: () => get().activeDM?.partnerId === activeDM.partnerId && get().activeGroupId === null,
        onModeChange: (mode) => set({ sentinelMode: mode }),
      });

      if (result.status === 'ok') {
        set((s) => ({
          messages: [...result.items, ...s.messages],
          hasMoreHistory: result.hasMore,
          sentinelMode: result.sentinelMode,
          streamUpdateType: 'prepend',
          streamVersion: s.streamVersion + 1,
        }));
        return true;
      }

      if (result.status === 'empty') {
        set({ hasMoreHistory: false, sentinelMode: result.sentinelMode });
      }
      return false;
    },

    sendTextMessage: async (rawText: string) => {
      const text = rawText.trim();
      const { myIdentity, activeDM, activeGroupId, currentReply } = get();
      if (!text || !myIdentity) return false;

      get().stopTypingNow();
      const socket = getSocket();

      if (activeGroupId) {
        const groupKey = getCachedGroupKey(activeGroupId);
        if (!groupKey) {
          pushToastInternal({ text: 'Chưa có khoá nhóm, hãy thử lại', tone: 'error' });
          return false;
        }
        try {
          const signature = await signMessage(text, myIdentity.signingPrivateKey);
          const encrypted = await encryptMessage(text, groupKey);

          let replyToPayload: RawReplyTo | null = null;
          if (currentReply) {
            const encReply = await encryptMessage(currentReply.plaintext, groupKey);
            replyToPayload = {
              messageId: currentReply.messageId ?? undefined,
              senderName: currentReply.senderName,
              encryptedContent: encReply.ciphertext,
              iv: encReply.iv,
            };
          }

          socket.emit('send_group_message', {
            groupId: activeGroupId,
            encryptedContent: encrypted.ciphertext,
            iv: encrypted.iv,
            signature,
            replyTo: replyToPayload,
          });

          const replySnap = currentReply ? { ...currentReply } : null;
          set((s) => ({
            currentReply: null,
            messages: [
              ...s.messages,
              {
                clientKey: nextClientKey('temp-g'),
                id: null,
                isTemp: true,
                type: 'sent',
                text,
                timestamp: new Date().toISOString(),
                signatureValid: null,
                reactions: [],
                replyTo: replySnap,
                isRead: false,
                groupId: activeGroupId,
                senderName: myIdentity.username,
                readByUsers: [],
              },
            ],
            streamUpdateType: 'self-append',
            streamVersion: s.streamVersion + 1,
          }));
          return true;
        } catch (err) {
          console.error('sendGroupMessage error:', err);
          pushToastInternal({ text: 'Không thể mã hoá tin nhắn nhóm', tone: 'error' });
          return false;
        }
      }

      if (activeDM && activeDM.sharedSecret && !activeDM.isBlocked) {
        try {
          const signature = await signMessage(text, myIdentity.signingPrivateKey);
          const encryptedData = await encryptMessage(text, activeDM.sharedSecret);

          let replyToPayload: RawReplyTo | null = null;
          if (currentReply) {
            const encReply = await encryptMessage(currentReply.plaintext, activeDM.sharedSecret);
            replyToPayload = {
              messageId: currentReply.messageId ?? undefined,
              senderName: currentReply.senderName,
              encryptedContent: encReply.ciphertext,
              iv: encReply.iv,
            };
          }

          socket.emit('send_message', {
            recipientId: activeDM.partnerId,
            encryptedContent: encryptedData.ciphertext,
            iv: encryptedData.iv,
            signature,
            replyTo: replyToPayload,
          });

          const replySnap = currentReply ? { ...currentReply } : null;
          set((s) => ({
            currentReply: null,
            messages: [
              ...s.messages,
              {
                clientKey: nextClientKey('temp-dm'),
                id: null,
                isTemp: true,
                type: 'sent',
                text,
                timestamp: new Date().toISOString(),
                signatureValid: null,
                reactions: [],
                replyTo: replySnap,
                isRead: false,
                groupId: null,
              },
            ],
            streamUpdateType: 'self-append',
            streamVersion: s.streamVersion + 1,
          }));
          return true;
        } catch (err) {
          console.error('sendMessage error:', err);
          pushToastInternal({ text: 'Không thể mã hoá tin nhắn', tone: 'error' });
          return false;
        }
      }

      return false;
    },

    deleteMessage: async (msgId: string, groupId: string | null) => {
      try {
        const endpoint = groupId ? '/api/groups/message/delete' : '/api/chat/message/delete';
        const res = await authFetch(endpoint, {
          method: 'POST',
          body: JSON.stringify({ messageId: msgId }),
        });
        if (!res) return;
        const data = await res.json();
        if (!data.success) {
          pushToastInternal({ text: data.message || 'Không thể gỡ tin nhắn', tone: 'error' });
          return;
        }
        const socket = getSocket();
        if (groupId) {
          socket.emit('broadcast_delete_group_message', { groupId, messageId: msgId });
        } else {
          socket.emit('broadcast_delete_message', { messageId: msgId, recipientId: data.recipientId });
        }
        set((s) => ({ messages: s.messages.filter((m) => m.id !== msgId) }));
      } catch (err) {
        console.error('Delete message error:', err);
      }
    },

    toggleReaction: async (msgId: string, emoji: string, groupId: string | null) => {
      try {
        const isGroup = Boolean(groupId);
        const endpoint = isGroup ? '/api/groups/message/reaction' : '/api/chat/message/reaction';
        const res = await authFetch(endpoint, {
          method: 'POST',
          body: JSON.stringify({ messageId: msgId, emoji }),
        });
        if (!res) return;
        const data = await res.json();
        if (!data.success) return;

        set((s) => ({
          messages: s.messages.map((m) => (m.id === msgId ? { ...m, reactions: data.reactions } : m)),
        }));

        const socket = getSocket();
        if (isGroup) {
          socket.emit('broadcast_group_reaction', {
            groupId,
            messageId: msgId,
            reactions: data.reactions,
          });
        } else {
          socket.emit('broadcast_reaction', {
            messageId: msgId,
            reactions: data.reactions,
            partnerId: data.partnerId,
          });
        }
      } catch (err) {
        console.error('Toggle reaction error:', err);
      }
    },

    forwardMessage: async (text, targets) => {
      const me = get().myIdentity;
      if (!me) return;
      const socket = getSocket();

      for (const target of targets) {
        if (target.isGroup) {
          const groupKey = await getGroupKey(target.id, me.privateKey);
          if (!groupKey) continue;
          const sig = await signMessage(text, me.signingPrivateKey);
          const enc = await encryptMessage(text, groupKey);
          socket.emit('send_group_message', {
            groupId: target.id,
            encryptedContent: enc.ciphertext,
            iv: enc.iv,
            signature: sig,
          });
          if (get().activeGroupId === target.id) {
            set((s) => ({
              messages: [
                ...s.messages,
                {
                  clientKey: nextClientKey('temp-fg'),
                  id: null,
                  isTemp: true,
                  type: 'sent',
                  text,
                  timestamp: new Date().toISOString(),
                  signatureValid: null,
                  reactions: [],
                  replyTo: null,
                  isRead: false,
                  groupId: target.id,
                  readByUsers: [],
                },
              ],
              streamUpdateType: 'self-append',
              streamVersion: s.streamVersion + 1,
            }));
          }
        } else {
          const activeDM = get().activeDM;
          if (activeDM && activeDM.partnerId === target.id && activeDM.sharedSecret) {
            const sig = await signMessage(text, me.signingPrivateKey);
            const enc = await encryptMessage(text, activeDM.sharedSecret);
            socket.emit('send_message', {
              recipientId: target.id,
              encryptedContent: enc.ciphertext,
              iv: enc.iv,
              signature: sig,
            });
            set((s) => ({
              messages: [
                ...s.messages,
                {
                  clientKey: nextClientKey('temp-fdm'),
                  id: null,
                  isTemp: true,
                  type: 'sent',
                  text,
                  timestamp: new Date().toISOString(),
                  signatureValid: null,
                  reactions: [],
                  replyTo: null,
                  isRead: false,
                  groupId: null,
                },
              ],
              streamUpdateType: 'self-append',
              streamVersion: s.streamVersion + 1,
            }));
          } else {
            set({ pendingForward: { text, targetId: target.id } });
            startHandshake(target.name);
          }
        }
      }

      pushToastInternal({ text: `Đã chuyển tiếp tới ${targets.length} cuộc trò chuyện`, tone: 'success' });
    },

    sendFriendRequestOrOpen: (username: string) => {
      const trimmed = username.trim();
      if (!trimmed) return;
      const existing = get().contacts.find((c) => c.username === trimmed);
      if (existing) {
        get().selectContact(existing._id);
      } else {
        getSocket().emit('send_friend_request', { targetUsername: trimmed });
      }
      set({ searchUsername: '' });
    },

    acceptFriendRequest: (requesterId: string) => {
      getSocket().emit('accept_friend_request', { requesterId });
      set((s) => ({
        friendRequests: s.friendRequests.filter((r) => r.fromId !== requesterId),
      }));
    },

    clearNotificationItem: (notifId?: string) => {
      if (notifId) {
        getSocket().emit('clear_notification', { notifId });
      }
      set((s) => ({
        notifications: s.notifications.filter((n) => n._id !== notifId),
      }));
    },

    blockContact: async (targetId: string) => {
      const res = await authFetch('/api/chat/block', {
        method: 'POST',
        body: JSON.stringify({ targetId }),
      });
      if (!res) return;
      const data = await res.json();
      if (data.success) {
        getSocket().emit('notify_block', { targetId });
        set((s) => ({
          contacts: s.contacts.map((c) =>
            c._id === targetId ? { ...c, status: 'blocked', isBlocker: true } : c
          ),
        }));
        await get().selectContact(targetId);
      }
    },

    unblockContact: async (targetId: string) => {
      const res = await authFetch('/api/chat/unblock', {
        method: 'POST',
        body: JSON.stringify({ targetId }),
      });
      if (!res) return;
      const data = await res.json();
      if (data.success) {
        getSocket().emit('notify_unblock', { targetId });
        set((s) => ({
          contacts: s.contacts.map((c) =>
            c._id === targetId ? { ...c, status: 'accepted', isBlocker: false } : c
          ),
        }));
        await get().selectContact(targetId);
      }
    },

    unfriendContact: async (targetId: string) => {
      const res = await authFetch('/api/chat/unfriend', {
        method: 'POST',
        body: JSON.stringify({ targetId }),
      });
      if (!res) return;
      const data = await res.json();
      if (data.success) {
        getSocket().emit('notify_unfriend', { targetId });
        const wasActive = get().activeDM?.partnerId === targetId;
        if (wasActive) resetPagination(pagination, null);
        set((s) => ({
          contacts: s.contacts.filter((c) => c._id !== targetId),
          ...(wasActive ? { activeDM: null, messages: [], currentReply: null } : {}),
        }));
        pushToastInternal({ text: 'Đã huỷ kết bạn' });
      }
    },

    createGroup: async (name: string, memberIds: string[]) => {
      const me = get().myIdentity;
      if (!me) return { ok: false, error: 'Chưa xác thực phiên làm việc' };
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: 'Nhập tên nhóm' };
      if (!memberIds.length) return { ok: false, error: 'Chọn ít nhất 1 thành viên' };

      try {
        const allIds = [...memberIds, me.userId];
        const keysRes = await authFetch(`/api/groups/member-keys?userIds=${allIds.join(',')}`);
        if (!keysRes || !keysRes.ok) throw new Error('Không lấy được khoá công khai của thành viên');
        const members: Array<{ _id: string; publicKey: string }> = await keysRes.json();

        const groupKey = await window.crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 },
          true,
          ['encrypt', 'decrypt']
        );

        const memberPayloads = await Promise.all(
          members.map(async (m) => {
            const { encryptedGroupKey, keyIv } = await encryptGroupKeyForMember(
              groupKey,
              m.publicKey,
              me.privateKey
            );
            return { userId: m._id, encryptedGroupKey, keyIv };
          })
        );

        const res = await authFetch('/api/groups/create', {
          method: 'POST',
          body: JSON.stringify({ name: trimmed, members: memberPayloads }),
        });
        if (!res) throw new Error('Lỗi kết nối mạng');
        const group = await res.json();
        if (!group._id) throw new Error(group.message || 'Tạo nhóm thất bại');

        setCachedGroupKey(group._id, groupKey);
        const cached: string[] = JSON.parse(sessionStorage.getItem('myGroupIds') || '[]');
        if (!cached.includes(group._id)) {
          cached.push(group._id);
          sessionStorage.setItem('myGroupIds', JSON.stringify(cached));
        }

        const socket = getSocket();
        socket.emit('join_groups', [group._id]);

        const normalized = normalizeGroup({ ...group, unreadCount: 0 });
        set((s) => ({
          groups: [...s.groups, normalized],
          createGroupOpen: false,
          activeTab: 'groups',
        }));

        const newMemberIds = memberPayloads
          .map((m) => String(m.userId))
          .filter((uid) => uid !== me.userId);
        socket.emit('broadcast_group_member_added', {
          groupId: group._id,
          newMemberIds,
          groupName: trimmed,
        });

        await get().selectGroup(group._id);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Tạo nhóm thất bại' };
      }
    },

    addMembersToGroup: async (groupId: string, groupName: string, memberIds: string[]) => {
      const me = get().myIdentity;
      if (!me) return { ok: false, error: 'Chưa xác thực phiên làm việc' };
      if (!memberIds.length) return { ok: false, error: 'Chọn ít nhất 1 thành viên' };

      const groupKey = await getGroupKey(groupId, me.privateKey);
      if (!groupKey) return { ok: false, error: 'Không có khoá nhóm' };

      try {
        const keysRes = await authFetch(`/api/groups/member-keys?userIds=${memberIds.join(',')}`);
        if (!keysRes || !keysRes.ok) throw new Error('Không lấy được khoá công khai');
        const members: Array<{ _id: string; publicKey: string }> = await keysRes.json();

        const addedIds: string[] = [];
        for (const m of members) {
          const { encryptedGroupKey, keyIv } = await encryptGroupKeyForMember(
            groupKey,
            m.publicKey,
            me.privateKey
          );
          const res = await authFetch(`/api/groups/${groupId}/add-member`, {
            method: 'POST',
            body: JSON.stringify({ userId: m._id, encryptedGroupKey, keyIv }),
          });
          if (!res) continue;
          const data = await res.json();
          if (data.success) addedIds.push(String(m._id));
        }

        if (addedIds.length) {
          getSocket().emit('broadcast_group_member_added', {
            groupId,
            newMemberIds: addedIds,
            groupName,
          });
        }
        await get().loadGroups();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Không thể thêm thành viên' };
      }
    },

    removeMemberFromGroup: async (groupId: string, userId: string, username: string) => {
      const res = await authFetch(`/api/groups/${groupId}/remove-member`, {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      if (!res) return { ok: false, error: 'Lỗi kết nối' };
      const data = await res.json();
      if (!data.success) return { ok: false, error: data.message || 'Không thể xoá thành viên' };

      getSocket().emit('broadcast_group_member_removed', {
        groupId,
        removedUserId: userId,
        removedName: data.removedName || username,
      });
      await get().loadGroups();
      return { ok: true };
    },

    leaveGroup: async (groupId: string) => {
      const me = get().myIdentity;
      if (!me) return;
      const res = await authFetch(`/api/groups/${groupId}/leave`, { method: 'POST' });
      if (!res) return;
      const data = await res.json();
      if (data.success) {
        getSocket().emit('broadcast_group_left', {
          groupId,
          leavingName: data.leavingName || me.username,
        });
        deleteCachedGroupKey(groupId);
        resetPagination(pagination, null);
        set((s) => ({
          groups: s.groups.filter((g) => g._id !== groupId),
          activeGroupId: s.activeGroupId === groupId ? null : s.activeGroupId,
          activeGroupKeyReady: false,
          manageGroupId: null,
          messages: [],
          currentReply: null,
        }));
        pushToastInternal({ text: 'Bạn đã rời khỏi nhóm' });
      }
    },

    handleTypingInput: () => {
      const { activeGroupId, activeDM } = get();
      const socket = getSocket();
      if (!isTyping) {
        isTyping = true;
        if (activeGroupId) {
          socket.emit('group_typing', { groupId: activeGroupId });
        } else if (activeDM && !activeDM.isBlocked) {
          socket.emit('typing', { recipientId: activeDM.partnerId });
        }
      }
      if (typingTimer !== null) window.clearTimeout(typingTimer);
      typingTimer = window.setTimeout(() => {
        get().stopTypingNow();
      }, 2000);
    },

    stopTypingNow: () => {
      if (!isTyping) return;
      isTyping = false;
      if (typingTimer !== null) {
        window.clearTimeout(typingTimer);
        typingTimer = null;
      }
      const { activeGroupId, activeDM } = get();
      const socket = getSocket();
      if (activeGroupId) {
        socket.emit('stop_group_typing', { groupId: activeGroupId });
      } else if (activeDM && !activeDM.isBlocked) {
        socket.emit('stop_typing', { recipientId: activeDM.partnerId });
      }
    },
  };
});
