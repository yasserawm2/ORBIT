import { useId } from 'react';

interface OrbitLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function OrbitLogo({ size = 24, showWordmark = true, className = '' }: OrbitLogoProps) {
  const uid = useId();
  const gradId = `orbit-mark-${uid.replace(/[^a-zA-Z0-9]/g, '')}`;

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
          <linearGradient id={gradId} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--orbit-accent-soft)" />
            <stop offset="100%" stopColor="var(--orbit-accent)" />
          </linearGradient>
        </defs>
        <rect
          x="3"
          y="3"
          width="26"
          height="26"
          rx="8"
          stroke={`url(#${gradId})`}
          strokeWidth="2"
        />
        <circle cx="16" cy="16" r="6" stroke={`url(#${gradId})`} strokeWidth="2" />
        <circle cx="16" cy="16" r="2.2" fill="var(--orbit-text)" />
      </svg>
      {showWordmark && (
        <span className="font-display text-[17px] font-semibold tracking-[0.06em] text-[var(--orbit-text)] whitespace-nowrap shrink-0">
          ORBIT
        </span>
      )}
    </span>
  );
}
