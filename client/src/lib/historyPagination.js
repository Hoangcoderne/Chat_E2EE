// client/src/lib/historyPagination.js
// Cursor-based DM history pagination controller.
// Pure ESM module (no DOM coupling) shared by the React app and unit tests.

export const HISTORY_PAGE_SIZE = 50;

export function createHistoryPaginationState() {
  return {
    partnerId: null,
    oldestTs: null,
    hasMore: false,
    loading: false,
    epoch: 0,
    abortCtrl: null,
    seenIds: new Set(),
    sentinelMode: 'idle', // 'idle' | 'loading' | 'start' | 'stuck' | 'error'
  };
}

/**
 * Reset pagination state and abort any in-flight request when switching or closing chats.
 * Returns the new epoch so in-flight calls know to discard stale responses.
 */
export function resetPagination(pg, partnerId = null) {
  if (pg.abortCtrl) {
    pg.abortCtrl.abort();
    pg.abortCtrl = null;
  }
  pg.partnerId = partnerId;
  pg.oldestTs = null;
  pg.hasMore = false;
  pg.loading = false;
  pg.epoch += 1;
  pg.seenIds = new Set();
  pg.sentinelMode = 'idle';
  return pg.epoch;
}

export function registerSeenMessageId(pg, msgId) {
  if (msgId) {
    pg.seenIds.add(String(msgId));
  }
}

/**
 * Fetch the initial page (latest HISTORY_PAGE_SIZE messages) for a DM conversation.
 */
export async function fetchFirstHistoryPage({
  pg,
  partnerId,
  authFetch,
  decryptBatch,
  isStillActive,
  pageSize = HISTORY_PAGE_SIZE,
}) {
  const myEpoch = resetPagination(pg, partnerId);
  pg.loading = true;
  const abortCtrl = new AbortController();
  pg.abortCtrl = abortCtrl;

  try {
    const res = await authFetch(`/api/chat/history/${partnerId}?limit=${pageSize}`, {
      signal: abortCtrl.signal,
    });
    if (!res || myEpoch !== pg.epoch || !isStillActive()) {
      return { status: 'aborted' };
    }
    if (!res.ok) {
      pg.loading = false;
      pg.sentinelMode = 'error';
      return { status: 'error' };
    }

    const data = await res.json();
    if (myEpoch !== pg.epoch || !isStillActive()) {
      return { status: 'aborted' };
    }

    const rawMessages = Array.isArray(data) ? data : data.messages || [];
    const hasMore = Boolean(!Array.isArray(data) && data.hasMore);

    const freshRaw = [];
    for (const msg of rawMessages) {
      const id = msg._id != null ? String(msg._id) : null;
      if (id && pg.seenIds.has(id)) continue;
      if (id) pg.seenIds.add(id);
      freshRaw.push(msg);
    }

    const items = await decryptBatch(freshRaw);
    if (myEpoch !== pg.epoch || !isStillActive()) {
      return { status: 'aborted' };
    }

    pg.oldestTs = freshRaw.length > 0 ? freshRaw[0].timestamp : null;
    pg.hasMore = hasMore;
    pg.loading = false;
    pg.sentinelMode = hasMore ? 'idle' : 'start';

    return {
      status: 'ok',
      items,
      hasMore,
      sentinelMode: pg.sentinelMode,
    };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { status: 'aborted' };
    }
    if (myEpoch === pg.epoch) {
      pg.loading = false;
      pg.sentinelMode = 'error';
    }
    return { status: 'error', error: err };
  }
}

/**
 * Fetch an older page using `?before=<oldestTs>` with $lte dedup and cursor-stuck protection.
 */
export async function fetchOlderHistoryPage({
  pg,
  partnerId,
  authFetch,
  decryptBatch,
  isStillActive,
  onModeChange,
  pageSize = HISTORY_PAGE_SIZE,
}) {
  if (!partnerId || pg.partnerId !== partnerId) return { status: 'skipped' };
  if (!pg.hasMore || pg.loading || !pg.oldestTs) return { status: 'skipped' };

  const myEpoch = pg.epoch;
  pg.loading = true;
  pg.sentinelMode = 'loading';
  onModeChange?.('loading');

  const abortCtrl = new AbortController();
  pg.abortCtrl = abortCtrl;

  try {
    const beforeIso = encodeURIComponent(new Date(pg.oldestTs).toISOString());
    const res = await authFetch(
      `/api/chat/history/${partnerId}?before=${beforeIso}&limit=${pageSize}`,
      { signal: abortCtrl.signal }
    );
    if (myEpoch !== pg.epoch || !isStillActive()) {
      return { status: 'aborted' };
    }
    if (!res || !res.ok) {
      pg.loading = false;
      pg.sentinelMode = 'error';
      onModeChange?.('error');
      return { status: 'error' };
    }

    const data = await res.json();
    if (myEpoch !== pg.epoch || !isStillActive()) {
      return { status: 'aborted' };
    }

    const rawMessages = data.messages || [];
    const serverHasMore = Boolean(data.hasMore);

    // Filter out duplicates caused by $lte boundary query
    const freshRaw = rawMessages.filter((m) => {
      const id = m._id != null ? String(m._id) : null;
      return !id || !pg.seenIds.has(id);
    });

    // Cursor-stuck guard: prevent infinite loop if >= limit messages share the exact same ms
    if (freshRaw.length === 0) {
      pg.hasMore = false;
      pg.loading = false;
      pg.sentinelMode = serverHasMore ? 'stuck' : 'start';
      onModeChange?.(pg.sentinelMode);
      return { status: 'empty', sentinelMode: pg.sentinelMode };
    }

    const items = await decryptBatch(freshRaw);
    if (myEpoch !== pg.epoch || !isStillActive()) {
      return { status: 'aborted' };
    }

    for (const msg of freshRaw) {
      const id = msg._id != null ? String(msg._id) : null;
      if (id) pg.seenIds.add(id);
    }

    pg.oldestTs = freshRaw[0].timestamp;
    pg.hasMore = serverHasMore;
    pg.loading = false;
    pg.sentinelMode = serverHasMore ? 'idle' : 'start';
    onModeChange?.(pg.sentinelMode);

    return {
      status: 'ok',
      items,
      hasMore: serverHasMore,
      sentinelMode: pg.sentinelMode,
    };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { status: 'aborted' };
    }
    if (myEpoch === pg.epoch) {
      pg.loading = false;
      pg.sentinelMode = 'error';
      onModeChange?.('error');
    }
    return { status: 'error', error: err };
  }
}
