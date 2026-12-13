// src/__tests__/unit/historyPagination.test.js
// Kiểm thử logic infinite scroll phía client (client/src/lib/historyPagination.js):
// - Trang đầu + tải trang cũ ($lte dedup theo _id)
// - Chốt chặn kẹt cursor khi toàn bộ trang trả về đều đã thấy
// - Huỷ request & bỏ qua kết quả cũ khi đổi cuộc trò chuyện (epoch + AbortController)
// - Xử lý lỗi mạng cho phép thử lại
// - Ranh giới trùng mili-giây ($lte)
// - Chống gọi chồng khi đang loading

'use strict';

const fs   = require('fs');
const path = require('path');
const vm   = require('vm');

const PAGINATION_PATH = path.resolve(__dirname, '../../../client/src/lib/historyPagination.js');

async function loadPaginationModule() {
  const context = vm.createContext({
    AbortController,
    URLSearchParams,
    encodeURIComponent,
    console,
    setTimeout,
    clearTimeout,
  });

  const mod = new vm.SourceTextModule(fs.readFileSync(PAGINATION_PATH, 'utf8'), {
    identifier: PAGINATION_PATH,
    context,
  });
  await mod.link(() => {
    throw new Error('historyPagination.js should have no imports');
  });
  await mod.evaluate();
  return mod.namespace;
}

function mkMsg(id, iso, sender = 'bob') {
  return {
    _id: id,
    sender,
    recipient: sender === 'bob' ? 'alice' : 'bob',
    encryptedContent: id,
    iv: 'iv',
    timestamp: iso,
    read: true,
  };
}

const decryptBatch = async (rows) =>
  rows.map((m) => ({
    id: m._id,
    text: `plain:${m.encryptedContent}`,
    timestamp: m.timestamp,
  }));

describe('DM infinite scroll (client/src/lib/historyPagination.js)', () => {
  test('fetchFirstHistoryPage tải trang đầu, fetchOlderHistoryPage dedup $lte và giữ đúng thứ tự cũ → mới', async () => {
    const authFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [
            mkMsg('m3', '2026-01-01T00:03:00.000Z'),
            mkMsg('m4', '2026-01-01T00:04:00.000Z'),
            mkMsg('m5', '2026-01-01T00:05:00.000Z'),
          ],
          hasMore: true,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [
            mkMsg('m1', '2026-01-01T00:01:00.000Z'),
            mkMsg('m2', '2026-01-01T00:02:00.000Z'),
            mkMsg('m3', '2026-01-01T00:03:00.000Z'),
          ],
          hasMore: false,
        }),
      });

    const mod = await loadPaginationModule();
    const pg = mod.createHistoryPaginationState();
    let list = [];

    const first = await mod.fetchFirstHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });

    expect(first.status).toBe('ok');
    expect(authFetch).toHaveBeenCalledWith(
      '/api/chat/history/bob?limit=50',
      expect.objectContaining({ signal: expect.any(Object) })
    );
    list = first.items;
    expect(list.map((m) => m.id)).toEqual(['m3', 'm4', 'm5']);
    expect(pg.oldestTs).toBe('2026-01-01T00:03:00.000Z');
    expect(pg.hasMore).toBe(true);
    expect(pg.sentinelMode).toBe('idle');

    const older = await mod.fetchOlderHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });

    expect(older.status).toBe('ok');
    expect(authFetch).toHaveBeenLastCalledWith(
      `/api/chat/history/bob?before=${encodeURIComponent('2026-01-01T00:03:00.000Z')}&limit=50`,
      expect.objectContaining({ signal: expect.any(Object) })
    );
    list = [...older.items, ...list];
    expect(list.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
    expect(pg.hasMore).toBe(false);
    expect(pg.sentinelMode).toBe('start');
  });

  test('chốt chặn kẹt cursor: server trả toàn _id đã thấy dù hasMore=true → dừng tải, không lặp vô hạn', async () => {
    const authFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [mkMsg('m1', '2026-01-01T00:01:00.000Z')],
          hasMore: true,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [mkMsg('m1', '2026-01-01T00:01:00.000Z')],
          hasMore: true,
        }),
      });

    const mod = await loadPaginationModule();
    const pg = mod.createHistoryPaginationState();

    await mod.fetchFirstHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });

    const older = await mod.fetchOlderHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });

    expect(older.status).toBe('empty');
    expect(pg.hasMore).toBe(false);
    expect(pg.loading).toBe(false);
    expect(pg.sentinelMode).toBe('stuck');
  });

  test('đổi cuộc trò chuyện khi đang fetch → huỷ request cũ và bỏ qua kết quả in-flight (chống race)', async () => {
    let resolveBob;
    let capturedSignal;
    let activePartner = 'bob';

    const authFetch = jest.fn().mockImplementation((_url, opts) => {
      capturedSignal = opts.signal;
      return new Promise((r) => {
        resolveBob = r;
      });
    });

    const mod = await loadPaginationModule();
    const pg = mod.createHistoryPaginationState();

    const bobPromise = mod.fetchFirstHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => activePartner === 'bob',
    });

    // User đổi sang charlie trước khi bob trả về
    activePartner = 'charlie';
    mod.resetPagination(pg, 'charlie');
    expect(capturedSignal.aborted).toBe(true);

    resolveBob({
      ok: true,
      json: async () => ({
        messages: [mkMsg('bob_old', '2026-01-01T00:00:00.000Z')],
        hasMore: false,
      }),
    });

    const res = await bobPromise;
    expect(res.status).toBe('aborted');
    expect(pg.partnerId).toBe('charlie');
  });

  test('lỗi mạng khi tải trang cũ → chuyển sentinelMode=error và giữ hasMore=true để thử lại được', async () => {
    const authFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [mkMsg('m2', '2026-01-01T00:02:00.000Z')],
          hasMore: true,
        }),
      })
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [mkMsg('m1', '2026-01-01T00:01:00.000Z')],
          hasMore: false,
        }),
      });

    const mod = await loadPaginationModule();
    const pg = mod.createHistoryPaginationState();

    const p1 = await mod.fetchFirstHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });
    let list = p1.items;

    const firstTry = await mod.fetchOlderHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });
    expect(firstTry.status).toBe('error');
    expect(pg.hasMore).toBe(true);
    expect(pg.loading).toBe(false);
    expect(pg.sentinelMode).toBe('error');

    const retry = await mod.fetchOlderHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });
    expect(retry.status).toBe('ok');
    list = [...retry.items, ...list];
    expect(list.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  test('ranh giới trùng mili-giây ($lte): không mất tin cùng ms và không hiển thị trùng', async () => {
    const authFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [
            mkMsg('m3_a', '2026-01-01T00:03:00.123Z'),
            mkMsg('m4', '2026-01-01T00:04:00.000Z'),
          ],
          hasMore: true,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [
            mkMsg('m1', '2026-01-01T00:01:00.000Z'),
            mkMsg('m2', '2026-01-01T00:02:00.000Z'),
            mkMsg('m3_b', '2026-01-01T00:03:00.123Z'),
            mkMsg('m3_a', '2026-01-01T00:03:00.123Z'),
          ],
          hasMore: false,
        }),
      });

    const mod = await loadPaginationModule();
    const pg = mod.createHistoryPaginationState();

    const p1 = await mod.fetchFirstHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });
    const p2 = await mod.fetchOlderHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });

    const combined = [...p2.items, ...p1.items];
    expect(combined.map((m) => m.id)).toEqual(['m1', 'm2', 'm3_b', 'm3_a', 'm4']);
  });

  test('chống gọi chồng: gọi fetchOlderHistoryPage khi đang loading → bỏ qua, chỉ gửi 1 request', async () => {
    let resolvePage2;
    const authFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [mkMsg('m2', '2026-01-01T00:02:00.000Z')],
          hasMore: true,
        }),
      })
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolvePage2 = r;
          })
      );

    const mod = await loadPaginationModule();
    const pg = mod.createHistoryPaginationState();

    await mod.fetchFirstHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });

    const p1 = mod.fetchOlderHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });
    const p2 = mod.fetchOlderHistoryPage({
      pg,
      partnerId: 'bob',
      authFetch,
      decryptBatch,
      isStillActive: () => true,
    });

    expect((await p2).status).toBe('skipped');
    expect(authFetch).toHaveBeenCalledTimes(2);

    resolvePage2({
      ok: true,
      json: async () => ({
        messages: [mkMsg('m1', '2026-01-01T00:01:00.000Z')],
        hasMore: false,
      }),
    });
    expect((await p1).status).toBe('ok');
  });
});
