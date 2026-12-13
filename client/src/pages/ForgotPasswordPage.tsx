// client/src/pages/ForgotPasswordPage.tsx
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { PasswordInput } from '../components/PasswordInput';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import {
  arrayBufferToBase64,
  decryptAndImportPrivateKey,
  decryptAndImportSigningKey,
  deriveKeysFromPassword,
  exportAndEncryptPrivateKey,
  importRecoveryKey,
} from '../lib/crypto/keyManager';
import { validatePasswordStrength } from '../lib/auth';

interface VerifiedRecoveryState {
  username: string;
  recoveryKey: string;
  recoveryKeyObj: CryptoKey;
  encryptedPrivateKeyByRecovery: string;
  recoveryIv: string;
  encryptedSigningPrivateKeyByRecovery: string;
  recoverySigningIv: string;
}

const STEPS = [
  { num: 1, label: 'Xác minh' },
  { num: 2, label: 'Mật khẩu mới' },
  { num: 3, label: 'Hoàn tất' },
] as const;

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [username, setUsername] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verified, setVerified] = useState<VerifiedRecoveryState | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    const trimmedUser = username.trim();
    const normalizedKey = recoveryKeyInput.trim().toUpperCase();

    if (!trimmedUser || !normalizedKey) {
      setError('Nhập tên đăng nhập và khoá khôi phục');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const recoveryKeyObj = await importRecoveryKey(normalizedKey);
      const res = await fetch('/api/auth/verify-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, recoveryKey: normalizedKey }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Xác minh khoá khôi phục thất bại');

      setVerified({
        username: trimmedUser,
        recoveryKey: normalizedKey,
        recoveryKeyObj,
        encryptedPrivateKeyByRecovery: data.encryptedPrivateKeyByRecovery,
        recoveryIv: data.recoveryIv,
        encryptedSigningPrivateKeyByRecovery: data.encryptedSigningPrivateKeyByRecovery,
        recoverySigningIv: data.recoverySigningIv,
      });

      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác minh thất bại');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    if (!verified) return;

    const pwErrors = validatePasswordStrength(newPassword);
    if (pwErrors.length > 0) {
      setError(`Mật khẩu chưa đủ mạnh:\n• ${pwErrors.join('\n• ')}`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const privateKey = await decryptAndImportPrivateKey(
        verified.encryptedPrivateKeyByRecovery,
        verified.recoveryIv,
        verified.recoveryKeyObj,
        true
      );

      const signingPrivateKey = await decryptAndImportSigningKey(
        verified.encryptedSigningPrivateKeyByRecovery,
        verified.recoverySigningIv,
        verified.recoveryKeyObj,
        true
      );

      const newSalt = window.crypto.getRandomValues(new Uint8Array(16));
      const newSaltB64 = arrayBufferToBase64(newSalt);
      const newKeys = await deriveKeysFromPassword(newPassword, newSalt);

      const newEncrypted = await exportAndEncryptPrivateKey(privateKey, newKeys.encryptionKey);
      const newEncryptedSigning = await exportAndEncryptPrivateKey(
        signingPrivateKey,
        newKeys.encryptionKey
      );

      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: verified.username,
          recoveryKey: verified.recoveryKey,
          newSalt: newSaltB64,
          newAuthKeyHash: newKeys.authKey,
          newEncryptedPrivateKey: newEncrypted.data,
          newIv: newEncrypted.iv,
          newEncryptedSigningPrivateKey: newEncryptedSigning.data,
          newSigningIv: newEncryptedSigning.iv,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Đặt lại mật khẩu thất bại');

      setVerified(null);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đặt lại mật khẩu thất bại');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      wide
      title="Khôi phục tài khoản"
      subtitle="Dùng khoá khôi phục để giải mã và bọc lại khoá riêng bằng mật khẩu mới"
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm text-ink-secondary hover:text-ink transition-colors duration-150"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
          <span>Quay lại đăng nhập</span>
        </Link>
      }
    >
      {/* Clean 3-step indicator */}
      <ol className="grid grid-cols-3 gap-2 mb-6 list-none p-0 m-0">
        {STEPS.map((item) => {
          const isDone = item.num < step;
          const isCurrent = item.num === step;
          return (
            <li key={item.num} className="space-y-1.5">
              <div
                className={`h-1 rounded-sm transition-colors duration-200 ${
                  isDone ? 'bg-positive' : isCurrent ? 'bg-brass' : 'bg-raised'
                }`}
              />
              <div className="flex items-center gap-1.5 text-xs">
                <span
                  className={`font-mono tabular-nums ${
                    isDone ? 'text-positive' : isCurrent ? 'text-brass font-medium' : 'text-ink-muted'
                  }`}
                >
                  0{item.num}
                </span>
                <span className={isCurrent ? 'text-ink font-medium' : 'text-ink-muted'}>
                  {item.label}
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg bg-negative-soft border border-negative-border px-3 py-2.5 text-sm text-negative whitespace-pre-line"
        >
          {error}
        </div>
      )}

      {step === 1 && (
        <form onSubmit={handleVerify} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="fp-username" className="block text-sm font-medium text-ink">
              Tên đăng nhập
            </label>
            <input
              id="fp-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="minhhoang"
              className="w-full h-10 rounded-lg border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out-expo)] focus:outline-none focus:border-ink/40 focus:ring-2 focus:ring-brass/20"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="fp-key" className="block text-sm font-medium text-ink">
              Khoá khôi phục
            </label>
            <textarea
              id="fp-key"
              rows={2}
              required
              spellCheck={false}
              value={recoveryKeyInput}
              onChange={(e) => setRecoveryKeyInput(e.target.value)}
              placeholder="47F997A6-B8FCF251-03EDA4B2-599254AC-..."
              className="w-full rounded-lg border border-hairline-strong bg-surface px-3 py-2.5 font-mono text-[13px] leading-5 text-ink placeholder:text-ink-muted resize-none transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out-expo)] focus:outline-none focus:border-ink/40 focus:ring-2 focus:ring-brass/20"
            />
            <p className="font-mono text-xs text-ink-muted m-0">
              8 cụm 8 ký tự phân tách bằng dấu gạch nối
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-lg bg-ink text-ink-inverse text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-ink/90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />}
            <span>{loading ? 'Đang xác minh' : 'Xác minh khoá khôi phục'}</span>
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={handleReset} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="fp-new-pass" className="block text-sm font-medium text-ink">
              Mật khẩu mới
            </label>
            <PasswordInput
              id="fp-new-pass"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự"
            />
            <PasswordStrengthMeter password={newPassword} />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="fp-confirm-pass" className="block text-sm font-medium text-ink">
              Xác nhận mật khẩu mới
            </label>
            <PasswordInput
              id="fp-confirm-pass"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu mới"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-lg bg-ink text-ink-inverse text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-ink/90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />}
            <span>{loading ? 'Đang cập nhật khoá' : 'Đặt lại mật khẩu'}</span>
          </button>
        </form>
      )}

      {step === 3 && (
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-xl bg-positive-soft border border-positive-border p-4">
            <CheckCircle2 className="w-5 h-5 text-positive shrink-0 mt-0.5" strokeWidth={1.5} />
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink m-0">Đã cập nhật mật khẩu</p>
              <p className="text-sm leading-5 text-ink-secondary m-0">
                Toàn bộ lịch sử trò chuyện và khoá mã hoá của bạn được giữ nguyên.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/login')}
            className="w-full h-11 rounded-lg bg-ink text-ink-inverse text-sm font-medium hover:bg-ink/90 active:scale-[0.98] transition-[background-color,transform] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
          >
            Đăng nhập
          </button>
        </div>
      )}
    </AuthLayout>
  );
}
