// client/src/pages/ChatPage.tsx
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useChatStore } from '../store/useChatStore';
import { Sidebar } from '../components/chat/Sidebar';
import { ChatHeader } from '../components/chat/ChatHeader';
import { MessageStream } from '../components/chat/MessageStream';
import { MessageComposer } from '../components/chat/MessageComposer';
import {
  ConfirmDialog,
  CreateGroupModal,
  ForwardModal,
  ManageGroupModal,
} from '../components/chat/Modals';
import { ToastRegion } from '../components/chat/ToastRegion';

export function ChatPage() {
  const navigate = useNavigate();
  const { initialized, mobileView, initSession, goBackToSidebar } = useChatStore();

  useEffect(() => {
    let active = true;
    initSession().then((result) => {
      if (active && result === 'redirect-login') {
        navigate('/login', { replace: true });
      }
    });
    return () => {
      active = false;
    };
  }, [initSession, navigate]);

  useEffect(() => {
    function handlePopState() {
      if (window.innerWidth <= 768) {
        goBackToSidebar();
      }
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [goBackToSidebar]);

  if (!initialized) {
    return (
      <div className="h-dvh w-screen bg-canvas flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-ink-secondary">
          <Loader2 className="w-4 h-4 animate-spin text-ink-muted" strokeWidth={1.5} />
          <span>Đang mở khoá phiên trò chuyện</span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh w-screen overflow-hidden bg-canvas flex">
      {/* Sidebar: always visible on desktop, toggled on mobile */}
      <div
        className={`h-full w-full md:w-[280px] shrink-0 ${
          mobileView === 'chat' ? 'hidden md:block' : 'block'
        }`}
      >
        <Sidebar />
      </div>

      {/* Main chat area */}
      <main
        className={`flex-1 min-w-0 h-full flex-col bg-canvas ${
          mobileView === 'chat' ? 'flex' : 'hidden md:flex'
        }`}
      >
        <ChatHeader />
        <MessageStream />
        <MessageComposer />
      </main>

      {/* Modals & feedback */}
      <CreateGroupModal />
      <ManageGroupModal />
      <ForwardModal />
      <ConfirmDialog />
      <ToastRegion />
    </div>
  );
}
