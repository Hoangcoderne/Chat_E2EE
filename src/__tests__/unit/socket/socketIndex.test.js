// src/__tests__/unit/socket/socketIndex.test.js
// Unit tests cho src/socket/index.js:
//   - Connection rate limiting middleware (max 10 kết nối / 30s theo IP)
//   - JWT authentication middleware (missing / invalid / expired / valid token)
//   - Đăng ký đầy đủ 4 domain handlers khi socket kết nối

'use strict';

process.env.SESSION_SECRET = 'socket_index_test_secret_2026';

jest.mock('../../../utils/logger', () => ({
    info:  jest.fn(),
    warn:  jest.fn(),
    error: jest.fn(),
}));
jest.mock('../../../socket/presenceHandler', () => jest.fn());
jest.mock('../../../socket/messageHandler',  () => jest.fn());
jest.mock('../../../socket/friendHandler',   () => jest.fn());
jest.mock('../../../socket/groupHandler',    () => jest.fn());

const jwt                    = require('jsonwebtoken');
const registerSocketHandlers = require('../../../socket/index');
const presenceHandler        = require('../../../socket/presenceHandler');
const messageHandler         = require('../../../socket/messageHandler');
const friendHandler          = require('../../../socket/friendHandler');
const groupHandler           = require('../../../socket/groupHandler');

function createMockIo() {
    const middlewares = [];
    const events      = {};
    return {
        use: jest.fn((fn) => middlewares.push(fn)),
        on:  jest.fn((event, fn) => { events[event] = fn; }),
        _middlewares: middlewares,
        _events:      events,
    };
}

function createMockSocket({ ip = '127.0.0.1', token, id = 'sock_001' } = {}) {
    return {
        id,
        handshake: {
            address: ip,
            auth:    token !== undefined ? { token } : {},
        },
    };
}

beforeEach(() => {
    jest.clearAllMocks();
});

// ════════════════════════════════════════════════════════════════════════════
describe('socket/index.js — connection rate limiting middleware', () => {
    test('cho phép tối đa 10 kết nối trong cửa sổ 30s, lần thứ 11 bị chặn', () => {
        const io = createMockIo();
        registerSocketHandlers(io);
        const rateLimitMw = io._middlewares[0];

        for (let i = 0; i < 10; i++) {
            const next = jest.fn();
            rateLimitMw(createMockSocket({ ip: '10.0.0.1' }), next);
            expect(next).toHaveBeenCalledWith();
        }

        const blockedNext = jest.fn();
        rateLimitMw(createMockSocket({ ip: '10.0.0.1' }), blockedNext);
        expect(blockedNext).toHaveBeenCalledWith(expect.any(Error));
        expect(blockedNext.mock.calls[0][0].message).toMatch(/Too many connection attempts/);
    });

    test('IP khác được đếm độc lập, không bị ảnh hưởng bởi IP đã đạt giới hạn', () => {
        const io = createMockIo();
        registerSocketHandlers(io);
        const rateLimitMw = io._middlewares[0];

        for (let i = 0; i < 11; i++) {
            rateLimitMw(createMockSocket({ ip: '10.0.0.2' }), jest.fn());
        }

        const otherIpNext = jest.fn();
        rateLimitMw(createMockSocket({ ip: '10.0.0.3' }), otherIpNext);
        expect(otherIpNext).toHaveBeenCalledWith();
    });

    test('reset bộ đếm sau khi hết cửa sổ 30 giây', () => {
        const nowSpy = jest.spyOn(Date, 'now');
        nowSpy.mockReturnValue(1_000_000);

        const io = createMockIo();
        registerSocketHandlers(io);
        const rateLimitMw = io._middlewares[0];

        for (let i = 0; i < 11; i++) {
            rateLimitMw(createMockSocket({ ip: '10.0.0.4' }), jest.fn());
        }

        // Nhảy quá cửa sổ 30.000 ms
        nowSpy.mockReturnValue(1_030_001);
        const nextAfterWindow = jest.fn();
        rateLimitMw(createMockSocket({ ip: '10.0.0.4' }), nextAfterWindow);
        expect(nextAfterWindow).toHaveBeenCalledWith();

        nowSpy.mockRestore();
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('socket/index.js — JWT authentication middleware', () => {
    test('thiếu token → reject với Authentication required', () => {
        const io = createMockIo();
        registerSocketHandlers(io);
        const authMw = io._middlewares[1];

        const next = jest.fn();
        authMw(createMockSocket({}), next);

        expect(next).toHaveBeenCalledWith(expect.any(Error));
        expect(next.mock.calls[0][0].message).toBe('Authentication required');
    });

    test('token giả mạo → reject với Invalid or expired token', () => {
        const io = createMockIo();
        registerSocketHandlers(io);
        const authMw = io._middlewares[1];

        const next = jest.fn();
        authMw(createMockSocket({ token: 'fake.jwt.token' }), next);

        expect(next).toHaveBeenCalledWith(expect.any(Error));
        expect(next.mock.calls[0][0].message).toBe('Invalid or expired token');
    });

    test('token hết hạn → reject với Invalid or expired token', () => {
        const io = createMockIo();
        registerSocketHandlers(io);
        const authMw = io._middlewares[1];

        const expired = jwt.sign({ userId: 'u1', username: 'alice' }, process.env.SESSION_SECRET, { expiresIn: '-1s' });
        const next = jest.fn();
        authMw(createMockSocket({ token: expired }), next);

        expect(next).toHaveBeenCalledWith(expect.any(Error));
        expect(next.mock.calls[0][0].message).toBe('Invalid or expired token');
    });

    test('token hợp lệ → gán socket.userId, socket.username và gọi next()', () => {
        const io = createMockIo();
        registerSocketHandlers(io);
        const authMw = io._middlewares[1];

        const valid  = jwt.sign({ userId: 'uid_alice', username: 'alice' }, process.env.SESSION_SECRET, { expiresIn: '15m' });
        const socket = createMockSocket({ token: valid });
        const next   = jest.fn();
        authMw(socket, next);

        expect(next).toHaveBeenCalledWith();
        expect(socket.userId).toBe('uid_alice');
        expect(socket.username).toBe('alice');
    });
});

// ════════════════════════════════════════════════════════════════════════════
describe('socket/index.js — connection handler registration', () => {
    test('gắn socket.io và đăng ký đủ 4 domain handlers', () => {
        const io = createMockIo();
        registerSocketHandlers(io);

        const socket = { id: 'sock_connected', userId: 'uid_alice' };
        io._events.connection(socket);

        expect(socket.io).toBe(io);
        expect(presenceHandler).toHaveBeenCalledWith(io, socket);
        expect(messageHandler).toHaveBeenCalledWith(io, socket);
        expect(friendHandler).toHaveBeenCalledWith(io, socket);
        expect(groupHandler).toHaveBeenCalledWith(io, socket);
    });
});
