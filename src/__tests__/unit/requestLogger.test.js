// src/__tests__/unit/requestLogger.test.js
// Unit tests cho src/middleware/requestLogger.js

'use strict';

jest.mock('../../utils/logger', () => ({
    info:  jest.fn(),
    warn:  jest.fn(),
    error: jest.fn(),
}));

const EventEmitter  = require('events');
const logger        = require('../../utils/logger');
const requestLogger = require('../../middleware/requestLogger');

function runMiddleware({ method = 'GET', path = '/api/chat/contacts', statusCode = 200, ip = '127.0.0.1', user } = {}) {
    const req  = { method, path, ip, user };
    const res  = Object.assign(new EventEmitter(), { statusCode });
    const next = jest.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    return { next };
}

beforeEach(() => jest.clearAllMocks());

describe('src/middleware/requestLogger.js', () => {
    test('gọi next() và log mức info cho status 2xx kèm userId nếu có', () => {
        const { next } = runMiddleware({ statusCode: 200, user: { userId: 'uid_alice' } });

        expect(next).toHaveBeenCalledTimes(1);
        expect(logger.info).toHaveBeenCalledWith(
            expect.objectContaining({
                event:       'http_request',
                method:      'GET',
                path:        '/api/chat/contacts',
                status:      200,
                ip:          '127.0.0.1',
                userId:      'uid_alice',
                duration_ms: expect.any(Number),
            })
        );
    });

    test('log mức warn cho status 4xx và dùng userId="anonymous" khi chưa đăng nhập', () => {
        runMiddleware({ method: 'POST', path: '/api/auth/login', statusCode: 401 });

        expect(logger.warn).toHaveBeenCalledWith(
            expect.objectContaining({
                event:  'http_request',
                status: 401,
                userId: 'anonymous',
            })
        );
    });

    test('log mức error cho status 5xx', () => {
        runMiddleware({ path: '/api/groups', statusCode: 500 });

        expect(logger.error).toHaveBeenCalledWith(
            expect.objectContaining({
                event:  'http_request',
                status: 500,
            })
        );
    });

    test.each([
        '/assets/app.js',
        '/styles/main.css',
        '/index.html',
        '/logo.png',
        '/favicon.ico',
        '/icon.svg',
        '/font.woff',
        '/font.woff2',
    ])('bỏ qua không log các file tĩnh (%s)', (staticPath) => {
        runMiddleware({ path: staticPath, statusCode: 200 });

        expect(logger.info).not.toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });
});
