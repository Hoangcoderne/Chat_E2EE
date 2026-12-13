// client/src/components/AuthLayout.tsx
import type { ReactNode } from 'react';
import { BrandMark } from './SealGlyph';

interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  wide?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, wide = false, children, footer }: AuthLayoutProps) {
  return (
    <div className="min-h-dvh w-full bg-canvas flex flex-col items-center justify-center px-4 py-10">
      <div
        className={`w-full ${wide ? 'max-w-[496px]' : 'max-w-[400px]'} animate-panel-enter`}
      >
        <div className="flex items-center justify-center gap-2 mb-6">
          <BrandMark className="w-6 h-6 text-ink" />
          <span className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
            SecureChat
          </span>
        </div>

        <main className="rounded-2xl bg-surface border border-hairline shadow-[var(--shadow-subtle)] p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-[22px] leading-7 font-medium text-ink tracking-[-0.01em] m-0">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1.5 text-sm leading-5 text-ink-secondary m-0">{subtitle}</p>
            )}
          </div>

          {children}
        </main>

        {footer && <div className="mt-5 text-center text-sm text-ink-secondary">{footer}</div>}
      </div>
    </div>
  );
}
