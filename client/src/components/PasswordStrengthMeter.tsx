// client/src/components/PasswordStrengthMeter.tsx
import { validatePasswordStrength } from '../lib/auth';

interface PasswordStrengthMeterProps {
  password: string;
}

const SCALE_CLASSES = ['scale-x-0', 'scale-x-[0.25]', 'scale-x-50', 'scale-x-[0.75]', 'scale-x-100'];

const LEVELS = [
  { label: '', barClass: 'bg-raised', textClass: 'text-ink-muted' },
  { label: 'Rất yếu', barClass: 'bg-negative', textClass: 'text-negative' },
  { label: 'Yếu', barClass: 'bg-warning', textClass: 'text-warning' },
  { label: 'Trung bình', barClass: 'bg-brass', textClass: 'text-brass' },
  { label: 'Mạnh', barClass: 'bg-positive', textClass: 'text-positive' },
];

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  if (!password) return null;

  const missing = validatePasswordStrength(password);
  const score = 4 - missing.length;
  const level = LEVELS[score];

  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <div className="h-1 flex-1 rounded-sm bg-raised overflow-hidden">
          <div
            className={`h-full w-full origin-left rounded-sm transition-[transform,background-color] duration-200 ease-[var(--ease-out-expo)] ${SCALE_CLASSES[score]} ${level.barClass}`}
          />
        </div>
        <span className={`text-xs font-medium tabular-nums shrink-0 ${level.textClass}`}>
          {level.label}
        </span>
      </div>

      {missing.length > 0 && (
        <ul className="rounded-lg bg-canvas border border-hairline px-3 py-2 space-y-1 text-xs text-ink-secondary list-none m-0">
          {missing.map((rule) => (
            <li key={rule} className="flex items-center gap-2">
              <span className="w-1 h-1 rounded-full bg-ink-muted shrink-0" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
