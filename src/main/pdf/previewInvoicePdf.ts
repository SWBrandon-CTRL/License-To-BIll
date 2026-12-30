import {
  buildSignatoriesSnapshot,
  computeInvoiceTotals,
  formatLocalIsoDate,
  resolveDraftInvoiceNumber,
  resolveDraftTaxSnapshot,
  resolveEffectivePdfIssueDate,
} from '../../shared/billing';
import type {
  Invoice,
  InvoiceDraftPreviewInput,
  InvoiceLineItem,
} from '../../shared/types';
import type { LicenseToBillDatabase } from '../db/database';
import { generateInvoicePdfBytes } from './generateInvoicePdf';

export async function renderSavedInvoicePreviewPdf(
  db: LicenseToBillDatabase,
  invoiceId: number,
  now?: Date,
): Promise<Uint8Array> {
  const invoice = db.getInvoice(invoiceId);
  if (!invoice) {
    throw new Error('Invoice not found.');
  }
  const practitioner = db.getPractitioner();
  const effectiveIssueDate = resolveEffectivePdfIssueDate(invoice, now);
  const invoiceForPdf =
    effectiveIssueDate === invoice.issueDate
      ? invoice
      : { ...invoice, issueDate: effectiveIssueDate };
  return generateInvoicePdfBytes(invoiceForPdf, practitioner);
}

export async function renderDraftPreviewPdf(
  db: LicenseToBillDatabase,
  input: InvoiceDraftPreviewInput,
  now?: Date,
): Promise<Uint8Array> {
  if (input.billingMonth < 1 || input.billingMonth > 12) {
    throw new Error('Billing month must be between 1 and 12.');
  }

  const existing = input.id ? db.getInvoice(input.id) : null;
  if (existing && existing.status !== 'Draft') {
    const practitioner = db.getPractitioner();
    return generateInvoicePdfBytes(existing, practitioner);
  }

  const agency = db.getAgency(input.agencyId);
  if (!agency) {
    throw new Error('Selected agency was not found.');
  }

  const activeLineInputs = input.lineItems.filter((item) => item.quantity > 0);
  if (activeLineInputs.length === 0) {
    throw new Error('Add at least one rate tier with hours or quantity greater than 0.');
  }

  const { taxEnabled, taxLabel, taxRatePercent, taxNumber } = resolveDraftTaxSnapshot(agency);

  const totals = computeInvoiceTotals(activeLineInputs, { taxEnabled, taxRatePercent });

  const invoiceNumber = resolveDraftInvoiceNumber({
    existing,
    billingYear: input.billingYear,
    billingMonth: input.billingMonth,
    requestedNumber: input.invoiceNumber,
    getNextNumber: () =>
      db.getNextInvoiceNumber(input.billingYear, input.billingMonth, existing?.id ?? null),
    appendPreviewForNew: true,
  });

  const signatoriesSnapshot = buildSignatoriesSnapshot(agency);

  const lineItems: InvoiceLineItem[] = totals.computedLines.map((line, idx) => ({
    id: idx + 1,
    invoiceId: existing?.id ?? 0,
    rateTierId: line.rateTierId,
    rateTierName: line.rateTierName.trim() || 'Service',
    serviceNote: line.serviceNote.trim(),
    billingType: line.billingType,
    quantity: line.quantity,
    grossRateCents: line.grossRateCents,
    payoutSplitPercent: line.payoutSplitPercent,
    netRateCents: line.netRateCents,
    grossBilledCents: line.grossBilledCents,
    netEarningsCents: line.netEarningsCents,
    sortOrder: idx,
  }));

  const previewTimestamp = existing?.updatedAt ?? new Date().toISOString();
  const transientInvoice: Invoice = {
    id: existing?.id ?? 0,
    invoiceNumber,
    agencyId: agency.id,
    agencyNameSnapshot: agency.name,
    agencyAddressSnapshot: agency.address,
    agencyEmailSnapshot: agency.email,
    billingYear: input.billingYear,
    billingMonth: input.billingMonth,
    issueDate: formatLocalIsoDate(now),
    paymentTerms: input.paymentTerms.trim(),
    notes: input.notes.trim(),
    status: 'Draft',
    includePractitionerSignature: input.includePractitionerSignature,
    taxEnabled,
    taxLabel,
    taxRatePercent,
    taxNumber,
    totalHours: totals.totalHours,
    grossBilledCents: totals.grossBilledCents,
    netEarningsCents: totals.netEarningsCents,
    taxCents: totals.taxCents,
    invoiceTotalCents: totals.invoiceTotalCents,
    signatoriesSnapshot,
    practitionerSnapshotLocked: false,
    practitionerNameSnapshot: null,
    practitionerCredentialsSnapshot: null,
    practitionerOcswsswSnapshot: null,
    practitionerAddressSnapshot: null,
    practitionerPhoneSnapshot: null,
    practitionerEmailSnapshot: null,
    practitionerSignatureSnapshot: null,
    lineItems,
    lastExportedPath: existing?.lastExportedPath ?? null,
    createdAt: existing?.createdAt ?? previewTimestamp,
    updatedAt: previewTimestamp,
  };

  const practitioner = db.getPractitioner();
  return generateInvoicePdfBytes(transientInvoice, practitioner);
}
