// client/src/lib/crypto/keyManager.ts
// Web Cryptography API utilities — 1:1 compatible with server & existing E2EE keys.

const ALG_KEY_GEN: EcKeyGenParams = { name: 'ECDH', namedCurve: 'P-256' };

export function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  let binary = '';
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// 1. Derive AuthKey + EncryptionKey with PBKDF2-SHA256 600,000 iterations and domain separation
export async function deriveKeysFromPassword(
  password: string,
  saltBuffer: ArrayBuffer | Uint8Array
): Promise<{ encryptionKey: CryptoKey; authKey: string }> {
  const enc = new TextEncoder();

  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );

  const saltBytes = saltBuffer instanceof Uint8Array ? saltBuffer : new Uint8Array(saltBuffer);
  const encSalt = new Uint8Array([...saltBytes, ...enc.encode('encrypt')]);
  const authSalt = new Uint8Array([...saltBytes, ...enc.encode('auth')]);

  const encryptionKey = await window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: encSalt, iterations: 600000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const authKeyBits = await window.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: authSalt, iterations: 600000, hash: 'SHA-256' },
    keyMaterial,
    256
  );

  return {
    encryptionKey,
    authKey: arrayBufferToBase64(authKeyBits),
  };
}

// 2. ECDH P-256 keypair
export async function generateKeyPair(): Promise<CryptoKeyPair> {
  return window.crypto.subtle.generateKey(ALG_KEY_GEN, true, ['deriveKey', 'deriveBits']);
}

// 3. Key wrapping (AES-GCM 256)
export async function exportAndEncryptPrivateKey(
  privateKey: CryptoKey,
  encryptionKey: CryptoKey
): Promise<{ iv: string; data: string }> {
  const exportedKey = await window.crypto.subtle.exportKey('pkcs8', privateKey);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const encryptedContent = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    encryptionKey,
    exportedKey
  );

  return {
    iv: arrayBufferToBase64(iv),
    data: arrayBufferToBase64(encryptedContent),
  };
}

// 4. Key unwrapping (ECDH)
export async function decryptAndImportPrivateKey(
  encryptedBase64: string,
  ivBase64: string,
  encryptionKey: CryptoKey,
  extractable = false
): Promise<CryptoKey> {
  const iv = base64ToArrayBuffer(ivBase64);
  const data = base64ToArrayBuffer(encryptedBase64);

  const decryptedKeyData = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    encryptionKey,
    data
  );

  return window.crypto.subtle.importKey(
    'pkcs8',
    decryptedKeyData,
    ALG_KEY_GEN,
    extractable,
    ['deriveKey', 'deriveBits']
  );
}

// 4b. Key unwrapping (ECDSA Signing key)
export async function decryptAndImportSigningKey(
  encryptedBase64: string,
  ivBase64: string,
  encryptionKey: CryptoKey,
  extractable = false
): Promise<CryptoKey> {
  const iv = base64ToArrayBuffer(ivBase64);
  const data = base64ToArrayBuffer(encryptedBase64);

  const decryptedKeyData = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    encryptionKey,
    data
  );

  return window.crypto.subtle.importKey(
    'pkcs8',
    decryptedKeyData,
    { name: 'ECDSA', namedCurve: 'P-256' },
    extractable,
    ['sign']
  );
}

// 5. Public key import/export & ECDH shared secret
export async function exportPublicKey(publicKey: CryptoKey): Promise<string> {
  const exported = await window.crypto.subtle.exportKey('spki', publicKey);
  return arrayBufferToBase64(exported);
}

export async function importPublicKey(base64Key: string): Promise<CryptoKey> {
  const binary = base64ToArrayBuffer(base64Key);
  return window.crypto.subtle.importKey(
    'spki',
    binary,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
}

export async function deriveSharedSecret(
  privateKey: CryptoKey,
  publicKey: CryptoKey
): Promise<CryptoKey> {
  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256
  );
  return window.crypto.subtle.importKey(
    'raw',
    sharedBits,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptMessage(
  text: string,
  sharedKey: CryptoKey
): Promise<{ iv: string; ciphertext: string }> {
  const enc = new TextEncoder();
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    enc.encode(text)
  );
  return {
    iv: arrayBufferToBase64(iv),
    ciphertext: arrayBufferToBase64(ciphertext),
  };
}

export async function decryptMessage(
  encryptedObj: { iv: string; ciphertext: string },
  sharedKey: CryptoKey
): Promise<string> {
  const iv = base64ToArrayBuffer(encryptedObj.iv);
  const data = base64ToArrayBuffer(encryptedObj.ciphertext);
  const decryptedBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    data
  );
  return new TextDecoder().decode(decryptedBuffer);
}

// Recovery Key (256-bit random, 8 blocks of 8 hex chars)
export function generateRecoveryKey(): { raw: Uint8Array; display: string } {
  const raw = window.crypto.getRandomValues(new Uint8Array(32));
  const hex = Array.from(raw)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const display = (hex.match(/.{1,8}/g) ?? []).join('-').toUpperCase();
  return { raw, display };
}

export async function importRecoveryKey(displayKey: string): Promise<CryptoKey> {
  const hex = displayKey.replace(/-/g, '').trim().toLowerCase();
  if (hex.length !== 64 || !/^[0-9a-f]{64}$/.test(hex)) {
    throw new Error('Khoá khôi phục không đúng định dạng');
  }
  const bytes = new Uint8Array((hex.match(/.{2}/g) ?? []).map((b) => parseInt(b, 16)));
  return window.crypto.subtle.importKey(
    'raw',
    bytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function importRecoveryKeyFromRaw(rawBytes: Uint8Array): Promise<CryptoKey> {
  const normalized = new Uint8Array(rawBytes);
  return window.crypto.subtle.importKey(
    'raw',
    normalized,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

// Digital Signature (ECDSA P-256)
export async function generateSigningKeyPair(): Promise<CryptoKeyPair> {
  return window.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
}

export async function signMessage(text: string, signingPrivateKey: CryptoKey): Promise<string> {
  const enc = new TextEncoder();
  const signature = await window.crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingPrivateKey,
    enc.encode(text)
  );
  return arrayBufferToBase64(signature);
}

export async function verifySignature(
  text: string,
  signatureBase64: string,
  senderSigningPublicKey: CryptoKey
): Promise<boolean> {
  try {
    const enc = new TextEncoder();
    const signatureBuffer = base64ToArrayBuffer(signatureBase64);
    return await window.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      senderSigningPublicKey,
      signatureBuffer,
      enc.encode(text)
    );
  } catch (err) {
    console.error('Verify error:', err);
    return false;
  }
}

export async function exportSigningPublicKey(publicKey: CryptoKey): Promise<string> {
  const exported = await window.crypto.subtle.exportKey('spki', publicKey);
  return arrayBufferToBase64(exported);
}

export async function importSigningPublicKey(base64Key: string): Promise<CryptoKey> {
  const binary = base64ToArrayBuffer(base64Key);
  return window.crypto.subtle.importKey(
    'spki',
    binary,
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['verify']
  );
}
