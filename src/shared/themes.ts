import type { UiTheme } from './types';

export const DEFAULT_UI_THEME: UiTheme = 'tuxedo';

const THEME_WINDOW_BACKGROUNDS: Record<UiTheme, string> = {
  tuxedo: '#0F1114',
  dossier: '#F5F3EE',
  'silver-birch': '#9DA6B0',
};

export interface UiThemeSwatches {
  canvas: string;
  sidebar: string;
  sidebarText: string;
  card: string;
  border: string;
  text: string;
  secondaryText: string;
  accent: string;
  positive: string;
}

export interface UiThemeMetadata {
  id: UiTheme;
  name: string;
  modeLabel: string;
  description: string;
  windowBackground: string;
  swatches: UiThemeSwatches;
}

export const UI_THEME_OPTIONS: readonly UiThemeMetadata[] = [
  {
    id: 'dossier',
    name: 'Dossier',
    modeLabel: 'Light Mode',
    description: 'Warm archival parchment, crisp white cards, antique brass & British Racing Green.',
    windowBackground: THEME_WINDOW_BACKGROUNDS.dossier,
    swatches: {
      canvas: '#F5F3EE',
      sidebar: '#ECE8DF',
      sidebarText: '#0D1014',
      card: '#FFFFFF',
      border: '#DDD7CB',
      text: '#0D1014',
      secondaryText: '#44413A',
      accent: '#8C6D26',
      positive: '#135841',
    },
  },
  {
    id: 'silver-birch',
    name: 'DB5 Silver Birch',
    modeLabel: 'Mid-Tone',
    description: 'Low-glare metallic silver canvas, gunmetal sidebar, pewter cards & champagne gold.',
    windowBackground: THEME_WINDOW_BACKGROUNDS['silver-birch'],
    swatches: {
      canvas: '#9DA6B0',
      sidebar: '#4B535E',
      sidebarText: '#E8EDF2',
      card: '#C5CDD5',
      border: '#858F9A',
      text: '#0A0D11',
      secondaryText: '#262D36',
      accent: '#C4A459',
      positive: '#0C3D2D',
    },
  },
  {
    id: 'tuxedo',
    name: 'Tuxedo',
    modeLabel: 'Dark Mode',
    description: 'Signature obsidian dark canvas, crisp ivory ink, brushed gold & cool silver.',
    windowBackground: THEME_WINDOW_BACKGROUNDS.tuxedo,
    swatches: {
      canvas: '#0F1114',
      sidebar: '#0B0D10',
      sidebarText: '#F4F2ED',
      card: '#161A1F',
      border: '#2B313A',
      text: '#F4F2ED',
      secondaryText: '#A7B1B7',
      accent: '#C9A84C',
      positive: '#34D399',
    },
  },
] as const;

export function isValidUiTheme(value: unknown): value is UiTheme {
  return value === 'tuxedo' || value === 'dossier' || value === 'silver-birch';
}

export function normalizeUiTheme(value: unknown): UiTheme {
  return isValidUiTheme(value) ? value : DEFAULT_UI_THEME;
}

export function getThemeWindowBackground(theme: unknown): string {
  return THEME_WINDOW_BACKGROUNDS[normalizeUiTheme(theme)];
}

export function resolveThemeFromSearch(search: string): UiTheme {
  const params = new URLSearchParams(search);
  return normalizeUiTheme(params.get('theme'));
}
