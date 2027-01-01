import { useId } from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { ORBIT_THEMES } from '../data/themes';
import { TranslationSchema } from '../data/translations';
import { Language, OrbitAppearance, OrbitTheme } from '../types/orbit';
import { OrbitSparkIcon, OrbitStarMark } from './OrbitHeroEmblem';

interface MiniPalette {
  bg: string;
  sidebar: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  accentFg: string;
  glow: string;
}

const MINI_PALETTES: Record<OrbitTheme, Record<OrbitAppearance, MiniPalette>> = {
  'ocean-blue': {
    dark: {
      bg: '#050912',
      sidebar: '#081020',
      surface: 'rgba(16, 26, 48, 0.78)',
      border: 'rgba(96, 165, 250, 0.28)',
      text: '#F4F7FC',
      muted: 'rgba(198, 209, 230, 0.55)',
      accent: '#2563EB',
      accentSoft: '#60A5FA',
      accentFg: '#FFFFFF',
      glow: 'rgba(37, 99, 235, 0.34)',
    },
    light: {
      bg: '#F3F7FD',
      sidebar: '#FFFFFF',
      surface: 'rgba(255, 255, 255, 0.9)',
      border: 'rgba(37, 99, 235, 0.22)',
      text: '#090D16',
      muted: 'rgba(51, 65, 85, 0.52)',
      accent: '#2563EB',
      accentSoft: '#1D4ED8',
      accentFg: '#FFFFFF',
      glow: 'rgba(37, 99, 235, 0.16)',
    },
  },
  burgundy: {
    dark: {
      bg: '#0C0509',
      sidebar: '#14090F',
      surface: 'rgba(31, 14, 23, 0.8)',
      border: 'rgba(229, 138, 167, 0.28)',
      text: '#FAF4F6',
      muted: 'rgba(223, 203, 211, 0.55)',
      accent: '#812D49',
      accentSoft: '#E58AA7',
      accentFg: '#FFFFFF',
      glow: 'rgba(155, 55, 89, 0.38)',
    },
    light: {
      bg: '#FAF5F7',
      sidebar: '#FFFFFF',
      surface: 'rgba(255, 255, 255, 0.92)',
      border: 'rgba(129, 45, 73, 0.22)',
      text: '#1F1117',
      muted: 'rgba(75, 51, 61, 0.52)',
      accent: '#812D49',
      accentSoft: '#812D49',
      accentFg: '#FFFFFF',
      glow: 'rgba(129, 45, 73, 0.15)',
    },
  },
  emerald: {
    dark: {
      bg: '#050D0A',
      sidebar: '#081510',
      surface: 'rgba(12, 31, 24, 0.8)',
      border: 'rgba(93, 211, 164, 0.26)',
      text: '#F2FAF6',
      muted: 'rgba(197, 221, 211, 0.55)',
      accent: '#16865C',
      accentSoft: '#5DD3A4',
      accentFg: '#FFFFFF',
      glow: 'rgba(22, 134, 92, 0.36)',
    },
    light: {
      bg: '#F2F9F6',
      sidebar: '#FFFFFF',
      surface: 'rgba(255, 255, 255, 0.92)',
      border: 'rgba(22, 134, 92, 0.22)',
      text: '#0D1F19',
      muted: 'rgba(44, 74, 63, 0.52)',
      accent: '#16865C',
      accentSoft: '#0F6B48',
      accentFg: '#FFFFFF',
      glow: 'rgba(22, 134, 92, 0.14)',
    },
  },
  silver: {
    // Royal Gold (persisted under ID 'silver' for backwards compatibility)
    dark: {
      bg: '#0A0704',
      sidebar: '#120D07',
      surface: 'rgba(30, 22, 11, 0.82)',
      border: 'rgba(232, 198, 117, 0.3)',
      text: '#FAF6EE',
      muted: 'rgba(222, 210, 188, 0.56)',
      accent: '#B58A32',
      accentSoft: '#E8C675',
      accentFg: '#090D16',
      glow: 'rgba(181, 138, 50, 0.36)',
    },
    light: {
      bg: '#FAF6EE',
      sidebar: '#FFFFFF',
      surface: 'rgba(255, 255, 255, 0.92)',
      border: 'rgba(181, 138, 50, 0.26)',
      text: '#1A140B',
      muted: 'rgba(70, 58, 36, 0.54)',
      accent: '#B58A32',
      accentSoft: '#7A5810',
      accentFg: '#090D16',
      glow: 'rgba(181, 138, 50, 0.18)',
    },
  },
  violet: {
    dark: {
      bg: '#080612',
      sidebar: '#0E0B1A',
      surface: 'rgba(24, 18, 44, 0.82)',
      border: 'rgba(181, 156, 242, 0.28)',
      text: '#F5F3FC',
      muted: 'rgba(208, 201, 230, 0.55)',
      accent: '#7955C9',
      accentSoft: '#B59CF2',
      accentFg: '#FFFFFF',
      glow: 'rgba(121, 85, 201, 0.38)',
    },
    light: {
      bg: '#F6F4FB',
      sidebar: '#FFFFFF',
      surface: 'rgba(255, 255, 255, 0.92)',
      border: 'rgba(121, 85, 201, 0.22)',
      text: '#161124',
      muted: 'rgba(60, 50, 86, 0.54)',
      accent: '#7955C9',
      accentSoft: '#5C3DA3',
      accentFg: '#FFFFFF',
      glow: 'rgba(121, 85, 201, 0.15)',
    },
  },
  'midnight-black': {
    dark: {
      bg: '#04060A',
      sidebar: '#090C12',
      surface: 'rgba(17, 21, 30, 0.84)',
      border: 'rgba(203, 213, 225, 0.24)',
      text: '#F8FAFC',
      muted: 'rgba(203, 213, 225, 0.52)',
      accent: '#AEB8C7',
      accentSoft: '#E2E8F0',
      accentFg: '#090D16',
      glow: 'rgba(174, 184, 199, 0.26)',
    },
    light: {
      bg: '#F4F5F8',
      sidebar: '#FFFFFF',
      surface: 'rgba(255, 255, 255, 0.94)',
      border: 'rgba(9, 13, 22, 0.16)',
      text: '#090D16',
      muted: 'rgba(39, 48, 63, 0.54)',
      accent: '#090D16',
      accentSoft: '#334155',
      accentFg: '#FFFFFF',
      glow: 'rgba(15, 23, 42, 0.1)',
    },
  },
};

function MiniOrbitPreview({
  themeId,
  appearance,
  selected,
  isRtl,
  selectedLabel,
}: {
  themeId: OrbitTheme;
  appearance: OrbitAppearance;
  selected: boolean;
  isRtl: boolean;
  selectedLabel: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const p = MINI_PALETTES[themeId][appearance];
  const waveGradA = `mini-wa-${uid}`;
  const waveGradB = `mini-wb-${uid}`;
  const glowFilter = `mini-gf-${uid}`;

  return (
    <div
      className="orbit-theme-mini-stage w-full aspect-[16/10] border-b flex"
      style={{
        background: `radial-gradient(ellipse 72% 68% at 54% 44%, ${p.glow}, transparent 72%), radial-gradient(ellipse 46% 52% at 92% 82%, ${p.glow}, transparent 74%), ${p.bg}`,
        borderColor: p.border,
      }}
      aria-hidden="true"
    >
      {/* Sweeping Luminous Orbital Ribbon Backdrop */}
      <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        className="orbit-theme-mini-wave absolute inset-0 w-full h-full pointer-events-none"
      >
        <defs>
          <linearGradient id={waveGradA} x1="0" y1="150" x2="320" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={p.accent} stopOpacity="0" />
            <stop offset="30%" stopColor={p.accentSoft} stopOpacity="0.82" />
            <stop offset="72%" stopColor={p.accent} stopOpacity="0.55" />
            <stop offset="100%" stopColor={p.accentSoft} stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id={waveGradB} x1="0" y1="70" x2="320" y2="165" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={p.accentSoft} stopOpacity="0.12" />
            <stop offset="48%" stopColor={p.accent} stopOpacity="0.6" />
            <stop offset="86%" stopColor={p.accentSoft} stopOpacity="0.72" />
            <stop offset="100%" stopColor={p.accent} stopOpacity="0" />
          </linearGradient>
          <filter id={glowFilter} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
        <g filter={`url(#${glowFilter})`} opacity={appearance === 'dark' ? '0.65' : '0.32'}>
          <path d="M -12 152 C 66 112, 140 50, 224 44 C 276 40, 304 60, 336 74" stroke={`url(#${waveGradA})`} strokeWidth="5" />
          <path d="M -14 78 C 72 108, 130 144, 212 108 C 266 86, 294 56, 336 32" stroke={`url(#${waveGradB})`} strokeWidth="4" />
        </g>
        <path d="M -12 152 C 66 112, 140 50, 224 44 C 276 40, 304 60, 336 74" stroke={`url(#${waveGradA})`} strokeWidth="1.2" opacity={appearance === 'dark' ? '0.92' : '0.5'} />
        <path d="M -14 78 C 72 108, 130 144, 212 108 C 266 86, 294 56, 336 32" stroke={`url(#${waveGradB})`} strokeWidth="1" opacity={appearance === 'dark' ? '0.8' : '0.42'} />
        <circle cx="88" cy="112" r="1.2" fill={p.accentSoft} opacity="0.65" />
        <circle cx="110" cy="98" r="0.9" fill={p.accentSoft} opacity="0.45" />
        <circle cx="242" cy="84" r="1.1" fill={p.accentSoft} opacity="0.6" />
        <circle cx="268" cy="70" r="0.9" fill={p.accentSoft} opacity="0.5" />
        <circle cx="286" cy="58" r="1.3" fill={p.accentSoft} opacity="0.7" />
      </svg>

      {/* Miniature Left (or Right in RTL) Vertical Icon Rail */}
      <div
        className="relative z-10 w-[26px] shrink-0 flex flex-col items-center justify-center gap-2 py-3 border-e"
        style={{ backgroundColor: p.sidebar, borderColor: p.border }}
      >
        <span
          className="w-[16px] h-[16px] rounded-[5px] flex items-center justify-center"
          style={{
            background: `linear-gradient(155deg, ${p.accentSoft}, ${p.accent})`,
            boxShadow: appearance === 'dark' ? `0 3px 10px ${p.glow}` : 'none',
          }}
        >
          <span className="w-1.5 h-1.5 rounded-[1.5px]" style={{ backgroundColor: p.accentFg }} />
        </span>
        {[0, 1, 2, 3].map((dot) => (
          <span
            key={dot}
            className="w-2.5 h-2 rounded-[2px]"
            style={{ backgroundColor: p.muted, opacity: 0.45 }}
          />
        ))}
      </div>

      {/* Miniature Main Canvas */}
      <div className="relative z-10 flex-1 flex flex-col justify-between p-2.5 min-w-0">
        {/* Mini Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1">
            <span
              className="w-2.5 h-2.5 rounded-full border"
              style={{ borderColor: p.accentSoft, backgroundColor: p.glow }}
            />
            <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: p.text, opacity: 0.85 }} />
          </span>
          <span className="flex items-center gap-1">
            {selected ? (
              <span
                className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold inline-flex items-center gap-0.5 leading-none"
                style={{ backgroundColor: p.accent, color: p.accentFg }}
              >
                <Check className="w-2.5 h-2.5" strokeWidth={3} />
                <span>{selectedLabel}</span>
              </span>
            ) : (
              <>
                <span className="h-2.5 w-6 rounded-full" style={{ backgroundColor: p.muted, opacity: 0.3 }} />
                <span
                  className="h-3 w-9 rounded-full border"
                  style={{ backgroundColor: p.surface, borderColor: p.border }}
                />
              </>
            )}
          </span>
        </div>

        {/* Mini Centered Orbital Emblem + ORBIT Wordmark + Pill Composer */}
        <div className="flex flex-col items-center my-auto py-1">
          <svg viewBox="0 0 64 50" fill="none" className="w-8 h-6">
            <g transform="rotate(-38 32 25)">
              <ellipse cx="32" cy="25" rx="23" ry="9" stroke={p.accentSoft} strokeWidth="2.4" opacity="0.95" />
            </g>
            <path
              d="M32 9 L34.4 22.6 L48 25 L34.4 27.4 L32 41 L29.6 27.4 L16 25 L29.6 22.6 Z"
              fill={p.text}
            />
          </svg>
          <span
            className="font-display text-[9px] font-semibold tracking-[0.26em] leading-none mt-0.5"
            style={{ color: p.text }}
          >
            ORBIT
          </span>
          <span
            className="h-1.5 w-24 rounded-full mt-1.5"
            style={{
              background: `linear-gradient(90deg, ${p.text} 0%, ${p.accentSoft} 55%, ${p.text} 100%)`,
              opacity: 0.88,
            }}
          />

          {/* Mini Pill Prompt Bar */}
          <div
            className="mt-2.5 w-[80%] h-[18px] rounded-full border flex items-center justify-between px-1.5"
            style={{
              backgroundColor: p.surface,
              borderColor: p.border,
              boxShadow: appearance === 'dark' ? `0 4px 16px -4px ${p.glow}` : 'none',
            }}
          >
            <span className="flex items-center gap-1 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: p.accentSoft }} />
              <span className="h-1 w-12 rounded-full" style={{ backgroundColor: p.muted, opacity: 0.65 }} />
            </span>
            <span
              className="w-3 h-3 rounded-full shrink-0 flex items-center justify-center"
              style={{
                background: `linear-gradient(135deg, ${p.accentSoft}, ${p.accent})`,
                boxShadow: appearance === 'dark' ? `0 0 8px ${p.glow}` : 'none',
              }}
            />
          </div>
        </div>

        {/* Mini 4-Card Capability Dock */}
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-[26px] rounded-[6px] border p-1.5 flex flex-col justify-between"
              style={{
                background: `linear-gradient(160deg, ${p.glow}, transparent 75%), ${p.surface}`,
                borderColor: p.border,
              }}
            >
              <span
                className="w-2 h-2 rounded-[2px]"
                style={{ backgroundColor: idx === 0 && !isRtl ? p.accentSoft : p.muted, opacity: 0.75 }}
              />
              <span className="h-1 w-4/5 rounded-full" style={{ backgroundColor: p.text, opacity: 0.45 }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface ThemeGalleryProps {
  t: TranslationSchema;
  language: Language;
  theme: OrbitTheme;
  appearance: OrbitAppearance;
  onSelectTheme: (theme: OrbitTheme) => void;
  onSelectAppearance: (appearance: OrbitAppearance) => void;
}

export function ThemeGallery({
  t,
  language,
  theme,
  appearance,
  onSelectTheme,
  onSelectAppearance,
}: ThemeGalleryProps) {
  const isRtl = language === 'ar';
  const activeDef = ORBIT_THEMES.find((item) => item.id === theme) ?? ORBIT_THEMES[0];
  const activeLabel = isRtl ? activeDef.labelAr : activeDef.labelEn;
  const selectedBadge = isRtl ? 'مفعّلة' : 'Active';

  return (
    <section
      id="workspace-panel-appearance"
      role="tabpanel"
      aria-labelledby="workspace-tab-appearance"
      className="space-y-6 animate-fade-up"
    >
      {/* Mode Switch & Active Theme Summary Header */}
      <div className="p-5 sm:p-6 rounded-2xl orbit-surface flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--orbit-text)]">
              {isRtl ? 'معرض السمات المرئي' : 'Visual Theme Gallery'}
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--orbit-accent-tint)] text-[11.5px] font-medium text-[var(--orbit-accent-soft)]">
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: activeDef.swatch }}
                aria-hidden="true"
              />
              <span>{activeLabel}</span>
              <span dir="ltr" className="font-mono text-[10.5px] opacity-80">{activeDef.swatch}</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--orbit-text-muted)] max-w-2xl leading-relaxed">
            {isRtl
              ? 'معاينة مصغّرة حقيقية لواجهة ORBIT لكل سمة. اضغط على أي بطاقة لتطبيقها فوراً مع حفظ اختيارك تلقائياً.'
              : 'Realistic miniature previews of the ORBIT workspace for every palette. Select any card to apply it instantly and save automatically.'}
          </p>
        </div>

        {/* Dedicated Dark / Light Appearance Control */}
        <div
          role="radiogroup"
          aria-label={t.workspace.modeLabel}
          className="inline-flex p-1 rounded-xl orbit-segmented self-start lg:self-auto shrink-0"
        >
          <button
            type="button"
            role="radio"
            aria-checked={appearance === 'dark'}
            onClick={() => onSelectAppearance('dark')}
            className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all cursor-pointer orbit-focus-ring ${
              appearance === 'dark'
                ? 'orbit-btn-primary'
                : 'text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)]'
            }`}
          >
            <Moon className="w-4 h-4 shrink-0" />
            <span>{t.workspace.modeDark}</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={appearance === 'light'}
            onClick={() => onSelectAppearance('light')}
            className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all cursor-pointer orbit-focus-ring ${
              appearance === 'light'
                ? 'orbit-btn-primary'
                : 'text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)]'
            }`}
          >
            <Sun className="w-4 h-4 shrink-0" />
            <span>{t.workspace.modeLight}</span>
          </button>
        </div>
      </div>

      {/* 6-Theme Miniature ORBIT Interface Gallery */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)]">
            {t.workspace.themeLabel} · <span className="font-mono text-xs text-[var(--orbit-text-muted)]">6</span>
          </h3>
          <span className="text-xs text-[var(--orbit-text-muted)]">
            {t.workspace.appearanceSaved}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {ORBIT_THEMES.map((item) => {
            const selected = theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-theme-card={item.id}
                data-selected={selected ? 'true' : 'false'}
                aria-pressed={selected}
                onClick={() => onSelectTheme(item.id)}
                className="orbit-theme-card group rounded-2xl overflow-hidden text-start cursor-pointer orbit-focus-ring flex flex-col"
              >
                <MiniOrbitPreview
                  themeId={item.id}
                  appearance={appearance}
                  selected={selected}
                  isRtl={isRtl}
                  selectedLabel={selectedBadge}
                />

                {/* Refined Palette Identity Footer */}
                <div className="p-4 flex items-center justify-between gap-3 w-full">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center shrink-0" aria-hidden="true">
                      <span
                        className="w-6 h-6 rounded-full border border-white/20 shadow-sm"
                        style={{
                          background: `linear-gradient(135deg, ${item.secondarySwatch} 0%, ${item.swatch} 65%)`,
                        }}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--orbit-text)] truncate">
                          {isRtl ? item.labelAr : item.labelEn}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--orbit-text-muted)] truncate mt-0.5">
                        {isRtl ? item.descAr : item.descEn}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span dir="ltr" className="hidden xl:inline text-[11px] font-mono tabular-nums text-[var(--orbit-text-muted)]">
                      {item.swatch}
                    </span>
                    {selected ? (
                      <span className="w-6 h-6 rounded-full orbit-btn-primary flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                      </span>
                    ) : (
                      <span
                        className="w-6 h-6 rounded-full border border-[var(--orbit-border-strong)] group-hover:border-[var(--orbit-accent-soft)] transition-colors shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Atmosphere Showcase Banner (Adapts Instantly to Active Theme & Mode) */}
      <div className="orbit-live-atmosphere rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <svg
          viewBox="0 0 800 220"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
        >
          <path
            d="M -20 185 C 180 120, 360 30, 560 45 C 675 54, 745 85, 825 40"
            stroke="var(--orbit-accent-soft)"
            strokeWidth="1.6"
          />
          <path
            d="M -20 120 C 200 180, 420 140, 640 72 C 725 46, 780 65, 825 90"
            stroke="var(--orbit-accent)"
            strokeWidth="1.2"
          />
        </svg>

        <div className="relative z-10 flex items-start sm:items-center gap-4 min-w-0">
          <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-[var(--orbit-bg)]/70 border border-[var(--orbit-border-strong)] items-center justify-center shrink-0">
            <OrbitStarMark size={30} />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--orbit-accent-soft)]">
              <OrbitSparkIcon size={12} />
              <span>{t.workspace.livePreviewLabel}</span>
            </div>
            <div dir="ltr" className="font-display text-lg font-semibold text-[var(--orbit-text)] w-fit">
              {t.workspace.livePreviewTitle}
            </div>
            <p className="text-xs sm:text-sm text-[var(--orbit-text-secondary)] max-w-2xl leading-relaxed">
              {t.workspace.livePreviewBody}
            </p>
          </div>
        </div>

        <span className="relative z-10 min-h-[42px] px-5 rounded-full orbit-ref-send-btn text-xs sm:text-sm font-semibold inline-flex items-center justify-center whitespace-nowrap self-start sm:self-auto shrink-0 select-none">
          {t.workspace.livePreviewAction}
        </span>
      </div>
    </section>
  );
}
