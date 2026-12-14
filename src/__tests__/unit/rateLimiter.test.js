// src/__tests__/unit/rateLimiter.test.js
// Unit tests cho src/middleware/rateLimiter.js

'use strict';

const express = require('express');
const request = require('supertest');
const {
    apiLimiter,
    authLimiter,
    registerLimiter,
    resetLimiter,
} = require('../../middleware/rateLimiter');

describe('src/middleware/rateLimiter.js', () => {
    test('export đầy đủ 4 Express middleware limiters', () => {
        expect(typeof apiLimiter).toBe('function');
        expect(typeof authLimiter).toBe('function');
        expect(typeof registerLimiter).toBe('function');
        expect(typeof resetLimiter).toBe('function');
    });

    test('resetLimiter: cho phép tối đa 3 request, request thứ 4 trả 429', async () => {
        const app = express();
        app.post('/reset', resetLimiter, (req, res) => res.json({ ok: true }));

        for (let i = 0; i < 3; i++) {
            const res = await request(app).post('/reset');
            expect(res.status).toBe(200);
        }

        const blocked = await request(app).post('/reset');
        expect(blocked.status).toBe(429);
        expect(blocked.body.message).toMatch(/đặt lại mật khẩu/);
    });

    test('authLimiter: skipSuccessfulRequests=true (không đếm 200), chặn sau 5 lần 401', async () => {
        const app = express();
        app.post('/login', authLimiter, (req, res) => {
            if (req.query.ok === '1') return res.status(200).json({ ok: true });
            return res.status(401).json({ message: 'fail' });
        });

        // 3 lần thành công không bị tính vào hạn mức 5 lần thất bại
        for (let i = 0; i < 3; i++) {
            expect((await request(app).post('/login?ok=1')).status).toBe(200);
        }

        for (let i = 0; i < 5; i++) {
            expect((await request(app).post('/login')).status).toBe(401);
        }

        const blocked = await request(app).post('/login');
        expect(blocked.status).toBe(429);
        expect(blocked.body.message).toMatch(/đăng nhập thất bại/);
    });
});
