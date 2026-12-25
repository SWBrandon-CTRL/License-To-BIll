import { describe, expect, it } from 'vitest';
import {
  buildCanvasFont,
  buildPreviewFont,
  computeFittedFontSizePx,
  CURSIVE_SIGNATURE_STYLES,
  DEFAULT_SIGNATURE_PLACEHOLDER,
  ensureSignatureFontLoaded,
  resolveSignaturePreviewText,
  syncTypedSignatureText,
} from '../src/renderer/components/signatureStyles';

describe('Cursive signature styles', () => {
  it('defines three distinct bundled cursive styles with unique font families, labels, and neutral placeholder', () => {
    expect(DEFAULT_SIGNATURE_PLACEHOLDER).toBe('Your Signature');
    expect(CURSIVE_SIGNATURE_STYLES).toHaveLength(3);

    const ids = new Set<string>();
    const labels = new Set<string>();
    const fontFamilies = new Set<string>();

    for (const style of CURSIVE_SIGNATURE_STYLES) {
      expect(style.id.trim().length).toBeGreaterThan(0);
      expect(style.label.trim().length).toBeGreaterThan(0);
      expect(style.fontFamily.trim().length).toBeGreaterThan(0);
      expect(style.previewSizePx).toBeGreaterThan(0);
      expect(style.canvasSizePx).toBeGreaterThan(style.previewSizePx);

      ids.add(style.id);
      labels.add(style.label);
      fontFamilies.add(style.fontFamily);
    }

    expect(ids.size).toBe(3);
    expect(labels.size).toBe(3);
    expect(fontFamilies.size).toBe(3);
  });

  it('builds non-italic CSS font specs for preview and canvas rendering and fits long text cleanly', () => {
    for (const style of CURSIVE_SIGNATURE_STYLES) {
      const previewFont = buildPreviewFont(style);
      const canvasFont = buildCanvasFont(style);
      const customCanvasFont = buildCanvasFont(style, 64);

      expect(previewFont).not.toMatch(/\bitalic\b/i);
      expect(previewFont).toContain(`"${style.fontFamily}"`);
      expect(previewFont).toContain(`${style.previewSizePx}px`);
      expect(previewFont).toContain('cursive');

      expect(canvasFont).not.toMatch(/\bitalic\b/i);
      expect(canvasFont).toContain(`"${style.fontFamily}"`);
      expect(canvasFont).toContain(`${style.canvasSizePx}px`);

      expect(customCanvasFont).toContain('64px');
      expect(customCanvasFont).toContain(`"${style.fontFamily}"`);
    }

    // Keeps base size when text fits within canvas width
    expect(computeFittedFontSizePx(92, 600, 904)).toBe(92);
    // Scales down proportionally when text overflows available width
    expect(computeFittedFontSizePx(92, 1808, 904)).toBe(46);
    // Respects minimum readable floor for extremely long strings
    expect(computeFittedFontSizePx(92, 5000, 904, 36)).toBe(36);
  });

  it('falls back neutrally to Your Signature when blank and syncs Practitioner name without clobbering manual edits', () => {
    expect(resolveSignaturePreviewText('')).toBe('Your Signature');
    expect(resolveSignaturePreviewText('   ')).toBe('Your Signature');
    expect(resolveSignaturePreviewText('Dr. Maya Patel')).toBe('Dr. Maya Patel');

    // Syncs when starting blank and Practitioner fills in profile name
    expect(syncTypedSignatureText('', '', 'Dr. Maya Patel')).toBe('Dr. Maya Patel');

    // Syncs subsequent profile name updates while typed text still matches previous default
    expect(syncTypedSignatureText('Dr. Maya Patel', 'Dr. Maya Patel', 'Dr. Maya Patel-Singh')).toBe(
      'Dr. Maya Patel-Singh',
    );

    // Preserves manual Practitioner edits when profile name later updates
    expect(syncTypedSignatureText('M. Patel', 'Dr. Maya Patel', 'Dr. Maya Patel-Singh')).toBe(
      'M. Patel',
    );

    // Preserves explicit manual clear when profile name later updates
    expect(syncTypedSignatureText('', 'Dr. Maya Patel', 'Dr. Maya Patel-Singh')).toBe('');
  });

  it('waits for font load and ready completion and handles missing fontSet or load errors gracefully', async () => {
    let resolveLoad!: () => void;
    let resolveReady!: () => void;

    const loadPromise = new Promise<void>((resolve) => {
      resolveLoad = resolve;
    });
    const readyPromise = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });

    const loadCalls: Array<{ font: string; text?: string }> = [];
    const fakeFontSet = {
      load(font: string, text?: string) {
        loadCalls.push({ font, text });
        return loadPromise;
      },
      ready: readyPromise,
    };

    const [, casual] = CURSIVE_SIGNATURE_STYLES;
    let settled = false;
    const pending = ensureSignatureFontLoaded(fakeFontSet, casual, 'Alex Rivera').then(() => {
      settled = true;
    });

    expect(loadCalls).toHaveLength(1);
    expect(loadCalls[0].font).toContain(`"${casual.fontFamily}"`);
    expect(loadCalls[0].text).toBe('Alex Rivera');
    expect(settled).toBe(false);

    resolveLoad();
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);

    resolveReady();
    await pending;
    expect(settled).toBe(true);

    // Falls back to neutral placeholder sample text when input is blank
    const blankCalls: Array<{ font: string; text?: string }> = [];
    await ensureSignatureFontLoaded(
      {
        load(font, text) {
          blankCalls.push({ font, text });
          return Promise.resolve();
        },
        ready: Promise.resolve(),
      },
      casual,
      '   ',
    );
    expect(blankCalls[0].text).toBe('Your Signature');

    // Recovers cleanly when fontSet.load rejects, still awaiting fontSet.ready
    let readyCompleted = false;
    await expect(
      ensureSignatureFontLoaded(
        {
          load() {
            return Promise.reject(new Error('Font load failed'));
          },
          ready: Promise.resolve().then(() => {
            readyCompleted = true;
          }),
        },
        casual,
        'Alex Rivera',
      ),
    ).resolves.toBeUndefined();
    expect(readyCompleted).toBe(true);

    // Handles environments without document.fonts gracefully
    await expect(
      ensureSignatureFontLoaded(undefined, casual, 'Alex Rivera'),
    ).resolves.toBeUndefined();
  });
});
