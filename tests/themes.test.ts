import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_ORBIT_APPEARANCE,
  DEFAULT_ORBIT_THEME,
  isValidOrbitAppearance,
  isValidOrbitTheme,
  ORBIT_THEMES,
} from '../src/data/themes';
import { TRANSLATIONS } from '../src/data/translations';

const REQUIRED_THEME_IDS = [
  'ocean-blue',
  'midnight-black',
  'burgundy',
  'emerald',
  'violet',
  'silver',
] as const;

const REQUIRED_TOKENS = [
  '--orbit-bg',
  '--orbit-sidebar',
  '--orbit-surface',
  '--orbit-elevated',
  '--orbit-hover',
  '--orbit-glass',
  '--orbit-border',
  '--orbit-text',
  '--orbit-text-secondary',
  '--orbit-text-muted',
  '--orbit-accent',
  '--orbit-accent-strong',
  '--orbit-accent-soft',
  '--orbit-accent-fg',
] as const;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssBlockTokens(css: string, selector: string): Record<string, string> {
  const idx = css.indexOf(selector);
  assert.notEqual(idx, -1, `Missing CSS block selector: ${selector}`);
  const openBrace = css.indexOf('{', idx);
  const closeBrace = css.indexOf('}', openBrace);
  assert.ok(openBrace > -1 && closeBrace > openBrace, `Invalid CSS block for ${selector}`);
  const body = css.slice(openBrace + 1, closeBrace);
  const tokens: Record<string, string> = {};
  for (const match of body.matchAll(/(--orbit-[a-z-]+)\s*:\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

test('default theme is Ocean Blue and default appearance is dark', () => {
  assert.equal(DEFAULT_ORBIT_THEME, 'ocean-blue');
  assert.equal(DEFAULT_ORBIT_APPEARANCE, 'dark');
});

test('all six required ORBIT themes are defined with EN and AR metadata', () => {
  assert.equal(ORBIT_THEMES.length, 6);
  const ids = ORBIT_THEMES.map((item) => item.id);
  for (const requiredId of REQUIRED_THEME_IDS) {
    assert.ok(ids.includes(requiredId), `Missing theme: ${requiredId}`);
    assert.equal(isValidOrbitTheme(requiredId), true);
  }
  assert.equal(isValidOrbitTheme('unknown-theme'), false);
  assert.equal(isValidOrbitAppearance('dark'), true);
  assert.equal(isValidOrbitAppearance('light'), true);
  assert.equal(isValidOrbitAppearance('system'), false);

  for (const theme of ORBIT_THEMES) {
    assert.match(theme.swatch, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(theme.labelEn.trim().length > 0);
    assert.ok(theme.labelAr.trim().length > 0);
    assert.ok(theme.descEn.trim().length > 0);
    assert.ok(theme.descAr.trim().length > 0);
  }
});

test('branding copy uses ORBIT without AI suffix and includes tagline and founder credit', () => {
  assert.equal(TRANSLATIONS.en.tagline, 'Think Smarter. Work Beyond.');
  assert.equal(TRANSLATIONS.ar.tagline, 'Think Smarter. Work Beyond.');
  assert.equal(TRANSLATIONS.en.founderCredit, 'Founded & Developed by Yasser Lotfi');
  assert.ok(TRANSLATIONS.ar.founderCredit.includes('ياسر لطفي'));

  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.ok(indexHtml.includes('ORBIT — Think Smarter. Work Beyond.'));
  assert.ok(!indexHtml.includes('ORBIT AI'));
  assert.ok(indexHtml.includes('family=Inter'));
  assert.ok(indexHtml.includes('IBM+Plex+Sans+Arabic'));
});

test('all 12 theme and appearance CSS blocks define semantic tokens with WCAG AA contrast', () => {
  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
  const darkBase = extractCssBlockTokens(css, 'html[data-theme="ocean-blue"][data-appearance="dark"]');
  const lightBase = extractCssBlockTokens(css, 'html[data-theme="ocean-blue"][data-appearance="light"]');

  for (const themeId of REQUIRED_THEME_IDS) {
    for (const mode of ['dark', 'light'] as const) {
      const selector = `html[data-theme="${themeId}"][data-appearance="${mode}"]`;
      const block = {
        ...(mode === 'dark' ? darkBase : lightBase),
        ...extractCssBlockTokens(css, selector),
      };

      for (const token of REQUIRED_TOKENS) {
        assert.ok(block[token], `Missing token ${token} in ${selector}`);
      }

      const textContrast = contrastRatio(block['--orbit-text'], block['--orbit-bg']);
      assert.ok(
        textContrast >= 4.5,
        `Primary text contrast too low (${textContrast.toFixed(2)}) for ${selector}`
      );

      const accentTextContrast = contrastRatio(block['--orbit-accent-fg'], block['--orbit-accent']);
      assert.ok(
        accentTextContrast >= 4.5,
        `Primary button contrast too low (${accentTextContrast.toFixed(2)}) for ${selector}`
      );

      const softOnSurface = contrastRatio(block['--orbit-accent-soft'], block['--orbit-surface']);
      assert.ok(
        softOnSurface >= 4.5,
        `Accent text on surface contrast too low (${softOnSurface.toFixed(2)}) for ${selector}`
      );
    }
  }
});
