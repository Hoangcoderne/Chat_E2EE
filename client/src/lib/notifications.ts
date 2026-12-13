// client/src/lib/notifications.ts
// Subtle Web Audio chime and document title alerts when tab is hidden.

const ORIGINAL_TITLE = 'SecureChat E2EE';
let unreadCount = 0;
let lastSenderName = '';
let titleInterval: number | null = null;
let isTabVisible = typeof document !== 'undefined' ? !document.hidden : true;

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    isTabVisible = !document.hidden;
    if (isTabVisible) stopTitleAnimation();
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => {
    isTabVisible = true;
    stopTitleAnimation();
  });
  window.addEventListener('blur', () => {
    isTabVisible = false;
  });
}

function playNotificationSound(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.35);
  } catch {
    // Browser blocked AudioContext before user gesture — ignore
  }
}

function startTitleAnimation(): void {
  if (titleInterval !== null) return;
  let toggle = false;
  titleInterval = window.setInterval(() => {
    document.title = toggle
      ? `(${unreadCount}) SecureChat E2EE`
      : `${lastSenderName} đã nhắn tin`;
    toggle = !toggle;
  }, 1500);
}

function stopTitleAnimation(): void {
  if (titleInterval !== null) {
    window.clearInterval(titleInterval);
    titleInterval = null;
  }
  if (typeof document !== 'undefined') {
    document.title = ORIGINAL_TITLE;
  }
  unreadCount = 0;
  lastSenderName = '';
}

export function notifyNewMessage(senderName: string): void {
  playNotificationSound();
  if (isTabVisible) return;
  unreadCount += 1;
  lastSenderName = senderName;
  startTitleAnimation();
}

export function clearNotification(): void {
  stopTitleAnimation();
}
