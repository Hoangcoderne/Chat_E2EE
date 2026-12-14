// src/__tests__/unit/keyManager.test.js
// Unit tests chạy trực tiếp trên mã nguồn thật: client/src/lib/crypto/keyManager.ts
// Dùng loadClientTs (TypeScript transpile + VM sandbox với Node WebCrypto) nên mọi
// thay đổi hoặc regression trong keyManager.ts đều được phát hiện trực tiếp.

'use strict';

const path = require('path');
const { webcrypto } = require('node:crypto');
const { loadClientTs } = require('../helpers/loadClientTs');

const KEY_MANAGER_PATH = path.resolve(__dirname, '../../../client/src/lib/crypto/keyManager.ts');
const keyManager = loadClientTs(KEY_MANAGER_PATH);

const {
    arrayBufferToBase64,
    base64ToArrayBuffer,
    deriveKeysFromPassword,
    generateKeyPair,
    exportAndEncryptPrivateKey,
    decryptAndImportPrivateKey,
    decryptAndImportSigningKey,
    exportPublicKey,
    importPublicKey,
    deriveSharedSecret,
    encryptMessage,
    decryptMessage,
    generateRecoveryKey,
    importRecoveryKey,
    importRecoveryKeyFromRaw,
    generateSigningKeyPair,
    signMessage,
    verifySignature,
    exportSigningPublicKey,
    importSigningPublicKey,
} = keyManager;

// ════════════════════════════════════════════════════════════════════════════
describe('keyManager.ts — arrayBufferToBase64 / base64ToArrayBuffer', () => {
    test('round-trip ArrayBuffer → Base64 → ArrayBuffer khớp nhau', () => {
        const original = webcrypto.getRandomValues(new Uint8Array(32));
        const b64      = arrayBufferToBase64(original.buffer);
        const restored = new Uint8Array(base64ToArrayBuffer(b64));
        expect(restored).toEqual(original);
    });

    test('chấp nhận trực tiếp Uint8Array đầu vào', () => {
        const original = webcrypto.getRandomValues(new Uint8Array(16));
        const b64      = arrayBufferToBase64(original);
        expect(b64).toMatch(/^[A-Za-z0-9+/]+=*$/);
        expect(b64.length).toBe(24);
        expect(new Uint8Array(base64ToArrayBuffer(b64))).toEqual(original);
    });

    test('hai input khác nhau → Base64 khác nhau', () => {
        const a = arrayBufferToBase64(new Uint8Array([1, 2, 3]));
        const b = arrayBufferToBase64(new Uint8Array([4, 5, 6]));
        expect(a).not.toBe(b);
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('keyManager.ts — deriveKeysFromPassword (PBKDF2 600k, SHA-256, domain separation)', () => {
    const SALT_1 = webcrypto.getRandomValues(new Uint8Array(16));
    const SALT_2 = webcrypto.getRandomValues(new Uint8Array(16));

    let derivedA1;
    let derivedA1Repeat;
    let derivedB1;
    let derivedA2;

    // Derive trước trong beforeAll để tránh lặp PBKDF2 600k không cần thiết
    beforeAll(async () => {
        derivedA1       = await deriveKeysFromPassword('MyPass123!', SALT_1);
        derivedA1Repeat = await deriveKeysFromPassword('MyPass123!', SALT_1.buffer);
        derivedB1       = await deriveKeysFromPassword('OtherPass456!', SALT_1);
        derivedA2       = await deriveKeysFromPassword('MyPass123!', SALT_2);
    }, 35000);

    test('cùng password + salt (Uint8Array hoặc ArrayBuffer) → cùng authKey (deterministic)', () => {
        expect(derivedA1.authKey).toBe(derivedA1Repeat.authKey);
    });

    test('authKey là Base64 của 256-bit (44 ký tự)', () => {
        expect(typeof derivedA1.authKey).toBe('string');
        expect(derivedA1.authKey).toMatch(/^[A-Za-z0-9+/]{43}=$/);
        expect(derivedA1.authKey.length).toBe(44);
    });

    test('encryptionKey là CryptoKey AES-GCM hoạt động nhất quán khi derive lại', async () => {
        expect(derivedA1.encryptionKey.type).toBe('secret');
        const enc = await encryptMessage('test payload', derivedA1.encryptionKey);
        const dec = await decryptMessage(enc, derivedA1Repeat.encryptionKey);
        expect(dec).toBe('test payload');
    });

    test('domain separation thật: authKey bits ≠ encryptionKey (không thể dùng authKey để decrypt)', async () => {
        // Nếu không có domain separation ('auth' vs 'encrypt'), authKey bytes sẽ trùng encryptionKey
        const authAsAesKey = await webcrypto.subtle.importKey(
            'raw',
            base64ToArrayBuffer(derivedA1.authKey),
            { name: 'AES-GCM' },
            false,
            ['encrypt', 'decrypt']
        );
        const enc = await encryptMessage('secret-domain-check', derivedA1.encryptionKey);
        await expect(decryptMessage(enc, authAsAesKey)).rejects.toThrow();
    });

    test('password khác nhau → authKey khác nhau và encryptionKey không decrypt chéo được', async () => {
        expect(derivedA1.authKey).not.toBe(derivedB1.authKey);
        const enc = await encryptMessage('secret data', derivedA1.encryptionKey);
        await expect(decryptMessage(enc, derivedB1.encryptionKey)).rejects.toThrow();
    });

    test('salt khác nhau → authKey khác nhau', () => {
        expect(derivedA1.authKey).not.toBe(derivedA2.authKey);
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('keyManager.ts — ECDH key exchange (P-256)', () => {
    test('generateKeyPair tạo CryptoKeyPair ECDH hợp lệ', async () => {
        const kp = await generateKeyPair();
        expect(kp.publicKey.type).toBe('public');
        expect(kp.privateKey.type).toBe('private');
    });

    test('A và B derive cùng shared secret (tính đối xứng)', async () => {
        const kpA = await generateKeyPair();
        const kpB = await generateKeyPair();
        const sAB = await deriveSharedSecret(kpA.privateKey, kpB.publicKey);
        const sBA = await deriveSharedSecret(kpB.privateKey, kpA.publicKey);
        const enc = await encryptMessage('e2ee test', sAB);
        const dec = await decryptMessage(enc, sBA);
        expect(dec).toBe('e2ee test');
    });

    test('shared secret A↔B ≠ shared secret A↔C', async () => {
        const kpA = await generateKeyPair();
        const kpB = await generateKeyPair();
        const kpC = await generateKeyPair();
        const sAB = await deriveSharedSecret(kpA.privateKey, kpB.publicKey);
        const sAC = await deriveSharedSecret(kpA.privateKey, kpC.publicKey);
        const enc = await encryptMessage('confidential', sAB);
        await expect(decryptMessage(enc, sAC)).rejects.toThrow();
    });

    test('exportPublicKey + importPublicKey: round-trip SPKI Base64', async () => {
        const kp       = await generateKeyPair();
        const b64      = await exportPublicKey(kp.publicKey);
        const imported = await importPublicKey(b64);
        expect(imported.type).toBe('public');

        const kpB = await generateKeyPair();
        const s1  = await deriveSharedSecret(kpB.privateKey, kp.publicKey);
        const s2  = await deriveSharedSecret(kpB.privateKey, imported);
        const enc = await encryptMessage('public key test', s1);
        expect(await decryptMessage(enc, s2)).toBe('public key test');
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('keyManager.ts — AES-GCM encryptMessage / decryptMessage', () => {
    let sharedKey;

    beforeAll(async () => {
        const kpA = await generateKeyPair();
        const kpB = await generateKeyPair();
        sharedKey = await deriveSharedSecret(kpA.privateKey, kpB.publicKey);
    });

    test('round-trip: encrypt → decrypt trả về plaintext gốc (có Unicode/emoji)', async () => {
        const enc = await encryptMessage('Tin nhắn bí mật 🔒', sharedKey);
        expect(await decryptMessage(enc, sharedKey)).toBe('Tin nhắn bí mật 🔒');
    });

    test('mỗi lần encrypt tạo IV ngẫu nhiên khác nhau → ciphertext khác nhau', async () => {
        const e1 = await encryptMessage('same', sharedKey);
        const e2 = await encryptMessage('same', sharedKey);
        expect(e1.iv).not.toBe(e2.iv);
        expect(e1.ciphertext).not.toBe(e2.ciphertext);
    });

    test('decrypt với key sai → throw (AES-GCM auth failure)', async () => {
        const wrongKey = await webcrypto.subtle.generateKey(
            { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
        );
        const enc = await encryptMessage('private', sharedKey);
        await expect(decryptMessage(enc, wrongKey)).rejects.toThrow();
    });

    test('ciphertext bị tamper → decrypt throw', async () => {
        const enc       = await encryptMessage('important', sharedKey);
        const corrupted = { ...enc, ciphertext: enc.ciphertext.slice(0, -4) + 'XXXX' };
        await expect(decryptMessage(corrupted, sharedKey)).rejects.toThrow();
    });

    test('chuỗi dài 5000+ ký tự round-trip thành công', async () => {
        const long = '🔒 Bảo mật '.repeat(500);
        const enc  = await encryptMessage(long, sharedKey);
        expect(await decryptMessage(enc, sharedKey)).toBe(long);
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('keyManager.ts — Private key wrapping (ECDH & ECDSA)', () => {
    let wrapKey1;
    let wrapKey2;

    beforeAll(async () => {
        wrapKey1 = await importRecoveryKeyFromRaw(webcrypto.getRandomValues(new Uint8Array(32)));
        wrapKey2 = await importRecoveryKeyFromRaw(webcrypto.getRandomValues(new Uint8Array(32)));
    });

    test('ECDH wrap → unwrap → derive cùng shared secret (mặc định extractable=false)', async () => {
        const kpA = await generateKeyPair();
        const kpB = await generateKeyPair();

        const wrapped   = await exportAndEncryptPrivateKey(kpA.privateKey, wrapKey1);
        const unwrapped = await decryptAndImportPrivateKey(wrapped.data, wrapped.iv, wrapKey1);

        expect(unwrapped.extractable).toBe(false);
        const s1  = await deriveSharedSecret(kpA.privateKey, kpB.publicKey);
        const s2  = await deriveSharedSecret(unwrapped, kpB.publicKey);
        const enc = await encryptMessage('wrap round-trip', s1);
        expect(await decryptMessage(enc, s2)).toBe('wrap round-trip');
    });

    test('ECDH unwrap với extractable=true cho phép re-export (flow reset password)', async () => {
        const kpA       = await generateKeyPair();
        const wrapped   = await exportAndEncryptPrivateKey(kpA.privateKey, wrapKey1);
        const unwrapped = await decryptAndImportPrivateKey(wrapped.data, wrapped.iv, wrapKey1, true);

        expect(unwrapped.extractable).toBe(true);
        const rewrapped = await exportAndEncryptPrivateKey(unwrapped, wrapKey2);
        expect(rewrapped.iv).toBeTruthy();
        expect(rewrapped.data).toBeTruthy();
    });

    test('ECDH unwrap với wrappingKey sai → throw', async () => {
        const kp      = await generateKeyPair();
        const wrapped = await exportAndEncryptPrivateKey(kp.privateKey, wrapKey1);
        await expect(decryptAndImportPrivateKey(wrapped.data, wrapped.iv, wrapKey2)).rejects.toThrow();
    });

    test('ECDSA signing key wrap → decryptAndImportSigningKey → ký & verify khớp nhau', async () => {
        const signKp    = await generateSigningKeyPair();
        const wrapped   = await exportAndEncryptPrivateKey(signKp.privateKey, wrapKey1);
        const unwrapped = await decryptAndImportSigningKey(wrapped.data, wrapped.iv, wrapKey1);

        expect(unwrapped.extractable).toBe(false);
        const sig = await signMessage('signed after unwrap', unwrapped);
        expect(await verifySignature('signed after unwrap', sig, signKp.publicKey)).toBe(true);
    });

    test('ECDSA unwrap với wrappingKey sai → throw', async () => {
        const signKp  = await generateSigningKeyPair();
        const wrapped = await exportAndEncryptPrivateKey(signKp.privateKey, wrapKey1);
        await expect(decryptAndImportSigningKey(wrapped.data, wrapped.iv, wrapKey2)).rejects.toThrow();
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('keyManager.ts — generateRecoveryKey / importRecoveryKey / importRecoveryKeyFromRaw', () => {
    test('format display: 8 nhóm 8 ký tự HEX in hoa, raw = 32 bytes', () => {
        const { raw, display } = generateRecoveryKey();
        expect(display).toMatch(/^[A-F0-9]{8}(-[A-F0-9]{8}){7}$/);
        expect(raw.length).toBe(32);
    });

    test('mỗi lần generate tạo key ngẫu nhiên khác nhau', () => {
        const k1 = generateRecoveryKey();
        const k2 = generateRecoveryKey();
        expect(k1.display).not.toBe(k2.display);
    });

    test('importRecoveryKey(display) khớp hoàn toàn với importRecoveryKeyFromRaw(raw)', async () => {
        const { raw, display } = generateRecoveryKey();
        const kFromDisplay = await importRecoveryKey(display);
        const kFromRaw     = await importRecoveryKeyFromRaw(raw);

        const enc = await encryptMessage('recovery key match 🔑', kFromRaw);
        expect(await decryptMessage(enc, kFromDisplay)).toBe('recovery key match 🔑');
    });

    test('importRecoveryKey chấp nhận chữ thường và khoảng trắng hai đầu', async () => {
        const { raw, display } = generateRecoveryKey();
        const kFromLower = await importRecoveryKey(`  ${display.toLowerCase()}  `);
        const kFromRaw   = await importRecoveryKeyFromRaw(raw);

        const enc = await encryptMessage('lowercase recovery', kFromRaw);
        expect(await decryptMessage(enc, kFromLower)).toBe('lowercase recovery');
    });

    test('importRecoveryKey với định dạng sai → throw lỗi rõ ràng', async () => {
        await expect(importRecoveryKey('INVALID-KEY')).rejects.toThrow('Khoá khôi phục không đúng định dạng');
        await expect(
            importRecoveryKey('ZZZZZZZZ-00000000-00000000-00000000-00000000-00000000-00000000-00000000')
        ).rejects.toThrow('Khoá khôi phục không đúng định dạng');
    });

    test('recovery key sai → không thể decrypt private key', async () => {
        const k1  = await importRecoveryKey(generateRecoveryKey().display);
        const k2  = await importRecoveryKey(generateRecoveryKey().display);
        const kp  = await generateKeyPair();
        const enc = await exportAndEncryptPrivateKey(kp.privateKey, k1);
        await expect(decryptAndImportPrivateKey(enc.data, enc.iv, k2)).rejects.toThrow();
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('keyManager.ts — ECDSA signMessage / verifySignature (P-256, SHA-256)', () => {
    let kp;
    beforeAll(async () => { kp = await generateSigningKeyPair(); });

    test('generateSigningKeyPair tạo ra ECDSA P-256 keypair', async () => {
        const pair = await generateSigningKeyPair();
        expect(pair.privateKey.type).toBe('private');
        expect(pair.publicKey.type).toBe('public');
    });

    test('verify chữ ký hợp lệ → true', async () => {
        const msg = 'Tin nhắn cần xác thực 🔏';
        const sig = await signMessage(msg, kp.privateKey);
        expect(await verifySignature(msg, sig, kp.publicKey)).toBe(true);
    });

    test('verify message bị tamper → false', async () => {
        const sig = await signMessage('original', kp.privateKey);
        expect(await verifySignature('tampered', sig, kp.publicKey)).toBe(false);
    });

    test('verify với public key sai → false', async () => {
        const wrongKp = await generateSigningKeyPair();
        const sig     = await signMessage('hello', kp.privateKey);
        expect(await verifySignature('hello', sig, wrongKp.publicKey)).toBe(false);
    });

    test('signature bị corrupt → false (không throw)', async () => {
        const errSpy    = jest.spyOn(console, 'error').mockImplementation(() => {});
        const sig       = await signMessage('test', kp.privateKey);
        const corrupted = sig.slice(0, -4) + 'AAAA';
        expect(await verifySignature('test', corrupted, kp.publicKey)).toBe(false);
        expect(await verifySignature('test', '%%%not-base64%%%', kp.publicKey)).toBe(false);
        errSpy.mockRestore();
    });

    test('chuỗi rỗng & chuỗi unicode dài: sign + verify thành công', async () => {
        const emptySig = await signMessage('', kp.privateKey);
        expect(await verifySignature('', emptySig, kp.publicKey)).toBe(true);

        const longMsg = '🔒 Bảo mật đầu cuối '.repeat(50);
        const longSig = await signMessage(longMsg, kp.privateKey);
        expect(await verifySignature(longMsg, longSig, kp.publicKey)).toBe(true);
    });

    test('exportSigningPublicKey + importSigningPublicKey: round-trip SPKI Base64', async () => {
        const b64      = await exportSigningPublicKey(kp.publicKey);
        const imported = await importSigningPublicKey(b64);
        const sig      = await signMessage('import test', kp.privateKey);
        expect(await verifySignature('import test', sig, imported)).toBe(true);
    });
});
