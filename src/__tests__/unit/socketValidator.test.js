// src/__tests__/unit/socketValidator.test.js
// Unit tests toàn diện cho src/utils/socketValidator.js

'use strict';

const mongoose = require('mongoose');
const { validateSocketPayload, SCHEMAS } = require('../../utils/socketValidator');

const VALID_ID = new mongoose.Types.ObjectId().toString();

describe('src/utils/socketValidator.js — validateSocketPayload()', () => {
    test('payload không phải object (null, undefined, primitive) → invalid', () => {
        expect(validateSocketPayload(null, {})).toEqual({ valid: false, error: 'Payload phải là object' });
        expect(validateSocketPayload(undefined, {})).toEqual({ valid: false, error: 'Payload phải là object' });
        expect(validateSocketPayload('text', {})).toEqual({ valid: false, error: 'Payload phải là object' });
        expect(validateSocketPayload(123, {})).toEqual({ valid: false, error: 'Payload phải là object' });
    });

    test('trường required bị thiếu / null / chuỗi rỗng → invalid', () => {
        const schema = { name: { type: 'string', required: true } };
        expect(validateSocketPayload({}, schema).valid).toBe(false);
        expect(validateSocketPayload({ name: null }, schema).valid).toBe(false);
        expect(validateSocketPayload({ name: '' }, schema).valid).toBe(false);
    });

    test('trường optional vắng mặt hoặc null → valid', () => {
        const schema = { sig: { type: 'string', required: false, maxLength: 10 } };
        expect(validateSocketPayload({}, schema)).toEqual({ valid: true });
        expect(validateSocketPayload({ sig: null }, schema)).toEqual({ valid: true });
    });

    describe('kiểu string', () => {
        const schema = { content: { type: 'string', required: true, maxLength: 5 } };

        test('đúng kiểu và trong maxLength → valid', () => {
            expect(validateSocketPayload({ content: 'hello' }, schema)).toEqual({ valid: true });
        });

        test('không phải string → invalid', () => {
            const res = validateSocketPayload({ content: 12345 }, schema);
            expect(res.valid).toBe(false);
            expect(res.error).toMatch(/phải là string/);
        });

        test('vượt maxLength → invalid', () => {
            const res = validateSocketPayload({ content: '123456' }, schema);
            expect(res.valid).toBe(false);
            expect(res.error).toMatch(/quá dài/);
        });
    });

    describe('kiểu mongoId', () => {
        const schema = { id: { type: 'mongoId', required: true } };

        test('ObjectId hợp lệ → valid', () => {
            expect(validateSocketPayload({ id: VALID_ID }, schema)).toEqual({ valid: true });
        });

        test('chuỗi không phải ObjectId hoặc không phải string → invalid', () => {
            expect(validateSocketPayload({ id: 'not-an-id' }, schema).valid).toBe(false);
            expect(validateSocketPayload({ id: 123456 }, schema).valid).toBe(false);
        });
    });

    describe('kiểu array', () => {
        const schema = { items: { type: 'array', required: true, maxLength: 3 } };

        test('array hợp lệ trong maxLength → valid', () => {
            expect(validateSocketPayload({ items: ['a', 'b'] }, schema)).toEqual({ valid: true });
        });

        test('không phải array → invalid', () => {
            const res = validateSocketPayload({ items: 'abc' }, schema);
            expect(res.valid).toBe(false);
            expect(res.error).toMatch(/phải là array/);
        });

        test('array vượt maxLength → invalid', () => {
            const res = validateSocketPayload({ items: [1, 2, 3, 4] }, schema);
            expect(res.valid).toBe(false);
            expect(res.error).toMatch(/quá nhiều phần tử/);
        });
    });

    describe('kiểu object', () => {
        const schema = { meta: { type: 'object', required: true } };

        test('plain object → valid', () => {
            expect(validateSocketPayload({ meta: { a: 1 } }, schema)).toEqual({ valid: true });
        });

        test('array hoặc primitive → invalid', () => {
            expect(validateSocketPayload({ meta: [] }, schema).valid).toBe(false);
            expect(validateSocketPayload({ meta: 'str' }, schema).valid).toBe(false);
        });
    });

    describe('SCHEMAS định nghĩa sẵn', () => {
        test('send_message: từ chối encryptedContent vượt quá 64KB (65536 chars)', () => {
            const ok = validateSocketPayload({
                recipientId: VALID_ID,
                encryptedContent: 'a'.repeat(65536),
                iv: 'iv==',
            }, SCHEMAS.send_message);
            expect(ok.valid).toBe(true);

            const tooLarge = validateSocketPayload({
                recipientId: VALID_ID,
                encryptedContent: 'a'.repeat(65537),
                iv: 'iv==',
            }, SCHEMAS.send_message);
            expect(tooLarge.valid).toBe(false);
        });

        test('send_group_message: từ chối groupId không phải MongoId', () => {
            const res = validateSocketPayload({
                groupId: 'invalid',
                encryptedContent: 'enc==',
                iv: 'iv==',
            }, SCHEMAS.send_group_message);
            expect(res.valid).toBe(false);
        });

        test('mark_read & mark_group_read: kiểm tra MongoId', () => {
            expect(validateSocketPayload({ partnerId: VALID_ID }, SCHEMAS.mark_read).valid).toBe(true);
            expect(validateSocketPayload({ partnerId: 'bad' }, SCHEMAS.mark_read).valid).toBe(false);
            expect(validateSocketPayload({ groupId: VALID_ID }, SCHEMAS.mark_group_read).valid).toBe(true);
            expect(validateSocketPayload({ groupId: 'bad' }, SCHEMAS.mark_group_read).valid).toBe(false);
        });
    });
});
