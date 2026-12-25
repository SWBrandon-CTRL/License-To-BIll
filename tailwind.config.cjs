/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          DEFAULT: 'rgb(var(--color-obsidian) / <alpha-value>)',
          surface: 'rgb(var(--color-obsidian-surface) / <alpha-value>)',
          elevated: 'rgb(var(--color-obsidian-elevated) / <alpha-value>)',
          recessed: 'rgb(var(--color-obsidian-recessed) / <alpha-value>)',
        },
        ivory: {
          DEFAULT: 'rgb(var(--color-ivory) / <alpha-value>)',
          muted: 'rgb(var(--color-ivory-muted) / <alpha-value>)',
        },
        gold: {
          DEFAULT: 'rgb(var(--color-gold) / <alpha-value>)',
          light: 'rgb(var(--color-gold-light) / <alpha-value>)',
          dim: 'rgb(var(--color-gold-dim) / <alpha-value>)',
          text: 'rgb(var(--color-gold-text) / <alpha-value>)',
          ink: 'rgb(var(--color-gold-ink) / <alpha-value>)',
        },
        silver: {
          DEFAULT: 'rgb(var(--color-silver) / <alpha-value>)',
          muted: 'rgb(var(--color-silver-muted) / <alpha-value>)',
        },
        positive: {
          DEFAULT: 'rgb(var(--color-positive) / <alpha-value>)',
        },
        danger: {
          DEFAULT: 'rgb(var(--color-danger) / <alpha-value>)',
          hover: 'rgb(var(--color-danger-hover) / <alpha-value>)',
        },
        sidebar: {
          DEFAULT: 'rgb(var(--sidebar-bg) / <alpha-value>)',
          text: 'rgb(var(--sidebar-text) / <alpha-value>)',
          nav: 'rgb(var(--sidebar-nav-text) / <alpha-value>)',
          muted: 'rgb(var(--sidebar-text-muted) / <alpha-value>)',
          accent: 'rgb(var(--sidebar-accent) / <alpha-value>)',
          active: 'rgb(var(--sidebar-active-bg) / <alpha-value>)',
          activeText: 'rgb(var(--sidebar-active-text) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['Inter', '"Segoe UI"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Mono"', 'Consolas', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        tuxedo: 'var(--shadow-card)',
        goldGlow: 'var(--shadow-gold-glow)',
      },
    },
  },
  plugins: [],
};
