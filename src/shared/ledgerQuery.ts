import { roundQuantity } from './billing';
import type { Invoice, InvoiceStatus } from './types';

export type LedgerSortKey =
  | 'invoiceNumber'
  | 'agency'
  | 'billingPeriod'
  | 'issueDate'
  | 'hours'
  | 'net'
  | 'status';

export type LedgerSortDirection = 'asc' | 'desc';

export interface LedgerFilterState {
  searchQuery: string;
  agencyId: number | null;
  year: number | null;
  month: number | null;
  status: InvoiceStatus | null;
}

export interface LedgerSortState {
  key: LedgerSortKey;
  direction: LedgerSortDirection;
}

export interface LedgerFilterPreset {
  agencyId?: number | null;
  year?: number | null;
  month?: number | null;
  status?: InvoiceStatus | null;
  searchQuery?: string;
  token: number;
}

export interface LedgerTotals {
  count: number;
  totalHours: number;
  netEarningsCents: number;
}

export interface LedgerQueryResult {
  invoices: Invoice[];
  totals: LedgerTotals;
}

export const DEFAULT_LEDGER_FILTER: LedgerFilterState = {
  searchQuery: '',
  agencyId: null,
  year: null,
  month: null,
  status: null,
};

export const DEFAULT_LEDGER_SORT: LedgerSortState = {
  key: 'billingPeriod',
  direction: 'desc',
};

export function hasActiveLedgerFilters(filter: LedgerFilterState): boolean {
  return (
    filter.searchQuery.trim().length > 0 ||
    filter.agencyId !== null ||
    filter.year !== null ||
    filter.month !== null ||
    filter.status !== null
  );
}

export function applyLedgerFilterPreset(preset: LedgerFilterPreset): LedgerFilterState {
  return {
    searchQuery: preset.searchQuery ?? '',
    agencyId: preset.agencyId ?? null,
    year: preset.year ?? null,
    month: preset.month ?? null,
    status: preset.status ?? null,
  };
}

const STATUS_SORT_ORDER: Record<InvoiceStatus, number> = {
  Draft: 0,
  Sent: 1,
  Paid: 2,
};

const ASC_DEFAULT_SORT_KEYS: ReadonlySet<LedgerSortKey> = new Set([
  'invoiceNumber',
  'agency',
  'status',
]);

export function toggleLedgerSort(
  current: LedgerSortState,
  clickedKey: LedgerSortKey,
): LedgerSortState {
  if (current.key === clickedKey) {
    return {
      key: clickedKey,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }
  return {
    key: clickedKey,
    direction: ASC_DEFAULT_SORT_KEYS.has(clickedKey) ? 'asc' : 'desc',
  };
}

function compareInvoicesByKey(a: Invoice, b: Invoice, key: LedgerSortKey): number {
  switch (key) {
    case 'invoiceNumber':
      return a.invoiceNumber.localeCompare(b.invoiceNumber, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    case 'agency':
      return a.agencyNameSnapshot.localeCompare(b.agencyNameSnapshot, undefined, {
        sensitivity: 'base',
      });
    case 'billingPeriod':
      return a.billingYear * 12 + a.billingMonth - (b.billingYear * 12 + b.billingMonth);
    case 'issueDate':
      return a.issueDate.localeCompare(b.issueDate);
    case 'hours':
      return a.totalHours - b.totalHours;
    case 'net':
      return a.netEarningsCents - b.netEarningsCents;
    case 'status':
      return STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
  }
}

function matchesSearchQuery(invoice: Invoice, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  if (invoice.invoiceNumber.toLowerCase().includes(normalizedQuery)) return true;
  if (invoice.agencyNameSnapshot.toLowerCase().includes(normalizedQuery)) return true;
  if (invoice.notes.toLowerCase().includes(normalizedQuery)) return true;
  return invoice.lineItems.some(
    (item) =>
      item.rateTierName.toLowerCase().includes(normalizedQuery) ||
      item.serviceNote.toLowerCase().includes(normalizedQuery),
  );
}

export function queryLedgerInvoices(
  invoices: readonly Invoice[],
  filter: LedgerFilterState = DEFAULT_LEDGER_FILTER,
  sort: LedgerSortState = DEFAULT_LEDGER_SORT,
): LedgerQueryResult {
  const normalizedQuery = filter.searchQuery.trim().toLowerCase();
  const filtered = invoices.filter((inv) => {
    if (filter.agencyId !== null && inv.agencyId !== filter.agencyId) return false;
    if (filter.year !== null && inv.billingYear !== filter.year) return false;
    if (filter.month !== null && inv.billingMonth !== filter.month) return false;
    if (filter.status !== null && inv.status !== filter.status) return false;
    return matchesSearchQuery(inv, normalizedQuery);
  });

  const directionFactor = sort.direction === 'asc' ? 1 : -1;
  const sorted = [...filtered].sort((a, b) => {
    const primaryDiff = compareInvoicesByKey(a, b, sort.key);
    if (primaryDiff !== 0) {
      return primaryDiff * directionFactor;
    }
    return b.id - a.id;
  });

  let totalHoursRaw = 0;
  let netEarningsCents = 0;

  for (const inv of sorted) {
    totalHoursRaw += inv.totalHours;
    netEarningsCents += inv.netEarningsCents;
  }

  return {
    invoices: sorted,
    totals: {
      count: sorted.length,
      totalHours: roundQuantity(totalHoursRaw),
      netEarningsCents,
    },
  };
}
