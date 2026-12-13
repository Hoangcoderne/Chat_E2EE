// client/src/pages/LoginPage.tsx
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { PasswordInput } from '../components/PasswordInput';
import {
  base64ToArrayBuffer,
  decryptAndImportPrivateKey,
  decryptAndImportSigningKey,
  deriveKeysFromPassword,
} from '../lib/crypto/keyManager';
import { saveKeyToDB, setAccessToken } from '../lib/auth';

export function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusLabel, setStatusLabel] = useState('Đăng nhập');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = username.trim();
    if (!trimmed || !password) return;

    setError(null);
    setLoading(true);
    setStatusLabel('Đang xác thực');

    try {
      const saltRes = await fetch(`/api/auth/salt?username=${encodeURIComponent(trimmed)}`);
      if (!saltRes.ok) throw new Error('Tài khoản không tồn tại');
      const { salt } = await saltRes.json();

      const saltBuffer = base64ToArrayBuffer(salt);
      const keys = await deriveKeysFromPassword(password, saltBuffer);

      const loginRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username: trimmed, authKeyHash: keys.authKey }),
      });

      const data = await loginRes.json();
      if (!loginRes.ok) throw new Error(data.message || 'Đăng nhập thất bại');

      setStatusLabel('Đang giải mã khoá riêng');
      setAccessToken(data.accessToken);
      sessionStorage.setItem('userId', data.user.userId);
      sessionStorage.setItem('username', data.user.username);

      try {
        const privateKey = await decryptAndImportPrivateKey(
          data.user.encryptedPrivateKey,
          data.user.iv,
          keys.encryptionKey
        );
        await saveKeyToDB(privateKey, 'my-private-key');

        const signingPrivateKey = await decryptAndImportSigningKey(
          data.user.encryptedSigningPrivateKey,
          data.user.signingIv,
          keys.encryptionKey
        );
        await saveKeyToDB(signingPrivateKey, 'my-signing-key');
      } catch (decryptErr) {
        console.error(decryptErr);
        throw new Error('Không thể giải mã khoá bảo mật trên thiết bị này');
      }

      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
      setLoading(false);
      setStatusLabel('Đăng nhập');
    }
  }

  return (
    <AuthLayout
      title="Đăng nhập"
      subtitle="Mở khoá bảo mật trên thiết bị này"
      footer={
        <div className="space-y-2">
          <div>
            Chưa có tài khoản?{' '}
            <Link
              to="/register"
              className="font-medium text-ink underline decoration-hairline-strong underline-offset-4 hover:decoration-ink transition-colors duration-150"
            >
              Tạo tài khoản
            </Link>
          </div>
          <div>
            <Link
              to="/forgot-password"
              className="text-xs text-ink-muted hover:text-ink transition-colors duration-150"
            >
              Quên mật khẩu
            </Link>
          </div>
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

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="login-username" className="block text-sm font-medium text-ink">
            Tên đăng nhập
          </label>
          <input
            id="login-username"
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
          <label htmlFor="login-password" className="block text-sm font-medium text-ink">
            Mật khẩu
          </label>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-2 w-full h-11 rounded-lg bg-ink text-ink-inverse text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-ink/90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />}
          <span>{statusLabel}</span>
        </button>
      </form>
    </AuthLayout>
  );
}
