// client/src/components/PasswordInput.tsx
import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id: string;
}

export function PasswordInput({ className = '', ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`w-full h-10 rounded-lg border border-hairline-strong bg-surface px-3 pr-10 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out-expo)] focus:outline-none focus:border-ink/40 focus:ring-2 focus:ring-brass/20 ${className}`}
      />
      <button
        type="button"
        aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        onMouseDown={(e) => {
          e.preventDefault();
          setVisible(true);
        }}
        onMouseUp={() => setVisible(false)}
        onMouseLeave={() => setVisible(false)}
        onTouchStart={(e) => {
          e.preventDefault();
          setVisible(true);
        }}
        onTouchEnd={() => setVisible(false)}
        onTouchCancel={() => setVisible(false)}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            setVisible((v) => !v);
          }
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-ink-muted hover:text-ink transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/40 cursor-pointer"
      >
        {visible ? (
          <Eye className="w-[18px] h-[18px]" strokeWidth={1.5} />
        ) : (
          <EyeOff className="w-[18px] h-[18px]" strokeWidth={1.5} />
        )}
      </button>
    </div>
  );
}
