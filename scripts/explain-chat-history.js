// scripts/explain-chat-history.js
// Đo và chứng minh truy vấn lịch sử chat 1-1 dùng index
// { sender: 1, recipient: 1, timestamp: 1 } đúng như thiết kế.
//
//   node scripts/explain-chat-history.js [--sizes=50000,200000] [--keep]
//
// - Ghi vào một DATABASE RIÊNG "<db hiện tại>_bench", xoá khi xong (trừ khi --keep).
// - Seed theo từng mốc kích thước collection, ở mỗi mốc chạy explain('executionStats')
//   cho các kịch bản, so sánh với baseline COLLSCAN (hint $natural).

require('dotenv').config();
const crypto   = require('crypto');
const mongoose = require('mongoose');
const { Types: { ObjectId } } = mongoose;
const Message  = require('../src/models/Message');

// ── Tham số ──
const argv  = Object.fromEntries(process.argv.slice(2).map(a => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
}));
const SIZES       = String(argv.sizes || '50000,200000').split(',').map(Number).sort((a, b) => a - b);
const KEEP        = Boolean(argv.keep);
const LIMIT       = 50;
const USERS       = 1000;
const AB_MESSAGES = 500;   // cuộc trò chuyện "dài" giữa A và B
const CD_MESSAGES = 3;     // cuộc trò chuyện "ngắn" giữa C và D
const BATCH       = 5000;
const YEAR_MS     = 365 * 24 * 3600 * 1000;
const NOW         = Date.now();

// ── Seed helpers ──
const users = Array.from({ length: USERS }, () => new ObjectId());
const [A, B, C, D] = users;

const randTs = () => new Date(NOW - Math.floor(Math.random() * YEAR_MS));
const fakeMsg = (sender, recipient, timestamp = randTs()) => ({
    sender, recipient,
    encryptedContent: crypto.randomBytes(48 + Math.floor(Math.random() * 100)).toString('base64'),
    iv:        crypto.randomBytes(12).toString('base64'),
    signature: crypto.randomBytes(64).toString('base64'),
    read: true, reactions: [],
    replyTo: { messageId: null, senderName: null, encryptedContent: null, iv: null },
    timestamp,
});

// Tin "nhiễu" giữa các cặp ngẫu nhiên khác (không đụng A–B, C–D)
function randomNoise() {
    let s, r;
    do {
        s = users[4 + Math.floor(Math.random() * (USERS - 4))];
        r = users[4 + Math.floor(Math.random() * (USERS - 4))];
    } while (s.equals(r));
    return fakeMsg(s, r);
}

async function insertNoise(Model, count) {
    for (let done = 0; done < count; done += BATCH) {
        const n = Math.min(BATCH, count - done);
        await Model.collection.insertMany(Array.from({ length: n }, randomNoise), { ordered: false });
        process.stdout.write(`\r   seed noise ${done + n}/${count}   `);
    }
    process.stdout.write('\n');
}

// ── Truy vấn đúng như chatController.getChatHistory ──
function historyFilter(me, partner, before) {
    const range = before ? { timestamp: { $lte: before } } : {};
    return { $or: [
        { sender: me,      recipient: partner, ...range },
        { sender: partner, recipient: me,      ...range },
    ]};
}
// Kiểu viết cũ: timestamp ở cấp ngoài $or (để đối chiếu)
function legacyFilter(me, partner, before) {
    const f = { $or: [
        { sender: me, recipient: partner },
        { sender: partner, recipient: me },
    ]};
    if (before) f.timestamp = { $lte: before };
    return f;
}

// ── Phân tích explain ──
function walk(stage, out = []) {
    if (!stage) return out;
    out.push(stage);
    if (stage.inputStage)  walk(stage.inputStage, out);
    (stage.inputStages || []).forEach(s => walk(s, out));
    return out;
}

function summarize(explain) {
    const exp = Array.isArray(explain) ? explain[0] : explain;
    const wp  = exp.queryPlanner.winningPlan;
    const plan   = walk(wp.queryPlan || wp);
    const stats  = exp.executionStats;
    const ixscans = plan.filter(s => s.stage === 'IXSCAN');
    return {
        tree:      planTree(wp.queryPlan || wp),
        nReturned: stats.nReturned,
        keys:      stats.totalKeysExamined,
        docs:      stats.totalDocsExamined,
        ms:        stats.executionTimeMillis,
        inMemorySort: plan.some(s => s.stage === 'SORT'),
        collscan:  plan.some(s => s.stage === 'COLLSCAN'),
        indexes:   [...new Set(ixscans.map(s => s.indexName))],
        directions:[...new Set(ixscans.map(s => s.direction))],
        tsBounds:  ixscans.map(s => s.indexBounds?.timestamp?.[0]).filter(Boolean),
    };
}

function planTree(stage) {
    if (!stage) return '';
    const kids = [stage.inputStage, ...(stage.inputStages || [])].filter(Boolean).map(planTree);
    const label = stage.stage === 'IXSCAN' ? `IXSCAN(${stage.direction})` : stage.stage;
    return kids.length ? `${label} ← ${kids.length > 1 ? `[${kids.join(' | ')}]` : kids[0]}` : label;
}

async function wallMs(fn, runs = 5) {
    const t = [];
    for (let i = 0; i < runs; i++) {
        const s = process.hrtime.bigint();
        await fn();
        t.push(Number(process.hrtime.bigint() - s) / 1e6);
    }
    t.sort((a, b) => a - b);
    return t[Math.floor(runs / 2)];
}

// ── Main ──
async function main() {
    if (!process.env.MONGO_URI) throw new Error('Thiếu MONGO_URI trong .env');

    const probe = await mongoose.createConnection(process.env.MONGO_URI).asPromise();
    const benchDb = `${probe.name}_bench`;
    await probe.close();
    if (!benchDb.endsWith('_bench')) throw new Error('An toàn: tên DB bench phải kết thúc bằng _bench');

    const conn = await mongoose.createConnection(process.env.MONGO_URI, { dbName: benchDb }).asPromise();
    const M = conn.model('Message', Message.schema);
    console.log(`Bench DB: ${benchDb}  (sẽ ${KEEP ? 'GIỮ LẠI' : 'xoá'} khi xong)\n`);

    const results = [];
    try {
        await conn.dropDatabase();
        await M.init(); // tạo collection + index từ schema
        console.log('Index:', (await M.collection.indexes()).map(i => i.name).join(', '), '\n');

        // Hai cuộc trò chuyện mục tiêu (2 chiều)
        const ab = Array.from({ length: AB_MESSAGES }, (_, i) =>
            i % 2 ? fakeMsg(A, B) : fakeMsg(B, A));
        const cd = Array.from({ length: CD_MESSAGES }, (_, i) =>
            i % 2 ? fakeMsg(C, D) : fakeMsg(D, C));
        await M.collection.insertMany([...ab, ...cd]);

        // Mốc "before" cho trang sâu: timestamp của tin A–B mới thứ 401 → trang thứ 9
        const abSorted = ab.map(m => m.timestamp).sort((x, y) => y - x);
        const deepBefore = abSorted[400];

        let seeded = AB_MESSAGES + CD_MESSAGES;
        for (const size of SIZES) {
            console.log(`=== Collection ≈ ${size.toLocaleString()} tin ===`);
            await insertNoise(M, Math.max(0, size - seeded));
            seeded = Math.max(seeded, size);
            const total = await M.estimatedDocumentCount();

            const scenarios = [
                ['A–B trang đầu',               historyFilter(A, B),            null],
                ['A–B trang sâu (before)',      historyFilter(A, B, deepBefore), null],
                ['C–D chỉ 3 tin',               historyFilter(C, D),            null],
                ['Viết cũ: timestamp ngoài $or', legacyFilter(A, B, deepBefore), null],
                ['Baseline COLLSCAN ($natural)', historyFilter(A, B),           { $natural: 1 }],
            ];

            for (const [name, filter, hint] of scenarios) {
                const q = () => {
                    let x = M.find(filter).sort({ timestamp: -1 }).limit(LIMIT + 1).lean();
                    return hint ? x.hint(hint) : x;
                };
                const s = summarize(await q().explain('executionStats'));
                const wall = await wallMs(() => q().exec());
                results.push({ total, name, ...s, wall });
                console.log(`- ${name}`);
                console.log(`    plan: ${s.tree}`);
                console.log(`    nReturned=${s.nReturned} keys=${s.keys} docs=${s.docs} ` +
                            `serverMs=${s.ms} wallMs(median5)=${wall.toFixed(1)} ` +
                            `inMemorySort=${s.inMemorySort} collscan=${s.collscan}`);
                if (s.indexes.length) console.log(`    index=${s.indexes.join(',')} dir=${s.directions.join(',')} tsBounds=${JSON.stringify(s.tsBounds)}`);
            }
            console.log();
        }

        // ── Bảng tổng hợp ──
        console.log('=== TỔNG HỢP ===');
        console.table(results.map(r => ({
            'collection': r.total, 'kịch bản': r.name,
            'returned': r.nReturned, 'keys': r.keys, 'docs': r.docs,
            'serverMs': r.ms, 'wallMs': Number(r.wall.toFixed(1)),
            'SORT RAM': r.inMemorySort, 'COLLSCAN': r.collscan,
        })));

        // ── Kiểm tra tiêu chí ──
        // Chỉ chấm các kịch bản dùng đúng query của controller (bỏ baseline và kiểu viết cũ)
        const indexed = results.filter(r => !r.name.startsWith('Baseline') && !r.name.startsWith('Viết cũ'));
        const fails = indexed.filter(r =>
            r.inMemorySort || r.collscan || r.docs > LIMIT + 3 || r.keys > LIMIT + 3 ||
            !r.indexes.includes('sender_1_recipient_1_timestamp_1'));
        console.log(fails.length
            ? `\n✗ ${fails.length} kịch bản KHÔNG đạt tiêu chí: ${fails.map(f => `${f.name}@${f.total}`).join('; ')}`
            : `\n✓ Mọi kịch bản có index: không SORT trong RAM, không COLLSCAN, keys/docs ≤ ${LIMIT + 3}.`);
        process.exitCode = fails.length ? 1 : 0;
    } finally {
        if (!KEEP) { await conn.dropDatabase(); console.log(`Đã xoá ${benchDb}.`); }
        await conn.close();
    }
}

main().catch(err => { console.error(err); process.exit(1); });
