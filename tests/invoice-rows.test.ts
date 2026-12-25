import { describe, expect, it } from 'vitest';
import {
  applyRateTierSelection,
  createEditableRowsFromAgency,
  createEditableRowsFromInvoice,
  createNewEditableRow,
  CUSTOM_RATE_TIER_VALUE,
  formatRateTierOptionLabel,
  resolveRowTierDropdownState,
  validateEditableInvoiceRows,
  type EditableInvoiceRow,
} from '../src/shared/invoiceRows';
import type { RateTier } from '../src/shared/types';

const SAMPLE_TIERS: RateTier[] = [
  {
    id: 10,
    agencyId: 1,
    name: '$160/hr Standard Rate',
    billingType: 'hourly',
    grossRateCents: 16000,
    payoutSplitOverride: null,
    isArchived: false,
    sortOrder: 0,
  },
  {
    id: 11,
    agencyId: 1,
    name: 'Late Cancellation Fee',
    billingType: 'flat',
    grossRateCents: 7500,
    payoutSplitOverride: 100,
    isArchived: false,
    sortOrder: 1,
  },
  {
    id: 12,
    agencyId: 1,
    name: 'Legacy Sliding Scale',
    billingType: 'hourly',
    grossRateCents: 11000,
    payoutSplitOverride: 55,
    isArchived: true,
    sortOrder: 2,
  },
];

function makeRow(overrides: Partial<EditableInvoiceRow> = {}): EditableInvoiceRow {
  return {
    key: 'row-1',
    rateTierId: null,
    isCustom: false,
    rateTierName: '',
    serviceNote: 'Individual Counselling',
    billingType: 'hourly',
    quantityStr: '4.5',
    clientRateDollarsStr: '160.00',
    payoutSplitStr: '50',
    ...overrides,
  };
}

describe('invoice preset rate tier row mapping', () => {
  it('applies a preset Rate Tier inheriting the Agency default Payout Split and preserves hours and note', () => {
    const updated = applyRateTierSelection(makeRow(), '10', SAMPLE_TIERS, 50);

    expect(updated).toEqual({
      key: 'row-1',
      rateTierId: 10,
      isCustom: false,
      rateTierName: '$160/hr Standard Rate',
      serviceNote: 'Individual Counselling',
      billingType: 'hourly',
      quantityStr: '4.5',
      clientRateDollarsStr: '160.00',
      payoutSplitStr: '50',
    });
  });

  it('applies a flat preset Rate Tier using its Payout Split override (including 0%)', () => {
    const flatUpdated = applyRateTierSelection(makeRow(), '11', SAMPLE_TIERS, 50);

    expect(flatUpdated).toMatchObject({
      rateTierId: 11,
      isCustom: false,
      rateTierName: 'Late Cancellation Fee',
      billingType: 'flat',
      clientRateDollarsStr: '75.00',
      payoutSplitStr: '100',
      quantityStr: '4.5',
      serviceNote: 'Individual Counselling',
    });

    const proBonoTier: RateTier = {
      id: 13,
      agencyId: 1,
      name: 'Pro Bono Session',
      billingType: 'hourly',
      grossRateCents: 10000,
      payoutSplitOverride: 0,
      isArchived: false,
      sortOrder: 3,
    };
    const zeroSplitUpdated = applyRateTierSelection(
      makeRow(),
      '13',
      [...SAMPLE_TIERS, proBonoTier],
      50,
    );
    expect(zeroSplitUpdated.payoutSplitStr).toBe('0');
  });

  it('unlinks a row when selecting Custom / One-off without losing existing row values', () => {
    const linkedRow = makeRow({
      rateTierId: 10,
      isCustom: false,
      rateTierName: '$160/hr Standard Rate',
      billingType: 'hourly',
      quantityStr: '3',
      clientRateDollarsStr: '160.00',
      payoutSplitStr: '50',
    });

    const unlinked = applyRateTierSelection(
      linkedRow,
      CUSTOM_RATE_TIER_VALUE,
      SAMPLE_TIERS,
      50,
    );

    expect(unlinked).toEqual({
      ...linkedRow,
      rateTierId: null,
      isCustom: true,
    });
  });

  it('lists only active Rate Tiers in the dropdown and retains/labels an archived Rate Tier referenced by a Draft row', () => {
    const activeRowState = resolveRowTierDropdownState(SAMPLE_TIERS, {
      rateTierId: 10,
      isCustom: false,
      rateTierName: '$160/hr Standard Rate',
    });
    expect(activeRowState.activeTiers.map((t) => t.id)).toEqual([10, 11]);
    expect(activeRowState.archivedSelectedTier).toBeNull();
    expect(activeRowState.selectedValue).toBe('10');
    expect(activeRowState.isCustomMode).toBe(false);

    const archivedRowState = resolveRowTierDropdownState(SAMPLE_TIERS, {
      rateTierId: 12,
      isCustom: false,
      rateTierName: 'Legacy Sliding Scale',
    });
    expect(archivedRowState.activeTiers.map((t) => t.id)).toEqual([10, 11]);
    expect(archivedRowState.archivedSelectedTier?.id).toBe(12);
    expect(archivedRowState.selectedValue).toBe('12');
    expect(archivedRowState.isCustomMode).toBe(false);
    expect(formatRateTierOptionLabel(archivedRowState.archivedSelectedTier!)).toBe(
      'Legacy Sliding Scale (Archived)',
    );
    expect(formatRateTierOptionLabel(SAMPLE_TIERS[0])).toBe('$160/hr Standard Rate — $160.00/hr');
    expect(formatRateTierOptionLabel(SAMPLE_TIERS[1])).toBe('Late Cancellation Fee — $75.00 flat');
  });

  it('resolves dropdown state cleanly for freshly added rows, custom rows, zero-active-tier agencies, and cross-agency rows', () => {
    // Freshly added row on an agency with active tiers -> prompt selection
    const freshRowState = resolveRowTierDropdownState(SAMPLE_TIERS, {
      rateTierId: null,
      isCustom: false,
      rateTierName: '',
    });
    expect(freshRowState.selectedValue).toBe('');
    expect(freshRowState.isCustomMode).toBe(false);

    // Freshly added row on an agency with zero active tiers -> direct custom mode
    const onlyArchivedTiers = SAMPLE_TIERS.filter((t) => t.isArchived);
    const noActiveTiersState = resolveRowTierDropdownState(onlyArchivedTiers, {
      rateTierId: null,
      isCustom: false,
      rateTierName: '',
    });
    expect(noActiveTiersState.activeTiers).toEqual([]);
    expect(noActiveTiersState.selectedValue).toBe(CUSTOM_RATE_TIER_VALUE);
    expect(noActiveTiersState.isCustomMode).toBe(true);

    // Existing custom row -> Custom / One-off selected with text input visible
    const customRowState = resolveRowTierDropdownState(SAMPLE_TIERS, {
      rateTierId: null,
      isCustom: true,
      rateTierName: 'Ad-hoc Workshop',
    });
    expect(customRowState.selectedValue).toBe(CUSTOM_RATE_TIER_VALUE);
    expect(customRowState.isCustomMode).toBe(true);

    // Row referencing a rateTierId from another Agency (e.g., after switching Agency on Draft) -> custom fallback preserves name
    const foreignTierState = resolveRowTierDropdownState(SAMPLE_TIERS, {
      rateTierId: 999,
      isCustom: false,
      rateTierName: 'Other Agency Tier',
    });
    expect(foreignTierState.archivedSelectedTier).toBeNull();
    expect(foreignTierState.selectedValue).toBe(CUSTOM_RATE_TIER_VALUE);
    expect(foreignTierState.isCustomMode).toBe(true);
  });

  it('builds editable rows consistently for New Invoices, loaded Drafts, and + Add Row', () => {
    const agencyRows = createEditableRowsFromAgency({
      defaultPayoutSplit: 50,
      rateTiers: SAMPLE_TIERS,
    });
    expect(agencyRows).toHaveLength(2);
    expect(agencyRows[0]).toMatchObject({
      rateTierId: 10,
      isCustom: false,
      rateTierName: '$160/hr Standard Rate',
      billingType: 'hourly',
      clientRateDollarsStr: '160.00',
      payoutSplitStr: '50',
      quantityStr: '',
    });
    expect(agencyRows[1]).toMatchObject({
      rateTierId: 11,
      isCustom: false,
      rateTierName: 'Late Cancellation Fee',
      billingType: 'flat',
      clientRateDollarsStr: '75.00',
      payoutSplitStr: '100',
      quantityStr: '',
    });

    const invoiceRows = createEditableRowsFromInvoice({
      lineItems: [
        {
          id: 1,
          invoiceId: 100,
          rateTierId: 12,
          rateTierName: 'Legacy Sliding Scale',
          serviceNote: 'Carried over',
          billingType: 'hourly',
          quantity: 2.5,
          grossRateCents: 11000,
          payoutSplitPercent: 55,
          netRateCents: 6050,
          grossBilledCents: 27500,
          netEarningsCents: 15125,
          sortOrder: 0,
        },
        {
          id: 2,
          invoiceId: 100,
          rateTierId: null,
          rateTierName: 'One-off Assessment',
          serviceNote: '',
          billingType: 'flat',
          quantity: 1,
          grossRateCents: 20000,
          payoutSplitPercent: 60,
          netRateCents: 12000,
          grossBilledCents: 20000,
          netEarningsCents: 12000,
          sortOrder: 1,
        },
      ],
    });
    expect(invoiceRows[0]).toMatchObject({
      rateTierId: 12,
      isCustom: false,
      rateTierName: 'Legacy Sliding Scale',
      quantityStr: '2.5',
      clientRateDollarsStr: '110.00',
      payoutSplitStr: '55',
    });
    expect(invoiceRows[1]).toMatchObject({
      rateTierId: null,
      isCustom: true,
      rateTierName: 'One-off Assessment',
      quantityStr: '1',
      clientRateDollarsStr: '200.00',
      payoutSplitStr: '60',
    });

    const addedRow = createNewEditableRow({
      key: 'new-1',
      agency: { defaultPayoutSplit: 65, rateTiers: SAMPLE_TIERS },
    });
    expect(addedRow).toMatchObject({
      key: 'new-1',
      rateTierId: null,
      isCustom: false,
      rateTierName: '',
      clientRateDollarsStr: '0.00',
      payoutSplitStr: '65',
    });

    const addedRowNoActiveTiers = createNewEditableRow({
      key: 'new-2',
      agency: { defaultPayoutSplit: 65, rateTiers: SAMPLE_TIERS.filter((t) => t.isArchived) },
    });
    expect(addedRowNoActiveTiers).toMatchObject({
      key: 'new-2',
      rateTierId: null,
      isCustom: true,
      rateTierName: '',
      clientRateDollarsStr: '0.00',
      payoutSplitStr: '65',
    });
  });

  it('blocks saving when a row with hours/quantity has no selected Rate Tier or blank custom name, while ignoring 0-quantity rows', () => {
    // Unselected newly added row with quantity > 0 -> blocked with clear message
    const unselectedWithHours = makeRow({
      rateTierId: null,
      isCustom: false,
      rateTierName: '',
      quantityStr: '2.5',
      clientRateDollarsStr: '0.00',
    });
    expect(validateEditableInvoiceRows([unselectedWithHours])).toMatch(
      /select a Rate Tier.*Custom \/ One-off/i,
    );

    // Custom row with quantity > 0 but blank name -> blocked with clear message
    const customBlankName = makeRow({
      rateTierId: null,
      isCustom: true,
      rateTierName: '   ',
      quantityStr: '1',
      clientRateDollarsStr: '150.00',
    });
    expect(validateEditableInvoiceRows([customBlankName])).toMatch(
      /enter a Rate Tier name/i,
    );

    // Unselected row with 0 / empty quantity alongside a valid selected row -> allowed
    const validPresetRow = makeRow({
      rateTierId: 10,
      isCustom: false,
      rateTierName: '$160/hr Standard Rate',
      quantityStr: '4',
      clientRateDollarsStr: '160.00',
    });
    const unselectedZeroRow = makeRow({
      rateTierId: null,
      isCustom: false,
      rateTierName: '',
      quantityStr: '',
      clientRateDollarsStr: '0.00',
    });
    expect(validateEditableInvoiceRows([validPresetRow, unselectedZeroRow])).toBeNull();

    // Named custom row with quantity > 0 -> allowed
    const validCustomRow = makeRow({
      rateTierId: null,
      isCustom: true,
      rateTierName: 'Ad-hoc Consultation',
      quantityStr: '1.5',
      clientRateDollarsStr: '200.00',
    });
    expect(validateEditableInvoiceRows([validCustomRow])).toBeNull();

    // All zero / blank rows -> blocked
    expect(validateEditableInvoiceRows([unselectedZeroRow])).toMatch(/greater than 0/i);
  });
});
