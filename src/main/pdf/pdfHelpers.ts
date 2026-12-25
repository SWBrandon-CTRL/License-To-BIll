import { rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';

export const PAGE_WIDTH = 612; // US Letter
export const PAGE_HEIGHT = 792;
export const MARGIN_X = 48;
export const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 516 pt

export const COLOR_INK = rgb(0.078, 0.09, 0.11); // #14171C
export const COLOR_HEADER_BG = rgb(0.086, 0.102, 0.122); // #161A1F
export const COLOR_SLATE = rgb(0.294, 0.333, 0.388); // #4B5563
export const COLOR_MUTED = rgb(0.478, 0.518, 0.569); // #7A8491
export const COLOR_GOLD = rgb(0.714, 0.569, 0.227); // #B6913A
export const COLOR_BORDER = rgb(0.84, 0.86, 0.885);
export const COLOR_ROW_ALT = rgb(0.972, 0.976, 0.982);
export const COLOR_PANEL_BG = rgb(0.965, 0.968, 0.974);
export const COLOR_WHITE = rgb(1, 1, 1);

export function sanitizePdfText(text: string): string {
  // Standard PDF WinAnsi fonts safely render ASCII & common Latin-1 punctuation
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\n]/g, '');
}

export function truncateTextToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string {
  const safe = sanitizePdfText(text).trim();
  if (!safe || font.widthOfTextAtSize(safe, fontSize) <= maxWidth) {
    return safe;
  }
  const ellipsis = '...';
  let end = safe.length;
  while (end > 1 && font.widthOfTextAtSize(`${safe.slice(0, end)}${ellipsis}`, fontSize) > maxWidth) {
    end -= 1;
  }
  return `${safe.slice(0, end).trimEnd()}${ellipsis}`;
}

export function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const clean = sanitizePdfText(text).trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

export function drawWrappedLines(
  page: PDFPage,
  lines: readonly string[],
  options: {
    x: number;
    y: number;
    size: number;
    lineHeight: number;
    font: PDFFont;
    color: RGB;
  },
): number {
  let cursorY = options.y;
  for (const line of lines) {
    page.drawText(line, {
      x: options.x,
      y: cursorY,
      size: options.size,
      font: options.font,
      color: options.color,
    });
    cursorY -= options.lineHeight;
  }
  return cursorY;
}

export function drawRightAligned(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color: RGB,
): void {
  const safe = sanitizePdfText(text);
  const width = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: rightX - width,
    y,
    size,
    font,
    color,
  });
}

export function drawFountainPenNibEmblem(
  page: PDFPage,
  centerX: number,
  topY: number,
  scale = 1,
): void {
  // Subtle minimalist geometric fountain pen nib mark (16x22 pt at scale 1)
  const tipY = topY;
  const midY = topY - 12 * scale;
  const baseY = topY - 21 * scale;

  page.drawLine({
    start: { x: centerX, y: tipY },
    end: { x: centerX - 7 * scale, y: midY },
    thickness: 1.35 * scale,
    color: COLOR_INK,
  });
  page.drawLine({
    start: { x: centerX, y: tipY },
    end: { x: centerX + 7 * scale, y: midY },
    thickness: 1.35 * scale,
    color: COLOR_INK,
  });
  page.drawLine({
    start: { x: centerX - 7 * scale, y: midY },
    end: { x: centerX - 4.5 * scale, y: baseY },
    thickness: 1.35 * scale,
    color: COLOR_INK,
  });
  page.drawLine({
    start: { x: centerX + 7 * scale, y: midY },
    end: { x: centerX + 4.5 * scale, y: baseY },
    thickness: 1.35 * scale,
    color: COLOR_INK,
  });
  page.drawLine({
    start: { x: centerX - 5.5 * scale, y: baseY },
    end: { x: centerX + 5.5 * scale, y: baseY },
    thickness: 1.5 * scale,
    color: COLOR_GOLD,
  });
  page.drawLine({
    start: { x: centerX, y: tipY - 1 * scale },
    end: { x: centerX, y: topY - 11.5 * scale },
    thickness: 0.9 * scale,
    color: COLOR_GOLD,
  });
  page.drawCircle({
    x: centerX,
    y: topY - 12.5 * scale,
    size: 1.7 * scale,
    borderColor: COLOR_GOLD,
    borderWidth: 1 * scale,
    color: COLOR_WHITE,
  });
}
