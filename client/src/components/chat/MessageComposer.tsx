// client/src/components/chat/MessageComposer.tsx
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SendHorizontal, X } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';

export function MessageComposer() {
  const {
    activeDM,
    activeGroupId,
    activeGroupKeyReady,
    currentReply,
    setCurrentReply,
    sendTextMessage,
    handleTypingInput,
    unblockContact,
  } = useChatStore();

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (currentReply) {
      inputRef.current?.focus();
    }
  }, [currentReply]);

  if (!activeDM && !activeGroupId) return null;

  // Blocked DM state — calm matching surface instead of jarring dark slab
  if (activeDM?.isBlocked) {
    return (
      <div className="bg-sidebar border-t border-hairline px-6 py-5 text-center shrink-0">
        <p className="text-sm font-medium text-ink m-0">
          {activeDM.isBlocker
            ? `Bạn đã chặn tin nhắn từ ${activeDM.partnerUsername}`
            : 'Bạn không thể gửi tin nhắn trong cuộc trò chuyện này'}
        </p>
        <p className="mt-1 text-xs text-ink-secondary m-0">
          Hai bạn không thể trao đổi tin nhắn cho đến khi trạng thái chặn được gỡ bỏ.
        </p>
        {activeDM.isBlocker && (
          <button
            type="button"
            onClick={() => unblockContact(activeDM.partnerId)}
            className="mt-3 h-9 px-4 rounded-lg bg-surface border border-hairline-strong text-xs font-medium text-ink hover:bg-raised active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
          >
            Bỏ chặn
          </button>
        )}
      </div>
    );
  }

  const canSend = activeGroupId
    ? activeGroupKeyReady
    : Boolean(activeDM?.sharedSecret);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSend || !text.trim() || sending) return;
    setSending(true);
    const ok = await sendTextMessage(text);
    if (ok) setText('');
    setSending(false);
    inputRef.current?.focus();
  }

  return (
    <div className="bg-surface border-t border-hairline px-4 md:px-6 py-3 shrink-0">
      {/* Reply bar */}
      {currentReply && (
        <div className="animate-menu-enter mb-2.5 rounded-lg bg-canvas border border-hairline border-l-2 border-l-brass pl-3 pr-2 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-brass truncate">
              Trả lời {currentReply.senderName}
            </div>
            <div className="text-xs text-ink-secondary truncate mt-0.5">
              {currentReply.plaintext.length > 90
                ? `${currentReply.plaintext.slice(0, 90)}…`
                : currentReply.plaintext}
            </div>
          </div>
          <button
            type="button"
            aria-label="Huỷ trả lời"
            onClick={() => setCurrentReply(null)}
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-raised transition-colors duration-150 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          disabled={!canSend}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            handleTypingInput();
          }}
          placeholder={
            !canSend
              ? 'Đang thiết lập khoá mã hoá'
              : activeGroupId
              ? 'Nhắn vào nhóm'
              : 'Nhập tin nhắn'
          }
          className="flex-1 h-10 rounded-lg border border-hairline-strong bg-canvas/50 focus:bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted disabled:opacity-60 transition-[border-color,background-color,box-shadow] duration-150 focus:outline-none focus:border-ink/40 focus:ring-2 focus:ring-brass/20"
        />

        <button
          type="submit"
          disabled={!canSend || !text.trim() || sending}
          className="h-10 px-4 rounded-lg bg-ink text-ink-inverse text-sm font-medium inline-flex items-center gap-1.5 hover:bg-ink/90 active:scale-[0.98] disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer shrink-0"
        >
          <span className="hidden sm:inline">Gửi</span>
          <SendHorizontal className="w-4 h-4" strokeWidth={1.5} />
        </button>
      </form>
    </div>
  );
}
