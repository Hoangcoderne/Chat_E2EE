// client/src/lib/crypto/groupCrypto.ts
import {
  importPublicKey,
  deriveSharedSecret,
  arrayBufferToBase64,
  base64ToArrayBuffer,
} from './keyManager';
import { authFetch } from '../auth';

const groupKeyCache = new Map<string, CryptoKey>();

export function getCachedGroupKey(groupId: string): CryptoKey | undefined {
  return groupKeyCache.get(groupId);
}

export function setCachedGroupKey(groupId: string, key: CryptoKey): void {
  groupKeyCache.set(groupId, key);
}

export function deleteCachedGroupKey(groupId: string): void {
  groupKeyCache.delete(groupId);
}

export function clearGroupKeyCache(): void {
  groupKeyCache.clear();
}

export async function encryptGroupKeyForMember(
  groupKey: CryptoKey,
  memberPublicKeyBase64: string,
  myPrivateKey: CryptoKey
): Promise<{ encryptedGroupKey: string; keyIv: string }> {
  const memberPubKey = await importPublicKey(memberPublicKeyBase64);
  const sharedSecret = await deriveSharedSecret(myPrivateKey, memberPubKey);
  const rawKey = await window.crypto.subtle.exportKey('raw', groupKey);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sharedSecret,
    rawKey
  );

  return {
    encryptedGroupKey: arrayBufferToBase64(encrypted),
    keyIv: arrayBufferToBase64(iv),
  };
}

export async function decryptGroupKey(
  encryptedGroupKeyB64: string,
  keyIvB64: string,
  keyHolderPublicKeyB64: string,
  myPrivateKey: CryptoKey
): Promise<CryptoKey> {
  const keyHolderPub = await importPublicKey(keyHolderPublicKeyB64);
  const sharedSecret = await deriveSharedSecret(myPrivateKey, keyHolderPub);
  const iv = base64ToArrayBuffer(keyIvB64);
  const data = base64ToArrayBuffer(encryptedGroupKeyB64);
  const rawKey = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    sharedSecret,
    data
  );

  return window.crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'AES-GCM' },
    true, // extractable so admin can re-encrypt for new members
    ['encrypt', 'decrypt']
  );
}

export async function getGroupKey(
  groupId: string,
  myPrivateKey: CryptoKey
): Promise<CryptoKey | null> {
  const cached = groupKeyCache.get(groupId);
  if (cached) return cached;

  const res = await authFetch(`/api/groups/${groupId}/my-key`);
  if (!res || !res.ok) return null;
  const data = await res.json();
  if (!data.encryptedGroupKey) return null;

  const key = await decryptGroupKey(
    data.encryptedGroupKey,
    data.keyIv,
    data.keyHolderPublicKey,
    myPrivateKey
  );
  groupKeyCache.set(groupId, key);
  return key;
}
