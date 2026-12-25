import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  accumulateAnnualMetrics,
  createEmptyAnnualMetrics,
  type AnnualAgencyBreakdownRow,
  type AnnualReportData,
} from '../../shared/annualReport';
import { formatCad, formatHours } from '../../shared/billing';
import type { Practitioner } from '../../shared/types';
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

export interface AnnualSummaryPdfOptions {
  generatedDate?: string;
}

interface SummaryColumnSpec {
  key: 'label' | 'invoices' | 'hours' | 'net' | 'tax' | 'total';
  header: string;
  align: 'left' | 'right';
  rightX: number;
  width: number;
}

function buildSummaryTableColumns(
  labelHeader: string,
  hasHours: boolean,
  hasTax: boolean,
): SummaryColumnSpec[] {
  const rightPadding = 8;
  const leftPadding = 8;
  const usableWidth = CONTENT_WIDTH - leftPadding - rightPadding;

  const numericSpecs: Array<{
    key: SummaryColumnSpec['key'];
    header: string;
    width: number;
  }> = [];

  if (hasHours && hasTax) {
    numericSpecs.push(
      { key: 'invoices', header: 'INVOICES', width: 52 },
      { key: 'hours', header: 'HOURS', width: 64 },
      { key: 'net', header: 'NET EARNINGS', width: 90 },
      { key: 'tax', header: 'TAX COLLECTED', width: 84 },
      { key: 'total', header: 'INVOICE TOTAL', width: 90 },
    );
  } else if (hasHours && !hasTax) {
    numericSpecs.push(
      { key: 'invoices', header: 'INVOICES', width: 66 },
      { key: 'hours', header: 'HOURS', width: 88 },
      { key: 'net', header: 'NET EARNINGS', width: 124 },
    );
  } else if (!hasHours && hasTax) {
    numericSpecs.push(
      { key: 'invoices', header: 'INVOICES', width: 56 },
      { key: 'net', header: 'NET EARNINGS', width: 98 },
      { key: 'tax', header: 'TAX COLLECTED', width: 90 },
      { key: 'total', header: 'INVOICE TOTAL', width: 98 },
    );
  } else {
    numericSpecs.push(
      { key: 'invoices', header: 'INVOICES', width: 76 },
      { key: 'net', header: 'NET EARNINGS', width: 134 },
    );
  }

  const totalNumericWidth = numericSpecs.reduce((sum, col) => sum + col.width, 0);
  const labelWidth = Math.max(96, usableWidth - totalNumericWidth);

  const columns: SummaryColumnSpec[] = [
    {
      key: 'label',
      header: labelHeader,
      align: 'left',
      rightX: MARGIN_X + leftPadding + labelWidth,
      width: labelWidth,
    },
  ];

  let cursorRight = MARGIN_X + leftPadding + labelWidth;
  for (const spec of numericSpecs) {
    cursorRight += spec.width;
    columns.push({
      key: spec.key,
      header: spec.header,
      align: 'right',
      rightX: cursorRight,
      width: spec.width,
    });
  }

  // Align final column flush with inner right edge
  if (columns.length > 1) {
    columns[columns.length - 1].rightX = PAGE_WIDTH - MARGIN_X - rightPadding;
  }

  return columns;
}

function capAgencyRowsForSinglePage(
  rows: AnnualAgencyBreakdownRow[],
  maxRows: number,
): AnnualAgencyBreakdownRow[] {
  if (rows.length <= maxRows || maxRows < 2) {
    return rows;
  }
  const head = rows.slice(0, maxRows - 1);
  const tail = rows.slice(maxRows - 1);
  const combined: AnnualAgencyBreakdownRow = {
    agencyId: -1,
    agencyName: `Other Agencies (${tail.length})`,
    ...createEmptyAnnualMetrics(),
  };
  for (const row of tail) {
    accumulateAnnualMetrics(combined, row);
  }
  return [...head, combined];
}

export async function generateAnnualSummaryPdfBytes(
  report: AnnualReportData,
  practitioner: Practitioner,
  options: AnnualSummaryPdfOptions = {},
): Promise<Uint8Array> {
  const displayName = practitioner.fullName.trim() || 'Practitioner';
  const scopeLabel = report.isSingleAgencyFilter
    ? report.agencyScopeName || 'Selected Agency'
    : 'All Agencies';
  const generatedDate = options.generatedDate ?? new Date().toISOString().slice(0, 10);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    sanitizePdfText(`Annual Earnings Summary ${report.year} - ${scopeLabel}`),
  );
  pdfDoc.setAuthor(sanitizePdfText(displayName));
  pdfDoc.setSubject(
    sanitizePdfText(`Annual Earnings Summary (${report.year} - ${scopeLabel})`),
  );
  pdfDoc.setCreator('License to Bill');
  pdfDoc.setProducer('License to Bill');

  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const fontMonoBold = await pdfDoc.embedFont(StandardFonts.CourierBold);
  const fonts: SummaryPdfFonts = {
    sans: fontSans,
    sansBold: fontSansBold,
    mono: fontMono,
    monoBold: fontMonoBold,
  };

  // Strictly one US Letter page
  const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const rightEdge = PAGE_WIDTH - MARGIN_X;

  drawSummaryTopAccentBar(page, SUMMARY_MARGIN_TOP);

  let y = drawSummaryReportHeader(page, fonts, {
    practitioner,
    titleText: 'ANNUAL EARNINGS SUMMARY',
    periodMetaLabel: 'REPORTING YEAR',
    periodMetaValue: String(report.year),
    scopeLabel,
    generatedDate,
    marginTop: SUMMARY_MARGIN_TOP,
  });

  // --- TOP KPI STRIP (4 cards) ---
  const kpiCards = buildSummaryKpiCards(report, 'Invoices Issued');
  y = drawSummaryKpiStrip(page, fonts, kpiCards, y) - 16;

  // --- VERTICAL FIT BUDGET FOR TABLES ---
  const footerLineY = SUMMARY_MARGIN_BOTTOM + 6;
  const safeBottomY = footerLineY + 12;
  const availableForTables = Math.max(120, y - safeBottomY);

  const showAgencyTable = !report.isSingleAgencyFilter && report.agencyBreakdown.length > 0;
  const sectionTitleHeight = 13;
  const tableHeaderHeight = 20;
  const betweenTablesGap = 15;

  const agencyOverhead = showAgencyTable
    ? sectionTitleHeight + tableHeaderHeight + betweenTablesGap
    : 0;
  const monthlyOverhead = sectionTitleHeight + tableHeaderHeight;
  const totalOverhead = agencyOverhead + monthlyOverhead;

  const monthlyRowCount = report.monthlyBreakdown.length + 1; // active months + ANNUAL TOTAL
  const minRowHeight = 13;
  const maxRowHeight = 20;

  let displayedAgencyRows = showAgencyTable ? report.agencyBreakdown : [];
  if (showAgencyTable) {
    const maxTotalDataRows = Math.floor((availableForTables - totalOverhead) / minRowHeight);
    const maxAgencyRows = Math.max(2, maxTotalDataRows - monthlyRowCount);
    displayedAgencyRows = capAgencyRowsForSinglePage(report.agencyBreakdown, maxAgencyRows);
  }

  const totalRows = (showAgencyTable ? displayedAgencyRows.length : 0) + monthlyRowCount;
  const computedRowHeight =
    totalRows > 0 ? (availableForTables - totalOverhead) / totalRows : maxRowHeight;
  const rowHeight = Math.min(maxRowHeight, Math.max(11.5, computedRowHeight));
  const cellFontSize = rowHeight < 14 ? 7.3 : rowHeight < 16.5 ? 8.0 : 8.5;
  const headerFontSize = report.columns.hasHours && report.columns.hasTax ? 6.6 : 7.1;

  const drawTableSection = (
    sectionTitle: string,
    labelColumnHeader: string,
    rows: Array<{
      label: string;
      invoiceCount: number;
      totalHours: number;
      netEarningsCents: number;
      taxCents: number;
      invoiceTotalCents: number;
      isTotal?: boolean;
    }>,
  ): void => {
    const columns = buildSummaryTableColumns(
      labelColumnHeader,
      report.columns.hasHours,
      report.columns.hasTax,
    );

    // Section heading
    page.drawText(sectionTitle, {
      x: MARGIN_X,
      y: y - 8,
      size: 8,
      font: fontSansBold,
      color: COLOR_INK,
    });
    y -= sectionTitleHeight;

    // Dark Formal Stationery table header bar
    page.drawRectangle({
      x: MARGIN_X,
      y: y - tableHeaderHeight,
      width: CONTENT_WIDTH,
      height: tableHeaderHeight,
      color: COLOR_HEADER_BG,
    });

    const headerTextY = y - 13;
    for (const col of columns) {
      if (col.align === 'left') {
        page.drawText(col.header, {
          x: MARGIN_X + 8,
          y: headerTextY,
          size: headerFontSize,
          font: fontSansBold,
          color: COLOR_WHITE,
        });
      } else {
        drawRightAligned(page, col.header, col.rightX, headerTextY, fontSansBold, headerFontSize, COLOR_WHITE);
      }
    }
    y -= tableHeaderHeight;

    rows.forEach((row, index) => {
      const isTotal = Boolean(row.isTotal);
      const currentRowH = isTotal ? Math.min(22, rowHeight + 2) : rowHeight;

      if (isTotal) {
        page.drawRectangle({
          x: MARGIN_X,
          y: y - currentRowH,
          width: CONTENT_WIDTH,
          height: currentRowH,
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
          y: y - currentRowH,
          width: CONTENT_WIDTH,
          height: currentRowH,
          color: COLOR_ROW_ALT,
        });
      }

      const baselineY = y - currentRowH / 2 - cellFontSize * 0.34;
      const labelFont = isTotal ? fontSansBold : fontSans;
      const numFont = isTotal ? fontMonoBold : fontMono;

      for (const col of columns) {
        if (col.key === 'label') {
          page.drawText(truncateTextToWidth(row.label, labelFont, cellFontSize, col.width - 4), {
            x: MARGIN_X + 8,
            y: baselineY,
            size: cellFontSize,
            font: labelFont,
            color: COLOR_INK,
          });
        } else if (col.key === 'invoices') {
          drawRightAligned(
            page,
            String(row.invoiceCount),
            col.rightX,
            baselineY,
            numFont,
            cellFontSize,
            COLOR_SLATE,
          );
        } else if (col.key === 'hours') {
          drawRightAligned(
            page,
            formatHours(row.totalHours),
            col.rightX,
            baselineY,
            numFont,
            cellFontSize,
            COLOR_SLATE,
          );
        } else if (col.key === 'net') {
          drawRightAligned(
            page,
            formatCad(row.netEarningsCents),
            col.rightX,
            baselineY,
            fontMonoBold,
            cellFontSize,
            COLOR_INK,
          );
        } else if (col.key === 'tax') {
          drawRightAligned(
            page,
            formatCad(row.taxCents),
            col.rightX,
            baselineY,
            numFont,
            cellFontSize,
            COLOR_SLATE,
          );
        } else if (col.key === 'total') {
          drawRightAligned(
            page,
            formatCad(row.invoiceTotalCents),
            col.rightX,
            baselineY,
            isTotal ? fontMonoBold : fontMono,
            cellFontSize,
            COLOR_INK,
          );
        }
      }

      y -= currentRowH;
      page.drawLine({
        start: { x: MARGIN_X, y },
        end: { x: rightEdge, y },
        thickness: isTotal ? 0.9 : 0.45,
        color: isTotal ? COLOR_INK : COLOR_BORDER,
      });
    });
  };

  // Table 1: Breakdown by Agency (omitted when filtered to single agency)
  if (showAgencyTable) {
    drawTableSection(
      'BREAKDOWN BY AGENCY',
      'AGENCY',
      displayedAgencyRows.map((row) => ({
        label: row.agencyName,
        invoiceCount: row.invoiceCount,
        totalHours: row.totalHours,
        netEarningsCents: row.netEarningsCents,
        taxCents: row.taxCents,
        invoiceTotalCents: row.invoiceTotalCents,
      })),
    );
    y -= betweenTablesGap;
  }

  // Table 2: Monthly Breakdown (active months + Annual Total)
  const monthlyTableRows = [
    ...report.monthlyBreakdown.map((row) => ({
      label: row.label,
      invoiceCount: row.invoiceCount,
      totalHours: row.totalHours,
      netEarningsCents: row.netEarningsCents,
      taxCents: row.taxCents,
      invoiceTotalCents: row.invoiceTotalCents,
    })),
    {
      label: 'ANNUAL TOTAL',
      invoiceCount: report.totals.invoiceCount,
      totalHours: report.totals.totalHours,
      netEarningsCents: report.totals.netEarningsCents,
      taxCents: report.totals.taxCents,
      invoiceTotalCents: report.totals.invoiceTotalCents,
      isTotal: true,
    },
  ];

  drawTableSection('MONTHLY BREAKDOWN', 'MONTH', monthlyTableRows);

  // --- FOOTER ---
  const footerTextY = SUMMARY_MARGIN_BOTTOM - 6;
  page.drawLine({
    start: { x: MARGIN_X, y: footerLineY },
    end: { x: rightEdge, y: footerLineY },
    thickness: 0.5,
    color: COLOR_BORDER,
  });
  page.drawText(
    sanitizePdfText(`Annual Earnings Summary - ${report.year} (${scopeLabel})`),
    {
      x: MARGIN_X,
      y: footerTextY,
      size: 7.2,
      font: fontMono,
      color: COLOR_MUTED,
    },
  );
  drawRightAligned(page, 'Page 1 of 1', rightEdge, footerTextY, fontMono, 7.2, COLOR_MUTED);

  return pdfDoc.save();
}
