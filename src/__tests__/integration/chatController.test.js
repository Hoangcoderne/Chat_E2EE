// src/__tests__/integration/chatController.test.js

process.env.SESSION_SECRET = 'integration_test_secret_2026';
process.env.NODE_ENV       = 'test';

jest.mock('../../models/Message');
jest.mock('../../models/User');
jest.mock('../../models/Friendship');
jest.mock('../../utils/onlineUsers', () => ({
  isOnline: jest.fn().mockReturnValue(false),
}));
jest.mock('../../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const mongoose       = require('mongoose');
const Message        = require('../../models/Message');
const User           = require('../../models/User');
const Friendship     = require('../../models/Friendship');
const onlineUsers    = require('../../utils/onlineUsers');
const chatController = require('../../controllers/chatController');

function mkRes() {
  return {
    _status: null, _body: null,
    status(s) { this._status = s; return this; },
    json(b)   { this._body = b;   return this; },
  };
}
function mkReq(body = {}, params = {}, userId = 'uid_alice') {
  return { body, params, query: {}, user: { userId } };
}

function fakeMsg(overrides = {}) {
  return {
    _id:              new mongoose.Types.ObjectId(),
    sender:           overrides.sender    || 'uid_alice',
    recipient:        overrides.recipient || 'uid_bob',
    encryptedContent: overrides.encryptedContent || 'enc==',
    iv:               overrides.iv        || 'iv==',
    signature:        overrides.signature || null,
    read:             overrides.read      ?? false,
    reactions:        overrides.reactions || [],
    timestamp:        new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  onlineUsers.isOnline.mockReturnValue(false);
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.getChatHistory()', () => {

  // Helper: mock friendship hợp lệ (dùng cho các test không test friendship gate)
  function mockValidFriendship(status = 'accepted') {
    Friendship.findOne.mockResolvedValue({ status });
  }

  // ── Friendship gate (bảo vệ privacy) ─────────────────────────────────
  test('SECURITY: không có friendship → 403, không query Message', async () => {
    Friendship.findOne.mockResolvedValue(null);

    const res = mkRes();
    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }), res);

    expect(res._status).toBe(403);
    expect(res._body.message).toMatch(/quyền/);
    // Không được phép xuống đến Message.find
    expect(Message.find).not.toHaveBeenCalled();
  });

  test('SECURITY: friendship pending → 403 (chưa chấp nhận)', async () => {
    // pending không nằm trong $in: ['accepted', 'blocked'] → findOne trả null
    Friendship.findOne.mockResolvedValue(null);

    const res = mkRes();
    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }), res);

    expect(res._status).toBe(403);
    expect(Message.find).not.toHaveBeenCalled();
  });

  test('friendship blocked → vẫn cho xem history (hai bên từng có quan hệ)', async () => {
    mockValidFriendship('blocked');
    Message.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) })
    });
    Message.updateMany.mockResolvedValue({ modifiedCount: 0 });

    const res = mkRes();
    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }), res);

    // Phải cho qua (200) vì blocked vẫn thuộc $in: ['accepted', 'blocked']
    expect(res._status).toBeNull(); // 200 mặc định (không gọi .status() explicit)
    expect(res._body).toHaveProperty('messages');
  });

  // ── Happy path ────────────────────────────────────────────────────────
  test('trả danh sách messages (paginated)', async () => {
    mockValidFriendship();
    const msgs = [
      { ...fakeMsg({ sender: 'uid_alice', timestamp: new Date('2026-01-01') }) },
      { ...fakeMsg({ sender: 'uid_bob',   timestamp: new Date('2026-01-02') }) },
    ];
    Message.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(msgs) })
      })
    });
    Message.updateMany.mockResolvedValue({ modifiedCount: 0 });

    const res = mkRes();
    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }), res);

    expect(res._body.messages).toHaveLength(2);
    expect(res._body).toHaveProperty('hasMore');
  });

  test('messages từ partner → gọi updateMany để mark read', async () => {
    mockValidFriendship();
    Message.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) })
      })
    });
    Message.updateMany.mockResolvedValue({ modifiedCount: 1 });

    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }), mkRes());

    expect(Message.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ sender: 'uid_bob', recipient: 'uid_alice', read: false }),
      { read: true }
    );
  });

  test('IDOR: chỉ query messages của đúng cặp user (dùng userId từ JWT)', async () => {
    mockValidFriendship();
    Message.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) })
      })
    });
    Message.updateMany.mockResolvedValue({});

    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }, 'uid_alice'), mkRes());

    // $or query phải chứa đúng uid_alice (từ JWT) và uid_bob (params)
    const queryArg = Message.find.mock.calls[0][0];
    const orClauses = queryArg.$or;
    const hasAliceBob = orClauses.some(c =>
      (c.sender === 'uid_alice' && c.recipient === 'uid_bob') ||
      (c.sender === 'uid_bob'   && c.recipient === 'uid_alice')
    );
    expect(hasAliceBob).toBe(true);
  });

  test('Friendship.findOne được gọi với đúng cả hai chiều (requester/recipient)', async () => {
    mockValidFriendship();
    Message.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) })
    });
    Message.updateMany.mockResolvedValue({});

    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }, 'uid_alice'), mkRes());

    // Query phải dùng $or để check cả hai chiều requester/recipient
    const callArg = Friendship.findOne.mock.calls[0][0];
    expect(callArg).toHaveProperty('$or');
    expect(callArg.$or).toHaveLength(2);
    // Chấp nhận cả accepted và blocked
    expect(callArg.status.$in).toContain('accepted');
    expect(callArg.status.$in).toContain('blocked');
  });

  // ── Hình dạng query khớp index { sender, recipient, timestamp } ─────────
  function mockFindChain(result = []) {
    const chain = {
      sort:  jest.fn(() => chain),
      limit: jest.fn(() => chain),
      lean:  jest.fn().mockResolvedValue(result),
    };
    Message.find.mockReturnValue(chain);
    Message.updateMany.mockResolvedValue({});
    return chain;
  }

  test('INDEX: có before → timestamp.$lte nằm TRONG từng nhánh $or, sort timestamp desc, limit+1, không gọi updateMany', async () => {
    mockValidFriendship();
    const chain = mockFindChain();
    const before = '2026-06-01T00:00:00.000Z';
    const req = mkReq({}, { partnerId: 'uid_bob' }, 'uid_alice');
    req.query = { before, limit: '30' };

    await chatController.getChatHistory(req, mkRes());

    const filter = Message.find.mock.calls[0][0];
    expect(filter).not.toHaveProperty('timestamp'); // không để ở cấp ngoài $or
    expect(filter.$or).toEqual([
      { sender: 'uid_alice', recipient: 'uid_bob',   timestamp: { $lte: new Date(before) } },
      { sender: 'uid_bob',   recipient: 'uid_alice', timestamp: { $lte: new Date(before) } },
    ]);
    expect(chain.sort).toHaveBeenCalledWith({ timestamp: -1 });
    expect(chain.limit).toHaveBeenCalledWith(31); // limit + 1 để tính hasMore chính xác
    expect(chain.lean).toHaveBeenCalled();
    expect(Message.updateMany).not.toHaveBeenCalled(); // không mark-read ở các trang cũ
  });

  test('INDEX: không có before → mỗi nhánh $or chỉ có sender/recipient và gọi updateMany mark-read', async () => {
    mockValidFriendship();
    mockFindChain();

    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }, 'uid_alice'), mkRes());

    const filter = Message.find.mock.calls[0][0];
    expect(filter.$or).toEqual([
      { sender: 'uid_alice', recipient: 'uid_bob' },
      { sender: 'uid_bob',   recipient: 'uid_alice' },
    ]);
    expect(Message.updateMany).toHaveBeenCalledTimes(1);
  });

  test('limit mặc định 50 (query 51), tối đa 100 (query 101)', async () => {
    mockValidFriendship();
    let chain = mockFindChain();
    await chatController.getChatHistory(mkReq({}, { partnerId: 'uid_bob' }), mkRes());
    expect(chain.limit).toHaveBeenCalledWith(51);

    chain = mockFindChain();
    const req = mkReq({}, { partnerId: 'uid_bob' });
    req.query = { limit: '1000' };
    await chatController.getChatHistory(req, mkRes());
    expect(chain.limit).toHaveBeenCalledWith(101);
  });

  test('hasMore = true khi DB trả về > limit (limit + 1), cắt bỏ phần tử dư và trả cũ → mới', async () => {
    mockValidFriendship();
    const m3 = fakeMsg({ timestamp: new Date('2026-01-03') });
    const m2 = fakeMsg({ timestamp: new Date('2026-01-02') });
    const m1 = fakeMsg({ timestamp: new Date('2026-01-01') });
    mockFindChain([m3, m2, m1]); // DB trả mới → cũ (3 > limit 2)
    const req = mkReq({}, { partnerId: 'uid_bob' });
    req.query = { limit: '2' };

    const res = mkRes();
    await chatController.getChatHistory(req, res);

    expect(res._body.hasMore).toBe(true);
    expect(res._body.messages.map(m => m._id)).toEqual([m2._id, m3._id]);
  });

  test('hasMore = false khi tổng tin đúng bằng bội số của limit (tránh 1 request rỗng)', async () => {
    mockValidFriendship();
    const m2 = fakeMsg({ timestamp: new Date('2026-01-02') });
    const m1 = fakeMsg({ timestamp: new Date('2026-01-01') });
    mockFindChain([m2, m1]); // DB chỉ có đúng 2 tin khi query limit + 1 = 3
    const req = mkReq({}, { partnerId: 'uid_bob' });
    req.query = { limit: '2' };

    const res = mkRes();
    await chatController.getChatHistory(req, res);

    expect(res._body.hasMore).toBe(false);
    expect(res._body.messages.map(m => m._id)).toEqual([m1._id, m2._id]);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.getContacts()', () => {
  beforeEach(() => {
    Message.aggregate = jest.fn().mockResolvedValue([]);
  });

  test('chỉ trả contacts status accepted hoặc blocked', async () => {
    const aliceId = new mongoose.Types.ObjectId();
    const bobId   = new mongoose.Types.ObjectId();
    const carolId = new mongoose.Types.ObjectId();

    Friendship.find.mockReturnValue({
      populate: jest.fn().mockResolvedValue([
        { requester: { _id: aliceId, username: 'alice' }, recipient: { _id: bobId, username: 'bob' }, status: 'accepted' },
        { requester: { _id: aliceId, username: 'alice' }, recipient: { _id: carolId, username: 'carol' }, status: 'blocked' },
      ])
    });

    const res = mkRes();
    await chatController.getContacts(mkReq({}, {}, aliceId.toString()), res);

    const names = res._body.map(c => c.username);
    expect(names).toContain('bob');
    expect(names).toContain('carol');
  });

  test('unreadCount tính đúng từ aggregate result', async () => {
    const aliceId = new mongoose.Types.ObjectId();
    const bobId   = new mongoose.Types.ObjectId();

    Friendship.find.mockReturnValue({
      populate: jest.fn().mockResolvedValue([
        { requester: { _id: aliceId, username: 'alice' }, recipient: { _id: bobId, username: 'bob' }, status: 'accepted' },
      ])
    });
    Message.aggregate.mockResolvedValue([{ _id: bobId, count: 3 }]);

    const res = mkRes();
    await chatController.getContacts(mkReq({}, {}, aliceId.toString()), res);

    const bob = res._body.find(c => c.username === 'bob');
    expect(bob.unreadCount).toBe(3);
  });

  test('isBlocker=true khi mình là requester và status=blocked', async () => {
    const aliceId = new mongoose.Types.ObjectId();
    const bobId   = new mongoose.Types.ObjectId();

    Friendship.find.mockReturnValue({
      populate: jest.fn().mockResolvedValue([
        { requester: { _id: aliceId, username: 'alice' }, recipient: { _id: bobId, username: 'bob' }, status: 'blocked' },
      ])
    });

    const res = mkRes();
    await chatController.getContacts(mkReq({}, {}, aliceId.toString()), res);

    const bob = res._body.find(c => c.username === 'bob');
    expect(bob.isBlocker).toBe(true);
  });

  test('isBlocker=false khi mình là recipient và status=blocked', async () => {
    const aliceId = new mongoose.Types.ObjectId();
    const bobId   = new mongoose.Types.ObjectId();

    Friendship.find.mockReturnValue({
      populate: jest.fn().mockResolvedValue([
        { requester: { _id: bobId, username: 'bob' }, recipient: { _id: aliceId, username: 'alice' }, status: 'blocked' },
      ])
    });

    const res = mkRes();
    await chatController.getContacts(mkReq({}, {}, aliceId.toString()), res);

    const bob = res._body.find(c => c.username === 'bob');
    expect(bob.isBlocker).toBe(false);
  });

  test('online phản ánh đúng kết quả từ onlineUsers.isOnline()', async () => {
    const aliceId = new mongoose.Types.ObjectId();
    const bobId   = new mongoose.Types.ObjectId();
    const carolId = new mongoose.Types.ObjectId();

    onlineUsers.isOnline.mockImplementation(id => id === bobId.toString());
    Friendship.find.mockReturnValue({
      populate: jest.fn().mockResolvedValue([
        { requester: { _id: aliceId, username: 'alice' }, recipient: { _id: bobId, username: 'bob' }, status: 'accepted' },
        { requester: { _id: aliceId, username: 'alice' }, recipient: { _id: carolId, username: 'carol' }, status: 'accepted' },
      ])
    });

    const res = mkRes();
    await chatController.getContacts(mkReq({}, {}, aliceId.toString()), res);

    expect(res._body.find(c => c.username === 'bob').online).toBe(true);
    expect(res._body.find(c => c.username === 'carol').online).toBe(false);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.getFriendRequests()', () => {
  test('trả danh sách lời mời đang chờ (fromId, fromUser)', async () => {
    const bobId = new mongoose.Types.ObjectId();
    Friendship.find.mockReturnValue({
      populate: jest.fn().mockResolvedValue([
        { requester: { _id: bobId, username: 'bob' }, status: 'pending' },
      ]),
    });

    const res = mkRes();
    await chatController.getFriendRequests(mkReq({}, {}, 'uid_alice'), res);

    expect(Friendship.find).toHaveBeenCalledWith({ recipient: 'uid_alice', status: 'pending' });
    expect(res._status).toBeNull();
    expect(res._body).toEqual([{ fromId: bobId, fromUser: 'bob' }]);
  });

  test('lỗi DB → 500 + mảng rỗng', async () => {
    Friendship.find.mockReturnValue({
      populate: jest.fn().mockRejectedValue(new Error('DB error')),
    });

    const res = mkRes();
    await chatController.getFriendRequests(mkReq({}, {}, 'uid_alice'), res);

    expect(res._status).toBe(500);
    expect(res._body).toEqual([]);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.getNotifications()', () => {
  test('trả notifications sắp xếp mới nhất trước', async () => {
    const older = { _id: 'n1', content: 'old', createdAt: new Date('2026-01-01T10:00:00Z') };
    const newer = { _id: 'n2', content: 'new', createdAt: new Date('2026-01-02T10:00:00Z') };
    User.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({ notifications: [older, newer] }),
    });

    const res = mkRes();
    await chatController.getNotifications(mkReq({}, {}, 'uid_alice'), res);

    expect(User.findById).toHaveBeenCalledWith('uid_alice');
    expect(res._status).toBeNull();
    expect(res._body.map(n => n._id)).toEqual(['n2', 'n1']);
  });

  test('lỗi DB → 500 + mảng rỗng', async () => {
    User.findById.mockReturnValue({
      select: jest.fn().mockRejectedValue(new Error('DB error')),
    });

    const res = mkRes();
    await chatController.getNotifications(mkReq({}, {}, 'uid_alice'), res);

    expect(res._status).toBe(500);
    expect(res._body).toEqual([]);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.blockUser()', () => {
  test('block thành công → 200 success', async () => {
    Friendship.findOneAndDelete = jest.fn().mockResolvedValue({});
    Friendship.create          = jest.fn().mockResolvedValue({});

    const res = mkRes();
    await chatController.blockUser(mkReq({ targetId: new mongoose.Types.ObjectId().toString() }, {}, 'uid_alice'), res);

    expect(res._body.success).toBe(true);
    expect(Friendship.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'blocked' })
    );
  });

  test('targetId không phải ObjectId hợp lệ → 400', async () => {
    const res = mkRes();
    await chatController.blockUser(mkReq({ targetId: 'invalid-id' }), res);

    expect(res._status).toBe(400);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.unblockUser()', () => {
  test('unblock thành công → 200 success', async () => {
    Friendship.findOneAndUpdate = jest.fn().mockResolvedValue({ status: 'accepted' });

    const res = mkRes();
    await chatController.unblockUser(mkReq({ targetId: new mongoose.Types.ObjectId().toString() }, {}, 'uid_alice'), res);

    expect(res._body.success).toBe(true);
  });

  test('không tìm thấy friendship bị chặn → 400', async () => {
    Friendship.findOneAndUpdate = jest.fn().mockResolvedValue(null);

    const res = mkRes();
    await chatController.unblockUser(mkReq({ targetId: new mongoose.Types.ObjectId().toString() }), res);

    expect(res._status).toBe(400);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.unfriend()', () => {
  test('unfriend thành công → friendship bị xóa, trả success', async () => {
    Friendship.findOneAndDelete = jest.fn().mockResolvedValue({ status: 'accepted' });
    const targetId = new mongoose.Types.ObjectId().toString();

    const res = mkRes();
    await chatController.unfriend(mkReq({ targetId }, {}, 'uid_alice'), res);

    expect(res._body.success).toBe(true);
    expect(Friendship.findOneAndDelete).toHaveBeenCalled();
  });

  test('không tìm thấy friendship → 404', async () => {
    Friendship.findOneAndDelete = jest.fn().mockResolvedValue(null);

    const res = mkRes();
    await chatController.unfriend(mkReq({ targetId: new mongoose.Types.ObjectId().toString() }), res);

    expect(res._status).toBe(404);
  });

  test('targetId không hợp lệ → 400', async () => {
    const res = mkRes();
    await chatController.unfriend(mkReq({ targetId: 'bad-id' }), res);

    expect(res._status).toBe(400);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.deleteMessage()', () => {
  test('sender xóa tin của mình → thành công, trả recipientId', async () => {
    const msgId = new mongoose.Types.ObjectId().toString();
    Message.findById           = jest.fn().mockResolvedValue({ sender: { toString: () => 'uid_alice' }, recipient: { toString: () => 'uid_bob' } });
    Message.findByIdAndDelete  = jest.fn().mockResolvedValue({});

    const res = mkRes();
    await chatController.deleteMessage(mkReq({ messageId: msgId }, {}, 'uid_alice'), res);

    expect(res._body.success).toBe(true);
    expect(res._body.recipientId).toBe('uid_bob');
  });

  test('IDOR: recipient cố xóa tin người gửi → 403', async () => {
    const msgId = new mongoose.Types.ObjectId().toString();
    // Tin của alice, bob cố xóa
    Message.findById = jest.fn().mockResolvedValue({ sender: { toString: () => 'uid_alice' }, recipient: { toString: () => 'uid_bob' } });

    const res = mkRes();
    await chatController.deleteMessage(mkReq({ messageId: msgId }, {}, 'uid_bob'), res);

    expect(res._status).toBe(403);
    expect(Message.findByIdAndDelete).not.toHaveBeenCalled();
  });

  test('messageId không tồn tại → 404', async () => {
    Message.findById = jest.fn().mockResolvedValue(null);

    const res = mkRes();
    await chatController.deleteMessage(
      mkReq({ messageId: new mongoose.Types.ObjectId().toString() }, {}, 'uid_alice'), res
    );
    expect(res._status).toBe(404);
  });

  test('messageId không phải ObjectId → 400', async () => {
    const res = mkRes();
    await chatController.deleteMessage(mkReq({ messageId: 'invalid-id' }), res);

    expect(res._status).toBe(400);
  });
});

// ════════════════════════════════════════════════════════════════════════
describe('chatController.toggleReaction()', () => {
  function makeMsgWithSave(overrides = {}) {
    const msg = {
      sender:    { toString: () => overrides.sender    || 'uid_alice' },
      recipient: { toString: () => overrides.recipient || 'uid_bob' },
      reactions: overrides.reactions || [],
      save:      jest.fn().mockResolvedValue(true),
    };
    return msg;
  }

  test('thêm reaction mới thành công', async () => {
    const msg = makeMsgWithSave();
    Message.findById = jest.fn().mockResolvedValue(msg);

    const res = mkRes();
    await chatController.toggleReaction(
      mkReq({ messageId: new mongoose.Types.ObjectId().toString(), emoji: '👍' }, {}, 'uid_alice'), res
    );

    expect(res._body.success).toBe(true);
    expect(msg.reactions).toHaveLength(1);
    expect(msg.reactions[0].emoji).toBe('👍');
  });

  test('cùng emoji → toggle off (xóa reaction)', async () => {
    const msg = makeMsgWithSave({ reactions: [{ emoji: '❤️', userId: { toString: () => 'uid_alice' } }] });
    Message.findById = jest.fn().mockResolvedValue(msg);

    const res = mkRes();
    await chatController.toggleReaction(
      mkReq({ messageId: new mongoose.Types.ObjectId().toString(), emoji: '❤️' }, {}, 'uid_alice'), res
    );

    expect(res._body.success).toBe(true);
    expect(msg.reactions).toHaveLength(0);
  });

  test('khác emoji → đổi emoji, không tạo thêm entry', async () => {
    const existingReaction = { emoji: '👍', userId: { toString: () => 'uid_alice' } };
    const msg = makeMsgWithSave({ reactions: [existingReaction] });
    Message.findById = jest.fn().mockResolvedValue(msg);

    const res = mkRes();
    await chatController.toggleReaction(
      mkReq({ messageId: new mongoose.Types.ObjectId().toString(), emoji: '😂' }, {}, 'uid_alice'), res
    );

    expect(msg.reactions).toHaveLength(1);       // vẫn 1 entry
    expect(msg.reactions[0].emoji).toBe('😂');   // đã đổi
  });

  test('emoji không trong whitelist → 400', async () => {
    Message.findById = jest.fn().mockResolvedValue(makeMsgWithSave());
    const res = mkRes();
    await chatController.toggleReaction(
      mkReq({ messageId: new mongoose.Types.ObjectId().toString(), emoji: '🤡' }, {}, 'uid_alice'), res
    );

    expect(res._status).toBe(400);
  });

  test('user không phải sender/recipient → 403', async () => {
    const msg = makeMsgWithSave({ sender: 'uid_alice', recipient: 'uid_bob' });
    Message.findById = jest.fn().mockResolvedValue(msg);

    const res = mkRes();
    await chatController.toggleReaction(
      mkReq({ messageId: new mongoose.Types.ObjectId().toString(), emoji: '👍' }, {}, 'uid_charlie'), res
    );

    expect(res._status).toBe(403);
  });

  test('messageId không hợp lệ → 400', async () => {
    const res = mkRes();
    await chatController.toggleReaction(mkReq({ messageId: 'bad', emoji: '👍' }), res);

    expect(res._status).toBe(400);
  });

  test('tin nhắn không tồn tại → 404', async () => {
    Message.findById = jest.fn().mockResolvedValue(null);
    const res = mkRes();
    await chatController.toggleReaction(
      mkReq({ messageId: new mongoose.Types.ObjectId().toString(), emoji: '👍' }, {}, 'uid_alice'),
      res
    );

    expect(res._status).toBe(404);
  });
});