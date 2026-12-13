// client/src/lib/auth.ts
// In-memory access token, IndexedDB key storage, authFetch with auto-refresh,
// validation helpers, and timestamp formatting.

import { decryptMessage } from './crypto/keyManager';
import type { RawReplyTo, ReplyRef } from '../types/chat';

let accessToken: string | null = null;
let onSessionExpiredCallback: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function clearAccessToken(): void {
  accessToken = null;
}

export function setOnSessionExpired(cb: (() => void) | null): void {
  onSessionExpiredCallback = cb;
}

export async function tryRefreshToken(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
    });
    if (!res.ok) return false;
    const data = await res.json();
    accessToken = data.accessToken ?? null;
    return Boolean(accessToken);
  } catch (err) {
    console.error('Refresh failed:', err);
    return false;
  }
}

export async function authFetch(
  url: string,
  options: RequestInit = {},
  isRetry = false
): Promise<Response | null> {
  const headers = new Headers(options.headers);
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  if (res.status === 401) {
    const data = await res.json().catch(() => ({}));
    if (data.code === 'TOKEN_EXPIRED' && !isRetry) {
      const refreshed = await tryRefreshToken();
      if (refreshed) {
        return authFetch(url, options, true);
      }
    }

    if (onSessionExpiredCallback) {
      onSessionExpiredCallback();
    } else {
      await logout();
    }
    return null;
  }

  return res;
}

export function saveKeyToDB(key: CryptoKey, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('SecureChatDB', 1);
    request.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('keys')) {
        db.createObjectStore('keys', { keyPath: 'id' });
      }
    };
    request.onsuccess = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      const tx = db.transaction('keys', 'readwrite');
      tx.objectStore('keys').put({ id, key });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Không thể lưu khoá bảo mật vào thiết bị'));
    };
    request.onerror = () => reject(new Error('Không thể mở kho lưu trữ trên thiết bị'));
  });
}

export function loadKeyFromDB(id = 'my-private-key'): Promise<CryptoKey | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('SecureChatDB', 1);
    request.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('keys')) {
        db.createObjectStore('keys', { keyPath: 'id' });
      }
    };
    request.onsuccess = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('keys')) {
        resolve(null);
        return;
      }
      const query = db.transaction('keys', 'readonly').objectStore('keys').get(id);
      query.onsuccess = () => resolve(query.result ? (query.result.key as CryptoKey) : null);
      query.onerror = () => reject(new Error('Không đọc được khoá từ thiết bị'));
    };
    request.onerror = () => reject(new Error('Không mở được kho lưu trữ'));
  });
}

export function clearKeysFromDB(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('SecureChatDB', 1);
      req.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('keys')) {
          db.createObjectStore('keys', { keyPath: 'id' });
        }
      };
      req.onsuccess = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('keys')) {
          resolve();
          return;
        }
        const tx = db.transaction('keys', 'readwrite');
        tx.objectStore('keys').delete('my-private-key');
        tx.objectStore('keys').delete('my-signing-key');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function logout(redirect = true): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
    }).catch(() => {});
  } finally {
    await clearKeysFromDB();
    accessToken = null;
    sessionStorage.clear();
    if (redirect) {
      window.location.href = '/login';
    }
  }
}

export function formatTime(date: string | Date): string {
  const d = new Date(date);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const timeStr = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

  if (d.toDateString() === now.toDateString()) return timeStr;
  if (d.toDateString() === yesterday.toDateString()) return `Hôm qua ${timeStr}`;
  return (
    d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    ' ' +
    timeStr
  );
}

export async function decryptReplyTo(
  replyTo: RawReplyTo | null | undefined,
  key: CryptoKey | null
): Promise<ReplyRef | null> {
  if (!replyTo?.encryptedContent || !replyTo?.iv || !key) return null;
  try {
    const plaintext = await decryptMessage(
      { ciphertext: replyTo.encryptedContent, iv: replyTo.iv },
      key
    );
    return {
      messageId: replyTo.messageId ?? null,
      senderName: replyTo.senderName ?? '',
      plaintext,
    };
  } catch {
    return null;
  }
}

export function validatePasswordStrength(password: string): string[] {
  const errors: string[] = [];
  if (password.length < 8) errors.push('Ít nhất 8 ký tự');
  if (!/[A-Z]/.test(password)) errors.push('Ít nhất 1 chữ hoa (A–Z)');
  if (!/[0-9]/.test(password)) errors.push('Ít nhất 1 chữ số (0–9)');
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password)) {
    errors.push('Ít nhất 1 ký tự đặc biệt');
  }
  return errors;
}

export function validateUsernameFormat(username: string): string[] {
  const errors: string[] = [];
  if (username.length < 3 || username.length > 20) errors.push('Từ 3 đến 20 ký tự');
  if (/\s/.test(username)) errors.push('Không chứa khoảng trắng');
  if (/[àáảãạăắặẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ]/i.test(username)) {
    errors.push('Không dùng dấu tiếng Việt');
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
    errors.push('Chỉ dùng chữ cái không dấu, số, gạch dưới hoặc gạch nối');
  }
  return errors;
}
