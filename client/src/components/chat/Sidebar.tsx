// client/src/components/chat/Sidebar.tsx
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Ban,
  Bell,
  Check,
  LogOut,
  MoreVertical,
  Plus,
  Search,
  UserMinus,
  X,
} from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { Avatar } from '../Avatar';
import { BrandMark } from '../SealGlyph';

export function Sidebar() {
  const {
    myIdentity,
    socketConnected,
    activeTab,
    setActiveTab,
    contacts,
    groups,
    friendRequests,
    notifications,
    activeDM,
    activeGroupId,
    searchUsername,
    setSearchUsername,
    selectContact,
    selectGroup,
    sendFriendRequestOrOpen,
    acceptFriendRequest,
    clearNotificationItem,
    blockContact,
    unfriendContact,
    openConfirm,
    setCreateGroupOpen,
    logoutUser,
  } = useChatStore();

  const [notifOpen, setNotifOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const totalAlerts = friendRequests.length + notifications.length;
  const friendsUnread = contacts.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const groupsUnread = groups.reduce((sum, g) => sum + (g.unreadCount || 0), 0);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (openMenuId && listRef.current && !listRef.current.contains(target)) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenuId]);

  function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    if (!searchUsername.trim()) return;
    sendFriendRequestOrOpen(searchUsername);
  }

  return (
    <aside className="w-full md:w-[280px] shrink-0 h-full bg-sidebar border-r border-hairline flex flex-col">
      {/* Top bar — 60px tall to align horizontally with chat header */}
      <div className="h-[60px] px-4 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark className="w-5 h-5 text-ink shrink-0" />
          <span className="text-sm font-medium text-ink truncate">
            {myIdentity?.username || 'SecureChat'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Notifications & Friend Requests */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              aria-label="Thông báo và lời mời kết bạn"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-raised active:scale-[0.98] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
            >
              <Bell className="w-[18px] h-[18px]" strokeWidth={1.5} />
              {totalAlerts > 0 && (
                <span className="absolute top-0 right-0 min-w-[16px] h-4 px-1 rounded-sm bg-brass text-ink-inverse font-mono text-[10px] font-medium leading-4 tabular-nums text-center">
                  {totalAlerts > 99 ? '99+' : totalAlerts}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="animate-menu-enter absolute right-0 md:left-0 md:right-auto top-10 w-[272px] rounded-xl bg-surface border border-hairline shadow-[var(--shadow-float)] z-40 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-hairline flex items-center justify-between">
                  <span className="text-xs font-medium text-ink">Thông báo</span>
                  {totalAlerts > 0 && (
                    <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                      {totalAlerts}
                    </span>
                  )}
                </div>

                <div className="max-h-[300px] overflow-y-auto quiet-scroll">
                  {totalAlerts === 0 ? (
                    <div className="px-3.5 py-6 text-center text-xs text-ink-muted">
                      Không có thông báo mới
                    </div>
                  ) : (
                    <ul className="divide-y divide-hairline list-none p-0 m-0">
                      {friendRequests.map((req) => (
                        <li
                          key={req.fromId}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="text-xs leading-4 text-ink min-w-0">
                            <span className="font-medium">{req.fromUser}</span>{' '}
                            <span className="text-ink-secondary">gửi lời mời kết bạn</span>
                          </div>
                          <button
                            type="button"
                            title="Chấp nhận"
                            onClick={() => acceptFriendRequest(req.fromId)}
                            className="shrink-0 h-7 px-2.5 rounded-md bg-ink text-ink-inverse text-xs font-medium inline-flex items-center gap-1 hover:bg-ink/90 active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Chấp nhận</span>
                          </button>
                        </li>
                      ))}

                      {notifications.map((notif, idx) => (
                        <li
                          key={notif._id || idx}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-canvas/60"
                        >
                          <span className="text-xs leading-4 text-ink-secondary min-w-0">
                            {notif.content}
                          </span>
                          <button
                            type="button"
                            aria-label="Xoá thông báo"
                            onClick={() => clearNotificationItem(notif._id)}
                            className="shrink-0 w-6 h-6 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-raised transition-colors duration-150 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Logout */}
          <button
            type="button"
            title="Đăng xuất"
            aria-label="Đăng xuất"
            onClick={() =>
              openConfirm({
                title: 'Đăng xuất khỏi thiết bị này',
                description:
                  'Khoá giải mã đang lưu trong trình duyệt sẽ bị xoá. Bạn sẽ cần nhập lại mật khẩu cho lần đăng nhập sau.',
                confirmLabel: 'Đăng xuất',
                tone: 'danger',
                onConfirm: () => logoutUser(),
              })
            }
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-raised active:scale-[0.98] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
          >
            <LogOut className="w-[18px] h-[18px]" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Add / search contact */}
      <form onSubmit={handleAddSubmit} className="px-4 pt-3 pb-2 flex items-center gap-2 shrink-0">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={searchUsername}
            onChange={(e) => setSearchUsername(e.target.value)}
            placeholder="Tìm tên đăng nhập"
            className="w-full h-9 rounded-lg border border-hairline-strong bg-surface pl-8 pr-2.5 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-ink/40 focus:ring-2 focus:ring-brass/20"
          />
        </div>
        <button
          type="submit"
          className="h-9 px-3 rounded-lg bg-surface border border-hairline-strong text-xs font-medium text-ink hover:bg-raised active:scale-[0.98] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer shrink-0"
        >
          Thêm
        </button>
      </form>

      {/* Segmented tabs */}
      <div className="px-4 pb-2 shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-raised/80">
          <button
            type="button"
            onClick={() => setActiveTab('friends')}
            className={`h-7 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-[background-color,color,box-shadow] duration-150 cursor-pointer ${
              activeTab === 'friends'
                ? 'bg-surface text-ink shadow-[var(--shadow-subtle)]'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <span>Bạn bè</span>
            {friendsUnread > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-brass">
                {friendsUnread > 99 ? '99+' : friendsUnread}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('groups')}
            className={`h-7 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-[background-color,color,box-shadow] duration-150 cursor-pointer ${
              activeTab === 'groups'
                ? 'bg-surface text-ink shadow-[var(--shadow-subtle)]'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <span>Nhóm</span>
            {groupsUnread > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-brass">
                {groupsUnread > 99 ? '99+' : groupsUnread}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Contact / Group list */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto quiet-scroll px-2 pb-3">
        {activeTab === 'friends' ? (
          contacts.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs leading-5 text-ink-muted">
              Chưa có liên hệ nào. Nhập tên đăng nhập phía trên để gửi lời mời kết bạn.
            </div>
          ) : (
            <ul className="space-y-0.5 list-none p-0 m-0">
              {contacts.map((contact) => {
                const isSelected = activeDM?.partnerId === contact._id && !activeGroupId;
                const isMenuOpen = openMenuId === contact._id;
                const subText =
                  contact.status === 'blocked'
                    ? 'Đã chặn'
                    : contact.previewText || (contact.online ? 'Trực tuyến' : 'Ngoại tuyến');

                return (
                  <li key={contact._id} className="relative group">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => selectContact(contact._id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectContact(contact._id);
                        }
                      }}
                      className={`h-14 px-2.5 rounded-lg flex items-center gap-3 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 ${
                        isSelected
                          ? 'bg-active border border-hairline'
                          : 'border border-transparent hover:bg-raised/70'
                      }`}
                    >
                      <Avatar
                        name={contact.username}
                        online={contact.online}
                        showPresence={contact.status !== 'blocked'}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-ink truncate leading-5">
                          {contact.username}
                        </div>
                        <div className="text-xs text-ink-muted truncate leading-4 mt-0.5">
                          {subText}
                        </div>
                      </div>

                      {contact.unreadCount > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-md bg-ink text-ink-inverse font-mono text-[11px] font-medium tabular-nums inline-flex items-center justify-center shrink-0">
                          {contact.unreadCount > 99 ? '99+' : contact.unreadCount}
                        </span>
                      )}

                      <button
                        type="button"
                        aria-label={`Tuỳ chọn cho ${contact.username}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(isMenuOpen ? null : contact._id);
                        }}
                        className={`w-7 h-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface/80 transition-[opacity,color,background-color] duration-150 cursor-pointer shrink-0 ${
                          isMenuOpen
                            ? 'opacity-100 bg-surface text-ink'
                            : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100'
                        }`}
                      >
                        <MoreVertical className="w-4 h-4" strokeWidth={1.5} />
                      </button>
                    </div>

                    {isMenuOpen && (
                      <div className="animate-menu-enter absolute right-2 top-12 w-40 rounded-lg bg-surface border border-hairline shadow-[var(--shadow-float)] py-1 z-30">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(null);
                            openConfirm({
                              title: `Chặn ${contact.username}`,
                              description:
                                'Hai bạn sẽ không thể trao đổi tin nhắn mới cho đến khi bạn bỏ chặn.',
                              confirmLabel: 'Chặn',
                              tone: 'danger',
                              onConfirm: () => blockContact(contact._id),
                            });
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-medium text-negative hover:bg-negative-soft inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                          <span>Chặn</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(null);
                            openConfirm({
                              title: `Huỷ kết bạn với ${contact.username}`,
                              description:
                                'Liên hệ sẽ bị xoá khỏi danh sách bạn bè trên cả hai phía.',
                              confirmLabel: 'Huỷ kết bạn',
                              tone: 'danger',
                              onConfirm: () => unfriendContact(contact._id),
                            });
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-medium text-negative hover:bg-negative-soft inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                          <span>Huỷ kết bạn</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <div>
            <div className="px-2.5 pt-1 pb-2 flex items-center justify-between">
              <span className="text-xs text-ink-muted">Nhóm của bạn</span>
              <button
                type="button"
                onClick={() => setCreateGroupOpen(true)}
                className="h-7 px-2.5 rounded-md bg-surface border border-hairline-strong text-xs font-medium text-ink inline-flex items-center gap-1 hover:bg-raised active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Tạo nhóm</span>
              </button>
            </div>

            {groups.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs leading-5 text-ink-muted">
                Chưa có nhóm trò chuyện nào.
              </div>
            ) : (
              <ul className="space-y-0.5 list-none p-0 m-0">
                {groups.map((group) => {
                  const isSelected = activeGroupId === group._id;
                  const memberCount = group.members?.length ?? 0;

                  return (
                    <li key={group._id}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => selectGroup(group._id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectGroup(group._id);
                          }
                        }}
                        className={`h-14 px-2.5 rounded-lg flex items-center gap-3 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 ${
                          isSelected
                            ? 'bg-active border border-hairline'
                            : 'border border-transparent hover:bg-raised/70'
                        }`}
                      >
                        <Avatar name={group.name} variant="group" />

                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-ink truncate leading-5">
                            {group.name}
                          </div>
                          <div className="text-xs text-ink-muted truncate leading-4 mt-0.5 tabular-nums">
                            {group.previewText || `${memberCount} thành viên`}
                          </div>
                        </div>

                        {group.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-md bg-ink text-ink-inverse font-mono text-[11px] font-medium tabular-nums inline-flex items-center justify-center shrink-0">
                            {group.unreadCount > 99 ? '99+' : group.unreadCount}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Bottom connection status footer */}
      <div className="h-10 px-4 border-t border-hairline flex items-center justify-between text-xs text-ink-muted shrink-0">
        <div className="inline-flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              socketConnected ? 'bg-positive' : 'bg-ink-muted/40'
            }`}
          />
          <span>{socketConnected ? 'Trực tuyến' : 'Ngoại tuyến'}</span>
        </div>
        <span className="font-mono text-[11px] text-ink-muted">E2EE</span>
      </div>
    </aside>
  );
}
