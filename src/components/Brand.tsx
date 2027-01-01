export function BrandMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="api-endpoint-audit"
    >
      <rect width="64" height="64" rx="17" fill="#0B1B15" />
      <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="16.25" fill="none" stroke="#65E0AC" strokeOpacity="0.16" strokeWidth="1.5" />
      <path
        d="M9 34h11l5-13 8 25 6-17 4 5h12"
        fill="none"
        stroke="#65E0AC"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="52" cy="34" r="3.5" fill="#F2B85C" />
    </svg>
  );
}
