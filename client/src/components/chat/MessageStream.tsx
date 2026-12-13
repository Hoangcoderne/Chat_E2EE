// client/src/components/chat/MessageStream.tsx
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, Loader2 } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { MessageRow } from './MessageRow';
import { SealGlyph } from '../SealGlyph';
import { SealedEnvelopeIllustration } from '../SealedEnvelopeIllustration';
import type { DecryptedMessage } from '../../types/chat';

export function MessageStream() {
  const {
    myIdentity,
    activeDM,
    activeGroupId,
    activeGroupKeyReady,
    loadingMessages,
    messages,
    sentinelMode,
    hasMoreHistory,
    typingLabel,
    streamUpdateType,
    streamVersion,
    highlightMessageId,
    loadOlderDMMessages,
    setCurrentReply,
    setForwardSourceText,
    deleteMessage,
    toggleReaction,
    openConfirm,
    pushToast,
    setHighlightMessageId,
  } = useChatStore();

  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const prependMetricsRef = useRef<{ prevScrollHeight: number; prevScrollTop: number } | null>(
    null
  );
  const [showNewPill, setShowNewPill] = useState(false);

  const hasActiveChat = Boolean(activeDM || activeGroupId);
  const isSealed = activeGroupId
    ? activeGroupKeyReady
    : Boolean(activeDM?.sharedSecret && !activeDM.isBlocked);

  const triggerLoadOlder = useCallback(async () => {
    const el = scrollRef.current;
    if (el) {
      prependMetricsRef.current = {
        prevScrollHeight: el.scrollHeight,
        prevScrollTop: el.scrollTop,
      };
    }
    return loadOlderDMMessages();
  }, [loadOlderDMMessages]);

  // Observe top sentinel for DM cursor-based infinite scroll
  useEffect(() => {
    const root = scrollRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !activeDM || !hasMoreHistory || activeGroupId) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          triggerLoadOlder();
        }
      },
      {
        root,
        rootMargin: '240px 0px 0px 0px',
        threshold: 0,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeDM, activeGroupId, hasMoreHistory, triggerLoadOlder, messages.length]);

  // Synchronously maintain scroll position on prepend or auto-scroll on append/reset
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    if (streamUpdateType === 'prepend' && prependMetricsRef.current) {
      const { prevScrollHeight, prevScrollTop } = prependMetricsRef.current;
      el.scrollTop = prevScrollTop + (el.scrollHeight - prevScrollHeight);
      prependMetricsRef.current = null;
      return;
    }

    if (streamUpdateType === 'reset' || streamUpdateType === 'self-append') {
      el.scrollTop = el.scrollHeight;
      nearBottomRef.current = true;
      setShowNewPill(false);
      return;
    }

    if (streamUpdateType === 'append') {
      if (nearBottomRef.current) {
        el.scrollTop = el.scrollHeight;
        setShowNewPill(false);
      } else {
        setShowNewPill(true);
      }
    }
  }, [streamVersion, streamUpdateType]);

  // Scroll when typing indicator appears if already near bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (typingLabel && el && nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [typingLabel]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 100;
    nearBottomRef.current = nearBottom;
    if (nearBottom) setShowNewPill(false);
  }

  function scrollToBottomSmooth() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setShowNewPill(false);
  }

  function handleReply(msg: DecryptedMessage) {
    if (!myIdentity) return;
    const senderName =
      msg.senderName ||
      (msg.type === 'sent' ? myIdentity.username : activeDM?.partnerUsername || '');
    setCurrentReply({
      messageId: msg.id,
      senderName,
      plaintext: msg.text,
    });
  }

  function handleDelete(msg: DecryptedMessage) {
    if (!msg.id) return;
    const targetId = msg.id;
    openConfirm({
      title: 'Gỡ tin nhắn này',
      description: 'Tin nhắn sẽ bị xoá khỏi cuộc trò chuyện và không thể hoàn tác.',
      confirmLabel: 'Gỡ tin nhắn',
      tone: 'danger',
      onConfirm: () => deleteMessage(targetId, msg.groupId),
    });
  }

  function handleReact(msg: DecryptedMessage, emoji: string) {
    if (!msg.id) return;
    toggleReaction(msg.id, emoji, msg.groupId);
  }

  async function handleJumpToReply(targetMessageId: string) {
    const findAndHighlight = () => {
      const el = scrollRef.current?.querySelector(`[data-msg-id="${targetMessageId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightMessageId(targetMessageId);
        window.setTimeout(() => setHighlightMessageId(null), 1500);
        return true;
      }
      return false;
    };

    if (findAndHighlight()) return;

    if (!activeGroupId && useChatStore.getState().hasMoreHistory) {
      for (let i = 0; i < 5 && useChatStore.getState().hasMoreHistory; i++) {
        const loaded = await triggerLoadOlder();
        if (!loaded) break;
        await new Promise((r) => window.requestAnimationFrame(() => r(null)));
        if (findAndHighlight()) return;
      }
    }

    pushToast({
      text:
        !activeGroupId && useChatStore.getState().hasMoreHistory
          ? 'Tin gốc ở xa hơn, hãy cuộn lên để xem'
          : 'Không tìm thấy tin nhắn gốc trong lịch sử đã tải',
    });
  }

  if (!hasActiveChat) {
    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center bg-canvas px-6 text-center animate-panel-enter">
        <SealedEnvelopeIllustration />
        <h2 className="mt-5 text-base font-medium text-ink m-0">
          Chọn một cuộc trò chuyện để bắt đầu
        </h2>
        <p className="mt-1.5 max-w-[320px] text-sm leading-5 text-ink-secondary m-0">
          Tin nhắn được mã hoá ngay trên thiết bị trước khi rời đi. Máy chủ chỉ chuyển tiếp bản mã.
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex-1 min-h-0 flex flex-col bg-canvas">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto quiet-scroll messages-scroll px-4 md:px-6 py-5 flex flex-col gap-3"
      >
        {/* Top sentinel for DM pagination */}
        {activeDM && !activeDM.isBlocked && (
          <div ref={sentinelRef} className="w-full shrink-0 min-h-[1px]">
            {sentinelMode === 'loading' && (
              <div className="flex items-center justify-center gap-2 py-2 text-xs text-ink-muted">
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                <span>Đang tải tin cũ</span>
              </div>
            )}

            {sentinelMode === 'error' && (
              <div className="flex items-center justify-center gap-2 py-2 text-xs text-negative">
                <span>Không tải được tin cũ</span>
                <button
                  type="button"
                  onClick={() => triggerLoadOlder()}
                  className="font-medium text-ink underline underline-offset-2 hover:text-brass transition-colors cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            )}

            {sentinelMode === 'stuck' && (
              <div className="flex items-center gap-3 py-2 text-xs text-ink-muted">
                <span className="h-px flex-1 bg-hairline" />
                <span>Không thể tải thêm tin nhắn cùng thời điểm</span>
                <span className="h-px flex-1 bg-hairline" />
              </div>
            )}
          </div>
        )}

        {/* Signature E2EE divider — appears at top of loaded stream */}
        {isSealed && !loadingMessages && (!activeDM || !hasMoreHistory) && (
          <div className="flex items-center gap-3 py-2 text-xs text-ink-muted select-none">
            <span className="h-px flex-1 bg-hairline" />
            <span className="inline-flex items-center gap-1.5 text-ink-secondary">
              <SealGlyph className="w-3.5 h-3.5 text-brass shrink-0" />
              <span>Đã thiết lập kênh mã hoá</span>
            </span>
            <span className="h-px flex-1 bg-hairline" />
          </div>
        )}

        {loadingMessages && messages.length === 0 ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-xs text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
            <span>Đang giải mã lịch sử</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-sm text-ink-muted">
            Chưa có tin nhắn nào
          </div>
        ) : (
          messages.map((msg) => (
            <MessageRow
              key={msg.clientKey}
              message={msg}
              myUserId={myIdentity?.userId || ''}
              isHighlighted={Boolean(highlightMessageId && msg.id === highlightMessageId)}
              onReply={handleReply}
              onForward={(text) => setForwardSourceText(text)}
              onDelete={handleDelete}
              onReact={handleReact}
              onJumpToReply={handleJumpToReply}
            />
          ))
        )}

        {/* Typing indicator (regular weight, no italic) */}
        {typingLabel && (
          <div className="self-start flex items-center gap-2 px-1 py-1 text-xs text-ink-muted">
            <span>{typingLabel}</span>
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-muted typing-dot" />
              <span className="w-1.5 h-1.5 rounded-full bg-ink-muted typing-dot typing-dot-2" />
              <span className="w-1.5 h-1.5 rounded-full bg-ink-muted typing-dot typing-dot-3" />
            </span>
          </div>
        )}
      </div>

      {/* Floating scroll-to-newest button */}
      {showNewPill && (
        <button
          type="button"
          onClick={scrollToBottomSmooth}
          className="animate-menu-enter absolute bottom-4 left-1/2 -translate-x-1/2 z-20 h-8 px-3 rounded-lg bg-ink text-ink-inverse text-xs font-medium inline-flex items-center gap-1.5 shadow-[var(--shadow-float)] hover:bg-ink/90 active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
        >
          <span>Tin nhắn mới</span>
          <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}
