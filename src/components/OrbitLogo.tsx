interface OrbitLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function OrbitLogo({ size = 24, showWordmark = true, className = '' }: OrbitLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="orbit-ring-grad" x1="4" y1="6" x2="28" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="55%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#A78BFA" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="10.5" stroke="url(#orbit-ring-grad)" strokeWidth="1.9" opacity="0.92" />
        <ellipse
          cx="16"
          cy="16"
          rx="14"
          ry="5.2"
          transform="rotate(-24 16 16)"
          stroke="url(#orbit-ring-grad)"
          strokeWidth="1.4"
          opacity="0.72"
        />
        <circle cx="16" cy="16" r="3" fill="#F4F7FC" />
      </svg>
      {showWordmark && (
        <span className="font-display text-[17px] font-semibold tracking-[0.06em] text-[#F4F7FC] whitespace-nowrap shrink-0">
          ORBIT
        </span>
      )}
    </span>
  );
}
