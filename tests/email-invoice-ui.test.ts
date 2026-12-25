import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LicenseToBillDatabase } from '../src/main/db/database';
import type { Agency, Invoice, Practitioner } from '../src/shared/types';
import { ToastNotification } from '../src/renderer/components/ToastNotification';
import { AgenciesView } from '../src/renderer/views/AgenciesView';
import { InvoiceEditorView } from '../src/renderer/views/InvoiceEditorView';

function createPractitioner(): Practitioner {
  return {
    id: 1,
    fullName: 'Dr. Jane Smith',
    credentials: 'MSW, RSW',
    ocswsswNumber: '123456',
    address: '100 King St W, Toronto, ON',
    phone: '416-555-0199',
    email: 'jane@practice.ca',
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

function createAgency(): Agency {
  return {
    id: 1,
    name: 'Maple Grove Counselling',
    address: '200 Bloor St, Toronto, ON',
    email: 'billing@maplegrove.ca',
    notes: '',
    defaultPayoutSplit: 50,
    taxEnabled: false,
    taxLabel: 'HST',
    taxRatePercent: 0,
    taxNumber: '',
    taxSetAsidePercent: null,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    rateTiers: [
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
    ],
    signatories: [],
  };
}

function createExportedInvoice(): Invoice {
  return {
    id: 42,
    invoiceNumber: '2026-12-001',
    agencyId: 1,
    agencyNameSnapshot: 'Maple Grove Counselling',
    agencyAddressSnapshot: '200 Bloor St, Toronto, ON',
    agencyEmailSnapshot: 'billing@maplegrove.ca',
    billingYear: 2026,
    billingMonth: 12,
    issueDate: '2026-12-31',
    paymentTerms: 'Net 30',
    notes: '',
    status: 'Sent',
    includePractitionerSignature: true,
    taxEnabled: false,
    taxLabel: 'HST',
    taxRatePercent: 0,
    taxNumber: '',
    totalHours: 10,
    grossBilledCents: 160000,
    netEarningsCents: 80000,
    taxCents: 0,
    invoiceTotalCents: 80000,
    signatoriesSnapshot: [],
    practitionerSnapshotLocked: true,
    practitionerNameSnapshot: 'Dr. Jane Smith',
    practitionerCredentialsSnapshot: 'MSW, RSW',
    practitionerOcswsswSnapshot: '123456',
    practitionerAddressSnapshot: '100 King St W, Toronto, ON',
    practitionerPhoneSnapshot: '416-555-0199',
    practitionerEmailSnapshot: 'jane@practice.ca',
    practitionerSignatureSnapshot: null,
    lineItems: [
      {
        id: 1,
        invoiceId: 42,
        rateTierId: 10,
        rateTierName: '$160/hr Standard Rate',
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
    lastExportedPath: 'C:\\Exports\\2026-12-001_Maple-Grove-Counselling.pdf',
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
  };
}

describe('InvoiceEditorView Last Exported PDF panel', () => {
  it('keeps Open PDF and Show in Folder while removing the Email Invoice button', () => {
    const html = renderToStaticMarkup(
      React.createElement(InvoiceEditorView, {
        invoice: createExportedInvoice(),
        agencies: [createAgency()],
        practitioner: createPractitioner(),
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

    expect(html).toContain('Last Exported PDF');
    expect(html).toContain('Open PDF');
    expect(html).toContain('Show in Folder');
    expect(html).not.toContain('Email Invoice');
  });
});

describe('ToastNotification post-export actions', () => {
  it('keeps Open PDF and Show in Folder while removing the Email Invoice link', () => {
    const defaultHtml = renderToStaticMarkup(
      React.createElement(ToastNotification, {
        toast: {
          message: 'Exported 2026-12-001_Maple-Grove-Counselling.pdf',
          filePath: 'C:\\Exports\\2026-12-001_Maple-Grove-Counselling.pdf',
          variant: 'default',
          openLabel: 'Open PDF',
        },
        onOpenPath: vi.fn(),
        onShowItemInFolder: vi.fn(),
        onDismiss: vi.fn(),
      }),
    );

    expect(defaultHtml).toContain('Exported 2026-12-001_Maple-Grove-Counselling.pdf');
    expect(defaultHtml).toContain('Open PDF');
    expect(defaultHtml).toContain('Show in Folder');
    expect(defaultHtml).not.toContain('Email Invoice');

    const warningHtml = renderToStaticMarkup(
      React.createElement(ToastNotification, {
        toast: {
          message:
            'Exported 2026-12-001_Maple-Grove-Counselling.pdf. Automatic backup could not write — check Settings.',
          filePath: 'C:\\Exports\\2026-12-001_Maple-Grove-Counselling.pdf',
          variant: 'warning',
          openLabel: 'Open PDF',
        },
        onOpenPath: vi.fn(),
        onShowItemInFolder: vi.fn(),
        onDismiss: vi.fn(),
      }),
    );

    expect(warningHtml).toContain('Open PDF');
    expect(warningHtml).toContain('Show in Folder');
    expect(warningHtml).not.toContain('Email Invoice');
  });
});

describe('Agency Billing Email retention', () => {
  it('keeps Billing Email (Optional) visible and editable in AgenciesView', () => {
    const html = renderToStaticMarkup(
      React.createElement(AgenciesView, {
        agencies: [createAgency()],
        onAgenciesChanged: vi.fn(async () => undefined),
        onNotify: vi.fn(),
      }),
    );

    expect(html).toContain('Billing Email (Optional)');
    expect(html).toContain('type="email"');
    expect(html).toContain('value="billing@maplegrove.ca"');
    expect(html).not.toContain('Email Invoice');
  });

  it('persists Billing Email on Agencies, snapshots it onto Invoices, and preserves it in Backup Snapshots', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const savedAgency = db.saveAgency({
        name: 'Maple Grove Counselling',
        address: '200 Bloor St, Toronto, ON',
        email: 'billing@maplegrove.ca',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 0,
        taxNumber: '',
        rateTiers: [
          {
            name: '$160/hr Standard Rate',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      expect(savedAgency.email).toBe('billing@maplegrove.ca');

      const savedInvoice = db.saveInvoice({
        agencyId: savedAgency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 30',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: savedAgency.rateTiers[0].id,
            rateTierName: savedAgency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      expect(savedInvoice.agencyEmailSnapshot).toBe('billing@maplegrove.ca');

      const backupPayload = db.exportBackupPayload('2026-12-31T12:00:00.000Z');
      const restored = await LicenseToBillDatabase.open(':memory:');
      try {
        restored.restoreBackupPayload(backupPayload);
        const restoredAgency = restored.getAgency(savedAgency.id);
        const restoredInvoice = restored.getInvoice(savedInvoice.id);
        expect(restoredAgency?.email).toBe('billing@maplegrove.ca');
        expect(restoredInvoice?.agencyEmailSnapshot).toBe('billing@maplegrove.ca');
      } finally {
        restored.close();
      }
    } finally {
      db.close();
    }
  });
});
