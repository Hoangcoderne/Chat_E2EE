import type { SentinelMode } from '../types/chat';

export const HISTORY_PAGE_SIZE: number;

export interface HistoryPaginationState {
  partnerId: string | null;
  oldestTs: string | null;
  hasMore: boolean;
  loading: boolean;
  epoch: number;
  abortCtrl: AbortController | null;
  seenIds: Set<string>;
  sentinelMode: SentinelMode;
}

export function createHistoryPaginationState(): HistoryPaginationState;

export function resetPagination(pg: HistoryPaginationState, partnerId?: string | null): number;

export function registerSeenMessageId(pg: HistoryPaginationState, msgId: string | null): void;

export function fetchFirstHistoryPage<TRaw extends { _id?: string; timestamp: string }, TOut>(args: {
  pg: HistoryPaginationState;
  partnerId: string;
  authFetch: (url: string, options?: RequestInit) => Promise<Response | null>;
  decryptBatch: (rows: TRaw[]) => Promise<TOut[]>;
  isStillActive: () => boolean;
  pageSize?: number;
}): Promise<
  | { status: 'aborted' }
  | { status: 'error'; error?: unknown }
  | { status: 'ok'; items: TOut[]; hasMore: boolean; sentinelMode: SentinelMode }
>;

export function fetchOlderHistoryPage<TRaw extends { _id?: string; timestamp: string }, TOut>(args: {
  pg: HistoryPaginationState;
  partnerId: string;
  authFetch: (url: string, options?: RequestInit) => Promise<Response | null>;
  decryptBatch: (rows: TRaw[]) => Promise<TOut[]>;
  isStillActive: () => boolean;
  onModeChange?: (mode: SentinelMode) => void;
  pageSize?: number;
}): Promise<
  | { status: 'skipped' }
  | { status: 'aborted' }
  | { status: 'error'; error?: unknown }
  | { status: 'empty'; sentinelMode: SentinelMode }
  | { status: 'ok'; items: TOut[]; hasMore: boolean; sentinelMode: SentinelMode }
>;
