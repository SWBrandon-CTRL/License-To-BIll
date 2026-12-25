import { describe, expect, it } from 'vitest';
import type { Invoice, InvoiceLineItem, InvoiceStatus } from '../src/shared/types';
import {
  applyLedgerFilterPreset,
  DEFAULT_LEDGER_FILTER,
  DEFAULT_LEDGER_SORT,
  hasActiveLedgerFilters,
  queryLedgerInvoices,
  toggleLedgerSort,
  type LedgerSortKey,
} from '../src/shared/ledgerQuery';

function makeLineItem(overrides: Partial<InvoiceLineItem> = {}): InvoiceLineItem {
  return {
    id: 1,
    invoiceId: 1,
    rateTierId: 1,
    rateTierName: '$160/hr Standard Rate',
    serviceNote: 'Individual Counselling',
    billingType: 'hourly',
    quantity: 10,
    grossRateCents: 16000,
    payoutSplitPercent: 50,
    netRateCents: 8000,
    grossBilledCents: 160000,
    netEarningsCents: 80000,
    sortOrder: 0,
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const id = overrides.id ?? 1;
  return {
    id,
    invoiceNumber: `LTB-2026-01-${String(id).padStart(3, '0')}`,
    agencyId: 1,
    agencyNameSnapshot: 'Maple Grove Counselling',
    agencyAddressSnapshot: '100 Main St',
    agencyEmailSnapshot: 'billing@maplegrove.example',
    billingYear: 2026,
    billingMonth: 1,
    issueDate: '2026-01-31',
    paymentTerms: 'Net 15',
    notes: '',
    status: 'Draft' as InvoiceStatus,
    includePractitionerSignature: true,
    taxEnabled: false,
    taxLabel: 'HST',
    taxRatePercent: 13,
    taxNumber: '',
    totalHours: 10,
    grossBilledCents: 160000,
    netEarningsCents: 80000,
    taxCents: 0,
    invoiceTotalCents: 80000,
    signatoriesSnapshot: [],
    practitionerSnapshotLocked: false,
    practitionerNameSnapshot: null,
    practitionerCredentialsSnapshot: null,
    practitionerOcswsswSnapshot: null,
    practitionerAddressSnapshot: null,
    practitionerPhoneSnapshot: null,
    practitionerEmailSnapshot: null,
    practitionerSignatureSnapshot: null,
    lineItems: [makeLineItem({ invoiceId: id })],
    lastExportedPath: null,
    createdAt: '2026-01-31T00:00:00.000Z',
    updatedAt: '2026-01-31T00:00:00.000Z',
    ...overrides,
  };
}

describe('ledgerQuery', () => {
  it('defaults to sorting by Billing Period descending with id descending tie-break and computes totals without mutating input', () => {
    const older = makeInvoice({
      id: 1,
      invoiceNumber: 'LTB-2025-11-001',
      billingYear: 2025,
      billingMonth: 11,
      totalHours: 8.25,
      grossBilledCents: 132000,
      netEarningsCents: 66000,
    });
    const samePeriodFirst = makeInvoice({
      id: 2,
      invoiceNumber: 'LTB-2026-03-001',
      billingYear: 2026,
      billingMonth: 3,
      totalHours: 12.1,
      grossBilledCents: 193600,
      netEarningsCents: 96800,
    });
    const samePeriodSecond = makeInvoice({
      id: 5,
      invoiceNumber: 'LTB-2026-03-002',
      billingYear: 2026,
      billingMonth: 3,
      totalHours: 4.2,
      grossBilledCents: 67200,
      netEarningsCents: 33600,
    });
    const middle = makeInvoice({
      id: 3,
      invoiceNumber: 'LTB-2026-01-001',
      billingYear: 2026,
      billingMonth: 1,
      totalHours: 5.0,
      grossBilledCents: 80000,
      netEarningsCents: 40000,
    });

    const input = [older, samePeriodFirst, middle, samePeriodSecond];
    const snapshotIds = input.map((inv) => inv.id);

    const result = queryLedgerInvoices(input, DEFAULT_LEDGER_FILTER, DEFAULT_LEDGER_SORT);

    expect(result.invoices.map((inv) => inv.id)).toEqual([5, 2, 3, 1]);
    expect(input.map((inv) => inv.id)).toEqual(snapshotIds);
    expect(result.totals).toEqual({
      count: 4,
      totalHours: 29.55,
      netEarningsCents: 236400,
    });
    expect('grossBilledCents' in result.totals).toBe(false);
  });

  it('matches case-insensitively across Invoice Number, Agency name, invoice notes, Rate Tier names, and line item service notes', () => {
    const invA = makeInvoice({
      id: 10,
      invoiceNumber: 'LTB-2026-04-007',
      agencyId: 1,
      agencyNameSnapshot: 'Maple Grove Counselling',
      notes: 'Includes holiday coverage adjustment',
      totalHours: 6,
      grossBilledCents: 96000,
      netEarningsCents: 48000,
      lineItems: [
        makeLineItem({
          id: 101,
          invoiceId: 10,
          rateTierName: 'Standard Adult Session',
          serviceNote: 'Trauma-informed intake review',
        }),
      ],
    });
    const invB = makeInvoice({
      id: 11,
      invoiceNumber: 'INV-2026-05-012',
      agencyId: 2,
      agencyNameSnapshot: 'Harbourview Wellness',
      notes: 'Direct deposit confirmed',
      totalHours: 4,
      grossBilledCents: 60000,
      netEarningsCents: 36000,
      lineItems: [
        makeLineItem({
          id: 102,
          invoiceId: 11,
          rateTierName: 'Sliding Scale Tier',
          serviceNote: 'Couples follow-up series',
        }),
      ],
    });

    const invoices = [invA, invB];

    // Invoice Number (case-insensitive + trimmed)
    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, searchQuery: '  inv-2026-05  ' })
        .invoices.map((inv) => inv.id),
    ).toEqual([11]);

    // Agency name
    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, searchQuery: 'MAPLE GROVE' })
        .invoices.map((inv) => inv.id),
    ).toEqual([10]);

    // Invoice notes
    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, searchQuery: 'holiday coverage' })
        .invoices.map((inv) => inv.id),
    ).toEqual([10]);

    // Rate Tier name
    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, searchQuery: 'sliding scale' })
        .invoices.map((inv) => inv.id),
    ).toEqual([11]);

    // Invoice Line Item service note + recalculated totals
    const serviceMatch = queryLedgerInvoices(invoices, {
      ...DEFAULT_LEDGER_FILTER,
      searchQuery: 'TRAUMA-INFORMED',
    });
    expect(serviceMatch.invoices.map((inv) => inv.id)).toEqual([10]);
    expect(serviceMatch.totals).toEqual({
      count: 1,
      totalHours: 6,
      netEarningsCents: 48000,
    });

    // Non-matching search
    const noMatch = queryLedgerInvoices(invoices, {
      ...DEFAULT_LEDGER_FILTER,
      searchQuery: 'nonexistent-keyword',
    });
    expect(noMatch.invoices).toEqual([]);
    expect(noMatch.totals).toEqual({
      count: 0,
      totalHours: 0,
      netEarningsCents: 0,
    });
  });

  it('filters by Agency, Year, Month, and Status individually and in combination, and supports programmatic filter presets', () => {
    const invoices = [
      makeInvoice({
        id: 1,
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove Counselling',
        billingYear: 2025,
        billingMonth: 12,
        status: 'Paid',
        totalHours: 10,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
      }),
      makeInvoice({
        id: 2,
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove Counselling',
        billingYear: 2026,
        billingMonth: 3,
        status: 'Sent',
        totalHours: 8,
        grossBilledCents: 128000,
        netEarningsCents: 64000,
      }),
      makeInvoice({
        id: 3,
        agencyId: 2,
        agencyNameSnapshot: 'Harbourview Wellness',
        billingYear: 2026,
        billingMonth: 3,
        status: 'Paid',
        totalHours: 5,
        grossBilledCents: 90000,
        netEarningsCents: 54000,
      }),
      makeInvoice({
        id: 4,
        agencyId: 2,
        agencyNameSnapshot: 'Harbourview Wellness',
        billingYear: 2026,
        billingMonth: 6,
        status: 'Draft',
        totalHours: 3,
        grossBilledCents: 54000,
        netEarningsCents: 32400,
      }),
    ];

    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, agencyId: 2 }).invoices.map(
        (inv) => inv.id,
      ),
    ).toEqual([4, 3]);

    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, year: 2025 }).invoices.map(
        (inv) => inv.id,
      ),
    ).toEqual([1]);

    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, month: 3 }).invoices.map(
        (inv) => inv.id,
      ),
    ).toEqual([3, 2]);

    expect(
      queryLedgerInvoices(invoices, { ...DEFAULT_LEDGER_FILTER, status: 'Paid' }).invoices.map(
        (inv) => inv.id,
      ),
    ).toEqual([3, 1]);

    // Combined filter via programmatic handoff preset (e.g. clicking March 2026 for Agency 1 on Dashboard)
    const handoffFilter = applyLedgerFilterPreset({
      year: 2026,
      month: 3,
      agencyId: 1,
      token: 1,
    });
    expect(handoffFilter).toEqual({
      searchQuery: '',
      agencyId: 1,
      year: 2026,
      month: 3,
      status: null,
    });
    const handoffResult = queryLedgerInvoices(invoices, handoffFilter);
    expect(handoffResult.invoices.map((inv) => inv.id)).toEqual([2]);
    expect(handoffResult.totals).toEqual({
      count: 1,
      totalHours: 8,
      netEarningsCents: 64000,
    });

    // Active filter detection
    expect(hasActiveLedgerFilters(DEFAULT_LEDGER_FILTER)).toBe(false);
    expect(hasActiveLedgerFilters({ ...DEFAULT_LEDGER_FILTER, searchQuery: '   ' })).toBe(false);
    expect(hasActiveLedgerFilters({ ...DEFAULT_LEDGER_FILTER, searchQuery: 'maple' })).toBe(true);
    expect(hasActiveLedgerFilters({ ...DEFAULT_LEDGER_FILTER, month: 3 })).toBe(true);
    expect(hasActiveLedgerFilters({ ...DEFAULT_LEDGER_FILTER, year: 2026 })).toBe(true);
    expect(hasActiveLedgerFilters({ ...DEFAULT_LEDGER_FILTER, agencyId: 1 })).toBe(true);
    expect(hasActiveLedgerFilters({ ...DEFAULT_LEDGER_FILTER, status: 'Draft' })).toBe(true);
  });

  it('sorts deterministically ascending and descending across every sortable column with id descending tie-break', () => {
    const inv1 = makeInvoice({
      id: 1,
      invoiceNumber: 'LTB-2026-02-2',
      agencyId: 2,
      agencyNameSnapshot: 'Cedar Creek Clinic',
      billingYear: 2026,
      billingMonth: 2,
      issueDate: '2026-02-28',
      totalHours: 12,
      grossBilledCents: 180000,
      netEarningsCents: 90000,
      status: 'Paid',
    });
    const inv2 = makeInvoice({
      id: 2,
      invoiceNumber: 'LTB-2026-02-10',
      agencyId: 1,
      agencyNameSnapshot: 'birchwood Therapy',
      billingYear: 2026,
      billingMonth: 5,
      issueDate: '2026-05-31',
      totalHours: 6.5,
      grossBilledCents: 104000,
      netEarningsCents: 62400,
      status: 'Draft',
    });
    const inv3 = makeInvoice({
      id: 3,
      invoiceNumber: 'LTB-2026-02-1',
      agencyId: 3,
      agencyNameSnapshot: 'Maple Grove Counselling',
      billingYear: 2025,
      billingMonth: 12,
      issueDate: '2025-12-31',
      totalHours: 20,
      grossBilledCents: 320000,
      netEarningsCents: 160000,
      status: 'Sent',
    });
    const inv4 = makeInvoice({
      id: 4,
      invoiceNumber: 'LTB-2026-02-2',
      agencyId: 2,
      agencyNameSnapshot: 'Cedar Creek Clinic',
      billingYear: 2026,
      billingMonth: 2,
      issueDate: '2026-02-28',
      totalHours: 12,
      grossBilledCents: 180000,
      netEarningsCents: 90000,
      status: 'Paid',
    });

    const invoices = [inv1, inv2, inv3, inv4];

    const sortIds = (key: LedgerSortKey, direction: 'asc' | 'desc') =>
      queryLedgerInvoices(invoices, DEFAULT_LEDGER_FILTER, { key, direction }).invoices.map(
        (inv) => inv.id,
      );

    // Invoice Number (numeric-aware: 1 < 2 < 10; tie on 2 breaks by id desc -> 4 before 1)
    expect(sortIds('invoiceNumber', 'asc')).toEqual([3, 4, 1, 2]);
    expect(sortIds('invoiceNumber', 'desc')).toEqual([2, 4, 1, 3]);

    // Agency (case-insensitive: birchwood < Cedar Creek < Maple Grove; tie breaks by id desc)
    expect(sortIds('agency', 'asc')).toEqual([2, 4, 1, 3]);
    expect(sortIds('agency', 'desc')).toEqual([3, 4, 1, 2]);

    // Billing Period (2025-12 < 2026-02 < 2026-05; tie breaks by id desc)
    expect(sortIds('billingPeriod', 'asc')).toEqual([3, 4, 1, 2]);
    expect(sortIds('billingPeriod', 'desc')).toEqual([2, 4, 1, 3]);

    // Issue Date (2025-12-31 < 2026-02-28 < 2026-05-31; tie breaks by id desc)
    expect(sortIds('issueDate', 'asc')).toEqual([3, 4, 1, 2]);
    expect(sortIds('issueDate', 'desc')).toEqual([2, 4, 1, 3]);

    // Hours (6.5 < 12 < 20; tie breaks by id desc)
    expect(sortIds('hours', 'asc')).toEqual([2, 4, 1, 3]);
    expect(sortIds('hours', 'desc')).toEqual([3, 4, 1, 2]);

    // Net Earnings (62400 < 90000 < 160000; tie breaks by id desc)
    expect(sortIds('net', 'asc')).toEqual([2, 4, 1, 3]);
    expect(sortIds('net', 'desc')).toEqual([3, 4, 1, 2]);

    // Status (workflow order: Draft < Sent < Paid; tie breaks by id desc)
    expect(sortIds('status', 'asc')).toEqual([2, 3, 4, 1]);
    expect(sortIds('status', 'desc')).toEqual([4, 1, 3, 2]);
  });

  it('toggles sort direction when clicking the active column and selects a sensible default direction for a new column', () => {
    expect(toggleLedgerSort(DEFAULT_LEDGER_SORT, 'billingPeriod')).toEqual({
      key: 'billingPeriod',
      direction: 'asc',
    });
    expect(toggleLedgerSort({ key: 'billingPeriod', direction: 'asc' }, 'billingPeriod')).toEqual({
      key: 'billingPeriod',
      direction: 'desc',
    });
    expect(toggleLedgerSort(DEFAULT_LEDGER_SORT, 'agency')).toEqual({
      key: 'agency',
      direction: 'asc',
    });
    expect(toggleLedgerSort(DEFAULT_LEDGER_SORT, 'net')).toEqual({
      key: 'net',
      direction: 'desc',
    });
  });
});
