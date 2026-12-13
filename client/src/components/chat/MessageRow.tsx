// client/src/components/chat/MessageRow.tsx
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Eye,
  Forward,
  MoreHorizontal,
  Reply,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import type { DecryptedMessage } from '../../types/chat';
import { formatTime } from '../../lib/auth';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '😡'];

interface MessageRowProps {
  message: DecryptedMessage;
  myUserId: string;
  isHighlighted: boolean;
  onReply: (msg: DecryptedMessage) => void;
  onForward: (text: string) => void;
  onDelete: (msg: DecryptedMessage) => void;
  onReact: (msg: DecryptedMessage, emoji: string) => void;
  onJumpToReply: (targetMessageId: string) => void;
}

export function MessageRow({
  message,
  myUserId,
  isHighlighted,
  onReply,
  onForward,
  onDelete,
  onReact,
  onJumpToReply,
}: MessageRowProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [seenExpanded, setSeenExpanded] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen && !menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [pickerOpen, menuOpen]);

  if (message.type === 'system') {
    return (
      <div className="py-1 text-center text-xs text-ink-muted select-none">
        {message.text}
      </div>
    );
  }

  if (message.type === 'group-event') {
    return (
      <div className="flex items-center gap-3 py-1.5 text-xs text-ink-muted select-none">
        <span className="h-px flex-1 bg-hairline" />
        <span>{message.text}</span>
        <span className="h-px flex-1 bg-hairline" />
      </div>
    );
  }

  const isSent = message.type === 'sent';
  const isInvalidSig = message.signatureValid === false;

  // Group reactions by emoji
  const reactionGroups = new Map<string, string[]>();
  for (const r of message.reactions) {
    const arr = reactionGroups.get(r.emoji) || [];
    arr.push(String(r.userId));
    reactionGroups.set(r.emoji, arr);
  }

  const viewers = message.readByUsers || [];
  const maxShownViewers = 3;
  const shownViewers = seenExpanded ? viewers : viewers.slice(0, maxShownViewers);
  const overflowViewers = viewers.length - maxShownViewers;

  return (
    <div
      ref={rowRef}
      data-msg-id={message.id || undefined}
      className={`group flex flex-col w-full rounded-xl px-1 -mx-1 transition-colors duration-200 ${
        isSent ? 'items-end' : 'items-start'
      } ${isHighlighted ? 'animate-msg-highlight' : ''}`}
    >
      {/* Group sender name */}
      {!isSent && message.groupId && message.senderName && (
        <div className="text-xs font-medium text-ink-secondary mb-1 pl-1">
          {message.senderName}
        </div>
      )}

      {/* Bubble + hover controls */}
      <div
        className={`relative flex items-end gap-1.5 w-full min-w-0 ${
          isSent ? 'justify-end' : 'justify-start'
        }`}
      >
        {/* Sent hover actions on the left of sent bubble */}
        {isSent && !isInvalidSig && (
          <div
            className={`relative flex items-center gap-0.5 shrink-0 pb-0.5 transition-opacity duration-150 ${
              pickerOpen || menuOpen
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            <div className="relative">
              <button
                type="button"
                aria-label="Tuỳ chọn tin nhắn"
                onClick={(e) => {
                  e.stopPropagation();
                  setPickerOpen(false);
                  setMenuOpen((o) => !o);
                }}
                className="w-7 h-7 rounded-md bg-surface border border-hairline text-ink-muted hover:text-ink hover:bg-raised inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" strokeWidth={1.5} />
              </button>

              {menuOpen && (
                <div className="animate-menu-enter absolute bottom-9 right-0 w-40 rounded-lg bg-surface border border-hairline shadow-[var(--shadow-float)] py-1 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onReply(message);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-ink hover:bg-canvas inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                    <span>Trả lời</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onForward(message.text);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-ink hover:bg-canvas inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                  >
                    <Forward className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                    <span>Chuyển tiếp</span>
                  </button>
                  {message.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(message);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-negative hover:bg-negative-soft inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                      <span>Gỡ tin nhắn</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {message.id && (
              <div className="relative">
                <button
                  type="button"
                  aria-label="Bày tỏ cảm xúc"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    setPickerOpen((o) => !o);
                  }}
                  className="w-7 h-7 rounded-md bg-surface border border-hairline text-ink-muted hover:text-ink hover:bg-raised inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
                >
                  <SmilePlus className="w-4 h-4" strokeWidth={1.5} />
                </button>

                {pickerOpen && (
                  <div className="animate-menu-enter absolute bottom-9 right-0 flex items-center gap-0.5 rounded-lg bg-surface border border-hairline shadow-[var(--shadow-float)] p-1 z-30">
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          setPickerOpen(false);
                          onReact(message, emoji);
                        }}
                        className="w-8 h-8 rounded-md text-base hover:bg-raised active:scale-95 transition-[background-color,transform] duration-150 inline-flex items-center justify-center cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Message Bubble */}
        {isInvalidSig ? (
          <div className="max-w-[82%] md:max-w-[64%] min-w-0 rounded-xl rounded-bl-[4px] bg-negative-soft border border-negative-border px-3.5 py-2.5 text-negative">
            <div className="flex items-center gap-1.5 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span>Chữ ký không hợp lệ</span>
            </div>
            <p className="mt-1 text-xs leading-4 text-negative/85 m-0">
              Tin nhắn có dấu hiệu bị chỉnh sửa hoặc không khớp khoá ký. Nội dung đã được ẩn.
            </p>
          </div>
        ) : (
          <div
            className={`max-w-[82%] md:max-w-[64%] min-w-0 px-3.5 py-2.5 text-sm leading-[1.45] break-words [overflow-wrap:anywhere] ${
              isSent
                ? 'bg-ink text-ink-inverse rounded-xl rounded-br-[4px]'
                : 'bg-surface text-ink border border-hairline rounded-xl rounded-bl-[4px]'
            }`}
          >
            {/* Reply quote */}
            {message.replyTo?.plaintext && (
              <button
                type="button"
                onClick={() => {
                  if (message.replyTo?.messageId) {
                    onJumpToReply(message.replyTo.messageId);
                  }
                }}
                className={`block w-full min-w-0 max-w-full overflow-hidden text-left rounded-lg px-2.5 py-1.5 mb-2 border-l-2 transition-opacity duration-150 hover:opacity-85 cursor-pointer ${
                  isSent
                    ? 'bg-white/10 border-l-plate-brass'
                    : 'bg-canvas border-l-brass'
                }`}
              >
                <div
                  className={`text-xs font-medium truncate ${
                    isSent ? 'text-plate-brass' : 'text-brass'
                  }`}
                >
                  {message.replyTo.senderName}
                </div>
                <div
                  className={`text-xs truncate mt-0.5 ${
                    isSent ? 'text-ink-inverse/75' : 'text-ink-secondary'
                  }`}
                >
                  {message.replyTo.plaintext.length > 80
                    ? `${message.replyTo.plaintext.slice(0, 80)}…`
                    : message.replyTo.plaintext}
                </div>
              </button>
            )}

            <span className="whitespace-pre-wrap">{message.text}</span>
          </div>
        )}

        {/* Received hover actions on the right of received bubble */}
        {!isSent && !isInvalidSig && (
          <div
            className={`relative flex items-center gap-0.5 shrink-0 pb-0.5 transition-opacity duration-150 ${
              pickerOpen || menuOpen
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            {message.id && (
              <div className="relative">
                <button
                  type="button"
                  aria-label="Bày tỏ cảm xúc"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    setPickerOpen((o) => !o);
                  }}
                  className="w-7 h-7 rounded-md bg-surface border border-hairline text-ink-muted hover:text-ink hover:bg-raised inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
                >
                  <SmilePlus className="w-4 h-4" strokeWidth={1.5} />
                </button>

                {pickerOpen && (
                  <div className="animate-menu-enter absolute bottom-9 left-0 flex items-center gap-0.5 rounded-lg bg-surface border border-hairline shadow-[var(--shadow-float)] p-1 z-30">
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          setPickerOpen(false);
                          onReact(message, emoji);
                        }}
                        className="w-8 h-8 rounded-md text-base hover:bg-raised active:scale-95 transition-[background-color,transform] duration-150 inline-flex items-center justify-center cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="relative">
              <button
                type="button"
                aria-label="Tuỳ chọn tin nhắn"
                onClick={(e) => {
                  e.stopPropagation();
                  setPickerOpen(false);
                  setMenuOpen((o) => !o);
                }}
                className="w-7 h-7 rounded-md bg-surface border border-hairline text-ink-muted hover:text-ink hover:bg-raised inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" strokeWidth={1.5} />
              </button>

              {menuOpen && (
                <div className="animate-menu-enter absolute bottom-9 left-0 w-40 rounded-lg bg-surface border border-hairline shadow-[var(--shadow-float)] py-1 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onReply(message);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-ink hover:bg-canvas inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                    <span>Trả lời</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onForward(message.text);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-ink hover:bg-canvas inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                  >
                    <Forward className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                    <span>Chuyển tiếp</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Reactions bar */}
      {reactionGroups.size > 0 && (
        <div
          className={`flex flex-wrap gap-1 mt-1 ${
            isSent ? 'justify-end' : 'justify-start'
          }`}
        >
          {[...reactionGroups.entries()].map(([emoji, users]) => {
            const mine = users.includes(myUserId);
            return (
              <button
                key={emoji}
                type="button"
                title={`${users.length} người`}
                onClick={() => {
                  if (message.id) onReact(message, emoji);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs border transition-colors duration-150 cursor-pointer ${
                  mine
                    ? 'bg-brass-soft border-brass-border text-brass'
                    : 'bg-surface border-hairline text-ink-secondary hover:bg-raised'
                }`}
              >
                <span>{emoji}</span>
                {users.length > 1 && (
                  <span className="font-mono text-[11px] tabular-nums">{users.length}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Meta: time + read status / group seen list */}
      <div
        className={`flex items-center gap-1.5 mt-1 px-0.5 ${
          isSent ? 'justify-end' : 'justify-start'
        }`}
      >
        <span className="font-mono text-[11px] leading-4 text-ink-muted tabular-nums">
          {formatTime(message.timestamp)}
        </span>

        {isSent && !message.groupId && (
          <span
            aria-label={message.isRead ? 'Đã đọc' : 'Đã gửi'}
            className={message.isRead ? 'text-brass' : 'text-ink-muted'}
          >
            {message.isRead ? (
              <CheckCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
            ) : (
              <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
          </span>
        )}

        {isSent && message.groupId && viewers.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (viewers.length > maxShownViewers) setSeenExpanded((v) => !v);
            }}
            title={`Đã xem: ${viewers.join(', ')}`}
            className={`inline-flex items-center gap-1 ml-0.5 ${
              viewers.length > maxShownViewers ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <Eye className="w-3 h-3 text-ink-muted" strokeWidth={1.5} />
            {shownViewers.map((name) => (
              <span
                key={name}
                className="w-4 h-4 rounded-sm bg-raised border border-hairline text-[10px] font-medium text-ink-secondary inline-flex items-center justify-center"
              >
                {(name[0] || '?').toUpperCase()}
              </span>
            ))}
            {!seenExpanded && overflowViewers > 0 && (
              <span className="px-1 h-4 rounded-sm bg-raised text-[10px] font-mono text-ink-muted tabular-nums inline-flex items-center">
                +{overflowViewers}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
