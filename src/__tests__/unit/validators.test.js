// src/__tests__/unit/validators.test.js
// Unit tests cho src/middleware/validators/ (auth, chat, group validators)
// Test từng validation rule thông qua express request pipeline giả lập.

const express = require('express');
const request = require('supertest');
const {
  loginValidation,
  registerValidation,
  verifyRecoveryValidation,
  resetPasswordValidation,
  targetIdValidation,
  messageIdValidation,
  reactionValidation,
  partnerIdValidation,
  createGroupValidation,
  addMemberValidation,
  removeMemberValidation,
  deleteGroupMessageValidation,
  groupReactionValidation,
} = require('../../middleware/validators');

const VALID_ID_1 = '507f1f77bcf86cd799439011';
const VALID_ID_2 = '507f1f77bcf86cd799439022';

// ── Helper: tạo mini Express app với validation chain ──────────────────
function makeApp(middlewares, { method = 'post', route = '/test' } = {}) {
  const app = express();
  app.use(express.json());
  app[method](route, ...middlewares, (req, res) => res.json({ ok: true }));
  return app;
}

// ── Payload mẫu hợp lệ ────────────────────────────────────────────────
const validLogin = {
  username:    'alice_test',
  authKeyHash: 'dGVzdEF1dGhLZXlIYXNoQmFzZTY0U3RyaW5nRm9yVGVzdGluZw==',
};

const validRegister = {
  username:                             'alice_test',
  salt:                                 'c2FsdEJhc2U2NFN0cmluZw==',
  authKeyHash:                          'dGVzdEF1dGhLZXlIYXNoQmFzZTY0U3RyaW5nRm9yVGVzdGluZw==',
  publicKey:                            'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEpubkey==',
  encryptedPrivateKey:                  'encPrivKey==',
  iv:                                   'ivBase64==',
  signingPublicKey:                     'signingPubKey==',
  encryptedSigningPrivateKey:           'encSignPriv==',
  signingIv:                            'signingIvB==',
  recoveryKeyPlain:                     'AABBCCDD-EEFF0011-22334455-66778899-AABBCCDD-EEFF0011-22334455-66778899',
};

const validRecovery = {
  username:    'alice_test',
  recoveryKey: 'AABBCCDD-EEFF0011-22334455-66778899-AABBCCDD-EEFF0011-22334455-66778899',
};

const validReset = {
  username:                'alice_test',
  recoveryKey:             'AABBCCDD-EEFF0011-22334455-66778899-AABBCCDD-EEFF0011-22334455-66778899',
  newSalt:                 'bmV3U2FsdEJhc2U2NA==',
  newAuthKeyHash:          'bmV3QXV0aEtleUhhc2hCYXNlNjRTdHJpbmc=',
  newEncryptedPrivateKey:  'bmV3RW5jUHJpdktleQ==',
  newIv:                   'bmV3SXZCYXNLNDI=',
};

describe('src/middleware/validators.js', () => {

  // ══════════════════════════════════════════════════════
  // loginValidation
  // ══════════════════════════════════════════════════════
  describe('loginValidation', () => {
    const app = makeApp(loginValidation);

    test('payload hợp lệ → 200 ok', async () => {
      const res = await request(app).post('/test').send(validLogin);
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
    });

    test('thiếu username → 400 VALIDATION_ERROR', async () => {
      const res = await request(app).post('/test').send({ authKeyHash: validLogin.authKeyHash });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('thiếu authKeyHash → 400', async () => {
      const res = await request(app).post('/test').send({ username: 'alice_test' });
      expect(res.status).toBe(400);
    });

    test('username có khoảng trắng → 400', async () => {
      const res = await request(app).post('/test').send({ ...validLogin, username: 'alice test' });
      expect(res.status).toBe(400);
    });

    test('username quá ngắn (< 3 ký tự) → 400', async () => {
      const res = await request(app).post('/test').send({ ...validLogin, username: 'ab' });
      expect(res.status).toBe(400);
    });

    test('username quá dài (> 20 ký tự) → 400', async () => {
      const res = await request(app).post('/test').send({ ...validLogin, username: 'a'.repeat(21) });
      expect(res.status).toBe(400);
    });

    test('username có ký tự không hợp lệ (dấu tiếng Việt) → 400', async () => {
      const res = await request(app).post('/test').send({ ...validLogin, username: 'nguyễn123' });
      expect(res.status).toBe(400);
    });

    test('username có ký tự hợp lệ (chữ, số, _, -) → 200', async () => {
      const res = await request(app).post('/test').send({ ...validLogin, username: 'user_name-01' });
      expect(res.status).toBe(200);
    });

    test('authKeyHash quá ngắn → 400', async () => {
      const res = await request(app).post('/test').send({ ...validLogin, authKeyHash: 'short' });
      expect(res.status).toBe(400);
    });
  });

  // ══════════════════════════════════════════════════════
  // registerValidation
  // ══════════════════════════════════════════════════════
  describe('registerValidation', () => {
    const app = makeApp(registerValidation);

    test('payload đầy đủ hợp lệ → 200', async () => {
      const res = await request(app).post('/test').send(validRegister);
      expect(res.status).toBe(200);
    });

    test('thiếu publicKey → 400', async () => {
      const { publicKey: _, ...body } = validRegister;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });

    test('thiếu encryptedPrivateKey → 400', async () => {
      const { encryptedPrivateKey: _, ...body } = validRegister;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });

    test('thiếu signingPublicKey → 400', async () => {
      const { signingPublicKey: _, ...body } = validRegister;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });

    test('thiếu recoveryKeyPlain → 400', async () => {
      const { recoveryKeyPlain: _, ...body } = validRegister;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });

    test('salt quá ngắn → 400', async () => {
      const res = await request(app).post('/test').send({ ...validRegister, salt: 'abc' });
      expect(res.status).toBe(400);
    });
  });

  // ══════════════════════════════════════════════════════
  // verifyRecoveryValidation
  // ══════════════════════════════════════════════════════
  describe('verifyRecoveryValidation', () => {
    const app = makeApp(verifyRecoveryValidation);

    test('recoveryKey đúng format 8 nhóm 8 hex → 200', async () => {
      const res = await request(app).post('/test').send(validRecovery);
      expect(res.status).toBe(200);
    });

    test('recoveryKey thiếu nhóm (7 nhóm) → 400', async () => {
      const res = await request(app).post('/test').send({
        ...validRecovery,
        recoveryKey: 'AABBCCDD-EEFF0011-22334455-66778899-AABBCCDD-EEFF0011-22334455',
      });
      expect(res.status).toBe(400);
    });

    test('recoveryKey có ký tự không phải hex → 400', async () => {
      const res = await request(app).post('/test').send({
        ...validRecovery,
        recoveryKey: 'ZZZZZZZZ-EEFF0011-22334455-66778899-AABBCCDD-EEFF0011-22334455-66778899',
      });
      expect(res.status).toBe(400);
    });

    test('recoveryKey lowercase được chấp nhận (sau trim + toUpperCase sẽ match)', async () => {
      const res = await request(app).post('/test').send({
        ...validRecovery,
        recoveryKey: 'aabbccdd-eeff0011-22334455-66778899-aabbccdd-eeff0011-22334455-66778899',
      });
      expect(res.status).toBe(200);
    });

    test('thiếu username → 400', async () => {
      const { username: _, ...body } = validRecovery;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });
  });

  // ══════════════════════════════════════════════════════
  // resetPasswordValidation
  // ══════════════════════════════════════════════════════
  describe('resetPasswordValidation', () => {
    const app = makeApp(resetPasswordValidation);

    test('payload đầy đủ hợp lệ → 200', async () => {
      const res = await request(app).post('/test').send(validReset);
      expect(res.status).toBe(200);
    });

    test('thiếu newSalt → 400', async () => {
      const { newSalt: _, ...body } = validReset;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });

    test('thiếu newAuthKeyHash → 400', async () => {
      const { newAuthKeyHash: _, ...body } = validReset;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });

    test('thiếu newEncryptedPrivateKey → 400', async () => {
      const { newEncryptedPrivateKey: _, ...body } = validReset;
      const res = await request(app).post('/test').send(body);
      expect(res.status).toBe(400);
    });

    test('newSalt quá ngắn → 400', async () => {
      const res = await request(app).post('/test').send({ ...validReset, newSalt: 'abc' });
      expect(res.status).toBe(400);
    });

    test('newAuthKeyHash quá ngắn → 400', async () => {
      const res = await request(app).post('/test').send({ ...validReset, newAuthKeyHash: 'short' });
      expect(res.status).toBe(400);
    });
  });

  // ══════════════════════════════════════════════════════
  // chatValidators
  // ══════════════════════════════════════════════════════
  describe('targetIdValidation', () => {
    const app = makeApp(targetIdValidation);

    test('MongoId hợp lệ → 200', async () => {
      const res = await request(app).post('/test').send({ targetId: VALID_ID_1 });
      expect(res.status).toBe(200);
    });

    test('thiếu hoặc sai định dạng MongoId → 400 VALIDATION_ERROR', async () => {
      expect((await request(app).post('/test').send({})).status).toBe(400);
      const res = await request(app).post('/test').send({ targetId: 'not-a-mongo-id' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('messageIdValidation & reactionValidation', () => {
    const delApp   = makeApp(messageIdValidation);
    const reactApp = makeApp(reactionValidation);

    test('messageId hợp lệ → 200; sai → 400', async () => {
      expect((await request(delApp).post('/test').send({ messageId: VALID_ID_1 })).status).toBe(200);
      expect((await request(delApp).post('/test').send({ messageId: 'bad-id' })).status).toBe(400);
    });

    test('reaction hợp lệ → 200; emoji ngoài whitelist hoặc thiếu → 400', async () => {
      expect((await request(reactApp).post('/test').send({ messageId: VALID_ID_1, emoji: '❤️' })).status).toBe(200);
      const badEmoji = await request(reactApp).post('/test').send({ messageId: VALID_ID_1, emoji: '🤡' });
      expect(badEmoji.status).toBe(400);
      expect(badEmoji.body.code).toBe('VALIDATION_ERROR');
      expect((await request(reactApp).post('/test').send({ messageId: 'bad', emoji: '👍' })).status).toBe(400);
    });
  });

  describe('partnerIdValidation', () => {
    const app = makeApp(partnerIdValidation, { method: 'get', route: '/history/:partnerId' });

    test('partnerId MongoId hợp lệ + query hợp lệ → 200', async () => {
      const res = await request(app).get(`/history/${VALID_ID_1}?before=2026-06-01T00:00:00.000Z&limit=50`);
      expect(res.status).toBe(200);
    });

    test('partnerId không phải MongoId → 400', async () => {
      const res = await request(app).get('/history/invalid-partner-id');
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('before không phải ISO8601 hoặc limit ngoài [1..100] → 400', async () => {
      expect((await request(app).get(`/history/${VALID_ID_1}?before=invalid-date`)).status).toBe(400);
      expect((await request(app).get(`/history/${VALID_ID_1}?limit=0`)).status).toBe(400);
      expect((await request(app).get(`/history/${VALID_ID_1}?limit=101`)).status).toBe(400);
    });
  });

  // ══════════════════════════════════════════════════════
  // groupValidators
  // ══════════════════════════════════════════════════════
  describe('createGroupValidation', () => {
    const app = makeApp(createGroupValidation);
    const validGroup = {
      name: 'Team E2EE',
      members: [
        { userId: VALID_ID_1, encryptedGroupKey: 'enc1=', keyIv: 'iv1=' },
        { userId: VALID_ID_2, encryptedGroupKey: 'enc2=', keyIv: 'iv2=' },
      ],
    };

    test('payload hợp lệ → 200', async () => {
      expect((await request(app).post('/test').send(validGroup)).status).toBe(200);
    });

    test('tên trống hoặc vượt 50 ký tự → 400', async () => {
      expect((await request(app).post('/test').send({ ...validGroup, name: '   ' })).status).toBe(400);
      expect((await request(app).post('/test').send({ ...validGroup, name: 'a'.repeat(51) })).status).toBe(400);
    });

    test('ít hơn 2 thành viên hoặc thành viên thiếu key / sai ObjectId → 400', async () => {
      expect((await request(app).post('/test').send({ ...validGroup, members: [validGroup.members[0]] })).status).toBe(400);
      expect((await request(app).post('/test').send({
        ...validGroup,
        members: [validGroup.members[0], { userId: 'bad-id', encryptedGroupKey: 'e=', keyIv: 'i=' }],
      })).status).toBe(400);
      expect((await request(app).post('/test').send({
        ...validGroup,
        members: [validGroup.members[0], { userId: VALID_ID_2, keyIv: 'i=' }],
      })).status).toBe(400);
    });
  });

  describe('addMemberValidation & removeMemberValidation', () => {
    const addApp = makeApp(addMemberValidation,    { route: '/:groupId/add' });
    const rmApp  = makeApp(removeMemberValidation, { route: '/:groupId/remove' });

    test('addMember hợp lệ → 200; groupId/userId sai hoặc thiếu key → 400', async () => {
      expect((await request(addApp).post(`/${VALID_ID_1}/add`).send({
        userId: VALID_ID_2, encryptedGroupKey: 'enc=', keyIv: 'iv=',
      })).status).toBe(200);
      expect((await request(addApp).post('/bad-gid/add').send({
        userId: VALID_ID_2, encryptedGroupKey: 'enc=', keyIv: 'iv=',
      })).status).toBe(400);
      expect((await request(addApp).post(`/${VALID_ID_1}/add`).send({
        userId: VALID_ID_2, keyIv: 'iv=',
      })).status).toBe(400);
    });

    test('removeMember hợp lệ → 200; groupId hoặc userId sai → 400', async () => {
      expect((await request(rmApp).post(`/${VALID_ID_1}/remove`).send({ userId: VALID_ID_2 })).status).toBe(200);
      expect((await request(rmApp).post('/bad-gid/remove').send({ userId: VALID_ID_2 })).status).toBe(400);
      expect((await request(rmApp).post(`/${VALID_ID_1}/remove`).send({ userId: 'bad-uid' })).status).toBe(400);
    });
  });

  describe('deleteGroupMessageValidation & groupReactionValidation', () => {
    const delApp   = makeApp(deleteGroupMessageValidation);
    const reactApp = makeApp(groupReactionValidation);

    test('deleteGroupMessage hợp lệ → 200; messageId sai → 400', async () => {
      expect((await request(delApp).post('/test').send({ messageId: VALID_ID_1 })).status).toBe(200);
      expect((await request(delApp).post('/test').send({ messageId: 'bad' })).status).toBe(400);
    });

    test('groupReaction hợp lệ → 200; emoji hoặc messageId sai → 400', async () => {
      expect((await request(reactApp).post('/test').send({ messageId: VALID_ID_1, emoji: '😂' })).status).toBe(200);
      expect((await request(reactApp).post('/test').send({ messageId: VALID_ID_1, emoji: '🔥' })).status).toBe(400);
      expect((await request(reactApp).post('/test').send({ messageId: 'bad', emoji: '👍' })).status).toBe(400);
    });
  });
});
