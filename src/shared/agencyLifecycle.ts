import type { InvoiceStatus } from './types';

export interface AgencyInvoiceCounts {
  draftCount: number;
  finalizedCount: number;
}

/**
 * Returns a plain-language blocking reason when an Agency has existing Invoices
 * and therefore cannot be permanently deleted, or null when deletion is allowed.
 */
export function getAgencyDeleteBlockerMessage(
  agencyName: string,
  counts: AgencyInvoiceCounts,
): string | null {
  const draftCount = Math.max(0, Math.floor(counts.draftCount));
  const finalizedCount = Math.max(0, Math.floor(counts.finalizedCount));
  const totalCount = draftCount + finalizedCount;

  if (totalCount === 0) {
    return null;
  }

  if (finalizedCount === 0 && draftCount > 0) {
    const noun = draftCount === 1 ? 'Draft invoice' : 'Draft invoices';
    return `Cannot delete "${agencyName}" because it has ${draftCount} ${noun}. Use Archive Agency instead, or delete its ${noun} first.`;
  }

  const noun = totalCount === 1 ? 'invoice' : 'invoices';
  return `Cannot delete "${agencyName}" because it has ${totalCount} existing ${noun}. Use Archive Agency instead so historical billing records remain intact.`;
}

export function countAgencyInvoices(
  invoices: readonly { agencyId: number; status: InvoiceStatus }[],
  agencyId: number,
): AgencyInvoiceCounts {
  let draftCount = 0;
  let finalizedCount = 0;
  for (const inv of invoices) {
    if (inv.agencyId !== agencyId) continue;
    if (inv.status === 'Draft') {
      draftCount += 1;
    } else {
      finalizedCount += 1;
    }
  }
  return { draftCount, finalizedCount };
}

/**
 * Picks the next active Agency to focus after removing or archiving an Agency,
 * or null when no active Agencies remain.
 */
export function getNextActiveAgencyAfterRemoval<T extends { id: number }>(
  activeAgencies: readonly T[],
  removedAgencyId: number,
): T | null {
  const idx = activeAgencies.findIndex((a) => a.id === removedAgencyId);
  if (idx === -1) {
    return activeAgencies[0] ?? null;
  }
  return activeAgencies[idx + 1] ?? activeAgencies[idx - 1] ?? null;
}

/**
 * Filters Agencies for the Invoice editor dropdown:
 * - New Invoices only list active Agencies.
 * - Existing Invoices list active Agencies plus the Invoice's own Agency if archived.
 */
export function getSelectableAgenciesForInvoice<T extends { id: number; isArchived: boolean }>(
  agencies: readonly T[],
  existingInvoiceAgencyId?: number | null,
): T[] {
  return agencies.filter(
    (ag) => !ag.isArchived || (existingInvoiceAgencyId != null && ag.id === existingInvoiceAgencyId),
  );
}
