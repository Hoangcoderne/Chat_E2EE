// client/src/pages/RegisterPage.tsx
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, CheckCircle2, Loader2 } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { PasswordInput } from '../components/PasswordInput';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { RecoveryKeyPlate } from '../components/RecoveryKeyPlate';
import {
  arrayBufferToBase64,
  deriveKeysFromPassword,
  exportAndEncryptPrivateKey,
  exportPublicKey,
  exportSigningPublicKey,
  generateKeyPair,
  generateRecoveryKey,
  generateSigningKeyPair,
  importRecoveryKeyFromRaw,
} from '../lib/crypto/keyManager';
import { validatePasswordStrength, validateUsernameFormat } from '../lib/auth';

interface PendingRegisterPayload {
  username: string;
  salt: string;
  authKeyHash: string;
  publicKey: string;
  encryptedPrivateKey: string;
  iv: string;
  signingPublicKey: string;
  encryptedSigningPrivateKey: string;
  signingIv: string;
  recoveryKeyPlain: string;
  encryptedPrivateKeyByRecovery: string;
  recoveryIv: string;
  encryptedSigningPrivateKeyByRecovery: string;
  recoverySigningIv: string;
}

type RegisterPhase = 'form' | 'recovery' | 'success';

export function RegisterPage() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<RegisterPhase>('form');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Tạo tài khoản và sinh khoá');
  const [error, setError] = useState<string | null>(null);

  const [pendingPayload, setPendingPayload] = useState<PendingRegisterPayload | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);

  const usernameErrors = username ? validateUsernameFormat(username) : [];

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = username.trim();
    const unErrors = validateUsernameFormat(trimmed);
    if (unErrors.length > 0) {
      setError(`Tên đăng nhập chưa hợp lệ:\n• ${unErrors.join('\n• ')}`);
      return;
    }

    const pwErrors = validatePasswordStrength(password);
    if (pwErrors.length > 0) {
      setError(`Mật khẩu chưa đủ mạnh:\n• ${pwErrors.join('\n• ')}`);
      return;
    }

    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }

    setLoading(true);
    setLoadingText('Đang kiểm tra tên đăng nhập');

    try {
      const checkRes = await fetch(`/api/auth/check-username/${encodeURIComponent(trimmed)}`);
      const checkData = await checkRes.json();
      if (checkData.exists) {
        setError('Tên đăng nhập đã tồn tại. Hãy chọn tên khác');
        setLoading(false);
        setLoadingText('Tạo tài khoản và sinh khoá');
        return;
      }
    } catch {
      setError('Không thể kiểm tra tên đăng nhập. Hãy thử lại');
      setLoading(false);
      setLoadingText('Tạo tài khoản và sinh khoá');
      return;
    }

    setLoadingText('Đang sinh cặp khoá mã hoá');

    try {
      const salt = window.crypto.getRandomValues(new Uint8Array(16));
      const saltBase64 = arrayBufferToBase64(salt);
      const keys = await deriveKeysFromPassword(password, salt);

      const keyPair = await generateKeyPair();
      const encryptedData = await exportAndEncryptPrivateKey(keyPair.privateKey, keys.encryptionKey);
      const publicKeyBase64 = await exportPublicKey(keyPair.publicKey);

      const signingKeyPair = await generateSigningKeyPair();
      const encryptedSigningData = await exportAndEncryptPrivateKey(
        signingKeyPair.privateKey,
        keys.encryptionKey
      );
      const signingPublicKeyBase64 = await exportSigningPublicKey(signingKeyPair.publicKey);

      const { raw: recoveryRaw, display: recoveryDisplay } = generateRecoveryKey();
      const recoveryKey = await importRecoveryKeyFromRaw(recoveryRaw);

      const recoveryEncryptedData = await exportAndEncryptPrivateKey(
        keyPair.privateKey,
        recoveryKey
      );
      const recoveryEncryptedSigningData = await exportAndEncryptPrivateKey(
        signingKeyPair.privateKey,
        recoveryKey
      );

      setPendingPayload({
        username: trimmed,
        salt: saltBase64,
        authKeyHash: keys.authKey,
        publicKey: publicKeyBase64,
        encryptedPrivateKey: encryptedData.data,
        iv: encryptedData.iv,
        signingPublicKey: signingPublicKeyBase64,
        encryptedSigningPrivateKey: encryptedSigningData.data,
        signingIv: encryptedSigningData.iv,
        recoveryKeyPlain: recoveryDisplay,
        encryptedPrivateKeyByRecovery: recoveryEncryptedData.data,
        recoveryIv: recoveryEncryptedData.iv,
        encryptedSigningPrivateKeyByRecovery: recoveryEncryptedSigningData.data,
        recoverySigningIv: recoveryEncryptedSigningData.iv,
      });

      setCopied(false);
      setConfirmedSaved(false);
      setLoading(false);
      setLoadingText('Tạo tài khoản và sinh khoá');
      setPhase('recovery');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể sinh khoá bảo mật');
      setLoading(false);
      setLoadingText('Tạo tài khoản và sinh khoá');
    }
  }

  async function handleConfirmCreate() {
    if (!pendingPayload) {
      setError('Phiên đăng ký đã hết hạn. Hãy điền lại thông tin');
      return;
    }

    setError(null);
    setLoading(true);
    setLoadingText('Đang tạo tài khoản');

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingPayload),
      });

      const result = await res.json();
      if (!res.ok) {
        const msg = result.errors
          ? result.errors.map((e: { message: string }) => e.message).join(', ')
          : result.message || 'Đăng ký thất bại';
        throw new Error(msg);
      }

      setPendingPayload(null);
      setLoading(false);
      setPhase('success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng ký thất bại');
      setLoading(false);
      setLoadingText('Hoàn tất tạo tài khoản');
    }
  }

  function handleCopyKey() {
    if (!pendingPayload) return;
    navigator.clipboard.writeText(pendingPayload.recoveryKeyPlain).then(() => {
      setCopied(true);
    });
  }

  if (phase === 'recovery' && pendingPayload) {
    return (
      <AuthLayout
        wide
        title="Lưu khoá khôi phục"
        subtitle="Khoá chỉ hiển thị một lần duy nhất. Tài khoản sẽ chỉ được tạo sau khi bạn xác nhận đã cất giữ an toàn."
      >
        <div className="space-y-5">
          <RecoveryKeyPlate
            recoveryKey={pendingPayload.recoveryKeyPlain}
            copied={copied}
            onCopy={handleCopyKey}
          />

          <label className="flex items-start gap-3 rounded-xl border border-hairline bg-canvas p-3.5 text-sm leading-5 text-ink-secondary cursor-pointer hover:border-hairline-strong transition-colors duration-150">
            <input
              type="checkbox"
              checked={confirmedSaved}
              onChange={(e) => setConfirmedSaved(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-brass shrink-0 cursor-pointer"
            />
            <span>
              Tôi đã lưu khoá khôi phục ở nơi an toàn và hiểu rằng nếu mất khoá này sẽ không thể đặt lại mật khẩu.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-negative-soft border border-negative-border px-3 py-2.5 text-sm text-negative"
            >
              {error}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={!confirmedSaved || loading}
              onClick={handleConfirmCreate}
              className="w-full h-11 rounded-lg bg-ink text-ink-inverse text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-ink/90 active:scale-[0.98] disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed transition-[background-color,color,transform] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />}
              <span>{loading ? 'Đang tạo tài khoản' : 'Hoàn tất tạo tài khoản'}</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setPendingPayload(null);
                setError(null);
                setPhase('form');
              }}
              className="w-full h-10 rounded-lg border border-hairline-strong bg-surface text-sm font-medium text-ink-secondary inline-flex items-center justify-center gap-1.5 hover:bg-canvas hover:text-ink active:scale-[0.98] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out-expo)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
              <span>Quay lại chỉnh sửa</span>
            </button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  if (phase === 'success') {
    return (
      <AuthLayout title="Tài khoản đã sẵn sàng">
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-xl bg-positive-soft border border-positive-border p-4">
            <CheckCircle2 className="w-5 h-5 text-positive shrink-0 mt-0.5" strokeWidth={1.5} />
            <p className="text-sm leading-5 text-ink m-0">
              Cặp khoá mã hoá đã được gắn với tài khoản của bạn. Đăng nhập để bắt đầu trò chuyện.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/login')}
            className="w-full h-11 rounded-lg bg-ink text-ink-inverse text-sm font-medium hover:bg-ink/90 active:scale-[0.98] transition-[background-color,transform] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
          >
            Đăng nhập
          </button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Tạo tài khoản"
      subtitle="Khoá mã hoá được sinh trực tiếp trên thiết bị này"
      footer={
        <div>
          Đã có tài khoản?{' '}
          <Link
            to="/login"
            className="font-medium text-ink underline decoration-hairline-strong underline-offset-4 hover:decoration-ink transition-colors duration-150"
          >
            Đăng nhập
          </Link>
        </div>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg bg-negative-soft border border-negative-border px-3 py-2.5 text-sm text-negative whitespace-pre-line"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="reg-username" className="block text-sm font-medium text-ink">
            Tên đăng nhập
          </label>
          <input
            id="reg-username"
            type="text"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="tên đăng nhập"
            className="w-full h-10 rounded-lg border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out-expo)] focus:outline-none focus:border-ink/40 focus:ring-2 focus:ring-brass/20"
          />
          {username.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs pt-0.5">
              {usernameErrors.length === 0 ? (
                <span className="inline-flex items-center gap-1 text-positive font-medium">
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Hợp lệ
                </span>
              ) : (
                <span className="text-negative">{usernameErrors[0]}</span>
              )}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reg-password" className="block text-sm font-medium text-ink">
            Mật khẩu
          </label>
          <PasswordInput
            id="reg-password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Tối thiểu 8 ký tự"
          />
          <PasswordStrengthMeter password={password} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reg-confirm" className="block text-sm font-medium text-ink">
            Xác nhận mật khẩu
          </label>
          <PasswordInput
            id="reg-confirm"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-2 w-full h-11 rounded-lg bg-ink text-ink-inverse text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-ink/90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />}
          <span>{loadingText}</span>
        </button>
      </form>
    </AuthLayout>
  );
}
