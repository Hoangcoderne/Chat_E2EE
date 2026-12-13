// client/src/components/chat/Modals.tsx
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { authFetch } from '../../lib/auth';
import { Avatar } from '../Avatar';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

function ModalShell({ title, onClose, children, footer }: ModalShellProps) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
    >
      <div className="animate-panel-enter w-full max-w-[400px] max-h-[85dvh] rounded-2xl bg-surface border border-hairline shadow-[var(--shadow-float)] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[15px] font-medium text-ink truncate m-0">{title}</h3>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-raised transition-colors duration-150 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto quiet-scroll flex-1">{children}</div>

        {footer && (
          <div className="px-5 py-3 border-t border-hairline flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Create Group Modal ── */
export function CreateGroupModal() {
  const { createGroupOpen, setCreateGroupOpen, contacts, createGroup } = useChatStore();
  const [name, setName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (createGroupOpen) {
      setName('');
      setSelectedIds([]);
      setError(null);
      setSubmitting(false);
    }
  }, [createGroupOpen]);

  if (!createGroupOpen) return null;

  const acceptedFriends = contacts.filter((c) => c.status === 'accepted');

  function toggleMember(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await createGroup(name, selectedIds);
    if (!res.ok) {
      setError(res.error || 'Tạo nhóm thất bại');
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Tạo nhóm mới"
      onClose={() => setCreateGroupOpen(false)}
      footer={
        <>
          <button
            type="button"
            onClick={() => setCreateGroupOpen(false)}
            className="h-9 px-3.5 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-canvas transition-colors duration-150 cursor-pointer"
          >
            Huỷ
          </button>
          <button
            type="submit"
            form="create-group-form"
            disabled={submitting}
            className="h-9 px-4 rounded-lg bg-ink text-ink-inverse text-xs font-medium inline-flex items-center gap-1.5 hover:bg-ink/90 active:scale-[0.98] disabled:opacity-50 transition-[background-color,transform] duration-150 cursor-pointer"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />}
            <span>{submitting ? 'Đang tạo' : 'Tạo nhóm'}</span>
          </button>
        </>
      }
    >
      <form id="create-group-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="cg-name" className="block text-xs font-medium text-ink-secondary">
            Tên nhóm
          </label>
          <input
            id="cg-name"
            type="text"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên nhóm"
            className="w-full h-9 rounded-lg border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-ink/40 focus:ring-2 focus:ring-brass/20"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-ink-secondary">
            Thêm thành viên từ bạn bè
          </span>

          <div className="max-h-48 overflow-y-auto quiet-scroll rounded-xl border border-hairline p-1.5 space-y-0.5">
            {acceptedFriends.length === 0 ? (
              <div className="py-6 text-center text-xs text-ink-muted">
                Bạn chưa có bạn bè nào
              </div>
            ) : (
              acceptedFriends.map((friend) => {
                const checked = selectedIds.includes(friend._id);
                return (
                  <label
                    key={friend._id}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg cursor-pointer transition-colors duration-150 ${
                      checked ? 'bg-raised' : 'hover:bg-canvas'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(friend._id)}
                      className="w-4 h-4 rounded accent-brass cursor-pointer"
                    />
                    <Avatar name={friend.username} size="sm" />
                    <span className="text-sm text-ink truncate">{friend.username}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-xs text-ink-muted tabular-nums">
              Đã chọn ({selectedIds.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {selectedIds.map((id) => {
                const friend = acceptedFriends.find((c) => c._id === id);
                if (!friend) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 rounded-md bg-brass-soft border border-brass-border px-2 py-0.5 text-xs font-medium text-brass"
                  >
                    {friend.username}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-negative-soft border border-negative-border px-3 py-2 text-xs text-negative">
            {error}
          </div>
        )}
      </form>
    </ModalShell>
  );
}

/* ── Manage Group Modal ── */
interface GroupInfoDetail {
  _id: string;
  name: string;
  creator: { _id: string } | string;
  admins: Array<{ _id: string } | string>;
  members: Array<{
    userId: { _id: string; username: string } | string;
  }>;
}

export function ManageGroupModal() {
  const {
    manageGroupId,
    setManageGroupId,
    myIdentity,
    contacts,
    addMembersToGroup,
    removeMemberFromGroup,
    leaveGroup,
    openConfirm,
  } = useChatStore();

  const [detail, setDetail] = useState<GroupInfoDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [addIds, setAddIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchDetail(gid: string) {
    setLoading(true);
    setError(null);
    const res = await authFetch(`/api/groups/${gid}/info`);
    if (res && res.ok) {
      const data = await res.json();
      setDetail(data);
    } else {
      setError('Không thể tải thông tin nhóm');
    }
    setLoading(false);
  }

  useEffect(() => {
    if (manageGroupId) {
      setAddIds([]);
      fetchDetail(manageGroupId);
    } else {
      setDetail(null);
    }
  }, [manageGroupId]);

  if (!manageGroupId) return null;

  const myId = myIdentity?.userId || '';
  const creatorId =
    detail && typeof detail.creator === 'object' ? detail.creator._id : String(detail?.creator || '');
  const adminIds = (detail?.admins || []).map((a) => (typeof a === 'object' ? a._id : String(a)));
  const isAdmin = adminIds.includes(myId);

  const memberList = detail?.members || [];
  const memberIdSet = new Set(
    memberList.map((m) => (typeof m.userId === 'object' ? m.userId._id : String(m.userId)))
  );
  const availableFriends = contacts.filter(
    (c) => c.status === 'accepted' && !memberIdSet.has(c._id)
  );

  async function handleAddSelected() {
    if (!detail || !addIds.length) return;
    setError(null);
    setAdding(true);
    const res = await addMembersToGroup(detail._id, detail.name, addIds);
    setAdding(false);
    if (res.ok) {
      setAddIds([]);
      await fetchDetail(detail._id);
    } else {
      setError(res.error || 'Không thể thêm thành viên');
    }
  }

  return (
    <ModalShell
      title={detail ? detail.name : 'Quản lý nhóm'}
      onClose={() => setManageGroupId(null)}
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const gid = manageGroupId;
              openConfirm({
                title: 'Rời khỏi nhóm',
                description: 'Bạn sẽ không còn nhận tin nhắn mới từ nhóm này.',
                confirmLabel: 'Rời nhóm',
                tone: 'danger',
                onConfirm: () => leaveGroup(gid),
              });
            }}
            className="h-9 px-3.5 rounded-lg border border-negative-border bg-surface text-xs font-medium text-negative hover:bg-negative-soft transition-colors duration-150 cursor-pointer"
          >
            Rời nhóm
          </button>

          <button
            type="button"
            onClick={() => setManageGroupId(null)}
            className="h-9 px-4 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-canvas transition-colors duration-150 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      }
    >
      {loading && !detail ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-ink-muted">
          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
          <span>Đang tải danh sách thành viên</span>
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <div className="text-xs font-medium text-ink-secondary mb-2 tabular-nums">
              Thành viên ({memberList.length})
            </div>

            <ul className="space-y-1 list-none p-0 m-0">
              {memberList.map((entry) => {
                const uid =
                  typeof entry.userId === 'object' ? entry.userId._id : String(entry.userId);
                const uname =
                  typeof entry.userId === 'object' ? entry.userId.username : '(ẩn danh)';
                const isCreator = uid === creatorId;
                const isThisAdmin = adminIds.includes(uid);

                return (
                  <li
                    key={uid}
                    className="flex items-center justify-between gap-2 px-2 py-2 rounded-lg hover:bg-canvas transition-colors duration-150"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={uname} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-ink truncate">{uname}</div>
                        {(isCreator || isThisAdmin) && (
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded-sm text-[11px] font-medium ${
                              isCreator
                                ? 'bg-brass-soft text-brass'
                                : 'bg-raised text-ink-secondary'
                            }`}
                          >
                            {isCreator ? 'Trưởng nhóm' : 'Quản trị'}
                          </span>
                        )}
                      </div>
                    </div>

                    {isAdmin && !isCreator && uid !== myId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!detail) return;
                          openConfirm({
                            title: `Xoá ${uname} khỏi nhóm`,
                            description: `${uname} sẽ không thể tiếp tục tham gia cuộc trò chuyện nhóm này.`,
                            confirmLabel: 'Xoá thành viên',
                            tone: 'danger',
                            onConfirm: async () => {
                              const r = await removeMemberFromGroup(detail._id, uid, uname);
                              if (r.ok) await fetchDetail(detail._id);
                              else setError(r.error || 'Xoá thành viên thất bại');
                            },
                          });
                        }}
                        className="h-7 px-2.5 rounded-md border border-negative-border text-xs font-medium text-negative hover:bg-negative-soft transition-colors duration-150 cursor-pointer shrink-0"
                      >
                        Xoá
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {isAdmin && (
            <div className="pt-4 border-t border-hairline space-y-2.5">
              <div className="text-xs font-medium text-ink-secondary">Thêm thành viên</div>

              <div className="max-h-40 overflow-y-auto quiet-scroll rounded-xl border border-hairline p-1.5 space-y-0.5">
                {availableFriends.length === 0 ? (
                  <div className="py-4 text-center text-xs text-ink-muted">
                    Tất cả bạn bè đều đã trong nhóm
                  </div>
                ) : (
                  availableFriends.map((friend) => {
                    const checked = addIds.includes(friend._id);
                    return (
                      <label
                        key={friend._id}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg cursor-pointer transition-colors duration-150 ${
                          checked ? 'bg-raised' : 'hover:bg-canvas'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setAddIds((prev) =>
                              prev.includes(friend._id)
                                ? prev.filter((id) => id !== friend._id)
                                : [...prev, friend._id]
                            )
                          }
                          className="w-4 h-4 rounded accent-brass cursor-pointer"
                        />
                        <Avatar name={friend.username} size="sm" />
                        <span className="text-sm text-ink truncate">{friend.username}</span>
                      </label>
                    );
                  })
                )}
              </div>

              {availableFriends.length > 0 && (
                <button
                  type="button"
                  disabled={!addIds.length || adding}
                  onClick={handleAddSelected}
                  className="w-full h-9 rounded-lg bg-ink text-ink-inverse text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-ink/90 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-[background-color,transform,opacity] duration-150 cursor-pointer"
                >
                  {adding ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  <span>{adding ? 'Đang thêm' : 'Thêm thành viên đã chọn'}</span>
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-negative-soft border border-negative-border px-3 py-2 text-xs text-negative">
              {error}
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
}

/* ── Forward Modal ── */
export function ForwardModal() {
  const { forwardSourceText, setForwardSourceText, contacts, groups, forwardMessage } =
    useChatStore();
  const [selected, setSelected] = useState<
    Array<{ key: string; id: string; name: string; isGroup: boolean }>
  >([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (forwardSourceText) {
      setSelected([]);
      setSending(false);
    }
  }, [forwardSourceText]);

  if (!forwardSourceText) return null;

  const friends = contacts.filter((c) => c.status === 'accepted');

  function toggleTarget(id: string, name: string, isGroup: boolean) {
    const key = `${isGroup ? 'group' : 'dm'}:${id}`;
    setSelected((prev) =>
      prev.some((t) => t.key === key)
        ? prev.filter((t) => t.key !== key)
        : [...prev, { key, id, name, isGroup }]
    );
  }

  async function handleSend() {
    if (!forwardSourceText || !selected.length || sending) return;
    setSending(true);
    const text = forwardSourceText;
    const targets = selected.map(({ id, name, isGroup }) => ({ id, name, isGroup }));
    setForwardSourceText(null);
    await forwardMessage(text, targets);
  }

  return (
    <ModalShell
      title="Chuyển tiếp tin nhắn"
      onClose={() => setForwardSourceText(null)}
      footer={
        <>
          <button
            type="button"
            onClick={() => setForwardSourceText(null)}
            className="h-9 px-3.5 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-canvas transition-colors duration-150 cursor-pointer"
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={!selected.length || sending}
            onClick={handleSend}
            className="h-9 px-4 rounded-lg bg-ink text-ink-inverse text-xs font-medium inline-flex items-center gap-1.5 hover:bg-ink/90 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-[background-color,transform,opacity] duration-150 cursor-pointer tabular-nums"
          >
            <span>Gửi{selected.length > 0 ? ` (${selected.length})` : ''}</span>
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-canvas border border-hairline p-3">
          <div className="text-xs text-ink-muted mb-1">Nội dung</div>
          <p className="text-sm text-ink leading-5 m-0 break-words">
            {forwardSourceText.length > 100
              ? `${forwardSourceText.slice(0, 100)}…`
              : forwardSourceText}
          </p>
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selected.map((item) => (
              <span
                key={item.key}
                className="inline-flex items-center gap-1 rounded-md bg-brass-soft border border-brass-border px-2 py-0.5 text-xs font-medium text-brass"
              >
                <span>{item.name}</span>
                <button
                  type="button"
                  aria-label={`Bỏ chọn ${item.name}`}
                  onClick={() => toggleTarget(item.id, item.name, item.isGroup)}
                  className="hover:text-ink cursor-pointer"
                >
                  <X className="w-3 h-3" strokeWidth={1.75} />
                </button>
              </span>
            ))}
          </div>
        )}

        {friends.length === 0 && groups.length === 0 ? (
          <div className="py-6 text-center text-xs text-ink-muted">
            Chưa có cuộc trò chuyện nào để chuyển tiếp
          </div>
        ) : (
          <div className="space-y-4">
            {friends.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-medium text-ink-muted px-1">Bạn bè</div>
                <ul className="space-y-0.5 list-none p-0 m-0">
                  {friends.map((friend) => {
                    const isPicked = selected.some((t) => t.key === `dm:${friend._id}`);
                    return (
                      <li key={friend._id}>
                        <button
                          type="button"
                          onClick={() => toggleTarget(friend._id, friend.username, false)}
                          className={`w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-left transition-colors duration-150 cursor-pointer ${
                            isPicked ? 'bg-raised' : 'hover:bg-canvas'
                          }`}
                        >
                          <Avatar name={friend.username} size="sm" />
                          <span className="flex-1 text-sm text-ink truncate">{friend.username}</span>
                          <span
                            className={`w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors duration-150 ${
                              isPicked
                                ? 'bg-ink border-ink text-ink-inverse'
                                : 'border-hairline-strong bg-surface'
                            }`}
                          >
                            {isPicked && <Check className="w-3 h-3" strokeWidth={2} />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {groups.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-medium text-ink-muted px-1">Nhóm</div>
                <ul className="space-y-0.5 list-none p-0 m-0">
                  {groups.map((group) => {
                    const isPicked = selected.some((t) => t.key === `group:${group._id}`);
                    return (
                      <li key={group._id}>
                        <button
                          type="button"
                          onClick={() => toggleTarget(group._id, group.name, true)}
                          className={`w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-left transition-colors duration-150 cursor-pointer ${
                            isPicked ? 'bg-raised' : 'hover:bg-canvas'
                          }`}
                        >
                          <Avatar name={group.name} variant="group" size="sm" />
                          <span className="flex-1 text-sm text-ink truncate">{group.name}</span>
                          <span
                            className={`w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors duration-150 ${
                              isPicked
                                ? 'bg-ink border-ink text-ink-inverse'
                                : 'border-hairline-strong bg-surface'
                            }`}
                          >
                            {isPicked && <Check className="w-3 h-3" strokeWidth={2} />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

/* ── Confirm Dialog ── */
export function ConfirmDialog() {
  const { confirmDialog, closeConfirm } = useChatStore();
  const [running, setRunning] = useState(false);

  if (!confirmDialog) return null;

  async function handleConfirm() {
    if (!confirmDialog) return;
    setRunning(true);
    try {
      await confirmDialog.onConfirm();
    } finally {
      setRunning(false);
      closeConfirm();
    }
  }

  return (
    <ModalShell
      title={confirmDialog.title}
      onClose={closeConfirm}
      footer={
        <>
          <button
            type="button"
            disabled={running}
            onClick={closeConfirm}
            className="h-9 px-3.5 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-canvas transition-colors duration-150 cursor-pointer"
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={running}
            onClick={handleConfirm}
            className={`h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-50 transition-[background-color,transform] duration-150 cursor-pointer ${
              confirmDialog.tone === 'danger'
                ? 'bg-negative text-white hover:bg-negative/90'
                : 'bg-ink text-ink-inverse hover:bg-ink/90'
            }`}
          >
            {running && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />}
            <span>{confirmDialog.confirmLabel}</span>
          </button>
        </>
      }
    >
      <p className="text-sm leading-5 text-ink-secondary m-0">{confirmDialog.description}</p>
    </ModalShell>
  );
}
