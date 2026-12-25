import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { LicenseToBillDatabase } from '../src/main/db/database';
import { executeEmailInvoiceAction } from '../src/main/emailInvoiceAction';
import { buildInvoiceEmailDraft, isSafeMailtoUri } from '../src/shared/emailInvoice';
import type { Invoice, Practitioner } from '../src/shared/types';

function createPractitioner(overrides: Partial<Practitioner> = {}): Practitioner {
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
    ...overrides,
  };
}

function createInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 42,
    invoiceNumber: 'LTB-2026-12-001',
    agencyId: 1,
    agencyNameSnapshot: 'Maple Grove Counselling',
    agencyAddressSnapshot: '200 Bloor St, Toronto, ON',
    agencyEmailSnapshot: 'billing@maplegrove.ca',
    billingYear: 2026,
    billingMonth: 12,
    issueDate: '2026-12-31',
    paymentTerms: 'Net 30',
    notes: '',
    status: 'Draft',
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
    practitionerSnapshotLocked: false,
    practitionerNameSnapshot: null,
    practitionerCredentialsSnapshot: null,
    practitionerOcswsswSnapshot: null,
    practitionerAddressSnapshot: null,
    practitionerPhoneSnapshot: null,
    practitionerEmailSnapshot: null,
    practitionerSignatureSnapshot: null,
    lineItems: [],
    lastExportedPath: null,
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

describe('buildInvoiceEmailDraft', () => {
  it('builds a properly URL-encoded mailto URI with recipient, standardized subject, and polite CAD body', () => {
    const invoice = createInvoice({
      invoiceNumber: 'LTB-2026-12-001',
      agencyEmailSnapshot: 'billing@maplegrove.ca',
      billingYear: 2026,
      billingMonth: 12,
      invoiceTotalCents: 129950,
    });
    const practitioner = createPractitioner({ fullName: 'Jane Smith' });

    const draft = buildInvoiceEmailDraft(invoice, practitioner);

    expect(draft.to).toBe('billing@maplegrove.ca');
    expect(draft.subject).toBe('Invoice LTB-2026-12-001 - Jane Smith - December 2026');
    expect(draft.body).toContain('LTB-2026-12-001');
    expect(draft.body).toContain('December 2026');
    expect(draft.body).toContain('$1,299.50 CAD');
    expect(draft.body.toLowerCase()).toContain('attached');
    expect(draft.body).toContain('Jane Smith');

    expect(draft.mailtoUri.startsWith('mailto:billing@maplegrove.ca?')).toBe(true);
    expect(draft.mailtoUri).not.toContain('+');
    expect(draft.mailtoUri).toContain(
      `subject=${encodeURIComponent('Invoice LTB-2026-12-001 - Jane Smith - December 2026')}`,
    );

    const queryPart = draft.mailtoUri.slice(draft.mailtoUri.indexOf('?') + 1);
    const params = Object.fromEntries(
      queryPart.split('&').map((pair) => {
        const [k, v = ''] = pair.split('=');
        return [k, decodeURIComponent(v)];
      }),
    );
    expect(params.subject).toBe('Invoice LTB-2026-12-001 - Jane Smith - December 2026');
    expect(params.body.replace(/\r\n/g, '\n')).toBe(draft.body);
  });

  it('allows a blank agency billing email and produces a valid mailto:? URI with pre-filled subject and body', () => {
    const invoice = createInvoice({
      agencyEmailSnapshot: '   ',
      invoiceNumber: 'LTB-2026-11-002',
      billingYear: 2026,
      billingMonth: 11,
      invoiceTotalCents: 50000,
    });
    const practitioner = createPractitioner({ fullName: 'Jordan Lee' });

    const draft = buildInvoiceEmailDraft(invoice, practitioner);

    expect(draft.to).toBe('');
    expect(draft.mailtoUri.startsWith('mailto:?subject=')).toBe(true);
    expect(draft.subject).toBe('Invoice LTB-2026-11-002 - Jordan Lee - November 2026');
    expect(draft.body).toContain('$500.00 CAD');
  });

  it('uses snapshotted Practitioner name on locked Sent/Paid invoices and falls back neutrally to Practitioner when blank', () => {
    const livePractitioner = createPractitioner({ fullName: 'Updated Live Name' });

    const lockedWithSnapshot = createInvoice({
      status: 'Sent',
      practitionerSnapshotLocked: true,
      practitionerNameSnapshot: 'Historical Locked Name',
    });
    const lockedDraft = buildInvoiceEmailDraft(lockedWithSnapshot, livePractitioner);
    expect(lockedDraft.subject).toBe(
      'Invoice LTB-2026-12-001 - Historical Locked Name - December 2026',
    );
    expect(lockedDraft.body).toContain('Historical Locked Name');
    expect(lockedDraft.body).not.toContain('Updated Live Name');

    const lockedBlankSnapshot = createInvoice({
      status: 'Paid',
      practitionerSnapshotLocked: true,
      practitionerNameSnapshot: '   ',
    });
    const lockedBlankDraft = buildInvoiceEmailDraft(lockedBlankSnapshot, livePractitioner);
    expect(lockedBlankDraft.subject).toBe(
      'Invoice LTB-2026-12-001 - Practitioner - December 2026',
    );
    expect(lockedBlankDraft.body).toContain('\nPractitioner');
    expect(lockedBlankDraft.body).not.toContain('Updated Live Name');

    const draftBlankLive = createInvoice({
      status: 'Draft',
      practitionerSnapshotLocked: false,
      practitionerNameSnapshot: 'Ignored Stale Snapshot',
    });
    const draftBlankResult = buildInvoiceEmailDraft(
      draftBlankLive,
      createPractitioner({ fullName: '   ' }),
    );
    expect(draftBlankResult.subject).toBe(
      'Invoice LTB-2026-12-001 - Practitioner - December 2026',
    );
  });

  it('strictly encodes special URL characters without using + for spaces', () => {
    const invoice = createInvoice({
      invoiceNumber: 'INV&2026?12#1',
      agencyEmailSnapshot: 'ap+billing@maple-grove.ca',
      billingYear: 2026,
      billingMonth: 12,
      invoiceTotalCents: 10050,
    });
    const practitioner = createPractitioner({ fullName: 'Jane & Co. 100%' });

    const draft = buildInvoiceEmailDraft(invoice, practitioner);
    const queryPart = draft.mailtoUri.slice(draft.mailtoUri.indexOf('?') + 1);

    expect(draft.mailtoUri.startsWith('mailto:ap+billing@maple-grove.ca?')).toBe(true);
    expect(queryPart).not.toContain('+');
    expect(queryPart).toContain('%20');
    expect(queryPart).toContain('%26');
    expect(queryPart).toContain('%3F');
    expect(queryPart).toContain('%23');
    expect(queryPart).toContain('%25');

    const params = Object.fromEntries(
      queryPart.split('&').map((pair) => {
        const [k, v = ''] = pair.split('=');
        return [k, decodeURIComponent(v)];
      }),
    );
    expect(params.subject).toBe('Invoice INV&2026?12#1 - Jane & Co. 100% - December 2026');
    expect(params.body).toContain('Jane & Co. 100%');
    expect(params.body).toContain('INV&2026?12#1');
  });
});

describe('isSafeMailtoUri', () => {
  it('accepts valid mailto URIs and rejects non-mailto protocols or control characters', () => {
    expect(isSafeMailtoUri('mailto:billing@agency.ca?subject=Hello&body=World')).toBe(true);
    expect(isSafeMailtoUri('mailto:?subject=Invoice%201&body=Attached')).toBe(true);
    expect(isSafeMailtoUri('https://example.com')).toBe(false);
    expect(isSafeMailtoUri('file:///C:/Windows/System32/calc.exe')).toBe(false);
    expect(isSafeMailtoUri('javascript:alert(1)')).toBe(false);
    expect(isSafeMailtoUri('MAILTO:billing@agency.ca')).toBe(false);
    expect(isSafeMailtoUri('mailto:billing@agency.ca\r\nBcc:evil@example.com')).toBe(false);
    expect(isSafeMailtoUri('')).toBe(false);
  });
});

describe('executeEmailInvoiceAction', () => {
  it('opens the mailto URI and reveals the exported PDF when present on disk', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-email-'));
    try {
      const pdfPath = path.join(tempDir, 'LTB-2026-12-001_Maple-Grove.pdf');
      fs.writeFileSync(pdfPath, '%PDF-1.4 mock');

      const openExternal = vi.fn(async () => undefined);
      const showItemInFolder = vi.fn();

      const invoice = createInvoice({ lastExportedPath: pdfPath });
      const practitioner = createPractitioner({ fullName: 'Jane Smith' });

      const result = await executeEmailInvoiceAction(invoice, practitioner, {
        openExternal,
        showItemInFolder,
      });

      expect(result).toEqual({
        openedMailClient: true,
        fileRevealed: true,
        fileMissing: false,
      });
      expect(openExternal).toHaveBeenCalledTimes(1);
      const openedUri = (openExternal.mock.calls[0] as unknown as [string])[0];
      expect(openedUri.startsWith('mailto:billing@maplegrove.ca?')).toBe(true);
      expect(showItemInFolder).toHaveBeenCalledTimes(1);
      expect(showItemInFolder).toHaveBeenCalledWith(pdfPath);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('still opens the mail client and reports fileMissing when the exported PDF was moved or deleted', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-email-missing-'));
    try {
      const missingPath = path.join(tempDir, 'deleted.pdf');
      const openExternal = vi.fn(async () => undefined);
      const showItemInFolder = vi.fn();

      const invoice = createInvoice({ lastExportedPath: missingPath });
      const practitioner = createPractitioner({ fullName: 'Jane Smith' });

      const result = await executeEmailInvoiceAction(invoice, practitioner, {
        openExternal,
        showItemInFolder,
      });

      expect(result).toEqual({
        openedMailClient: true,
        fileRevealed: false,
        fileMissing: true,
      });
      expect(openExternal).toHaveBeenCalledTimes(1);
      expect(showItemInFolder).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('returns openedMailClient false if launching the mail client fails while still revealing an existing PDF', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-email-fail-'));
    try {
      const pdfPath = path.join(tempDir, 'LTB-2026-12-001.pdf');
      fs.writeFileSync(pdfPath, '%PDF-1.4 mock');

      const openExternal = vi.fn(async () => {
        throw new Error('No default mail client configured');
      });
      const showItemInFolder = vi.fn();

      const result = await executeEmailInvoiceAction(
        createInvoice({ lastExportedPath: pdfPath }),
        createPractitioner(),
        { openExternal, showItemInFolder },
      );

      expect(result).toEqual({
        openedMailClient: false,
        fileRevealed: true,
        fileMissing: false,
      });
      expect(showItemInFolder).toHaveBeenCalledWith(pdfPath);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('does not mutate a Draft invoice status when emailing', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      db.updatePractitioner({
        fullName: 'Jane Smith',
        credentials: 'MSW, RSW',
        ocswsswNumber: '123456',
        address: '100 King St',
        phone: '416-555-0100',
        email: 'jane@practice.ca',
        signatureDataUrl: null,
        signatureMethod: null,
        pdfExportFolder: null,
      });
      const agency = db.saveAgency({
        name: 'Maple Grove Counselling',
        address: '200 Bloor St',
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
      const saved = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 30',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const openExternal = vi.fn(async () => undefined);
      const showItemInFolder = vi.fn();

      await executeEmailInvoiceAction(saved, db.getPractitioner(), {
        openExternal,
        showItemInFolder,
      });

      const reloaded = db.getInvoice(saved.id);
      expect(reloaded?.status).toBe('Draft');
      expect(reloaded?.practitionerSnapshotLocked).toBe(false);
    } finally {
      db.close();
    }
  });
});
