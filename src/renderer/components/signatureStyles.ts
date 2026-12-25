export interface CursiveSignatureStyle {
  id: 'classic-cursive' | 'casual-handwriting' | 'bold-brush';
  label: string;
  fontFamily: 'Great Vibes' | 'Caveat' | 'Yellowtail';
  previewSizePx: number;
  canvasSizePx: number;
}

export const DEFAULT_SIGNATURE_PLACEHOLDER = 'Your Signature';

export const CURSIVE_SIGNATURE_STYLES: readonly CursiveSignatureStyle[] = [
  {
    id: 'classic-cursive',
    label: 'Classic Cursive (Formal Script)',
    fontFamily: 'Great Vibes',
    previewSizePx: 34,
    canvasSizePx: 92,
  },
  {
    id: 'casual-handwriting',
    label: 'Casual Handwriting (Monoline)',
    fontFamily: 'Caveat',
    previewSizePx: 32,
    canvasSizePx: 86,
  },
  {
    id: 'bold-brush',
    label: 'Bold Brush Script',
    fontFamily: 'Yellowtail',
    previewSizePx: 30,
    canvasSizePx: 84,
  },
] as const;

export function buildPreviewFont(style: CursiveSignatureStyle): string {
  return `400 ${style.previewSizePx}px "${style.fontFamily}", cursive`;
}

export function buildCanvasFont(style: CursiveSignatureStyle, sizePx = style.canvasSizePx): string {
  return `400 ${sizePx}px "${style.fontFamily}", cursive`;
}

export function computeFittedFontSizePx(
  baseFontSizePx: number,
  measuredWidth: number,
  maxWidth: number,
  minFontSizePx = 36,
): number {
  if (measuredWidth <= 0 || maxWidth <= 0 || measuredWidth <= maxWidth) {
    return baseFontSizePx;
  }
  return Math.max(minFontSizePx, Math.floor(baseFontSizePx * (maxWidth / measuredWidth)));
}

export function resolveSignaturePreviewText(typedText: string): string {
  return typedText.trim() || DEFAULT_SIGNATURE_PLACEHOLDER;
}

export function syncTypedSignatureText(
  currentTypedText: string,
  previousDefaultName: string,
  nextDefaultName: string,
): string {
  const prev = previousDefaultName.trim();
  const next = nextDefaultName.trim();
  if (prev === next) {
    return currentTypedText;
  }
  if (currentTypedText.trim() === prev) {
    return next;
  }
  return currentTypedText;
}

export interface SignatureFontLoader {
  load(font: string, text?: string): Promise<unknown>;
  ready: Promise<unknown>;
}

export async function ensureSignatureFontLoaded(
  fontSet: SignatureFontLoader | undefined,
  style: CursiveSignatureStyle,
  text: string,
): Promise<void> {
  if (!fontSet) return;
  const fontSpec = buildCanvasFont(style);
  const sampleText = text.trim() || DEFAULT_SIGNATURE_PLACEHOLDER;
  try {
    await fontSet.load(fontSpec, sampleText);
  } catch {
    // Allow fallback to document.fonts.ready if a font load call rejects unexpectedly
  }
  await fontSet.ready;
}
