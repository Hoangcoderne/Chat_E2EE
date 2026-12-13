// client/src/components/RecoveryKeyPlate.tsx
// Moment 1: Burnished engraved metal plate rendering the 256-bit recovery key
// as 8 indexed blocks in a clean 2x4 monospace grid.

import { Check, Copy } from 'lucide-react';
import { SealGlyph } from './SealGlyph';

interface RecoveryKeyPlateProps {
  recoveryKey: string;
  copied: boolean;
  onCopy: () => void;
}

export function RecoveryKeyPlate({ recoveryKey, copied, onCopy }: RecoveryKeyPlateProps) {
  const blocks = recoveryKey.split('-').filter(Boolean);

  return (
    <div className="recovery-plate rounded-xl bg-plate border border-plate-brass/25 p-4 text-left">
      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
        <div className="flex items-center gap-2 text-plate-brass">
          <SealGlyph className="w-4 h-4 shrink-0" />
          <span className="font-mono text-xs text-plate-muted">Khoá khôi phục · 256-bit</span>
        </div>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-plate-ink bg-white/8 hover:bg-white/14 active:scale-[0.98] transition-[background-color,transform] duration-150 ease-[var(--ease-out-expo)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plate-brass/50 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-positive" strokeWidth={1.75} />
              <span>Đã sao chép</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-plate-muted" strokeWidth={1.5} />
              <span>Sao chép</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {blocks.map((block, index) => (
          <div
            key={`${index}-${block}`}
            className="rounded-lg bg-plate-cell border border-white/6 px-2.5 py-2"
          >
            <div className="font-mono text-[10px] leading-3 text-plate-muted tabular-nums mb-1">
              {String(index + 1).padStart(2, '0')}
            </div>
            <div className="font-mono text-[13px] leading-4 font-medium text-plate-ink tabular-nums tracking-[0.03em] select-all">
              {block}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
