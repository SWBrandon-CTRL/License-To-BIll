import { PDFDocument, type PDFPage, StandardFonts } from 'pdf-lib';
import {
  formatCad,
  formatHours,
  formatSplit,
} from '../../shared/billing';
import type {
  MonthlyRateTierBreakdownRow,
  MonthlyReportData,
} from '../../shared/monthlyReport';
import type { Invoice, Practitioner } from '../../shared/types';
import {
  COLOR_BORDER,
  COLOR_GOLD,
  COLOR_HEADER_BG,
  COLOR_INK,
  COLOR_MUTED,
  COLOR_PANEL_BG,
  COLOR_ROW_ALT,
  COLOR_SLATE,
  COLOR_WHITE,
  CONTENT_WIDTH,
  MARGIN_X,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  drawRightAligned,
  sanitizePdfText,
  truncateTextToWidth,
} from './pdfHelpers';
import {
  SUMMARY_MARGIN_BOTTOM,
  SUMMARY_MARGIN_TOP,
  buildSummaryKpiCards,
  drawSummaryKpiStrip,
  drawSummaryReportHeader,
  drawSummaryTopAccentBar,
  type SummaryPdfFonts,
} from './summaryPdfHelpers';

const TABLE_PADDING_X = 8;
const TABLE_USABLE_WIDTH = CONTENT_WIDTH - TABLE_PADDING_X * 2; // 500 pt
const TABLE_HEADER_HEIGHT = 20;
const SECTION_TITLE_HEIGHT = 14;
const DATA_ROW_HEIGHT = 18.5;
const TOTAL_ROW_HEIGHT = 21;

export interface MonthlySummaryPdfOptions {
  generatedDate?: string;
}

interface RowRenderContext {
  page: PDFPage;
  baselineY: number;
  fonts: SummaryPdfFonts;
  fontSize: number;
}

interface TableColumnSpec<TRow, TTotals> {
  header: string;
  align: 'left' | 'right';
  width: number;
  renderCell: (ctx: RowRenderContext, row: TRow, col: PositionedTableColumn<TRow, TTotals>) => void;
  renderTotal?: (
    ctx: RowRenderContext,
    totals: TTotals,
    col: PositionedTableColumn<TRow, TTotals>,
  ) => void;
}

interface PositionedTableColumn<TRow, TTotals> extends TableColumnSpec<TRow, TTotals> {
  x: number;
  rightX: number;
}

function layoutColumns<TRow, TTotals>(
  specs: readonly TableColumnSpec<TRow, TTotals>[],
): PositionedTableColumn<TRow, TTotals>[] {
  let cursor = MARGIN_X + TABLE_PADDING_X;
  const cols: PositionedTableColumn<TRow, TTotals>[] = specs.map((spec) => {
    const x = cursor;
    const rightX = cursor + spec.width;
    cursor = rightX;
    return {
      ...spec,
      x,
      rightX,
    };
  });

  if (cols.length > 0) {
    cols[cols.length - 1].rightX = PAGE_WIDTH - MARGIN_X - TABLE_PADDING_X;
  }

  return cols;
}

interface InvoiceTableTotals {
  countLabel: string;
  totalHours: number;
  netEarningsCents: number;
  taxCents: number;
  invoiceTotalCents: number;
}

function buildInvoicesTableColumns(
  includeAgency: boolean,
  hasHours: boolean,
  hasTax: boolean,
): PositionedTableColumn<Invoice, InvoiceTableTotals>[] {
  const invoiceNoW = includeAgency
    ? 74
    : Math.max(
        92,
        TABLE_USABLE_WIDTH -
          (74 + 56 + (hasHours ? 64 : 0) + (hasTax ? 84 + 74 + 84 : 112)),
      );
  const issueDateW = includeAgency ? 54 : 74;
  const statusW = includeAgency ? 34 : 56;
  const hoursW = hasHours ? (includeAgency ? 42 : 64) : 0;
  const netW = includeAgency ? (hasTax ? 62 : 78) : hasTax ? 84 : 112;
  const taxW = hasTax ? (includeAgency ? 54 : 74) : 0;
  const totalW = hasTax ? (includeAgency ? 64 : 84) : 0;
  const agencyW = includeAgency
    ? Math.max(
        96,
        TABLE_USABLE_WIDTH - (invoiceNoW + issueDateW + statusW + hoursW + netW + taxW + totalW),
      )
    : 0;

  const specs: TableColumnSpec<Invoice, InvoiceTableTotals>[] = [
    {
      header: 'INVOICE NO.',
      align: 'left',
      width: invoiceNoW,
      renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
        page.drawText(
          truncateTextToWidth(inv.invoiceNumber, fonts.monoBold, fontSize, col.width - 5),
          {
            x: col.x,
            y: baselineY,
            size: fontSize,
            font: fonts.monoBold,
            color: COLOR_INK,
          },
        );
      },
      renderTotal: ({ page, baselineY, fonts, fontSize }, _totals, col) => {
        page.drawText('MONTHLY TOTAL', {
          x: col.x,
          y: baselineY,
          size: fontSize,
          font: fonts.sansBold,
          color: COLOR_INK,
        });
      },
    },
  ];

  if (includeAgency) {
    specs.push({
      header: 'AGENCY',
      align: 'left',
      width: agencyW,
      renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
        page.drawText(
          truncateTextToWidth(inv.agencyNameSnapshot, fonts.sans, fontSize, col.width - 5),
          {
            x: col.x,
            y: baselineY,
            size: fontSize,
            font: fonts.sans,
            color: COLOR_INK,
          },
        );
      },
      renderTotal: ({ page, baselineY, fonts, fontSize }, totals, col) => {
        page.drawText(totals.countLabel, {
          x: col.x,
          y: baselineY,
          size: fontSize,
          font: fonts.sans,
          color: COLOR_SLATE,
        });
      },
    });
  }

  specs.push(
    {
      header: 'ISSUE DATE',
      align: 'left',
      width: issueDateW,
      renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
        page.drawText(
          truncateTextToWidth(inv.issueDate, fonts.mono, fontSize - 0.2, col.width - 4),
          {
            x: col.x,
            y: baselineY,
            size: fontSize - 0.2,
            font: fonts.mono,
            color: COLOR_SLATE,
          },
        );
      },
      renderTotal: includeAgency
        ? undefined
        : ({ page, baselineY, fonts, fontSize }, totals, col) => {
            page.drawText(totals.countLabel, {
              x: col.x,
              y: baselineY,
              size: fontSize,
              font: fonts.sans,
              color: COLOR_SLATE,
            });
          },
    },
    {
      header: 'STATUS',
      align: 'left',
      width: statusW,
      renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
        page.drawText(sanitizePdfText(inv.status), {
          x: col.x,
          y: baselineY,
          size: fontSize,
          font: fonts.sansBold,
          color: inv.status === 'Paid' ? COLOR_INK : COLOR_SLATE,
        });
      },
    },
  );

  if (hasHours) {
    specs.push({
      header: 'HOURS',
      align: 'right',
      width: hoursW,
      renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
        drawRightAligned(
          page,
          formatHours(inv.totalHours),
          col.rightX,
          baselineY,
          fonts.mono,
          fontSize,
          COLOR_SLATE,
        );
      },
      renderTotal: ({ page, baselineY, fonts, fontSize }, totals, col) => {
        drawRightAligned(
          page,
          formatHours(totals.totalHours),
          col.rightX,
          baselineY,
          fonts.monoBold,
          fontSize,
          COLOR_SLATE,
        );
      },
    });
  }

  specs.push({
    header: 'NET EARNINGS',
    align: 'right',
    width: netW,
    renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
      drawRightAligned(
        page,
        formatCad(inv.netEarningsCents),
        col.rightX,
        baselineY,
        fonts.monoBold,
        fontSize,
        COLOR_INK,
      );
    },
    renderTotal: ({ page, baselineY, fonts, fontSize }, totals, col) => {
      drawRightAligned(
        page,
        formatCad(totals.netEarningsCents),
        col.rightX,
        baselineY,
        fonts.monoBold,
        fontSize,
        COLOR_INK,
      );
    },
  });

  if (hasTax) {
    specs.push(
      {
        header: 'TAX',
        align: 'right',
        width: taxW,
        renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
          drawRightAligned(
            page,
            formatCad(inv.taxCents),
            col.rightX,
            baselineY,
            fonts.mono,
            fontSize,
            COLOR_SLATE,
          );
        },
        renderTotal: ({ page, baselineY, fonts, fontSize }, totals, col) => {
          drawRightAligned(
            page,
            formatCad(totals.taxCents),
            col.rightX,
            baselineY,
            fonts.monoBold,
            fontSize,
            COLOR_SLATE,
          );
        },
      },
      {
        header: 'TOTAL',
        align: 'right',
        width: totalW,
        renderCell: ({ page, baselineY, fonts, fontSize }, inv, col) => {
          drawRightAligned(
            page,
            formatCad(inv.invoiceTotalCents),
            col.rightX,
            baselineY,
            fonts.mono,
            fontSize,
            COLOR_INK,
          );
        },
        renderTotal: ({ page, baselineY, fonts, fontSize }, totals, col) => {
          drawRightAligned(
            page,
            formatCad(totals.invoiceTotalCents),
            col.rightX,
            baselineY,
            fonts.monoBold,
            fontSize,
            COLOR_INK,
          );
        },
      },
    );
  }

  return layoutColumns(specs);
}

interface RateTierTableTotals {
  allHourly: boolean;
  totalHours: number;
  breakdownNetCents: number;
}

function buildRateTierTableColumns(
  includeAgency: boolean,
): PositionedTableColumn<MonthlyRateTierBreakdownRow, RateTierTableTotals>[] {
  const agencyW = includeAgency ? 88 : 0;
  const typeW = 34;
  const qtyW = 50;
  const clientRateW = 60;
  const splitW = 34;
  const yourRateW = 60;
  const netW = 64;
  const rateTierW = Math.max(
    96,
    TABLE_USABLE_WIDTH - (agencyW + typeW + qtyW + clientRateW + splitW + yourRateW + netW),
  );

  const specs: TableColumnSpec<MonthlyRateTierBreakdownRow, RateTierTableTotals>[] = [];

  if (includeAgency) {
    specs.push({
      header: 'AGENCY',
      align: 'left',
      width: agencyW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        page.drawText(
          truncateTextToWidth(bucket.agencyName, fonts.sans, fontSize, col.width - 5),
          {
            x: col.x,
            y: baselineY,
            size: fontSize,
            font: fonts.sans,
            color: COLOR_SLATE,
          },
        );
      },
      renderTotal: ({ page, baselineY, fonts, fontSize }, _totals, col) => {
        page.drawText('RATE BREAKDOWN TOTAL', {
          x: col.x,
          y: baselineY,
          size: fontSize,
          font: fonts.sansBold,
          color: COLOR_INK,
        });
      },
    });
  }

  specs.push(
    {
      header: 'RATE TIER',
      align: 'left',
      width: rateTierW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        page.drawText(
          truncateTextToWidth(bucket.rateTierName, fonts.sansBold, fontSize, col.width - 5),
          {
            x: col.x,
            y: baselineY,
            size: fontSize,
            font: fonts.sansBold,
            color: COLOR_INK,
          },
        );
      },
      renderTotal: includeAgency
        ? undefined
        : ({ page, baselineY, fonts, fontSize }, _totals, col) => {
            page.drawText('RATE BREAKDOWN TOTAL', {
              x: col.x,
              y: baselineY,
              size: fontSize,
              font: fonts.sansBold,
              color: COLOR_INK,
            });
          },
    },
    {
      header: 'TYPE',
      align: 'left',
      width: typeW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        page.drawText(bucket.billingType === 'hourly' ? 'Hourly' : 'Flat', {
          x: col.x,
          y: baselineY,
          size: fontSize,
          font: fonts.sans,
          color: COLOR_SLATE,
        });
      },
    },
    {
      header: 'QTY / HRS',
      align: 'right',
      width: qtyW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        const qtyLabel =
          bucket.billingType === 'hourly'
            ? `${formatHours(bucket.totalQuantity)} h`
            : `${bucket.totalQuantity} ea`;
        drawRightAligned(page, qtyLabel, col.rightX, baselineY, fonts.mono, fontSize, COLOR_INK);
      },
      renderTotal: ({ page, baselineY, fonts, fontSize }, totals, col) => {
        if (!totals.allHourly) return;
        drawRightAligned(
          page,
          `${formatHours(totals.totalHours)} h`,
          col.rightX,
          baselineY,
          fonts.monoBold,
          fontSize,
          COLOR_SLATE,
        );
      },
    },
    {
      header: 'CLIENT RATE',
      align: 'right',
      width: clientRateW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        const unitSuffix = bucket.billingType === 'hourly' ? '/hr' : '';
        drawRightAligned(
          page,
          `${formatCad(bucket.clientRateCents)}${unitSuffix}`,
          col.rightX,
          baselineY,
          fonts.mono,
          fontSize,
          COLOR_SLATE,
        );
      },
    },
    {
      header: 'SPLIT',
      align: 'right',
      width: splitW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        drawRightAligned(
          page,
          formatSplit(bucket.payoutSplitPercent),
          col.rightX,
          baselineY,
          fonts.mono,
          fontSize,
          COLOR_SLATE,
        );
      },
    },
    {
      header: 'YOUR RATE',
      align: 'right',
      width: yourRateW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        const unitSuffix = bucket.billingType === 'hourly' ? '/hr' : '';
        drawRightAligned(
          page,
          `${formatCad(bucket.netRateCents)}${unitSuffix}`,
          col.rightX,
          baselineY,
          fonts.mono,
          fontSize,
          COLOR_INK,
        );
      },
    },
    {
      header: 'NET EARNINGS',
      align: 'right',
      width: netW,
      renderCell: ({ page, baselineY, fonts, fontSize }, bucket, col) => {
        drawRightAligned(
          page,
          formatCad(bucket.netEarningsCents),
          col.rightX,
          baselineY,
          fonts.monoBold,
          fontSize,
          COLOR_INK,
        );
      },
      renderTotal: ({ page, baselineY, fonts, fontSize }, totals, col) => {
        drawRightAligned(
          page,
          formatCad(totals.breakdownNetCents),
          col.rightX,
          baselineY,
          fonts.monoBold,
          fontSize,
          COLOR_INK,
        );
      },
    },
  );

  return layoutColumns(specs);
}

export async function generateMonthlySummaryPdfBytes(
  report: MonthlyReportData,
  practitioner: Practitioner,
  options: MonthlySummaryPdfOptions = {},
): Promise<Uint8Array> {
  const displayName = practitioner.fullName.trim() || 'Practitioner';
  const scopeLabel = report.isSingleAgencyFilter
    ? report.agencyScopeName || 'Selected Agency'
    : 'All Agencies';
  const generatedDate = options.generatedDate ?? new Date().toISOString().slice(0, 10);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    sanitizePdfText(`Monthly Earnings Summary ${report.periodLabel} - ${scopeLabel}`),
  );
  pdfDoc.setAuthor(sanitizePdfText(displayName));
  pdfDoc.setSubject(
    sanitizePdfText(`Monthly Earnings Summary (${report.periodLabel} - ${scopeLabel})`),
  );
  pdfDoc.setCreator('License to Bill');
  pdfDoc.setProducer('License to Bill');

  const fonts: SummaryPdfFonts = {
    sans: await pdfDoc.embedFont(StandardFonts.Helvetica),
    sansBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    mono: await pdfDoc.embedFont(StandardFonts.Courier),
    monoBold: await pdfDoc.embedFont(StandardFonts.CourierBold),
  };

  const pages: PDFPage[] = [];
  const rightEdge = PAGE_WIDTH - MARGIN_X;
  const footerLineY = SUMMARY_MARGIN_BOTTOM + 6;
  const safeBottomY = footerLineY + 14;

  const createPage = (): PDFPage => {
    const p = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(p);
    drawSummaryTopAccentBar(p, SUMMARY_MARGIN_TOP);
    return p;
  };

  let page = createPage();
  let y = drawSummaryReportHeader(page, fonts, {
    practitioner,
    titleText: 'MONTHLY EARNINGS SUMMARY',
    periodMetaLabel: 'BILLING PERIOD',
    periodMetaValue: report.periodLabel,
    scopeLabel,
    generatedDate,
    marginTop: SUMMARY_MARGIN_TOP,
  });

  // --- TOP KPI STRIP (4 pure-invoicing cards) ---
  const kpiCards = buildSummaryKpiCards(report, 'Invoices Included');
  y = drawSummaryKpiStrip(page, fonts, kpiCards, y) - 18;

  const startContinuationPage = (): void => {
    page = createPage();
    y = PAGE_HEIGHT - SUMMARY_MARGIN_TOP - 18;
  };

  const drawTableHeaderBar = <TRow, TTotals>(
    columns: readonly PositionedTableColumn<TRow, TTotals>[],
    headerFontSize: number,
  ): void => {
    page.drawRectangle({
      x: MARGIN_X,
      y: y - TABLE_HEADER_HEIGHT,
      width: CONTENT_WIDTH,
      height: TABLE_HEADER_HEIGHT,
      color: COLOR_HEADER_BG,
    });
    const headerTextY = y - 13;
    for (const col of columns) {
      if (col.align === 'left') {
        page.drawText(col.header, {
          x: col.x,
          y: headerTextY,
          size: headerFontSize,
          font: fonts.sansBold,
          color: COLOR_WHITE,
        });
      } else {
        drawRightAligned(
          page,
          col.header,
          col.rightX,
          headerTextY,
          fonts.sansBold,
          headerFontSize,
          COLOR_WHITE,
        );
      }
    }
    y -= TABLE_HEADER_HEIGHT;
  };

  const drawRowBackgroundAndRules = (
    rowH: number,
    index: number,
    isTotal: boolean,
  ): { baselineY: number; finishRow: () => void } => {
    if (isTotal) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: COLOR_PANEL_BG,
      });
      page.drawLine({
        start: { x: MARGIN_X, y },
        end: { x: rightEdge, y },
        thickness: 1.2,
        color: COLOR_GOLD,
      });
    } else if (index % 2 === 1) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: COLOR_ROW_ALT,
      });
    }

    const baselineY = y - rowH / 2 - 2.6;
    return {
      baselineY,
      finishRow: () => {
        y -= rowH;
        page.drawLine({
          start: { x: MARGIN_X, y },
          end: { x: rightEdge, y },
          thickness: isTotal ? 0.9 : 0.45,
          color: isTotal ? COLOR_INK : COLOR_BORDER,
        });
      },
    };
  };

  const drawPaginatedTable = <TRow, TTotals>(options: {
    title: string;
    columns: readonly PositionedTableColumn<TRow, TTotals>[];
    rows: readonly TRow[];
    totals: TTotals;
    headerFontSize: number;
    cellFontSize: number;
  }): void => {
    if (y - (SECTION_TITLE_HEIGHT + TABLE_HEADER_HEIGHT + DATA_ROW_HEIGHT) < safeBottomY) {
      startContinuationPage();
    }

    page.drawText(options.title, {
      x: MARGIN_X,
      y: y - 9,
      size: 8,
      font: fonts.sansBold,
      color: COLOR_INK,
    });
    y -= SECTION_TITLE_HEIGHT;
    drawTableHeaderBar(options.columns, options.headerFontSize);

    options.rows.forEach((row, idx) => {
      if (y - DATA_ROW_HEIGHT < safeBottomY) {
        startContinuationPage();
        drawTableHeaderBar(options.columns, options.headerFontSize);
      }

      const { baselineY, finishRow } = drawRowBackgroundAndRules(DATA_ROW_HEIGHT, idx, false);
      const ctx: RowRenderContext = { page, baselineY, fonts, fontSize: options.cellFontSize };
      for (const col of options.columns) {
        col.renderCell(ctx, row, col);
      }
      finishRow();
    });

    if (y - TOTAL_ROW_HEIGHT < safeBottomY) {
      startContinuationPage();
      drawTableHeaderBar(options.columns, options.headerFontSize);
    }

    const { baselineY, finishRow } = drawRowBackgroundAndRules(
      TOTAL_ROW_HEIGHT,
      options.rows.length,
      true,
    );
    const totalCtx: RowRenderContext = { page, baselineY, fonts, fontSize: options.cellFontSize };
    for (const col of options.columns) {
      col.renderTotal?.(totalCtx, options.totals, col);
    }
    finishRow();
  };

  // --- TABLE 1: INVOICES INCLUDED ---
  const includeAgencyCol = !report.isSingleAgencyFilter;
  const invoiceColumns = buildInvoicesTableColumns(
    includeAgencyCol,
    report.columns.hasHours,
    report.columns.hasTax,
  );
  const invoiceHeaderFontSize =
    includeAgencyCol && report.columns.hasHours && report.columns.hasTax ? 6.4 : 6.9;

  drawPaginatedTable({
    title: 'INVOICES INCLUDED',
    columns: invoiceColumns,
    rows: report.invoices,
    totals: {
      countLabel: `${report.totals.invoiceCount} ${
        report.totals.invoiceCount === 1 ? 'Invoice' : 'Invoices'
      }`,
      totalHours: report.totals.totalHours,
      netEarningsCents: report.totals.netEarningsCents,
      taxCents: report.totals.taxCents,
      invoiceTotalCents: report.totals.invoiceTotalCents,
    },
    headerFontSize: invoiceHeaderFontSize,
    cellFontSize: 7.7,
  });

  y -= 18;

  // --- TABLE 2: BREAKDOWN BY RATE TIER ---
  const rateTierColumns = buildRateTierTableColumns(includeAgencyCol);
  const allHourly =
    report.rateTierBreakdown.length > 0 &&
    report.rateTierBreakdown.every((row) => row.billingType === 'hourly');
  const breakdownNetCents = report.rateTierBreakdown.reduce(
    (sum, row) => sum + row.netEarningsCents,
    0,
  );

  drawPaginatedTable({
    title: 'BREAKDOWN BY RATE TIER',
    columns: rateTierColumns,
    rows: report.rateTierBreakdown,
    totals: {
      allHourly,
      totalHours: report.totals.totalHours,
      breakdownNetCents,
    },
    headerFontSize: 6.4,
    cellFontSize: 7.5,
  });

  // --- FOOTERS ON ALL PAGES ---
  const footerTextY = SUMMARY_MARGIN_BOTTOM - 6;
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: footerLineY },
      end: { x: rightEdge, y: footerLineY },
      thickness: 0.5,
      color: COLOR_BORDER,
    });
    p.drawText(
      truncateTextToWidth(
        `Monthly Earnings Summary - ${report.periodLabel} (${scopeLabel})`,
        fonts.mono,
        7.2,
        CONTENT_WIDTH - 90,
      ),
      {
        x: MARGIN_X,
        y: footerTextY,
        size: 7.2,
        font: fonts.mono,
        color: COLOR_MUTED,
      },
    );
    drawRightAligned(
      p,
      `Page ${idx + 1} of ${pages.length}`,
      rightEdge,
      footerTextY,
      fonts.mono,
      7.2,
      COLOR_MUTED,
    );
  });

  return pdfDoc.save();
}
