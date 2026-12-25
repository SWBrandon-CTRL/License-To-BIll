import {
  formatBillingPeriod,
  formatHours,
  MONTH_NAMES,
  roundQuantity,
  slugifyAgencyName,
} from './billing';
import type { Invoice } from './types';

export interface AnnualReportTotals {
  invoiceCount: number;
  paidInvoiceCount: number;
  sentInvoiceCount: number;
  paidNetCents: number;
  sentNetCents: number;
  totalHours: number;
  netEarningsCents: number;
  taxCents: number;
  invoiceTotalCents: number;
}

export interface AnnualReportColumns {
  hasHours: boolean;
  hasTax: boolean;
  hasNotes: boolean;
}

export interface AnnualBreakdownMetrics {
  invoiceCount: number;
  totalHours: number;
  netEarningsCents: number;
  taxCents: number;
  invoiceTotalCents: number;
  paidNetCents: number;
  sentNetCents: number;
}

export interface AnnualAgencyBreakdownRow extends AnnualBreakdownMetrics {
  agencyId: number;
  agencyName: string;
}

export interface AnnualMonthlyBreakdownRow extends AnnualBreakdownMetrics {
  month: number;
  label: string;
}

export function createEmptyAnnualMetrics(): AnnualBreakdownMetrics {
  return {
    invoiceCount: 0,
    totalHours: 0,
    netEarningsCents: 0,
    taxCents: 0,
    invoiceTotalCents: 0,
    paidNetCents: 0,
    sentNetCents: 0,
  };
}

export function accumulateAnnualMetrics(
  target: AnnualBreakdownMetrics,
  delta: AnnualBreakdownMetrics,
): void {
  target.invoiceCount += delta.invoiceCount;
  target.totalHours = roundQuantity(target.totalHours + delta.totalHours);
  target.netEarningsCents += delta.netEarningsCents;
  target.taxCents += delta.taxCents;
  target.invoiceTotalCents += delta.invoiceTotalCents;
  target.paidNetCents += delta.paidNetCents;
  target.sentNetCents += delta.sentNetCents;
}

export interface AnnualReportData {
  year: number;
  agencyId: number | null;
  agencyScopeName: string | null;
  isSingleAgencyFilter: boolean;
  invoices: Invoice[];
  totals: AnnualReportTotals;
  columns: AnnualReportColumns;
  agencyBreakdown: AnnualAgencyBreakdownRow[];
  monthlyBreakdown: AnnualMonthlyBreakdownRow[];
}

export interface AnnualReportOptions {
  year: number;
  agencyId?: number | null;
  agencyName?: string | null;
}

export function buildAnnualCsvFileName(year: number, agencyName?: string | null): string {
  const slug = slugifyAgencyName(agencyName);
  return slug
    ? `LicenseToBill_Ledger_${year}_${slug}.csv`
    : `LicenseToBill_Ledger_${year}.csv`;
}

export function buildAnnualSummaryPdfFileName(year: number, agencyName?: string | null): string {
  const slug = slugifyAgencyName(agencyName);
  return slug
    ? `LicenseToBill_Annual_Summary_${year}_${slug}.pdf`
    : `LicenseToBill_Annual_Summary_${year}.pdf`;
}

function compareInvoicesChronologically(a: Invoice, b: Invoice): number {
  if (a.billingYear !== b.billingYear) {
    return a.billingYear - b.billingYear;
  }
  if (a.billingMonth !== b.billingMonth) {
    return a.billingMonth - b.billingMonth;
  }
  if (a.issueDate !== b.issueDate) {
    return a.issueDate.localeCompare(b.issueDate);
  }
  if (a.invoiceNumber !== b.invoiceNumber) {
    return a.invoiceNumber.localeCompare(b.invoiceNumber);
  }
  return a.id - b.id;
}

export function buildAnnualReportData(
  invoices: Invoice[],
  options: AnnualReportOptions,
): AnnualReportData {
  const { year } = options;
  const agencyId = options.agencyId ?? null;
  const isSingleAgencyFilter = agencyId !== null;

  const filtered = invoices
    .filter(
      (inv) =>
        inv.billingYear === year &&
        inv.status !== 'Draft' &&
        (agencyId === null || inv.agencyId === agencyId),
    )
    .sort(compareInvoicesChronologically);

  const trimmedAgencyName = options.agencyName?.trim() || null;
  const agencyScopeName = isSingleAgencyFilter
    ? trimmedAgencyName || filtered[filtered.length - 1]?.agencyNameSnapshot || null
    : null;

  let paidInvoiceCount = 0;
  let sentInvoiceCount = 0;
  let paidNetCents = 0;
  let sentNetCents = 0;
  let totalHoursRaw = 0;
  let netEarningsCents = 0;
  let taxCents = 0;
  let invoiceTotalCents = 0;

  let hasHours = false;
  let hasTax = false;
  let hasNotes = false;

  const agencyMap = new Map<number, AnnualAgencyBreakdownRow>();
  const monthMap = new Map<number, AnnualMonthlyBreakdownRow>();

  for (const inv of filtered) {
    const isPaid = inv.status === 'Paid';
    if (isPaid) {
      paidInvoiceCount += 1;
      paidNetCents += inv.netEarningsCents;
    } else {
      sentInvoiceCount += 1;
      sentNetCents += inv.netEarningsCents;
    }

    totalHoursRaw += inv.totalHours;
    netEarningsCents += inv.netEarningsCents;
    taxCents += inv.taxCents;
    invoiceTotalCents += inv.invoiceTotalCents;

    if (inv.totalHours > 0) hasHours = true;
    if (inv.taxCents !== 0) hasTax = true;
    if (inv.notes.trim().length > 0) hasNotes = true;

    const invoiceMetrics: AnnualBreakdownMetrics = {
      invoiceCount: 1,
      totalHours: roundQuantity(inv.totalHours),
      netEarningsCents: inv.netEarningsCents,
      taxCents: inv.taxCents,
      invoiceTotalCents: inv.invoiceTotalCents,
      paidNetCents: isPaid ? inv.netEarningsCents : 0,
      sentNetCents: isPaid ? 0 : inv.netEarningsCents,
    };

    const existingAgency = agencyMap.get(inv.agencyId);
    if (existingAgency) {
      existingAgency.agencyName = inv.agencyNameSnapshot;
      accumulateAnnualMetrics(existingAgency, invoiceMetrics);
    } else {
      agencyMap.set(inv.agencyId, {
        agencyId: inv.agencyId,
        agencyName: inv.agencyNameSnapshot,
        ...invoiceMetrics,
      });
    }

    const existingMonth = monthMap.get(inv.billingMonth);
    if (existingMonth) {
      accumulateAnnualMetrics(existingMonth, invoiceMetrics);
    } else {
      monthMap.set(inv.billingMonth, {
        month: inv.billingMonth,
        label: MONTH_NAMES[inv.billingMonth - 1] ?? `Month ${inv.billingMonth}`,
        ...invoiceMetrics,
      });
    }
  }

  const agencyBreakdown = Array.from(agencyMap.values()).sort((a, b) => {
    if (b.netEarningsCents !== a.netEarningsCents) {
      return b.netEarningsCents - a.netEarningsCents;
    }
    return a.agencyName.localeCompare(b.agencyName);
  });

  const monthlyBreakdown = Array.from(monthMap.values()).sort((a, b) => a.month - b.month);

  return {
    year,
    agencyId,
    agencyScopeName,
    isSingleAgencyFilter,
    invoices: filtered,
    totals: {
      invoiceCount: filtered.length,
      paidInvoiceCount,
      sentInvoiceCount,
      paidNetCents,
      sentNetCents,
      totalHours: roundQuantity(totalHoursRaw),
      netEarningsCents,
      taxCents,
      invoiceTotalCents,
    },
    columns: {
      hasHours,
      hasTax,
      hasNotes,
    },
    agencyBreakdown,
    monthlyBreakdown,
  };
}

const CSV_FORMULA_PREFIX_RE = /^(?:[\t\r]|\s*[=+\-@])/;
const CSV_PURE_NUMERIC_RE = /^-?\d+(?:\.\d+)?$/;

export function escapeCsvCell(value: string): string {
  const safe =
    CSV_FORMULA_PREFIX_RE.test(value) && !CSV_PURE_NUMERIC_RE.test(value)
      ? `'${value}`
      : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatCsvCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function serializeAnnualCsv(report: AnnualReportData): string {
  const { hasHours, hasTax, hasNotes } = report.columns;

  const headers: string[] = [
    'Invoice No.',
    'Agency',
    'Billing Period',
    'Issue Date',
    'Status',
  ];
  if (hasHours) headers.push('Billable Hours');
  headers.push('Net Earnings');
  if (hasTax) headers.push('Tax Collected');
  headers.push('Invoice Total');
  if (hasNotes) headers.push('Notes');

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const inv of report.invoices) {
    const row: string[] = [
      inv.invoiceNumber,
      inv.agencyNameSnapshot,
      formatBillingPeriod(inv.billingYear, inv.billingMonth),
      inv.issueDate,
      inv.status,
    ];
    if (hasHours) row.push(formatHours(inv.totalHours));
    row.push(formatCsvCents(inv.netEarningsCents));
    if (hasTax) row.push(formatCsvCents(inv.taxCents));
    row.push(formatCsvCents(inv.invoiceTotalCents));
    if (hasNotes) row.push(inv.notes.trim());

    lines.push(row.map(escapeCsvCell).join(','));
  }

  const invoiceCountLabel = `${report.totals.invoiceCount} ${
    report.totals.invoiceCount === 1 ? 'Invoice' : 'Invoices'
  }`;
  const totalsRow: string[] = [
    'ANNUAL TOTAL',
    invoiceCountLabel,
    String(report.year),
    '',
    '',
  ];
  if (hasHours) totalsRow.push(formatHours(report.totals.totalHours));
  totalsRow.push(formatCsvCents(report.totals.netEarningsCents));
  if (hasTax) totalsRow.push(formatCsvCents(report.totals.taxCents));
  totalsRow.push(formatCsvCents(report.totals.invoiceTotalCents));
  if (hasNotes) totalsRow.push('');

  lines.push(totalsRow.map(escapeCsvCell).join(','));

  return lines.join('\r\n');
}
