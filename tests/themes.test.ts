import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_UI_THEME,
  getThemeWindowBackground,
  isValidUiTheme,
  normalizeUiTheme,
  resolveThemeFromSearch,
  UI_THEME_OPTIONS,
} from '../src/shared/themes';

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function parseCssColor(value: string, backdrop?: [number, number, number]): [number, number, number] {
  const trimmed = value.trim();
  if (HEX_COLOR_PATTERN.test(trimmed)) {
    return parseHexRgb(trimmed);
  }
  const tripletMatch = trimmed.match(/^(\d+)\s+(\d+)\s+(\d+)$/);
  if (tripletMatch) {
    return [Number(tripletMatch[1]), Number(tripletMatch[2]), Number(tripletMatch[3])];
  }
  const rgbSlashMatch = trimmed.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([0-9.]+)\s*\)$/);
  if (rgbSlashMatch) {
    const fg: [number, number, number] = [
      Number(rgbSlashMatch[1]),
      Number(rgbSlashMatch[2]),
      Number(rgbSlashMatch[3]),
    ];
    const alpha = Number(rgbSlashMatch[4]);
    if (!backdrop) return fg;
    return [
      Math.round(fg[0] * alpha + backdrop[0] * (1 - alpha)),
      Math.round(fg[1] * alpha + backdrop[1] * (1 - alpha)),
      Math.round(fg[2] * alpha + backdrop[2] * (1 - alpha)),
    ];
  }
  const rgbaMatch = trimmed.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/);
  if (rgbaMatch) {
    const fg: [number, number, number] = [
      Number(rgbaMatch[1]),
      Number(rgbaMatch[2]),
      Number(rgbaMatch[3]),
    ];
    const alpha = Number(rgbaMatch[4]);
    if (!backdrop) return fg;
    return [
      Math.round(fg[0] * alpha + backdrop[0] * (1 - alpha)),
      Math.round(fg[1] * alpha + backdrop[1] * (1 - alpha)),
      Math.round(fg[2] * alpha + backdrop[2] * (1 - alpha)),
    ];
  }
  throw new Error(`Unsupported CSS color format: ${value}`);
}

function extractThemeTokens(css: string, themeId: 'tuxedo' | 'dossier' | 'silver-birch'): Record<string, string> {
  const selector = `html[data-theme='${themeId}']`;
  const startIdx = css.indexOf(selector);
  if (startIdx === -1) throw new Error(`Missing CSS block for ${selector}`);
  const openBrace = css.indexOf('{', startIdx);
  const closeBrace = css.indexOf('}', openBrace);
  const body = css.slice(openBrace + 1, closeBrace);
  const tokens: Record<string, string> = {};
  for (const match of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(rgbA: [number, number, number], rgbB: [number, number, number]): number {
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Visual theme registry & metadata', () => {
  it('exposes three distinct curated themes with valid hex swatches and matching window backgrounds', () => {
    expect(DEFAULT_UI_THEME).toBe('tuxedo');
    expect(UI_THEME_OPTIONS).toHaveLength(3);

    const ids = UI_THEME_OPTIONS.map((t) => t.id);
    expect(new Set(ids)).toEqual(new Set(['dossier', 'silver-birch', 'tuxedo']));

    const backgrounds = new Set<string>();
    for (const option of UI_THEME_OPTIONS) {
      expect(option.name.trim().length).toBeGreaterThan(0);
      expect(option.modeLabel.trim().length).toBeGreaterThan(0);
      expect(option.description.trim().length).toBeGreaterThan(0);
      expect(option.windowBackground).toMatch(HEX_COLOR_PATTERN);
      expect(option.windowBackground).toBe(getThemeWindowBackground(option.id));
      backgrounds.add(option.windowBackground);

      for (const swatchColor of Object.values(option.swatches)) {
        expect(swatchColor).toMatch(HEX_COLOR_PATTERN);
      }
    }

    // Each visual theme uses a distinct launch background color
    expect(backgrounds.size).toBe(3);
  });

  it('resolves exact spec launch window backgrounds and falls back to tuxedo for unknown themes', () => {
    expect(getThemeWindowBackground('tuxedo')).toBe('#0F1114');
    expect(getThemeWindowBackground('dossier')).toBe('#F5F3EE');
    expect(getThemeWindowBackground('silver-birch')).toBe('#9DA6B0');
    expect(getThemeWindowBackground('unknown')).toBe('#0F1114');
    expect(getThemeWindowBackground(undefined)).toBe('#0F1114');
  });

  it('validates and normalizes theme identifiers safely to tuxedo default', () => {
    expect(isValidUiTheme('tuxedo')).toBe(true);
    expect(isValidUiTheme('dossier')).toBe(true);
    expect(isValidUiTheme('silver-birch')).toBe(true);
    expect(isValidUiTheme('dark')).toBe(false);
    expect(isValidUiTheme('')).toBe(false);
    expect(isValidUiTheme(null)).toBe(false);

    expect(normalizeUiTheme('dossier')).toBe('dossier');
    expect(normalizeUiTheme('silver-birch')).toBe('silver-birch');
    expect(normalizeUiTheme('tuxedo')).toBe('tuxedo');
    expect(normalizeUiTheme(undefined)).toBe('tuxedo');
    expect(normalizeUiTheme(null)).toBe('tuxedo');
    expect(normalizeUiTheme('invalid-theme')).toBe('tuxedo');
  });

  it('resolves the initial startup theme from window query search parameters', () => {
    expect(resolveThemeFromSearch('?theme=dossier')).toBe('dossier');
    expect(resolveThemeFromSearch('?theme=silver-birch')).toBe('silver-birch');
    expect(resolveThemeFromSearch('?foo=bar&theme=dossier')).toBe('dossier');
    expect(resolveThemeFromSearch('?theme=unknown')).toBe('tuxedo');
    expect(resolveThemeFromSearch('')).toBe('tuxedo');
  });

  it('uses darkened high-contrast text swatches for Dossier and DB5 Silver Birch while preserving Silver Birch sidebar and Tuxedo colors', () => {
    const dossier = UI_THEME_OPTIONS.find((t) => t.id === 'dossier')!;
    const silverBirch = UI_THEME_OPTIONS.find((t) => t.id === 'silver-birch')!;
    const tuxedo = UI_THEME_OPTIONS.find((t) => t.id === 'tuxedo')!;

    // Dossier: noticeably darker ink on white cards, warm parchment canvas, and warm sidebar
    expect(contrastRatio(parseHexRgb(dossier.swatches.text), parseHexRgb(dossier.swatches.card))).toBeGreaterThanOrEqual(18);
    expect(contrastRatio(parseHexRgb(dossier.swatches.text), parseHexRgb(dossier.swatches.canvas))).toBeGreaterThanOrEqual(16);
    expect(contrastRatio(parseHexRgb(dossier.swatches.secondaryText), parseHexRgb(dossier.swatches.card))).toBeGreaterThanOrEqual(9.5);
    expect(contrastRatio(parseHexRgb(dossier.swatches.secondaryText), parseHexRgb(dossier.swatches.canvas))).toBeGreaterThanOrEqual(8.5);
    expect(contrastRatio(parseHexRgb(dossier.swatches.sidebarText), parseHexRgb(dossier.swatches.sidebar))).toBeGreaterThanOrEqual(15);
    expect(contrastRatio(parseHexRgb(dossier.swatches.positive), parseHexRgb(dossier.swatches.canvas))).toBeGreaterThanOrEqual(7);

    // DB5 Silver Birch: deeply darkened ink on metallic pewter cards and silver canvas
    expect(contrastRatio(parseHexRgb(silverBirch.swatches.text), parseHexRgb(silverBirch.swatches.card))).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(parseHexRgb(silverBirch.swatches.text), parseHexRgb(silverBirch.swatches.canvas))).toBeGreaterThanOrEqual(7.5);
    expect(contrastRatio(parseHexRgb(silverBirch.swatches.secondaryText), parseHexRgb(silverBirch.swatches.card))).toBeGreaterThanOrEqual(8.5);
    expect(contrastRatio(parseHexRgb(silverBirch.swatches.secondaryText), parseHexRgb(silverBirch.swatches.canvas))).toBeGreaterThanOrEqual(5.5);
    expect(contrastRatio(parseHexRgb(silverBirch.swatches.positive), parseHexRgb(silverBirch.swatches.card))).toBeGreaterThanOrEqual(7);

    // DB5 Silver Birch dark gunmetal sidebar keeps light-on-dark typography unchanged
    expect(silverBirch.swatches.sidebar).toBe('#4B535E');
    expect(silverBirch.swatches.sidebarText).toBe('#E8EDF2');
    expect(relativeLuminance(parseHexRgb(silverBirch.swatches.sidebarText))).toBeGreaterThan(
      relativeLuminance(parseHexRgb(silverBirch.swatches.sidebar)),
    );
    expect(
      contrastRatio(parseHexRgb(silverBirch.swatches.sidebarText), parseHexRgb(silverBirch.swatches.sidebar)),
    ).toBeGreaterThanOrEqual(6.5);

    // Tuxedo dark-mode swatches remain unchanged
    expect(tuxedo.swatches).toEqual({
      canvas: '#0F1114',
      sidebar: '#0B0D10',
      sidebarText: '#F4F2ED',
      card: '#161A1F',
      border: '#2B313A',
      text: '#F4F2ED',
      secondaryText: '#A7B1B7',
      accent: '#C9A84C',
      positive: '#34D399',
    });
  });

  it('enforces high-contrast CSS tokens for Dossier and DB5 Silver Birch in sync with swatches while leaving Silver Birch sidebar and Tuxedo unchanged', () => {
    const cssPath = path.resolve(process.cwd(), 'src/renderer/index.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    const dossierCss = extractThemeTokens(css, 'dossier');
    const silverBirchCss = extractThemeTokens(css, 'silver-birch');
    const tuxedoCss = extractThemeTokens(css, 'tuxedo');

    const dossierMeta = UI_THEME_OPTIONS.find((t) => t.id === 'dossier')!;
    const silverBirchMeta = UI_THEME_OPTIONS.find((t) => t.id === 'silver-birch')!;

    // --- Dossier CSS tokens ---
    const dCanvas = parseCssColor(dossierCss['--color-obsidian']);
    const dCard = parseCssColor(dossierCss['--color-obsidian-surface']);
    const dTableHead = parseCssColor(dossierCss['--table-head-bg']);
    const dInputBg = parseCssColor(dossierCss['--input-bg']);
    const dSidebarBg = parseCssColor(dossierCss['--sidebar-bg']);

    expect(contrastRatio(parseCssColor(dossierCss['--color-ivory']), dCanvas)).toBeGreaterThanOrEqual(16);
    expect(contrastRatio(parseCssColor(dossierCss['--color-ivory-muted']), dCanvas)).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(parseCssColor(dossierCss['--color-silver']), dTableHead)).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(parseCssColor(dossierCss['--color-silver-muted']), dCanvas)).toBeGreaterThanOrEqual(8.5);
    expect(contrastRatio(parseCssColor(dossierCss['--color-gold-light']), dCanvas)).toBeGreaterThanOrEqual(7.5);
    expect(contrastRatio(parseCssColor(dossierCss['--color-gold-text']), dCanvas)).toBeGreaterThanOrEqual(6.5);
    expect(contrastRatio(parseCssColor(dossierCss['--sidebar-text']), dSidebarBg)).toBeGreaterThanOrEqual(15);
    expect(contrastRatio(parseCssColor(dossierCss['--sidebar-nav-text']), dSidebarBg)).toBeGreaterThanOrEqual(10);
    expect(contrastRatio(parseCssColor(dossierCss['--sidebar-text-muted']), dSidebarBg)).toBeGreaterThanOrEqual(7.5);
    expect(contrastRatio(parseCssColor(dossierCss['--sidebar-accent']), dSidebarBg)).toBeGreaterThanOrEqual(6);
    expect(contrastRatio(parseCssColor(dossierCss['--status-draft-text']), dCard)).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(parseCssColor(dossierCss['--status-sent-text']), dCard)).toBeGreaterThanOrEqual(8);
    expect(contrastRatio(parseCssColor(dossierCss['--status-paid-text']), dCard)).toBeGreaterThanOrEqual(7.5);
    expect(dossierCss['--input-placeholder']).toBeDefined();
    expect(
      contrastRatio(parseCssColor(dossierCss['--input-placeholder'], dInputBg), dInputBg),
    ).toBeGreaterThanOrEqual(6);

    // Dossier CSS tokens stay in sync with Settings preview swatches
    expect(rgbToHex(parseCssColor(dossierCss['--color-ivory']))).toBe(dossierMeta.swatches.text);
    expect(rgbToHex(parseCssColor(dossierCss['--color-silver-muted']))).toBe(dossierMeta.swatches.secondaryText);
    expect(rgbToHex(parseCssColor(dossierCss['--sidebar-text']))).toBe(dossierMeta.swatches.sidebarText);
    expect(rgbToHex(parseCssColor(dossierCss['--color-gold']))).toBe(dossierMeta.swatches.accent);
    expect(rgbToHex(parseCssColor(dossierCss['--color-positive']))).toBe(dossierMeta.swatches.positive);

    // --- DB5 Silver Birch CSS tokens ---
    const sCanvas = parseCssColor(silverBirchCss['--color-obsidian']);
    const sCard = parseCssColor(silverBirchCss['--color-obsidian-surface']);
    const sTableHead = parseCssColor(silverBirchCss['--table-head-bg']);
    const sInputBg = parseCssColor(silverBirchCss['--input-bg']);

    expect(contrastRatio(parseCssColor(silverBirchCss['--color-ivory']), sCard)).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-ivory']), sCanvas)).toBeGreaterThanOrEqual(7.5);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-ivory-muted']), sCanvas)).toBeGreaterThanOrEqual(6.8);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-silver']), sTableHead)).toBeGreaterThanOrEqual(8);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-silver']), sCanvas)).toBeGreaterThanOrEqual(6.3);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-silver-muted']), sCard)).toBeGreaterThanOrEqual(8.5);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-silver-muted']), sCanvas)).toBeGreaterThanOrEqual(5.5);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-gold-light']), sCard)).toBeGreaterThanOrEqual(7.5);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-gold-text']), sCard)).toBeGreaterThanOrEqual(8);
    expect(contrastRatio(parseCssColor(silverBirchCss['--color-gold-text']), sCanvas)).toBeGreaterThanOrEqual(5.2);
    expect(contrastRatio(parseCssColor(silverBirchCss['--status-draft-text']), sCard)).toBeGreaterThanOrEqual(10);
    expect(contrastRatio(parseCssColor(silverBirchCss['--status-sent-text']), sCard)).toBeGreaterThanOrEqual(8);
    expect(contrastRatio(parseCssColor(silverBirchCss['--status-paid-text']), sCard)).toBeGreaterThanOrEqual(7);
    expect(silverBirchCss['--input-placeholder']).toBeDefined();
    expect(
      contrastRatio(parseCssColor(silverBirchCss['--input-placeholder'], sInputBg), sInputBg),
    ).toBeGreaterThanOrEqual(6.5);

    // DB5 Silver Birch CSS tokens stay in sync with Settings preview swatches
    expect(rgbToHex(parseCssColor(silverBirchCss['--color-ivory']))).toBe(silverBirchMeta.swatches.text);
    expect(rgbToHex(parseCssColor(silverBirchCss['--color-silver-muted']))).toBe(silverBirchMeta.swatches.secondaryText);
    expect(rgbToHex(parseCssColor(silverBirchCss['--color-positive']))).toBe(silverBirchMeta.swatches.positive);

    // DB5 Silver Birch dark gunmetal sidebar tokens remain light-on-dark unchanged
    expect(silverBirchCss['--sidebar-bg']).toBe('75 83 94');
    expect(silverBirchCss['--sidebar-text']).toBe('232 237 242');
    expect(silverBirchCss['--sidebar-nav-text']).toBe('232 237 242');
    expect(silverBirchCss['--sidebar-text-muted']).toBe('194 203 213');
    expect(silverBirchCss['--sidebar-accent']).toBe('224 196 122');
    expect(silverBirchCss['--sidebar-active-text']).toBe('235 212 146');

    // Tuxedo dark-mode CSS tokens remain unchanged
    expect(tuxedoCss['--color-obsidian']).toBe('15 17 20');
    expect(tuxedoCss['--color-ivory']).toBe('244 242 237');
    expect(tuxedoCss['--color-ivory-muted']).toBe('184 180 172');
    expect(tuxedoCss['--color-gold']).toBe('201 168 76');
    expect(tuxedoCss['--color-gold-light']).toBe('222 192 106');
    expect(tuxedoCss['--color-gold-text']).toBe('201 168 76');
    expect(tuxedoCss['--color-silver']).toBe('167 177 183');
    expect(tuxedoCss['--color-silver-muted']).toBe('110 119 129');
    expect(tuxedoCss['--sidebar-bg']).toBe('11 13 16');
    expect(tuxedoCss['--sidebar-text']).toBe('244 242 237');
    expect(tuxedoCss['--status-draft-text']).toBe('#a7b1b7');
    expect(tuxedoCss['--status-sent-text']).toBe('#dec06a');
    expect(tuxedoCss['--status-paid-text']).toBe('#6ee7b7');
  });
});
