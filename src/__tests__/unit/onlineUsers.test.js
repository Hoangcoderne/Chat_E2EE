// src/__tests__/unit/onlineUsers.test.js
// Unit tests cho src/utils/onlineUsers.js (quản lý trạng thái online đa thiết bị)

'use strict';

const onlineUsers = require('../../utils/onlineUsers');

describe('src/utils/onlineUsers.js', () => {
    const uid1 = 'uid_online_test_1';
    const uid2 = 'uid_online_test_2';

    afterEach(() => {
        // Dọn sạch trạng thái giữa các test
        onlineUsers.removeSocket(uid1, 's1');
        onlineUsers.removeSocket(uid1, 's2');
        onlineUsers.removeSocket(uid2, 's3');
    });

    test('user chưa kết nối → isOnline=false, getSocketCount=0, isFirstSocket=false', () => {
        expect(onlineUsers.isOnline(uid1)).toBe(false);
        expect(onlineUsers.getSocketCount(uid1)).toBe(0);
        expect(onlineUsers.isFirstSocket(uid1)).toBe(false);
    });

    test('addSocket lần đầu → online=true, count=1, isFirstSocket=true', () => {
        onlineUsers.addSocket(uid1, 's1');

        expect(onlineUsers.isOnline(uid1)).toBe(true);
        expect(onlineUsers.getSocketCount(uid1)).toBe(1);
        expect(onlineUsers.isFirstSocket(uid1)).toBe(true);
    });

    test('multi-device: thêm socket thứ 2 → count=2, isFirstSocket=false; lặp cùng socketId không tăng count', () => {
        onlineUsers.addSocket(uid1, 's1');
        onlineUsers.addSocket(uid1, 's2');
        onlineUsers.addSocket(uid1, 's2'); // Set dedup

        expect(onlineUsers.isOnline(uid1)).toBe(true);
        expect(onlineUsers.getSocketCount(uid1)).toBe(2);
        expect(onlineUsers.isFirstSocket(uid1)).toBe(false);
    });

    test('removeSocket khi còn thiết bị khác → trả về số socket còn lại > 0 và vẫn online', () => {
        onlineUsers.addSocket(uid1, 's1');
        onlineUsers.addSocket(uid1, 's2');

        const remaining = onlineUsers.removeSocket(uid1, 's1');

        expect(remaining).toBe(1);
        expect(onlineUsers.isOnline(uid1)).toBe(true);
        expect(onlineUsers.getSocketCount(uid1)).toBe(1);
    });

    test('removeSocket socket cuối cùng → trả về 0, xoá khỏi Map (isOnline=false)', () => {
        onlineUsers.addSocket(uid1, 's1');

        const remaining = onlineUsers.removeSocket(uid1, 's1');

        expect(remaining).toBe(0);
        expect(onlineUsers.isOnline(uid1)).toBe(false);
        expect(onlineUsers.getSocketCount(uid1)).toBe(0);
    });

    test('removeSocket cho user chưa tồn tại → trả về 0, không throw', () => {
        expect(onlineUsers.removeSocket('unknown_user', 's_none')).toBe(0);
    });

    test('nhiều user khác nhau được quản lý độc lập', () => {
        onlineUsers.addSocket(uid1, 's1');
        onlineUsers.addSocket(uid2, 's3');

        onlineUsers.removeSocket(uid1, 's1');

        expect(onlineUsers.isOnline(uid1)).toBe(false);
        expect(onlineUsers.isOnline(uid2)).toBe(true);
    });
});
