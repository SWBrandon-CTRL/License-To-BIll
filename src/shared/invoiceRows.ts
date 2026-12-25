import { centsToDollars, formatCad } from './billing';
import type {
  Agency,
  BillingType,
  Invoice,
  InvoiceSignatorySnapshot,
  RateTier,
} from './types';

export interface InvoiceEditorAgencyContext {
  preserveSnapshot: boolean;
  useSavedInvoicePdf: boolean;
  displayAgencyName: string;
  signatories: InvoiceSignatorySnapshot[];
  taxConfig: {
    taxEnabled: boolean;
    taxLabel: string;
    taxRatePercent: number;
  };
}

export function resolveInvoiceEditorAgencyContext(options: {
  invoice: Pick<
    Invoice,
    | 'agencyId'
    | 'status'
    | 'agencyNameSnapshot'
    | 'signatoriesSnapshot'
    | 'taxEnabled'
    | 'taxLabel'
    | 'taxRatePercent'
  > | null;
  selectedAgency: Pick<
    Agency,
    'id' | 'name' | 'signatories' | 'taxEnabled' | 'taxLabel' | 'taxRatePercent'
  > | null;
  agencyId: number;
  isDirty: boolean;
}): InvoiceEditorAgencyContext {
  const { invoice, selectedAgency, agencyId, isDirty } = options;
  const isLocked = Boolean(invoice && invoice.status !== 'Draft');
  const preserveSnapshot = Boolean(
    invoice && (isLocked || (!isDirty && invoice.agencyId === agencyId)),
  );
  const useSavedInvoicePdf = Boolean(invoice && (isLocked || !isDirty));

  if (preserveSnapshot && invoice) {
    return {
      preserveSnapshot: true,
      useSavedInvoicePdf,
      displayAgencyName: invoice.agencyNameSnapshot,
      signatories: invoice.signatoriesSnapshot,
      taxConfig: {
        taxEnabled: invoice.taxEnabled,
        taxLabel: invoice.taxLabel,
        taxRatePercent: invoice.taxRatePercent,
      },
    };
  }

  return {
    preserveSnapshot: false,
    useSavedInvoicePdf,
    displayAgencyName: selectedAgency?.name ?? invoice?.agencyNameSnapshot ?? 'Select Agency',
    signatories:
      selectedAgency?.signatories.map((s) => ({ label: s.label, title: s.title })) ?? [],
    taxConfig: {
      taxEnabled: selectedAgency?.taxEnabled ?? false,
      taxLabel: selectedAgency?.taxLabel ?? 'HST',
      taxRatePercent: selectedAgency?.taxRatePercent ?? 13,
    },
  };
}

export const CUSTOM_RATE_TIER_VALUE = '__custom__' as const;

export interface EditableInvoiceRow {
  key: string;
  rateTierId: number | null;
  isCustom: boolean;
  rateTierName: string;
  serviceNote: string;
  billingType: BillingType;
  quantityStr: string;
  clientRateDollarsStr: string;
  payoutSplitStr: string;
}

export interface PresetRateTierRowFields {
  rateTierId: number;
  isCustom: false;
  rateTierName: string;
  billingType: BillingType;
  clientRateDollarsStr: string;
  payoutSplitStr: string;
}

export interface RowTierDropdownState {
  activeTiers: RateTier[];
  archivedSelectedTier: RateTier | null;
  selectedValue: string;
  isCustomMode: boolean;
}

export function resolvePresetRowFields(
  tier: Pick<RateTier, 'id' | 'name' | 'billingType' | 'grossRateCents' | 'payoutSplitOverride'>,
  agencyDefaultSplit: number,
): PresetRateTierRowFields {
  const effectiveSplit = tier.payoutSplitOverride ?? agencyDefaultSplit;
  return {
    rateTierId: tier.id,
    isCustom: false,
    rateTierName: tier.name,
    billingType: tier.billingType,
    clientRateDollarsStr: centsToDollars(tier.grossRateCents).toFixed(2),
    payoutSplitStr: String(effectiveSplit),
  };
}

export function applyRateTierSelection(
  row: EditableInvoiceRow,
  selectedValue: string,
  agencyRateTiers: readonly RateTier[],
  agencyDefaultSplit: number,
): EditableInvoiceRow {
  if (selectedValue === CUSTOM_RATE_TIER_VALUE) {
    return {
      ...row,
      rateTierId: null,
      isCustom: true,
    };
  }
  const parsedTierId = Number.parseInt(selectedValue, 10);
  if (!Number.isFinite(parsedTierId)) {
    return row;
  }
  const matchedTier = agencyRateTiers.find((tier) => tier.id === parsedTierId);
  if (!matchedTier) {
    return row;
  }
  return {
    ...row,
    ...resolvePresetRowFields(matchedTier, agencyDefaultSplit),
  };
}

export function resolveRowTierDropdownState(
  agencyRateTiers: readonly RateTier[],
  row: Pick<EditableInvoiceRow, 'rateTierId' | 'isCustom' | 'rateTierName'>,
): RowTierDropdownState {
  const activeTiers = agencyRateTiers.filter((tier) => !tier.isArchived);
  const matchedTier =
    row.rateTierId !== null
      ? agencyRateTiers.find((tier) => tier.id === row.rateTierId) ?? null
      : null;

  if (matchedTier) {
    return {
      activeTiers,
      archivedSelectedTier: matchedTier.isArchived ? matchedTier : null,
      selectedValue: String(matchedTier.id),
      isCustomMode: false,
    };
  }

  const isExistingOrCustomRow =
    row.isCustom || row.rateTierId !== null || row.rateTierName.trim().length > 0;
  if (isExistingOrCustomRow || activeTiers.length === 0) {
    return {
      activeTiers,
      archivedSelectedTier: null,
      selectedValue: CUSTOM_RATE_TIER_VALUE,
      isCustomMode: true,
    };
  }

  return {
    activeTiers,
    archivedSelectedTier: null,
    selectedValue: '',
    isCustomMode: false,
  };
}

export function formatRateTierOptionLabel(
  tier: Pick<RateTier, 'name' | 'billingType' | 'grossRateCents' | 'isArchived'>,
): string {
  if (tier.isArchived) {
    return `${tier.name} (Archived)`;
  }
  const rateSuffix =
    tier.billingType === 'hourly'
      ? `${formatCad(tier.grossRateCents)}/hr`
      : `${formatCad(tier.grossRateCents)} flat`;
  return `${tier.name} — ${rateSuffix}`;
}

export function createEditableRowsFromAgency(
  agency: Pick<Agency, 'defaultPayoutSplit' | 'rateTiers'>,
): EditableInvoiceRow[] {
  return agency.rateTiers
    .filter((tier) => !tier.isArchived)
    .map((tier) => ({
      key: `tier-${tier.id}`,
      ...resolvePresetRowFields(tier, agency.defaultPayoutSplit),
      serviceNote: '',
      quantityStr: '',
    }));
}

export function createEditableRowsFromInvoice(
  invoice: Pick<Invoice, 'lineItems'>,
): EditableInvoiceRow[] {
  return invoice.lineItems.map((line, idx) => ({
    key: `line-${line.id}-${idx}`,
    rateTierId: line.rateTierId,
    isCustom: line.rateTierId === null,
    rateTierName: line.rateTierName,
    serviceNote: line.serviceNote,
    billingType: line.billingType,
    quantityStr: String(line.quantity),
    clientRateDollarsStr: centsToDollars(line.grossRateCents).toFixed(2),
    payoutSplitStr: String(line.payoutSplitPercent),
  }));
}

export function createNewEditableRow(options: {
  key: string;
  agency: Pick<Agency, 'defaultPayoutSplit' | 'rateTiers'> | null;
}): EditableInvoiceRow {
  const activeCount = options.agency
    ? options.agency.rateTiers.filter((tier) => !tier.isArchived).length
    : 0;
  return {
    key: options.key,
    rateTierId: null,
    isCustom: activeCount === 0,
    rateTierName: '',
    serviceNote: '',
    billingType: 'hourly',
    quantityStr: '',
    clientRateDollarsStr: '0.00',
    payoutSplitStr: String(options.agency?.defaultPayoutSplit ?? 50),
  };
}

export function validateEditableInvoiceRows(
  rows: readonly Pick<EditableInvoiceRow, 'rateTierId' | 'isCustom' | 'rateTierName' | 'quantityStr'>[],
): string | null {
  let hasActiveRow = false;
  for (const row of rows) {
    const quantity = Number.parseFloat(row.quantityStr) || 0;
    if (quantity <= 0) {
      continue;
    }
    hasActiveRow = true;
    const hasName = row.rateTierName.trim().length > 0;
    if (row.rateTierId === null && !hasName) {
      return row.isCustom
        ? 'Please enter a Rate Tier name for every custom row with hours or quantity.'
        : 'Please select a Rate Tier (or choose Custom / One-off…) for every row with hours or quantity.';
    }
  }
  if (!hasActiveRow) {
    return 'Enter hours or quantity greater than 0 on at least one rate tier.';
  }
  return null;
}
