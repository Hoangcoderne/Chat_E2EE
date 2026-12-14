// src/__tests__/unit/services.test.js
// Unit tests cho src/services/authService.js và src/services/groupService.js

'use strict';

process.env.SESSION_SECRET = 'services_unit_test_secret_2026';

jest.mock('../../models/RefreshToken');

const jwt          = require('jsonwebtoken');
const mongoose     = require('mongoose');
const RefreshToken = require('../../models/RefreshToken');
const { hashToken } = require('../../utils/crypto');
const authService  = require('../../services/authService');
const groupService = require('../../services/groupService');

beforeEach(() => jest.clearAllMocks());

// ════════════════════════════════════════════════════════════════════════════
describe('src/services/authService.js', () => {
    test('signAccessToken ký JWT có userId, username và hạn ~15 phút', () => {
        const token   = authService.signAccessToken({ userId: 'uid_1', username: 'alice' });
        const decoded = jwt.verify(token, process.env.SESSION_SECRET);

        expect(decoded.userId).toBe('uid_1');
        expect(decoded.username).toBe('alice');
        expect(decoded.exp - decoded.iat).toBe(15 * 60);
    });

    test('issueRefreshToken lưu SHA-256 hash vào DB và set HttpOnly SameSite=strict cookie', async () => {
        const prevEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'production';
        RefreshToken.create = jest.fn().mockResolvedValue({});
        const res = { cookie: jest.fn() };

        await authService.issueRefreshToken(res, 'uid_2');

        expect(res.cookie).toHaveBeenCalledWith(
            'refreshToken',
            expect.stringMatching(/^[a-f0-9]{128}$/),
            expect.objectContaining({
                httpOnly: true,
                secure:   true,
                sameSite: 'strict',
                maxAge:   24 * 60 * 60 * 1000,
            })
        );
        const plainToken = res.cookie.mock.calls[0][1];
        expect(RefreshToken.create).toHaveBeenCalledWith(
            expect.objectContaining({
                userId:    'uid_2',
                tokenHash: hashToken(plainToken),
                revoked:   false,
                expiresAt: expect.any(Date),
            })
        );
        process.env.NODE_ENV = prevEnv;
    });

    test('revokeAllSessions gọi RefreshToken.updateMany cho tất cả token chưa revoke của user', async () => {
        RefreshToken.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 3 });

        const result = await authService.revokeAllSessions('uid_3');

        expect(RefreshToken.updateMany).toHaveBeenCalledWith(
            { userId: 'uid_3', revoked: false },
            { revoked: true }
        );
        expect(result.modifiedCount).toBe(3);
    });

    test('buildUserPayload chỉ trả trường an toàn cho client, loại bỏ authKeyHash & recoveryKeyHash', () => {
        const payload = authService.buildUserPayload({
            _id: 'uid_4',
            username: 'alice',
            publicKey: 'pk',
            encryptedPrivateKey: 'epk',
            iv: 'iv',
            signingPublicKey: 'spk',
            encryptedSigningPrivateKey: 'espk',
            signingIv: 'siv',
            authKeyHash: 'SECRET_HASH',
            recoveryKeyHash: 'SECRET_RECOV',
        });

        expect(payload).toEqual({
            userId: 'uid_4',
            username: 'alice',
            publicKey: 'pk',
            encryptedPrivateKey: 'epk',
            iv: 'iv',
            signingPublicKey: 'spk',
            encryptedSigningPrivateKey: 'espk',
            signingIv: 'siv',
        });
        expect(payload).not.toHaveProperty('authKeyHash');
        expect(payload).not.toHaveProperty('recoveryKeyHash');
    });

    test('buildRecoveryPayload chỉ trả các trường recovery key blob', () => {
        const payload = authService.buildRecoveryPayload({
            encryptedPrivateKeyByRecovery: 'encR',
            recoveryIv: 'rIv',
            encryptedSigningPrivateKeyByRecovery: 'encSR',
            recoverySigningIv: 'rSIv',
            authKeyHash: 'SECRET',
        });

        expect(payload).toEqual({
            encryptedPrivateKeyByRecovery: 'encR',
            recoveryIv: 'rIv',
            encryptedSigningPrivateKeyByRecovery: 'encSR',
            recoverySigningIv: 'rSIv',
        });
        expect(payload).not.toHaveProperty('authKeyHash');
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('src/services/groupService.js', () => {
    const aliceId = new mongoose.Types.ObjectId();
    const bobId   = new mongoose.Types.ObjectId();
    const carolId = new mongoose.Types.ObjectId();

    test('isAdmin hoạt động với cả ObjectId thô và document đã populate', () => {
        const rawGroup       = { admins: [aliceId] };
        const populatedGroup = { admins: [{ _id: aliceId, username: 'alice' }] };

        expect(groupService.isAdmin(rawGroup, aliceId.toString())).toBe(true);
        expect(groupService.isAdmin(populatedGroup, aliceId.toString())).toBe(true);
        expect(groupService.isAdmin(rawGroup, bobId.toString())).toBe(false);
    });

    test('isMember hoạt động với cả ObjectId thô và userId đã populate', () => {
        const rawGroup       = { members: [{ userId: aliceId }, { userId: bobId }] };
        const populatedGroup = { members: [{ userId: { _id: aliceId, username: 'alice' } }] };

        expect(groupService.isMember(rawGroup, bobId.toString())).toBe(true);
        expect(groupService.isMember(populatedGroup, aliceId.toString())).toBe(true);
        expect(groupService.isMember(rawGroup, carolId.toString())).toBe(false);
    });

    test('isCreator hoạt động với cả ObjectId thô và creator đã populate', () => {
        const rawGroup       = { creator: aliceId };
        const populatedGroup = { creator: { _id: aliceId, username: 'alice' } };

        expect(groupService.isCreator(rawGroup, aliceId.toString())).toBe(true);
        expect(groupService.isCreator(populatedGroup, aliceId.toString())).toBe(true);
        expect(groupService.isCreator(rawGroup, bobId.toString())).toBe(false);
    });
});
