import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { InvoiceEditorView } from '../src/renderer/views/InvoiceEditorView';
import { resolveInvoiceEditorAgencyContext } from '../src/shared/invoiceRows';
import type { Agency, Invoice, Practitioner } from '../src/shared/types';

function makePractitioner(): Practitioner {
  return {
    id: 1,
    fullName: 'Jordan Taylor',
    credentials: 'MSW, RSW',
    ocswsswNumber: '812345',
    address: '100 King St W, Toronto, ON',
    phone: '416-555-0199',
    email: 'jordan@practice.ca',
    signatureDataUrl: null,
    signatureMethod: null,
    pdfExportFolder: null,
    autoBackupFolder: null,
    lastBackupAt: null,
    theme: 'tuxedo',
    monthlyNetTargetCents: null,
    monthlyHoursTarget: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('InvoiceEditorView reopened Draft snapshot preservation (User Story 37)', () => {
  it('displays historical Agency name, Signatories, and tax snapshot for an unedited reopened Draft before any edit or Agency save', () => {
    const updatedLiveAgency: Agency = {
      id: 1,
      name: 'Pinecrest Health Group (New Live Name)',
      address: '500 Bay St',
      email: 'new@pinecresthealth.example',
      notes: '',
      defaultPayoutSplit: 60,
      taxEnabled: true,
      taxLabel: 'HST',
      taxRatePercent: 13,
      taxNumber: '123123123 RT0001',
      taxSetAsidePercent: null,
      isArchived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-15T00:00:00.000Z',
      rateTiers: [
        {
          id: 10,
          agencyId: 1,
          name: 'Updated Clinical Rate',
          billingType: 'hourly',
          grossRateCents: 20000,
          payoutSplitOverride: null,
          isArchived: false,
          sortOrder: 0,
        },
      ],
      signatories: [{ id: 2, agencyId: 1, label: 'New Clinical Director', title: 'RSW', sortOrder: 0 }],
    };

    const reopenedDraft: Invoice = {
      id: 99,
      invoiceNumber: '2026-10-001',
      agencyId: 1,
      agencyNameSnapshot: 'Pinecrest Counselling (Historical)',
      agencyAddressSnapshot: '10 Pine St',
      agencyEmailSnapshot: 'old@pinecrest.example',
      billingYear: 2026,
      billingMonth: 10,
      issueDate: '2026-10-31',
      paymentTerms: 'Net 15',
      notes: '',
      status: 'Draft',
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
      signatoriesSnapshot: [{ label: 'Old Historical Signer', title: 'MSW' }],
      practitionerSnapshotLocked: false,
      practitionerNameSnapshot: null,
      practitionerCredentialsSnapshot: null,
      practitionerOcswsswSnapshot: null,
      practitionerAddressSnapshot: null,
      practitionerPhoneSnapshot: null,
      practitionerEmailSnapshot: null,
      practitionerSignatureSnapshot: null,
      lineItems: [
        {
          id: 1,
          invoiceId: 99,
          rateTierId: 10,
          rateTierName: 'Standard Rate',
          serviceNote: '',
          billingType: 'hourly',
          quantity: 10,
          grossRateCents: 16000,
          payoutSplitPercent: 50,
          netRateCents: 8000,
          grossBilledCents: 160000,
          netEarningsCents: 80000,
          sortOrder: 0,
        },
      ],
      lastExportedPath: null,
      createdAt: '2026-10-31T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(InvoiceEditorView, {
        invoice: reopenedDraft,
        agencies: [updatedLiveAgency],
        practitioner: makePractitioner(),
        onBack: vi.fn(),
        onSaved: vi.fn(),
        onStatusChange: vi.fn(),
        onExportPdf: vi.fn(),
        onOpenPath: vi.fn(),
        onShowItemInFolder: vi.fn(),
        onGoToSettings: vi.fn(),
        onGoToAgencies: vi.fn(),
        onManageAgencyTiers: vi.fn(),
      }),
    );

    // Header subtitle displays historical agency snapshot, not live agency name
    expect(html).toContain('Pinecrest Counselling (Historical)');
    // Signatories card displays historical signatories snapshot, not live signatories
    expect(html).toContain('Old Historical Signer');
    expect(html).not.toContain('New Clinical Director');
    // Tax summary reflects historical HST-exempt snapshot, not live 13% HST
    expect(html).not.toContain('HST (13%)');
    expect(html).toContain('$800.00');
  });

  it('switches from preserved historical snapshot to live Agency details/signatories/tax once the Draft is edited or switched to another Agency', () => {
    const liveAgency = {
      id: 1,
      name: 'Pinecrest Health Group',
      signatories: [{ id: 2, agencyId: 1, label: 'New Clinical Director', title: 'RSW', sortOrder: 0 }],
      taxEnabled: true,
      taxLabel: 'HST',
      taxRatePercent: 13,
    };
    const otherAgency = {
      id: 2,
      name: 'Harbour View Therapy',
      signatories: [{ id: 3, agencyId: 2, label: 'Harbour Lead', title: 'MSW', sortOrder: 0 }],
      taxEnabled: false,
      taxLabel: 'HST',
      taxRatePercent: 13,
    };
    const reopenedDraft = {
      agencyId: 1,
      status: 'Draft' as const,
      agencyNameSnapshot: 'Pinecrest Counselling (Historical)',
      signatoriesSnapshot: [{ label: 'Old Historical Signer', title: 'MSW' }],
      taxEnabled: false,
      taxLabel: 'HST',
      taxRatePercent: 13,
    };

    // Unedited reopened Draft preserves snapshot and uses saved invoice PDF preview
    const unedited = resolveInvoiceEditorAgencyContext({
      invoice: reopenedDraft,
      selectedAgency: liveAgency,
      agencyId: 1,
      isDirty: false,
    });
    expect(unedited).toEqual({
      preserveSnapshot: true,
      useSavedInvoicePdf: true,
      displayAgencyName: 'Pinecrest Counselling (Historical)',
      signatories: [{ label: 'Old Historical Signer', title: 'MSW' }],
      taxConfig: { taxEnabled: false, taxLabel: 'HST', taxRatePercent: 13 },
    });

    // Once user edits the Draft (dirty), switches to live Agency name, signatories, tax, and draft preview
    const edited = resolveInvoiceEditorAgencyContext({
      invoice: reopenedDraft,
      selectedAgency: liveAgency,
      agencyId: 1,
      isDirty: true,
    });
    expect(edited).toEqual({
      preserveSnapshot: false,
      useSavedInvoicePdf: false,
      displayAgencyName: 'Pinecrest Health Group',
      signatories: [{ label: 'New Clinical Director', title: 'RSW' }],
      taxConfig: { taxEnabled: true, taxLabel: 'HST', taxRatePercent: 13 },
    });

    // Switching Agency also switches to the newly selected Agency's live details
    const switched = resolveInvoiceEditorAgencyContext({
      invoice: reopenedDraft,
      selectedAgency: otherAgency,
      agencyId: 2,
      isDirty: true,
    });
    expect(switched).toEqual({
      preserveSnapshot: false,
      useSavedInvoicePdf: false,
      displayAgencyName: 'Harbour View Therapy',
      signatories: [{ label: 'Harbour Lead', title: 'MSW' }],
      taxConfig: { taxEnabled: false, taxLabel: 'HST', taxRatePercent: 13 },
    });

    // Locked Sent invoice always preserves snapshot even if isDirty were somehow true
    const locked = resolveInvoiceEditorAgencyContext({
      invoice: { ...reopenedDraft, status: 'Sent' },
      selectedAgency: liveAgency,
      agencyId: 1,
      isDirty: true,
    });
    expect(locked.preserveSnapshot).toBe(true);
    expect(locked.useSavedInvoicePdf).toBe(true);
    expect(locked.displayAgencyName).toBe('Pinecrest Counselling (Historical)');
  });

  it('renders Issue Date as read-only with auto-on-export guidance for Drafts and locked state for Sent Invoices', () => {
    const agency: Agency = {
      id: 1,
      name: 'Pinecrest Counselling',
      address: '10 Pine St',
      email: 'billing@pinecrest.example',
      notes: '',
      defaultPayoutSplit: 50,
      taxEnabled: false,
      taxLabel: 'HST',
      taxRatePercent: 13,
      taxNumber: '',
      taxSetAsidePercent: null,
      isArchived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      rateTiers: [
        {
          id: 10,
          agencyId: 1,
          name: 'Standard Rate',
          billingType: 'hourly',
          grossRateCents: 16000,
          payoutSplitOverride: null,
          isArchived: false,
          sortOrder: 0,
        },
      ],
      signatories: [],
    };

    const baseInvoice: Invoice = {
      id: 42,
      invoiceNumber: '2026-12-001',
      agencyId: 1,
      agencyNameSnapshot: 'Pinecrest Counselling',
      agencyAddressSnapshot: '10 Pine St',
      agencyEmailSnapshot: 'billing@pinecrest.example',
      billingYear: 2026,
      billingMonth: 12,
      issueDate: '2026-12-20',
      paymentTerms: 'Net 15',
      notes: '',
      status: 'Draft',
      includePractitionerSignature: true,
      taxEnabled: false,
      taxLabel: 'HST',
      taxRatePercent: 13,
      taxNumber: '',
      totalHours: 5,
      grossBilledCents: 80000,
      netEarningsCents: 40000,
      taxCents: 0,
      invoiceTotalCents: 40000,
      signatoriesSnapshot: [],
      practitionerSnapshotLocked: false,
      practitionerNameSnapshot: null,
      practitionerCredentialsSnapshot: null,
      practitionerOcswsswSnapshot: null,
      practitionerAddressSnapshot: null,
      practitionerPhoneSnapshot: null,
      practitionerEmailSnapshot: null,
      practitionerSignatureSnapshot: null,
      lineItems: [
        {
          id: 1,
          invoiceId: 42,
          rateTierId: 10,
          rateTierName: 'Standard Rate',
          serviceNote: '',
          billingType: 'hourly',
          quantity: 5,
          grossRateCents: 16000,
          payoutSplitPercent: 50,
          netRateCents: 8000,
          grossBilledCents: 80000,
          netEarningsCents: 40000,
          sortOrder: 0,
        },
      ],
      lastExportedPath: null,
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    };

    const draftHtml = renderToStaticMarkup(
      React.createElement(InvoiceEditorView, {
        invoice: baseInvoice,
        agencies: [agency],
        practitioner: makePractitioner(),
        onBack: vi.fn(),
        onSaved: vi.fn(),
        onStatusChange: vi.fn(),
        onExportPdf: vi.fn(),
        onOpenPath: vi.fn(),
        onShowItemInFolder: vi.fn(),
        onGoToSettings: vi.fn(),
        onGoToAgencies: vi.fn(),
        onManageAgencyTiers: vi.fn(),
      }),
    );

    expect(draftHtml).toContain('Auto on export');
    expect(draftHtml).toContain('Updates automatically to the export day when you export the PDF.');
    const draftDateInput = draftHtml.match(/<input[^>]*type="date"[^>]*>/)?.[0] ?? '';
    expect(draftDateInput).toContain('value="2026-12-20"');
    expect(draftDateInput).toContain('disabled=""');
    expect(draftDateInput).toContain('readonly=""');

    const sentHtml = renderToStaticMarkup(
      React.createElement(InvoiceEditorView, {
        invoice: { ...baseInvoice, status: 'Sent' },
        agencies: [agency],
        practitioner: makePractitioner(),
        onBack: vi.fn(),
        onSaved: vi.fn(),
        onStatusChange: vi.fn(),
        onExportPdf: vi.fn(),
        onOpenPath: vi.fn(),
        onShowItemInFolder: vi.fn(),
        onGoToSettings: vi.fn(),
        onGoToAgencies: vi.fn(),
        onManageAgencyTiers: vi.fn(),
      }),
    );

    expect(sentHtml).not.toContain('Auto on export');
    expect(sentHtml).not.toContain('Updates automatically to the export day when you export the PDF.');
    const sentDateInput = sentHtml.match(/<input[^>]*type="date"[^>]*>/)?.[0] ?? '';
    expect(sentDateInput).toContain('value="2026-12-20"');
    expect(sentDateInput).toContain('disabled=""');
    expect(sentDateInput).toContain('readonly=""');
  });
});
