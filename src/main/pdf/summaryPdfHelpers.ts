import type { PDFFont, PDFPage } from 'pdf-lib';
import { formatCad, formatHours } from '../../shared/billing';
import type { Practitioner } from '../../shared/types';
import {
  COLOR_BORDER,
  COLOR_GOLD,
  COLOR_INK,
  COLOR_MUTED,
  COLOR_PANEL_BG,
  COLOR_SLATE,
  CONTENT_WIDTH,
  MARGIN_X,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  drawFountainPenNibEmblem,
  drawRightAligned,
  drawWrappedLines,
  sanitizePdfText,
  truncateTextToWidth,
  wrapText,
} from './pdfHelpers';

export const SUMMARY_MARGIN_TOP = 38;
export const SUMMARY_MARGIN_BOTTOM = 36;

export interface SummaryPdfFonts {
  sans: PDFFont;
  sansBold: PDFFont;
  mono: PDFFont;
  monoBold: PDFFont;
}

export interface SummaryKpiCardSpec {
  label: string;
  value: string;
  sublabel: string;
  accent?: boolean;
}

export interface SummaryKpiMetrics {
  totals: {
    invoiceCount: number;
    paidInvoiceCount: number;
    sentInvoiceCount: number;
    paidNetCents: number;
    sentNetCents: number;
    totalHours: number;
    netEarningsCents: number;
    taxCents: number;
    invoiceTotalCents: number;
  };
  columns: {
    hasHours: boolean;
    hasTax: boolean;
  };
}

export function buildSummaryKpiCards(
  report: SummaryKpiMetrics,
  invoicesCountLabel: string,
): SummaryKpiCardSpec[] {
  const { totals, columns } = report;
  const statusBreakdown = `${totals.paidInvoiceCount} Paid, ${totals.sentInvoiceCount} Sent`;
  const paidCountLabel = `${totals.paidInvoiceCount} Paid ${totals.paidInvoiceCount === 1 ? 'Invoice' : 'Invoices'}`;
  const sentCountLabel =
    totals.sentInvoiceCount > 0
      ? `${totals.sentInvoiceCount} Sent ${totals.sentInvoiceCount === 1 ? 'Invoice' : 'Invoices'}`
      : 'Awaiting Payment';
  const countCardHeader = invoicesCountLabel.toUpperCase();

  if (columns.hasHours && columns.hasTax) {
    return [
      {
        label: 'NET EARNINGS (CAD)',
        value: formatCad(totals.netEarningsCents),
        sublabel: statusBreakdown,
        accent: true,
      },
      {
        label: 'COLLECTED (PAID)',
        value: formatCad(totals.paidNetCents),
        sublabel: `Pending Sent: ${formatCad(totals.sentNetCents)}`,
      },
      {
        label: 'BILLABLE HOURS',
        value: `${formatHours(totals.totalHours)} hrs`,
        sublabel: `${invoicesCountLabel}: ${totals.invoiceCount}`,
      },
      {
        label: 'TAX COLLECTED',
        value: formatCad(totals.taxCents),
        sublabel: `Invoice Total: ${formatCad(totals.invoiceTotalCents)}`,
      },
    ];
  }

  if (columns.hasHours && !columns.hasTax) {
    const avgRateCents =
      totals.totalHours > 0 ? Math.round(totals.netEarningsCents / totals.totalHours) : 0;
    return [
      {
        label: 'NET EARNINGS (CAD)',
        value: formatCad(totals.netEarningsCents),
        sublabel: 'Pre-Tax Contractor Share',
        accent: true,
      },
      {
        label: 'COLLECTED (PAID)',
        value: formatCad(totals.paidNetCents),
        sublabel: `Pending Sent: ${formatCad(totals.sentNetCents)}`,
      },
      {
        label: 'BILLABLE HOURS',
        value: `${formatHours(totals.totalHours)} hrs`,
        sublabel: `Avg Net/Hr: ${formatCad(avgRateCents)}`,
      },
      {
        label: countCardHeader,
        value: String(totals.invoiceCount),
        sublabel: statusBreakdown,
      },
    ];
  }

  if (!columns.hasHours && columns.hasTax) {
    return [
      {
        label: 'NET EARNINGS (CAD)',
        value: formatCad(totals.netEarningsCents),
        sublabel: 'Pre-Tax Contractor Share',
        accent: true,
      },
      {
        label: 'COLLECTED (PAID)',
        value: formatCad(totals.paidNetCents),
        sublabel: `Pending Sent: ${formatCad(totals.sentNetCents)}`,
      },
      {
        label: 'TAX COLLECTED',
        value: formatCad(totals.taxCents),
        sublabel: `Invoice Total: ${formatCad(totals.invoiceTotalCents)}`,
      },
      {
        label: countCardHeader,
        value: String(totals.invoiceCount),
        sublabel: statusBreakdown,
      },
    ];
  }

  return [
    {
      label: 'NET EARNINGS (CAD)',
      value: formatCad(totals.netEarningsCents),
      sublabel: 'Pre-Tax Contractor Share',
      accent: true,
    },
    {
      label: 'COLLECTED (PAID)',
      value: formatCad(totals.paidNetCents),
      sublabel: paidCountLabel,
    },
    {
      label: 'PENDING (SENT)',
      value: formatCad(totals.sentNetCents),
      sublabel: sentCountLabel,
    },
    {
      label: countCardHeader,
      value: String(totals.invoiceCount),
      sublabel: statusBreakdown,
    },
  ];
}

export function drawSummaryTopAccentBar(page: PDFPage, marginTop = SUMMARY_MARGIN_TOP): void {
  page.drawRectangle({
    x: MARGIN_X,
    y: PAGE_HEIGHT - marginTop,
    width: CONTENT_WIDTH,
    height: 2.5,
    color: COLOR_GOLD,
  });
}

export function drawSummaryReportHeader(
  page: PDFPage,
  fonts: SummaryPdfFonts,
  options: {
    practitioner: Practitioner;
    titleText: string;
    periodMetaLabel: string;
    periodMetaValue: string;
    scopeLabel: string;
    generatedDate: string;
    marginTop?: number;
  },
): number {
  const { practitioner, titleText, periodMetaLabel, periodMetaValue, scopeLabel, generatedDate } =
    options;
  const marginTop = options.marginTop ?? SUMMARY_MARGIN_TOP;
  const rightEdge = PAGE_WIDTH - MARGIN_X;
  const displayName = practitioner.fullName.trim() || 'Practitioner';
  const trimmedCredentials = practitioner.credentials.trim();

  let y = PAGE_HEIGHT - marginTop - 20;
  const headerTopY = y;

  // --- HEADER LEFT: Practitioner identity (two-line wrapped) ---
  const nameLines = wrapText(displayName, fonts.sansBold, 14, 248);
  y = drawWrappedLines(page, nameLines, {
    x: MARGIN_X,
    y,
    size: 14,
    lineHeight: 16,
    font: fonts.sansBold,
    color: COLOR_INK,
  });

  if (trimmedCredentials) {
    const credentialLines = wrapText(trimmedCredentials, fonts.sans, 9.2, 248);
    y = drawWrappedLines(page, credentialLines, {
      x: MARGIN_X,
      y,
      size: 9.2,
      lineHeight: 12,
      font: fonts.sans,
      color: COLOR_SLATE,
    });
  }

  if (practitioner.ocswsswNumber?.trim()) {
    page.drawText(sanitizePdfText(`OCSWSSW #: ${practitioner.ocswsswNumber.trim()}`), {
      x: MARGIN_X,
      y,
      size: 8.6,
      font: fonts.sans,
      color: COLOR_SLATE,
    });
    y -= 11.5;
  }

  const addressLines = wrapText(practitioner.address, fonts.sans, 8.5, 240).slice(0, 2);
  for (const line of addressLines) {
    page.drawText(line, { x: MARGIN_X, y, size: 8.5, font: fonts.sans, color: COLOR_SLATE });
    y -= 11.5;
  }

  const contactParts: string[] = [];
  if (practitioner.phone.trim()) contactParts.push(practitioner.phone.trim());
  if (practitioner.email.trim()) contactParts.push(practitioner.email.trim());
  if (contactParts.length > 0) {
    page.drawText(truncateTextToWidth(contactParts.join('  |  '), fonts.sans, 8.3, 248), {
      x: MARGIN_X,
      y,
      size: 8.3,
      font: fonts.sans,
      color: COLOR_SLATE,
    });
    y -= 11.5;
  }

  // --- HEADER RIGHT: Title + Metadata ---
  const titleWidth = fonts.sansBold.widthOfTextAtSize(titleText, 13.5);
  drawFountainPenNibEmblem(page, rightEdge - titleWidth - 13, headerTopY + 11, 0.86);
  drawRightAligned(page, titleText, rightEdge, headerTopY - 1, fonts.sansBold, 13.5, COLOR_INK);

  let metaY = headerTopY - 18;
  const metaRows: Array<[string, string]> = [
    [periodMetaLabel, periodMetaValue],
    ['AGENCY SCOPE', truncateTextToWidth(scopeLabel, fonts.monoBold, 8.3, 148)],
    ['GENERATED', generatedDate],
  ];
  for (const [label, val] of metaRows) {
    drawRightAligned(page, label, rightEdge - 152, metaY, fonts.sansBold, 6.8, COLOR_MUTED);
    drawRightAligned(page, val, rightEdge, metaY, fonts.monoBold, 8.3, COLOR_INK);
    metaY -= 12;
  }
  drawRightAligned(
    page,
    'Excludes Draft invoices (Sent & Paid only)',
    rightEdge,
    metaY - 1,
    fonts.sans,
    7.2,
    COLOR_MUTED,
  );
  metaY -= 11;

  return Math.min(y, metaY) - 10;
}

export function drawSummaryKpiStrip(
  page: PDFPage,
  fonts: SummaryPdfFonts,
  cards: readonly SummaryKpiCardSpec[],
  topY: number,
): number {
  const cardGap = 8;
  const cardWidth = (CONTENT_WIDTH - cardGap * 3) / 4;
  const cardHeight = 52;

  cards.forEach((card, idx) => {
    const cardX = MARGIN_X + idx * (cardWidth + cardGap);
    page.drawRectangle({
      x: cardX,
      y: topY - cardHeight,
      width: cardWidth,
      height: cardHeight,
      color: COLOR_PANEL_BG,
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    });
    if (card.accent) {
      page.drawRectangle({
        x: cardX,
        y: topY - cardHeight,
        width: 3,
        height: cardHeight,
        color: COLOR_GOLD,
      });
    }
    const textX = cardX + (card.accent ? 10 : 8);
    const maxCardTextW = cardWidth - (card.accent ? 16 : 14);
    page.drawText(truncateTextToWidth(card.label, fonts.sansBold, 6.7, maxCardTextW), {
      x: textX,
      y: topY - 13.5,
      size: 6.7,
      font: fonts.sansBold,
      color: COLOR_MUTED,
    });
    page.drawText(truncateTextToWidth(card.value, fonts.monoBold, 11.5, maxCardTextW), {
      x: textX,
      y: topY - 31.5,
      size: 11.5,
      font: fonts.monoBold,
      color: COLOR_INK,
    });
    page.drawText(truncateTextToWidth(card.sublabel, fonts.sans, 7.1, maxCardTextW), {
      x: textX,
      y: topY - 44.5,
      size: 7.1,
      font: fonts.sans,
      color: COLOR_SLATE,
    });
  });

  return topY - cardHeight;
}
