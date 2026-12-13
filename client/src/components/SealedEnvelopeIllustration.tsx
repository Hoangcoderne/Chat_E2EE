// client/src/components/SealedEnvelopeIllustration.tsx
// Moment 2: Sealed letter illustration for empty chat workspace.
// Clean architectural linen paper, ink lines, and a solid brass wax seal.

export function SealedEnvelopeIllustration() {
  return (
    <svg
      viewBox="0 0 220 148"
      fill="none"
      role="img"
      aria-label="Phong thư niêm phong bằng dấu sáp đồng"
      className="w-[200px] h-[134px] select-none"
    >
      {/* Subtle desk contact shadow */}
      <ellipse cx="110" cy="134" rx="76" ry="6" fill="#171717" fillOpacity="0.06" />

      {/* Envelope body */}
      <rect
        x="24"
        y="24"
        width="172"
        height="104"
        rx="10"
        fill="#ffffff"
        stroke="#171717"
        strokeOpacity="0.18"
        strokeWidth="1.25"
      />

      {/* Inner subtle stationery border */}
      <rect
        x="31"
        y="31"
        width="158"
        height="90"
        rx="6"
        stroke="#171717"
        strokeOpacity="0.06"
        strokeWidth="1"
      />

      {/* Lower fold lines */}
      <path
        d="M27 125L92 78M193 125L128 78"
        stroke="#171717"
        strokeOpacity="0.1"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Top flap fill */}
      <path
        d="M26 30C26 26.7 28.7 24 32 24H188C191.3 24 194 26.7 194 30V32L115.6 86.4C112.2 88.8 107.8 88.8 104.4 86.4L26 32V30Z"
        fill="#f4f4f5"
      />

      {/* Top flap crease */}
      <path
        d="M26.5 31L104.4 85.4C107.8 87.8 112.2 87.8 115.6 85.4L193.5 31"
        stroke="#171717"
        strokeOpacity="0.16"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Soft shadow under brass seal */}
      <circle cx="110" cy="86" r="18" fill="#171717" fillOpacity="0.08" />

      {/* Solid brass wax seal */}
      <circle cx="110" cy="83" r="17" fill="#9a5b13" />
      <circle
        cx="110"
        cy="83"
        r="13.5"
        stroke="#f6efe4"
        strokeOpacity="0.45"
        strokeWidth="1"
      />

      {/* Stamped keyhole emblem */}
      <circle cx="110" cy="79.5" r="3" fill="#f7f6f2" />
      <path d="M108.3 82L107.5 89H112.5L111.7 82H108.3Z" fill="#f7f6f2" />

      {/* Subtle corner stamp marks */}
      <path
        d="M164 40H182M168 45H182"
        stroke="#171717"
        strokeOpacity="0.12"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
