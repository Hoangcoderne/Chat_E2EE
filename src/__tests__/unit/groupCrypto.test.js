// src/__tests__/unit/groupCrypto.test.js
// Unit tests chạy trực tiếp trên mã nguồn thật: client/src/lib/crypto/groupCrypto.ts

'use strict';

const path = require('path');
const { webcrypto } = require('node:crypto');
const { loadClientTs } = require('../helpers/loadClientTs');

const KEY_MANAGER_PATH  = path.resolve(__dirname, '../../../client/src/lib/crypto/keyManager.ts');
const GROUP_CRYPTO_PATH = path.resolve(__dirname, '../../../client/src/lib/crypto/groupCrypto.ts');

const authFetchMock = jest.fn();
const keyManager    = loadClientTs(KEY_MANAGER_PATH);
const groupCrypto   = loadClientTs(GROUP_CRYPTO_PATH, {
    '../auth': { authFetch: authFetchMock },
});

const {
    generateKeyPair,
    exportPublicKey,
    encryptMessage,
    decryptMessage,
} = keyManager;

const {
    getCachedGroupKey,
    setCachedGroupKey,
    deleteCachedGroupKey,
    clearGroupKeyCache,
    encryptGroupKeyForMember,
    decryptGroupKey,
    getGroupKey,
} = groupCrypto;

async function generateGroupAesKey() {
    return webcrypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
    );
}

beforeEach(() => {
    jest.clearAllMocks();
    clearGroupKeyCache();
});

// ════════════════════════════════════════════════════════════════════════════
describe('groupCrypto.ts — encryptGroupKeyForMember / decryptGroupKey', () => {
    test('creator mã hóa groupKey cho member → member giải mã và đọc được tin nhắn nhóm', async () => {
        const creatorKp = await generateKeyPair();
        const memberKp  = await generateKeyPair();
        const creatorPubB64 = await exportPublicKey(creatorKp.publicKey);
        const memberPubB64  = await exportPublicKey(memberKp.publicKey);

        const groupKey = await generateGroupAesKey();
        const wrapped  = await encryptGroupKeyForMember(groupKey, memberPubB64, creatorKp.privateKey);

        expect(wrapped.encryptedGroupKey).toBeTruthy();
        expect(wrapped.keyIv).toBeTruthy();

        const decryptedKey = await decryptGroupKey(
            wrapped.encryptedGroupKey,
            wrapped.keyIv,
            creatorPubB64,
            memberKp.privateKey
        );

        // Key giải mã phải extractable=true để admin có thể mã hóa lại cho thành viên mới
        expect(decryptedKey.extractable).toBe(true);

        const cipher = await encryptMessage('Chào cả nhóm!', groupKey);
        expect(await decryptMessage(cipher, decryptedKey)).toBe('Chào cả nhóm!');
    });

    test('admin giải mã groupKey rồi mã hóa lại cho thành viên mới (3 bên)', async () => {
        const creatorKp = await generateKeyPair();
        const adminKp   = await generateKeyPair();
        const newbieKp  = await generateKeyPair();

        const groupKey = await generateGroupAesKey();
        const forAdmin = await encryptGroupKeyForMember(
            groupKey,
            await exportPublicKey(adminKp.publicKey),
            creatorKp.privateKey
        );
        const adminGroupKey = await decryptGroupKey(
            forAdmin.encryptedGroupKey,
            forAdmin.keyIv,
            await exportPublicKey(creatorKp.publicKey),
            adminKp.privateKey
        );

        const forNewbie = await encryptGroupKeyForMember(
            adminGroupKey,
            await exportPublicKey(newbieKp.publicKey),
            adminKp.privateKey
        );
        const newbieGroupKey = await decryptGroupKey(
            forNewbie.encryptedGroupKey,
            forNewbie.keyIv,
            await exportPublicKey(adminKp.publicKey),
            newbieKp.privateKey
        );

        const cipher = await encryptMessage('Tin nhắn lịch sử nhóm', groupKey);
        expect(await decryptMessage(cipher, newbieGroupKey)).toBe('Tin nhắn lịch sử nhóm');
    });

    test('người ngoài (privateKey sai) không thể giải mã groupKey của member khác', async () => {
        const creatorKp  = await generateKeyPair();
        const memberKp   = await generateKeyPair();
        const intruderKp = await generateKeyPair();

        const groupKey = await generateGroupAesKey();
        const wrapped  = await encryptGroupKeyForMember(
            groupKey,
            await exportPublicKey(memberKp.publicKey),
            creatorKp.privateKey
        );

        await expect(
            decryptGroupKey(
                wrapped.encryptedGroupKey,
                wrapped.keyIv,
                await exportPublicKey(creatorKp.publicKey),
                intruderKp.privateKey
            )
        ).rejects.toThrow();
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('groupCrypto.ts — cache & getGroupKey()', () => {
    test('set / get / delete / clear cache hoạt động chính xác', async () => {
        const key = await generateGroupAesKey();
        expect(getCachedGroupKey('gid_1')).toBeUndefined();

        setCachedGroupKey('gid_1', key);
        expect(getCachedGroupKey('gid_1')).toBe(key);

        deleteCachedGroupKey('gid_1');
        expect(getCachedGroupKey('gid_1')).toBeUndefined();

        setCachedGroupKey('gid_2', key);
        clearGroupKeyCache();
        expect(getCachedGroupKey('gid_2')).toBeUndefined();
    });

    test('getGroupKey: lần đầu gọi API + giải mã + cache; lần sau lấy thẳng từ cache', async () => {
        const creatorKp     = await generateKeyPair();
        const memberKp      = await generateKeyPair();
        const creatorPubB64 = await exportPublicKey(creatorKp.publicKey);
        const groupKey      = await generateGroupAesKey();
        const wrapped       = await encryptGroupKeyForMember(
            groupKey,
            await exportPublicKey(memberKp.publicKey),
            creatorKp.privateKey
        );

        authFetchMock.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                encryptedGroupKey:  wrapped.encryptedGroupKey,
                keyIv:              wrapped.keyIv,
                keyHolderPublicKey: creatorPubB64,
            }),
        });

        const k1 = await getGroupKey('gid_cache', memberKp.privateKey);
        const k2 = await getGroupKey('gid_cache', memberKp.privateKey);

        expect(authFetchMock).toHaveBeenCalledTimes(1);
        expect(authFetchMock).toHaveBeenCalledWith('/api/groups/gid_cache/my-key');
        expect(k1).toBeTruthy();
        expect(k2).toBe(k1);

        const enc = await encryptMessage('cached decrypt', groupKey);
        expect(await decryptMessage(enc, k1)).toBe('cached decrypt');
    });

    test('getGroupKey: API trả lỗi hoặc thiếu encryptedGroupKey → trả null, không cache', async () => {
        const memberKp = await generateKeyPair();

        authFetchMock.mockResolvedValueOnce({ ok: false, status: 403 });
        expect(await getGroupKey('gid_err', memberKp.privateKey)).toBeNull();
        expect(getCachedGroupKey('gid_err')).toBeUndefined();

        authFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
        expect(await getGroupKey('gid_empty', memberKp.privateKey)).toBeNull();
    });
});
