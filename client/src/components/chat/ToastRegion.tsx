// client/src/components/chat/ToastRegion.tsx
import { X } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';

export function ToastRegion() {
  const { toasts, dismissToast } = useChatStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-[420px]"
    >
      {toasts.map((toast) => {
        const isError = toast.tone === 'error';
        return (
          <div
            key={toast.id}
            className={`animate-menu-enter pointer-events-auto w-full rounded-lg px-3.5 py-2.5 text-xs font-medium shadow-[var(--shadow-float)] flex items-center justify-between gap-3 ${
              isError
                ? 'bg-negative-soft border border-negative-border text-negative'
                : 'bg-ink text-ink-inverse'
            }`}
          >
            <span className="leading-4">{toast.text}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast(toast.id);
                  }}
                  className="px-2 py-1 rounded-md bg-white/14 hover:bg-white/22 text-ink-inverse transition-colors duration-150 cursor-pointer"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismissToast(toast.id)}
                className={`w-5 h-5 rounded-md inline-flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                  isError
                    ? 'text-negative/70 hover:text-negative'
                    : 'text-ink-inverse/70 hover:text-ink-inverse'
                }`}
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
