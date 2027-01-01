import { useId } from 'react';

interface OrbitStarMarkProps {
  size?: number;
  className?: string;
}

/**
 * Compact tilted orbital ring + 4-point star mark matching the reference identity.
 * Automatically adapts to all 6 ORBIT themes and Dark/Light modes via semantic tokens.
 */
export function OrbitStarMark({ size = 28, className = '' }: OrbitStarMarkProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ringGrad = `orbit-mark-ring-${uid}`;
  const starGrad = `orbit-mark-star-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={ringGrad} x1="8" y1="54" x2="56" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.55" />
          <stop offset="50%" stopColor="var(--orbit-text)" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.85" />
        </linearGradient>
        <linearGradient id={starGrad} x1="20" y1="20" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--orbit-text)" />
          <stop offset="100%" stopColor="var(--orbit-accent-soft)" />
        </linearGradient>
      </defs>
      <g transform="rotate(-38 32 32)">
        <ellipse
          cx="32"
          cy="32"
          rx="27"
          ry="11"
          stroke={`url(#${ringGrad})`}
          strokeWidth="2.8"
        />
      </g>
      <path
        d="M32 14 L34.6 29.4 L50 32 L34.6 34.6 L32 50 L29.4 34.6 L14 32 L29.4 29.4 Z"
        fill={`url(#${starGrad})`}
      />
    </svg>
  );
}

/**
 * Tiny standalone 4-point spark star used inside the pill prompt bar and footer tagline.
 */
export function OrbitSparkIcon({
  size = 18,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M12 1.5 L14.2 9.8 L22.5 12 L14.2 14.2 L12 22.5 L9.8 14.2 L1.5 12 L9.8 9.8 Z" />
    </svg>
  );
}

/**
 * Monumental centered tilted orbital ring + glowing 4-point star emblem above the ORBIT wordmark.
 */
export function OrbitHeroEmblem() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ringGrad = `orbit-hero-ring-${uid}`;
  const ringGlow = `orbit-hero-glow-${uid}`;
  const starGrad = `orbit-hero-star-${uid}`;
  const wordGrad = `orbit-hero-word-${uid}`;

  return (
    <div className="flex flex-col items-center select-none">
      {/* Tilted Orbital Ring + Luminous 4-Point Star */}
      <div className="relative w-[132px] h-[112px] sm:w-[168px] sm:h-[138px] lg:w-[192px] lg:h-[154px] flex items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute inset-4 rounded-full blur-2xl opacity-55 orbit-hero-emblem-glow"
        />
        <svg
          viewBox="0 0 220 176"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="relative w-full h-full overflow-visible"
        >
          <defs>
            <linearGradient id={ringGrad} x1="42" y1="150" x2="178" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.45" />
              <stop offset="32%" stopColor="var(--orbit-text)" stopOpacity="0.88" />
              <stop offset="62%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.6" />
              <stop offset="100%" stopColor="var(--orbit-text)" stopOpacity="0.98" />
            </linearGradient>
            <linearGradient id={starGrad} x1="90" y1="60" x2="132" y2="116" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--orbit-text)" />
              <stop offset="56%" stopColor="var(--orbit-accent-soft)" />
              <stop offset="100%" stopColor="var(--orbit-accent)" />
            </linearGradient>
            <filter id={ringGlow} x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Back arc glow */}
          <g transform="rotate(-40 110 88)" filter={`url(#${ringGlow})`} opacity="0.72">
            <ellipse
              cx="110"
              cy="88"
              rx="86"
              ry="34"
              stroke="var(--orbit-accent-soft)"
              strokeWidth="4"
            />
          </g>

          {/* Crisp main tilted ring */}
          <g transform="rotate(-40 110 88)">
            <ellipse
              cx="110"
              cy="88"
              rx="86"
              ry="34"
              stroke={`url(#${ringGrad})`}
              strokeWidth="4.2"
            />
            {/* Hot upper-right flare along ring */}
            <path
              d="M 136 58 A 86 34 0 0 1 196 88"
              stroke="var(--orbit-text)"
              strokeWidth="2.8"
              strokeLinecap="round"
              opacity="0.95"
            />
          </g>

          {/* Specular ring highlight sparkle */}
          <circle cx="171" cy="40" r="3" fill="var(--orbit-text)" filter={`url(#${ringGlow})`} />

          {/* Luminous 4-point star center */}
          <g filter={`url(#${ringGlow})`} opacity="0.65">
            <path
              d="M110 48 L116.5 81.5 L150 88 L116.5 94.5 L110 128 L103.5 94.5 L70 88 L103.5 81.5 Z"
              fill="var(--orbit-accent-soft)"
            />
          </g>
          <path
            d="M110 52 L115.6 82.4 L146 88 L115.6 93.6 L110 124 L104.4 93.6 L74 88 L104.4 82.4 Z"
            fill={`url(#${starGrad})`}
          />
          <circle cx="110" cy="88" r="2.2" fill="#FFFFFF" />
        </svg>
      </div>

      {/* Wide-Tracked Sculpted Metallic ORBIT Wordmark */}
      <h1 className="sr-only">ORBIT</h1>
      <svg
        viewBox="0 0 640 86"
        role="img"
        aria-label="ORBIT"
        className="w-[240px] sm:w-[330px] lg:w-[400px] h-auto -mt-1 sm:-mt-2"
      >
        <defs>
          <linearGradient id={wordGrad} x1="0" y1="0" x2="0" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--orbit-text)" stopOpacity="1" />
            <stop offset="48%" stopColor="var(--orbit-text)" stopOpacity="0.92" />
            <stop offset="100%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.72" />
          </linearGradient>
        </defs>
        <text
          x="320"
          y="67"
          textAnchor="middle"
          fill={`url(#${wordGrad})`}
          fontFamily="'Plus Jakarta Sans', 'Inter', system-ui, sans-serif"
          fontSize="74"
          fontWeight="600"
          letterSpacing="30"
          className="orbit-ref-wordmark-svg"
        >
          ORBIT
        </text>
      </svg>
    </div>
  );
}

/**
 * Full-viewport sweeping luminous orbital ribbons + delicate particle arcs.
 * Pure vector + CSS tokens so it adapts instantly to all 6 themes and Dark/Light modes.
 */
export function OrbitWaveBackdrop() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ribA = `orbit-rib-a-${uid}`;
  const ribB = `orbit-rib-b-${uid}`;
  const ribC = `orbit-rib-c-${uid}`;
  const blurF = `orbit-rib-blur-${uid}`;

  // Deterministic lightweight micro-dot particle stream along left/right arcs
  const dots: Array<{ x: number; y: number; r: number; o: number }> = [];
  for (let i = 0; i < 64; i++) {
    const t = i / 63;
    // Left sweeping arc dots
    const x1 = 40 + t * 540;
    const y1 = 230 + Math.sin(t * 2.6 + 0.3) * 145 + (i % 7) * 9 - 27;
    dots.push({ x: x1, y: y1, r: (i % 3 === 0 ? 1.8 : 1.1), o: 0.18 + (i % 5) * 0.12 });
    // Right sweeping arc dots
    const x2 = 1040 + t * 540;
    const y2 = 430 - Math.sin(t * 2.5 + 0.5) * 210 + (i % 6) * 11 - 30;
    dots.push({ x: x2, y: y2, r: (i % 4 === 0 ? 2 : 1.15), o: 0.2 + (i % 4) * 0.14 });
  }

  return (
    <div className="orbit-ref-backdrop" aria-hidden="true">
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        <defs>
          <linearGradient id={ribA} x1="0" y1="680" x2="1600" y2="160" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--orbit-accent)" stopOpacity="0" />
            <stop offset="22%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.65" />
            <stop offset="52%" stopColor="var(--orbit-accent)" stopOpacity="0.4" />
            <stop offset="80%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.72" />
            <stop offset="100%" stopColor="var(--orbit-text)" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id={ribB} x1="0" y1="220" x2="1600" y2="620" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.12" />
            <stop offset="28%" stopColor="var(--orbit-accent)" stopOpacity="0.48" />
            <stop offset="68%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.58" />
            <stop offset="100%" stopColor="var(--orbit-accent)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={ribC} x1="150" y1="880" x2="1450" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--orbit-accent)" stopOpacity="0.32" />
            <stop offset="50%" stopColor="var(--orbit-accent-soft)" stopOpacity="0.06" />
            <stop offset="100%" stopColor="var(--orbit-accent)" stopOpacity="0.28" />
          </linearGradient>
          <filter id={blurF} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="16" />
          </filter>
        </defs>

        {/* Soft volumetric glass washes */}
        <path
          d="M -120 720 C 260 540, 560 120, 1080 180 C 1340 210, 1520 340, 1720 140 L 1720 420 C 1480 560, 1280 410, 980 440 C 520 485, 280 790, -120 840 Z"
          fill={`url(#${ribC})`}
          opacity="0.42"
          filter={`url(#${blurF})`}
        />
        <path
          d="M -80 64 C 240 290, 480 120, 620 -60 L 220 -60 Z"
          fill="var(--orbit-accent)"
          opacity="0.16"
          filter={`url(#${blurF})`}
        />
        <path
          d="M 1020 880 C 1180 620, 1380 490, 1680 390 L 1680 940 Z"
          fill="var(--orbit-accent)"
          opacity="0.24"
          filter={`url(#${blurF})`}
        />

        {/* Delicate glowing ribbon sweeps */}
        <g filter={`url(#${blurF})`} opacity="0.55">
          <path
            d="M -60 660 C 280 490, 560 220, 1020 160 C 1300 124, 1460 200, 1660 280"
            stroke={`url(#${ribA})`}
            strokeWidth="14"
          />
          <path
            d="M -80 310 C 260 440, 520 620, 960 470 C 1220 380, 1400 220, 1680 110"
            stroke={`url(#${ribB})`}
            strokeWidth="12"
          />
        </g>

        {/* Crisp luminous inner wave lines */}
        <path
          d="M -60 660 C 280 490, 560 220, 1020 160 C 1300 124, 1460 200, 1660 280"
          stroke={`url(#${ribA})`}
          strokeWidth="2.2"
          opacity="0.88"
        />
        <path
          d="M -80 695 C 240 530, 540 280, 1050 230 C 1320 205, 1480 280, 1680 365"
          stroke={`url(#${ribA})`}
          strokeWidth="1.2"
          opacity="0.5"
        />
        <path
          d="M -80 310 C 260 440, 520 620, 960 470 C 1220 380, 1400 220, 1680 110"
          stroke={`url(#${ribB})`}
          strokeWidth="2"
          opacity="0.82"
        />
        <path
          d="M -100 352 C 260 490, 540 660, 990 520 C 1260 436, 1430 290, 1680 190"
          stroke={`url(#${ribB})`}
          strokeWidth="1.1"
          opacity="0.48"
        />
        <path
          d="M -40 845 C 400 710, 820 740, 1200 600 C 1390 530, 1520 430, 1660 360"
          stroke={`url(#${ribA})`}
          strokeWidth="1.4"
          opacity="0.45"
        />

        {/* Upper-left sweeping translucent rim */}
        <path
          d="M -40 260 C 180 280, 390 160, 490 -40"
          stroke={`url(#${ribB})`}
          strokeWidth="1.8"
          opacity="0.65"
        />

        {/* Lower corner sweeping edge */}
        <path
          d="M 1180 920 C 1330 760, 1480 680, 1660 660"
          stroke={`url(#${ribA})`}
          strokeWidth="1.6"
          opacity="0.58"
        />

        {/* Luminous micro-particle streams */}
        <g className="orbit-ref-particles">
          {dots.map((d, i) => (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={d.r}
              fill="var(--orbit-accent-soft)"
              opacity={d.o}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
