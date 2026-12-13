// client/src/components/chat/ChatHeader.tsx
import { ArrowLeft, Settings } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { Avatar } from '../Avatar';
import { SealGlyph } from '../SealGlyph';

export function ChatHeader() {
  const {
    activeDM,
    activeGroupId,
    activeGroupKeyReady,
    contacts,
    groups,
    goBackToSidebar,
    setManageGroupId,
  } = useChatStore();

  const activeGroup = activeGroupId ? groups.find((g) => g._id === activeGroupId) : null;

  if (!activeDM && !activeGroup) return null;

  const dmContact = activeDM ? contacts.find((c) => c._id === activeDM.partnerId) : null;
  const title = activeGroup ? activeGroup.name : activeDM?.partnerUsername || '';
  const isSealed = activeGroup
    ? activeGroupKeyReady
    : Boolean(activeDM?.sharedSecret && !activeDM.isBlocked);

  const subText = activeGroup
    ? `${activeGroup.members?.length ?? 0} thành viên`
    : activeDM?.isBlocked
    ? 'Đã chặn'
    : dmContact?.online
    ? 'Trực tuyến'
    : 'Ngoại tuyến';

  return (
    <header className="h-[60px] px-4 md:px-6 bg-surface border-b border-hairline flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          aria-label="Quay lại danh sách"
          onClick={() => {
            goBackToSidebar();
            if (window.innerWidth <= 768 && history.state?.chatOpen) {
              history.back();
            }
          }}
          className="md:hidden w-8 h-8 -ml-1 rounded-lg inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-raised transition-colors duration-150 cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-[18px] h-[18px]" strokeWidth={1.5} />
        </button>

        <Avatar
          name={title}
          variant={activeGroup ? 'group' : 'user'}
          size="md"
        />

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="text-[15px] leading-5 font-medium text-ink truncate m-0">
              {title}
            </h2>
            {isSealed && (
              <span
                title="Kênh mã hoá đầu cuối đã thiết lập"
                className="text-brass inline-flex items-center shrink-0"
              >
                <SealGlyph className="w-3.5 h-3.5" />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-ink-muted leading-4 mt-0.5 tabular-nums">
            {!activeGroup && !activeDM?.isBlocked && (
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  dmContact?.online ? 'bg-positive' : 'bg-ink-muted/40'
                }`}
              />
            )}
            <span>{subText}</span>
          </div>
        </div>
      </div>

      {activeGroup && (
        <button
          type="button"
          title="Quản lý nhóm"
          aria-label="Quản lý nhóm"
          onClick={() => setManageGroupId(activeGroup._id)}
          className="h-8 px-2.5 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-canvas active:scale-[0.98] inline-flex items-center gap-1.5 transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer shrink-0"
        >
          <Settings className="w-4 h-4" strokeWidth={1.5} />
          <span className="hidden sm:inline">Thành viên</span>
        </button>
      )}
    </header>
  );
}
