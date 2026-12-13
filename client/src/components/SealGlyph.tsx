// client/src/components/SealGlyph.tsx
// Signature detail: the brass wax-seal glyph, used ONLY beside active E2EE titles
// and on the "Đã thiết lập kênh mã hoá" stream divider.

interface IconProps {
  className?: string;
}

export function SealGlyph({ className = 'w-3.5 h-3.5' }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="8" cy="8" r="6.75" stroke="currentColor" strokeWidth="1.25" />
      <circle cx="8" cy="8" r="4.5" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.45" />
      <circle cx="8" cy="6.8" r="1.4" fill="currentColor" />
      <path d="M7.25 7.9L6.8 10.7H9.2L8.75 7.9H7.25Z" fill="currentColor" />
    </svg>
  );
}

export function BrandMark({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="2.5"
        y="4.5"
        width="19"
        height="15"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M3.5 6.5L12 12.75L20.5 6.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="13" r="2.75" fill="#9a5b13" />
      <circle cx="12" cy="13" r="0.95" fill="#fafafa" />
    </svg>
  );
}
