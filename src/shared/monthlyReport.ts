import {
  formatBillingPeriod,
  roundQuantity,
  slugifyAgencyName,
} from './billing';
import type { BillingType, Invoice } from './types';

export interface MonthlyReportTotals {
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

export interface MonthlyReportColumns {
  hasHours: boolean;
  hasTax: boolean;
}

export interface MonthlyRateTierBreakdownRow {
  agencyId: number;
  agencyName: string;
  rateTierName: string;
  billingType: BillingType;
  totalQuantity: number;
  clientRateCents: number;
  payoutSplitPercent: number;
  netRateCents: number;
  netEarningsCents: number;
  invoiceCount: number;
}

export interface MonthlyReportData {
  year: number;
  month: number;
  periodLabel: string;
  agencyId: number | null;
  agencyScopeName: string | null;
  isSingleAgencyFilter: boolean;
  invoices: Invoice[];
  totals: MonthlyReportTotals;
  columns: MonthlyReportColumns;
  rateTierBreakdown: MonthlyRateTierBreakdownRow[];
}

export interface MonthlyReportOptions {
  year: number;
  month: number;
  agencyId?: number | null;
  agencyName?: string | null;
}

export function buildMonthlySummaryPdfFileName(
  year: number,
  month: number,
  agencyName?: string | null,
): string {
  const mm = String(month).padStart(2, '0');
  const slug = slugifyAgencyName(agencyName);
  return slug
    ? `LicenseToBill_Monthly_Summary_${year}-${mm}_${slug}.pdf`
    : `LicenseToBill_Monthly_Summary_${year}-${mm}.pdf`;
}

function compareInvoicesForMonth(a: Invoice, b: Invoice): number {
  if (a.issueDate !== b.issueDate) {
    return a.issueDate.localeCompare(b.issueDate);
  }
  if (a.invoiceNumber !== b.invoiceNumber) {
    return a.invoiceNumber.localeCompare(b.invoiceNumber);
  }
  return a.id - b.id;
}

interface RateTierAccumulator {
  row: MonthlyRateTierBreakdownRow;
  invoiceIds: Set<number>;
}

export function buildMonthlyReportData(
  invoices: Invoice[],
  options: MonthlyReportOptions,
): MonthlyReportData {
  const { year, month } = options;
  const agencyId = options.agencyId ?? null;
  const isSingleAgencyFilter = agencyId !== null;
  const periodLabel = formatBillingPeriod(year, month);

  const filtered = invoices
    .filter(
      (inv) =>
        inv.billingYear === year &&
        inv.billingMonth === month &&
        inv.status !== 'Draft' &&
        (agencyId === null || inv.agencyId === agencyId),
    )
    .sort(compareInvoicesForMonth);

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

  const tierMap = new Map<string, RateTierAccumulator>();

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

    for (const item of inv.lineItems) {
      const bucketKey = [
        inv.agencyId,
        inv.agencyNameSnapshot,
        item.rateTierName,
        item.billingType,
        item.grossRateCents,
        item.payoutSplitPercent,
      ].join('\0');

      const existing = tierMap.get(bucketKey);
      if (existing) {
        existing.row.totalQuantity = roundQuantity(existing.row.totalQuantity + item.quantity);
        existing.row.netEarningsCents += item.netEarningsCents;
        existing.invoiceIds.add(inv.id);
        existing.row.invoiceCount = existing.invoiceIds.size;
      } else {
        const invoiceIds = new Set<number>([inv.id]);
        tierMap.set(bucketKey, {
          invoiceIds,
          row: {
            agencyId: inv.agencyId,
            agencyName: inv.agencyNameSnapshot,
            rateTierName: item.rateTierName,
            billingType: item.billingType,
            totalQuantity: roundQuantity(item.quantity),
            clientRateCents: item.grossRateCents,
            payoutSplitPercent: item.payoutSplitPercent,
            netRateCents: item.netRateCents,
            netEarningsCents: item.netEarningsCents,
            invoiceCount: 1,
          },
        });
      }
    }
  }

  const rateTierBreakdown = Array.from(tierMap.values())
    .map((entry) => entry.row)
    .sort((a, b) => {
      if (b.netEarningsCents !== a.netEarningsCents) {
        return b.netEarningsCents - a.netEarningsCents;
      }
      const agencyCompare = a.agencyName.localeCompare(b.agencyName);
      if (agencyCompare !== 0) return agencyCompare;
      const tierCompare = a.rateTierName.localeCompare(b.rateTierName);
      if (tierCompare !== 0) return tierCompare;
      const typeCompare = a.billingType.localeCompare(b.billingType);
      if (typeCompare !== 0) return typeCompare;
      if (b.clientRateCents !== a.clientRateCents) {
        return b.clientRateCents - a.clientRateCents;
      }
      return b.payoutSplitPercent - a.payoutSplitPercent;
    });

  return {
    year,
    month,
    periodLabel,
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
    },
    rateTierBreakdown,
  };
}
