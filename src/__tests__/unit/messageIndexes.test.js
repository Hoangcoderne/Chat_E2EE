// src/__tests__/unit/messageIndexes.test.js
// Khoá thiết kế index của Message: nếu ai đó đổi thứ tự trường hoặc xoá index,
// truy vấn lịch sử chat sẽ quay lại COLLSCAN / SORT trong RAM mà không có lỗi nào.

const Message      = require('../../models/Message');
const GroupMessage = require('../../models/GroupMessage');

const keysOf = Model => Model.schema.indexes().map(([fields]) => fields);

describe('Message indexes', () => {
  test('có compound index { sender, recipient, timestamp } đúng thứ tự ESR', () => {
    const idx = keysOf(Message).find(k => 'sender' in k && 'recipient' in k && 'timestamp' in k);
    expect(idx).toBeDefined();
    // Thứ tự trường quan trọng: Equality (sender, recipient) → Sort/Range (timestamp)
    expect(Object.keys(idx)).toEqual(['sender', 'recipient', 'timestamp']);
    expect(idx).toEqual({ sender: 1, recipient: 1, timestamp: 1 });
  });

  test('có index { recipient, read } cho đếm unread', () => {
    expect(keysOf(Message)).toContainEqual({ recipient: 1, read: 1 });
  });

  test('GroupMessage có index { groupId, timestamp } cho lịch sử nhóm', () => {
    const idx = keysOf(GroupMessage).find(k => 'groupId' in k && 'timestamp' in k);
    expect(Object.keys(idx)).toEqual(['groupId', 'timestamp']);
  });
});
