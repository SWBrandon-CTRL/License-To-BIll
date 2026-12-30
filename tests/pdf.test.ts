import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { AutoBackupService } from '../src/main/backup/autoBackupManager';
import { LicenseToBillDatabase } from '../src/main/db/database';
import { exportInvoicePdf } from '../src/main/pdf/exportInvoicePdf';
import { generateInvoicePdfBytes } from '../src/main/pdf/generateInvoicePdf';
import {
  renderDraftPreviewPdf,
  renderSavedInvoicePreviewPdf,
} from '../src/main/pdf/previewInvoicePdf';

// Minimal valid 1x1 transparent PNG
const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function extractPdfContentText(pdfDoc: PDFDocument): string {
  const decoded: string[] = [];
  for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      const filter = obj.dict.get(PDFName.of('Filter'));
      const raw = obj.getContents();
      try {
        const buf =
          filter && filter.toString().includes('FlateDecode') ? zlib.inflateSync(raw) : raw;
        const streamStr = Buffer.from(buf).toString('latin1');
        // pdf-lib writes WinAnsi text operators as hex strings: <48656C6C6F> Tj
        const hexMatches = streamStr.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g);
        for (const m of hexMatches) {
          decoded.push(Buffer.from(m[1], 'hex').toString('latin1'));
        }
      } catch {
        // Ignore non-text binary streams (e.g. embedded PNGs)
      }
    }
  }
  return decoded.join('\n');
}

function seedTestAgency(db: LicenseToBillDatabase) {
  return db.saveAgency({
    name: 'Maple Grove Counselling',
    address: '100 Main St, Suite 200',
    email: 'billing@maplegrove.example',
    notes: '',
    defaultPayoutSplit: 50,
    taxEnabled: false,
    taxLabel: 'HST',
    taxRatePercent: 13,
    taxNumber: '',
    rateTiers: [
      {
        name: '$160/hr Standard Rate',
        billingType: 'hourly',
        grossRateCents: 16000,
        payoutSplitOverride: null,
        isArchived: false,
      },
      {
        name: '$120/hr Reduced Rate',
        billingType: 'hourly',
        grossRateCents: 12000,
        payoutSplitOverride: null,
        isArchived: false,
      },
    ],
    signatories: [
      { label: 'Authorized Signature 1', title: '' },
      { label: 'Authorized Signature 2', title: '' },
    ],
  });
}

describe('generateInvoicePdfBytes', () => {
  it('embeds saved practitioner signature, adds fillable AcroForm fields for configured signatories, and omits Gross Billed & HST Exempt text', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const prac = db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        credentials: 'MSW, RSW',
        ocswsswNumber: '812345',
        address: '123 Practice Lane, London, ON',
        phone: '555-0199',
        email: 'jordan@practice.example',
        signatureDataUrl: SAMPLE_PNG_DATA_URL,
        signatureMethod: 'draw',
      });
      const agency = seedTestAgency(db);
      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: 'Individual Counselling',
            billingType: 'hourly',
            quantity: 14.5,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
          {
            rateTierId: agency.rateTiers[1].id,
            rateTierName: agency.rateTiers[1].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 6,
            grossRateCents: 12000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const bytes = await generateInvoicePdfBytes(inv, prac);
      expect(bytes.byteLength).toBeGreaterThan(2000);

      const loaded = await PDFDocument.load(bytes);
      expect(loaded.getPageCount()).toBe(1);

      const fieldNames = loaded
        .getForm()
        .getFields()
        .map((f) => f.getName());

      expect(fieldNames).toContain('agency_signatory_1_signature');
      expect(fieldNames).toContain('agency_signatory_1_date');
      expect(fieldNames).toContain('agency_signatory_2_signature');
      expect(fieldNames).toContain('agency_signatory_2_date');
      expect(fieldNames).not.toContain('practitioner_signature');

      const contentText = extractPdfContentText(loaded);
      expect(contentText).not.toContain('Gross Billed');
      expect(contentText).not.toContain('GROSS BILLED');
      expect(contentText).not.toContain('HST Exempt');
      expect(contentText).not.toContain('Net Earnings (Your Share)');
      expect(contentText).not.toContain('Sign electronically in your PDF viewer');
      expect(contentText).not.toContain('License to Bill');
      expect(contentText).toContain('CLIENT RATE');
      expect(contentText).toContain('SPLIT');
      expect(contentText).toContain('YOUR RATE');
      expect(contentText).toContain('AMOUNT');
      expect(contentText).toContain('Contractor Net Earnings');
      expect(contentText).toContain('OCSWSSW #: 812345');
      expect(contentText).toContain(inv.invoiceNumber);
      // Name and credentials render on separate lines
      const contentLines = contentText.split('\n');
      expect(contentLines).toContain('Jordan Taylor');
      expect(contentLines).toContain('MSW, RSW');
      expect(contentText).not.toContain('Jordan Taylor, MSW, RSW');
    } finally {
      db.close();
    }
  });

  it('omits agency signatory fields and moves the practitioner signature closer to the bottom when all signatories are removed', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const prac = db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
      });
      const agency = seedTestAgency(db);

      // First generate with 2 default signatories (hand-sign mode so practitioner_signature widget gives exact Y)
      const invWithSigners = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-30',
        paymentTerms: '',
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
      const withBytes = await generateInvoicePdfBytes(invWithSigners, prac);
      const withDoc = await PDFDocument.load(withBytes);
      const withPracY = withDoc
        .getForm()
        .getTextField('practitioner_signature')
        .acroField.getWidgets()[0]
        .getRectangle().y;

      // Now remove all signatories from the agency
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: agency.defaultPayoutSplit,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: agency.rateTiers.map((t) => ({
          id: t.id,
          name: t.name,
          billingType: t.billingType,
          grossRateCents: t.grossRateCents,
          payoutSplitOverride: t.payoutSplitOverride,
          isArchived: t.isArchived,
        })),
        signatories: [],
      });

      const invNoSigners = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: '',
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

      const noBytes = await generateInvoicePdfBytes(invNoSigners, prac);
      const noDoc = await PDFDocument.load(noBytes);
      const fieldNames = noDoc
        .getForm()
        .getFields()
        .map((f) => f.getName());

      expect(fieldNames).toEqual(['practitioner_signature', 'practitioner_date']);
      const noPracY = noDoc
        .getForm()
        .getTextField('practitioner_signature')
        .acroField.getWidgets()[0]
        .getRectangle().y;

      // Lower Y coordinate in PDF space means closer to the bottom of the page
      expect(noPracY).toBeLessThan(withPracY - 50);

      const contentText = extractPdfContentText(noDoc);
      expect(contentText).not.toContain('Authorized Signature');
      expect(contentText).not.toContain('OCSWSSW #:');
      expect(contentText).toContain('AUTHORIZATION & SIGNATURES');
    } finally {
      db.close();
    }
  });

  it('still renders tax lines on the PDF when tax is enabled for an agency', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const prac = db.getPractitioner();
      const agency = seedTestAgency(db);
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: agency.defaultPayoutSplit,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '123456789 RT0001',
        rateTiers: agency.rateTiers.map((t) => ({
          id: t.id,
          name: t.name,
          billingType: t.billingType,
          grossRateCents: t.grossRateCents,
          payoutSplitOverride: t.payoutSplitOverride,
          isArchived: t.isArchived,
        })),
        signatories: [],
      });

      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const bytes = await generateInvoicePdfBytes(inv, prac);
      const loaded = await PDFDocument.load(bytes);
      const contentText = extractPdfContentText(loaded);
      expect(contentText).toContain('HST (13%)');
      expect(contentText).toContain('123456789 RT0001');
    } finally {
      db.close();
    }
  });

  it('falls back neutrally to Practitioner in header, signature label, and Author metadata when practitioner name is blank', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const blankPrac = db.getPractitioner();
      const agency = seedTestAgency(db);
      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 3,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      // Case 1: completely blank profile
      const blankBytes = await generateInvoicePdfBytes(inv, blankPrac);
      const blankDoc = await PDFDocument.load(blankBytes);
      expect(blankDoc.getAuthor()).toBe('Practitioner');

      const blankText = extractPdfContentText(blankDoc);
      const blankLines = blankText.split('\n');
      expect(blankLines[0]).toBe('Practitioner');
      expect(blankLines[1]).toBe('INVOICE');
      const sigLabelIdx = blankLines.indexOf('Practitioner Signature');
      expect(sigLabelIdx).toBeGreaterThan(0);
      expect(blankLines[sigLabelIdx - 1]).toBe('Practitioner');

      // Case 2: blank name with non-empty credentials -> separate lines "Practitioner" and "MSW, RSW" (never ", MSW, RSW")
      const credsOnlyPrac = db.updatePractitioner({
        ...blankPrac,
        fullName: '   ',
        credentials: 'MSW, RSW',
      });
      const credsBytes = await generateInvoicePdfBytes(inv, credsOnlyPrac);
      const credsDoc = await PDFDocument.load(credsBytes);
      expect(credsDoc.getAuthor()).toBe('Practitioner');

      const credsText = extractPdfContentText(credsDoc);
      const credsLines = credsText.split('\n');
      expect(credsLines[0]).toBe('Practitioner');
      expect(credsLines[1]).toBe('MSW, RSW');
      expect(credsText).not.toContain(', MSW, RSW');
    } finally {
      db.close();
    }
  });

  it('wraps long Practitioner names and multi-credential strings across separate lines in header and signature caption without ellipsis truncation', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const longPrac = db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Dr. Alexandria Montgomery-Whitaker',
        credentials: 'MSW, RSW, RP, Certified Trauma Therapist, Clinical Supervisor',
        ocswsswNumber: '812345',
        address: '123 Practice Lane, London, ON',
        phone: '555-0199',
        email: 'alexandria@practice.example',
      });
      const agency = seedTestAgency(db);
      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 15',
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

      const bytes = await generateInvoicePdfBytes(inv, longPrac);
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);

      const text = extractPdfContentText(doc);
      const lines = text.split('\n');
      const joined = text.replace(/\s+/g, ' ');
      expect(joined).toContain('Dr. Alexandria Montgomery-Whitaker');
      expect(joined).toContain('MSW, RSW, RP, Certified Trauma Therapist, Clinical Supervisor');
      expect(text).not.toContain('...');
      // Header wraps the long credentials across multiple lines (not one overflowing single line)
      const credLineIndex = lines.findIndex((l) => l.includes('MSW, RSW'));
      expect(credLineIndex).toBeGreaterThan(0);
      expect(lines[credLineIndex]).not.toContain('Supervisor');
      expect(lines[credLineIndex + 1]).toContain('Supervisor');
      // Signature block also includes wrapped credentials cleanly above "Practitioner Signature"
      const sigIdx = lines.indexOf('Practitioner Signature');
      expect(sigIdx).toBeGreaterThan(credLineIndex + 1);
      const sigCaptionSlice = lines.slice(Math.max(0, sigIdx - 5), sigIdx).join(' ');
      expect(sigCaptionSlice).toContain('Dr. Alexandria Montgomery-Whitaker');
      expect(sigCaptionSlice).toContain('Clinical Supervisor');
    } finally {
      db.close();
    }
  });

  it('reads live practitioner details while Draft, renders frozen snapshot header/Author/signature once locked, and refreshes after reopen + re-lock', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    // Valid 2x2 PNG (distinct dimensions from 1x1 SAMPLE_PNG_DATA_URL)
    const SECOND_PNG_DATA_URL =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const getEmbeddedImageWidths = (doc: PDFDocument): number[] => {
      const widths: number[] = [];
      for (const [, obj] of doc.context.enumerateIndirectObjects()) {
        if (obj instanceof PDFRawStream) {
          const subtype = obj.dict.get(PDFName.of('Subtype'));
          if (subtype?.toString() === '/Image') {
            const w = obj.dict.get(PDFName.of('Width'));
            if (w) {
              widths.push(Number(w.toString()));
            }
          }
        }
      }
      return widths;
    };

    try {
      const agency = seedTestAgency(db);
      const makeDraft = (month: number) =>
        db.saveInvoice({
          agencyId: agency.id,
          billingYear: 2026,
          billingMonth: month,
          issueDate: `2026-${String(month).padStart(2, '0')}-28`,
          paymentTerms: 'Net 15',
          notes: '',
          includePractitionerSignature: true,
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

      // 1. Blank practitioner locked as Paid -> must stay blank even after live profile is filled
      const blankLocked = db.updateInvoiceStatus(makeDraft(1).id, 'Paid');

      // 2. Profile A set while draft2 is still Draft -> Draft reflects Profile A live
      const pracA = db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        credentials: 'MSW, RSW',
        ocswsswNumber: '812345',
        address: '100 Old Office Rd, London, ON',
        phone: '555-0100',
        email: 'jordan@old.example',
        signatureDataUrl: SAMPLE_PNG_DATA_URL,
        signatureMethod: 'draw',
      });

      const draftInvoice = makeDraft(2);
      const draftBeforeEditDoc = await PDFDocument.load(
        await generateInvoicePdfBytes(draftInvoice, pracA),
      );
      expect(draftBeforeEditDoc.getAuthor()).toBe('Jordan Taylor');
      const draftBeforeEditText = extractPdfContentText(draftBeforeEditDoc);
      expect(draftBeforeEditText).toContain('Jordan Taylor');
      expect(draftBeforeEditText).toContain('MSW, RSW');
      expect(draftBeforeEditText).toContain('OCSWSSW #: 812345');
      expect(draftBeforeEditText).toContain('100 Old Office Rd, London, ON');
      expect(getEmbeddedImageWidths(draftBeforeEditDoc)).toContain(1);

      // Lock invoice 3 under Profile A
      const lockedSent = db.updateInvoiceStatus(makeDraft(3).id, 'Sent');

      // 3. Edit Settings to Profile B (new name, credentials, OCSWSSW, address, phone, email, 2x2 signature)
      const pracB = db.updatePractitioner({
        ...pracA,
        fullName: 'Dr. Jordan Taylor-Smith',
        credentials: 'PhD, RSW',
        ocswsswNumber: '999888',
        address: '200 New Clinic Blvd, Toronto, ON',
        phone: '555-0999',
        email: 'jordan@new.example',
        signatureDataUrl: SECOND_PNG_DATA_URL,
        signatureMethod: 'upload',
      });

      // Open Draft immediately reflects Profile B live
      const draftAfterEditDoc = await PDFDocument.load(
        await generateInvoicePdfBytes(db.getInvoice(draftInvoice.id)!, pracB),
      );
      expect(draftAfterEditDoc.getAuthor()).toBe('Dr. Jordan Taylor-Smith');
      const draftAfterEditText = extractPdfContentText(draftAfterEditDoc);
      expect(draftAfterEditText).toContain('Dr. Jordan Taylor-Smith');
      expect(draftAfterEditText).toContain('PhD, RSW');
      expect(draftAfterEditText).toContain('OCSWSSW #: 999888');
      expect(draftAfterEditText).toContain('200 New Clinic Blvd, Toronto, ON');
      expect(draftAfterEditText).toContain('555-0999');
      expect(draftAfterEditText).toContain('jordan@new.example');
      expect(getEmbeddedImageWidths(draftAfterEditDoc)).toContain(2);

      // Locked Sent invoice renders frozen Profile A header, Author metadata, and 1x1 signature (NOT Profile B)
      const lockedAfterEditDoc = await PDFDocument.load(
        await generateInvoicePdfBytes(db.getInvoice(lockedSent.id)!, pracB),
      );
      expect(lockedAfterEditDoc.getAuthor()).toBe('Jordan Taylor');
      const lockedAfterEditText = extractPdfContentText(lockedAfterEditDoc);
      expect(lockedAfterEditText).toContain('Jordan Taylor');
      expect(lockedAfterEditText).toContain('MSW, RSW');
      expect(lockedAfterEditText).toContain('OCSWSSW #: 812345');
      expect(lockedAfterEditText).toContain('100 Old Office Rd, London, ON');
      expect(lockedAfterEditText).toContain('555-0100');
      expect(lockedAfterEditText).toContain('jordan@old.example');
      expect(lockedAfterEditText).not.toContain('Dr. Jordan Taylor-Smith');
      expect(lockedAfterEditText).not.toContain('999888');
      expect(lockedAfterEditText).not.toContain('200 New Clinic Blvd');
      expect(getEmbeddedImageWidths(lockedAfterEditDoc)).toContain(1);
      expect(getEmbeddedImageWidths(lockedAfterEditDoc)).not.toContain(2);
      expect(
        lockedAfterEditDoc
          .getForm()
          .getFields()
          .map((f) => f.getName()),
      ).not.toContain('practitioner_signature');

      // Blank-locked Paid invoice renders neutral 'Practitioner' & blank fillable signature (NOT Profile B)
      const blankLockedDoc = await PDFDocument.load(
        await generateInvoicePdfBytes(db.getInvoice(blankLocked.id)!, pracB),
      );
      expect(blankLockedDoc.getAuthor()).toBe('Practitioner');
      const blankLockedText = extractPdfContentText(blankLockedDoc);
      expect(blankLockedText).not.toContain('Dr. Jordan Taylor-Smith');
      expect(blankLockedText).not.toContain('999888');
      expect(
        blankLockedDoc
          .getForm()
          .getFields()
          .map((f) => f.getName()),
      ).toContain('practitioner_signature');

      // 4. Reopen lockedSent as Draft and re-lock as Sent -> now renders Profile B
      db.updateInvoiceStatus(lockedSent.id, 'Draft');
      const relocked = db.updateInvoiceStatus(lockedSent.id, 'Sent');
      const relockedDoc = await PDFDocument.load(await generateInvoicePdfBytes(relocked, pracB));
      expect(relockedDoc.getAuthor()).toBe('Dr. Jordan Taylor-Smith');
      const relockedText = extractPdfContentText(relockedDoc);
      expect(relockedText).toContain('Dr. Jordan Taylor-Smith');
      expect(relockedText).toContain('PhD, RSW');
      expect(relockedText).toContain('200 New Clinic Blvd, Toronto, ON');
      expect(getEmbeddedImageWidths(relockedDoc)).toContain(2);
    } finally {
      db.close();
    }
  });
});

describe('invoice PDF preview helpers', () => {
  it('renders a saved locked invoice with its frozen practitioner snapshot and a saved draft with the live profile without updating lastExportedPath', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        credentials: 'MSW, RSW',
        ocswsswNumber: '812345',
        address: '100 Old Office Rd, London, ON',
        phone: '555-0100',
        email: 'jordan@old.example',
        signatureDataUrl: SAMPLE_PNG_DATA_URL,
        signatureMethod: 'draw',
      });

      const agency = seedTestAgency(db);
      const lockedDraft = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 10,
        issueDate: '2026-10-31',
        paymentTerms: 'Net 15',
        notes: 'October locked note',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 8,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      const lockedInvoice = db.updateInvoiceStatus(lockedDraft.id, 'Sent');

      const openDraft = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-30',
        paymentTerms: 'Net 30',
        notes: 'November draft note',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 4,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      // Change live practitioner profile after locking
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Dr. Jordan Taylor-Smith',
        credentials: 'PhD, RSW',
        ocswsswNumber: '999888',
        address: '200 New Clinic Blvd, Toronto, ON',
      });

      const lockedBytes = await renderSavedInvoicePreviewPdf(db, lockedInvoice.id);
      const lockedDoc = await PDFDocument.load(lockedBytes);
      const lockedText = extractPdfContentText(lockedDoc);
      expect(lockedDoc.getAuthor()).toBe('Jordan Taylor');
      expect(lockedText).toContain('Jordan Taylor');
      expect(lockedText).toContain('MSW, RSW');
      expect(lockedText).toContain('OCSWSSW #: 812345');
      expect(lockedText).toContain('October locked note');
      expect(lockedText).not.toContain('Dr. Jordan Taylor-Smith');

      const draftBytes = await renderSavedInvoicePreviewPdf(db, openDraft.id);
      const draftDoc = await PDFDocument.load(draftBytes);
      const draftText = extractPdfContentText(draftDoc);
      expect(draftDoc.getAuthor()).toBe('Dr. Jordan Taylor-Smith');
      expect(draftText).toContain('Dr. Jordan Taylor-Smith');
      expect(draftText).toContain('PhD, RSW');
      expect(draftText).toContain('OCSWSSW #: 999888');
      expect(draftText).toContain('November draft note');

      // Neither preview mutates lastExportedPath or timestamps
      expect(db.getInvoice(lockedInvoice.id)?.lastExportedPath).toBeNull();
      expect(db.getInvoice(openDraft.id)?.lastExportedPath).toBeNull();
      await expect(renderSavedInvoicePreviewPdf(db, 999999)).rejects.toThrow(/not found/i);
    } finally {
      db.close();
    }
  });

  it('renders a brand-new unsaved draft preview with live form edits and tentative preview label without writing to SQLite', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Alex Mercer',
        credentials: 'MSW, RSW',
        ocswsswNumber: '777111',
        address: '45 Queen St, Ottawa, ON',
        phone: '555-0202',
        email: 'alex@practice.example',
        signatureDataUrl: SAMPLE_PNG_DATA_URL,
        signatureMethod: 'draw',
      });

      const agency = seedTestAgency(db);
      expect(db.listInvoices()).toHaveLength(0);

      const previewNow = new Date(2026, 11, 29, 22, 15, 0);
      const bytes = await renderDraftPreviewPdf(
        db,
        {
          agencyId: agency.id,
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-20',
          paymentTerms: 'Net 15',
          notes: 'Unsaved preview payment instructions',
          includePractitionerSignature: false,
          lineItems: [
            {
              rateTierId: agency.rateTiers[0].id,
              rateTierName: '$160/hr Standard Rate',
              serviceNote: 'Live unsaved service note',
              billingType: 'hourly',
              quantity: 10,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            },
            {
              rateTierId: agency.rateTiers[1].id,
              rateTierName: '$120/hr Reduced Rate',
              serviceNote: 'Should be omitted at zero qty',
              billingType: 'hourly',
              quantity: 0,
              grossRateCents: 12000,
              payoutSplitPercent: 50,
            },
          ],
        },
        previewNow,
      );

      const doc = await PDFDocument.load(bytes);
      const text = extractPdfContentText(doc);
      expect(doc.getAuthor()).toBe('Alex Mercer');
      expect(text).toContain('Alex Mercer');
      expect(text).toContain('MSW, RSW');
      expect(text).toContain('2026-12-001 (Preview)');
      expect(text).toContain('December 2026');
      expect(text).toContain('2026-12-29');
      expect(text).not.toContain('2026-12-20');
      expect(text).toContain('Net 15');
      expect(text).toContain('Unsaved preview payment instructions');
      expect(text).toContain('Live unsaved service note');
      expect(text).not.toContain('Should be omitted at zero qty');
      expect(text).toContain('$800.00');
      // Hand-sign mode because includePractitionerSignature is false
      expect(
        doc
          .getForm()
          .getFields()
          .map((f) => f.getName()),
      ).toContain('practitioner_signature');

      // Custom manual invoice number on brand-new unsaved draft also gets (Preview) label
      const customBytes = await renderDraftPreviewPdf(db, {
        invoiceNumber: 'MGC-DEC-09',
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-20',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: '$160/hr Standard Rate',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 2,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      const customDoc = await PDFDocument.load(customBytes);
      expect(extractPdfContentText(customDoc)).toContain('MGC-DEC-09 (Preview)');
      expect(
        customDoc
          .getForm()
          .getFields()
          .map((f) => f.getName()),
      ).not.toContain('practitioner_signature');

      // Zero billable hours/quantities must throw a clear validation error
      await expect(
        renderDraftPreviewPdf(db, {
          agencyId: agency.id,
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-20',
          paymentTerms: '',
          notes: '',
          includePractitionerSignature: true,
          lineItems: [
            {
              rateTierId: agency.rateTiers[0].id,
              rateTierName: '$160/hr Standard Rate',
              serviceNote: '',
              billingType: 'hourly',
              quantity: 0,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            },
          ],
        }),
      ).rejects.toThrow(/greater than 0/i);

      // SQLite remains completely untouched
      expect(db.listInvoices()).toHaveLength(0);
    } finally {
      db.close();
    }
  });

  it('renders live unsaved edits on an existing saved Draft without mutating the stored SQLite record', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        credentials: 'MSW, RSW',
      });
      const agencyA = seedTestAgency(db);
      const agencyB = db.saveAgency({
        name: 'Harbourview Therapy',
        address: '500 Bay St, Toronto, ON',
        email: 'ap@harbourview.example',
        notes: '',
        defaultPayoutSplit: 60,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '987654321 RT0001',
        rateTiers: [
          {
            name: '$200/hr Consultation',
            billingType: 'hourly',
            grossRateCents: 20000,
            payoutSplitOverride: null,
            isArchived: false,
          },
        ],
        signatories: [],
      });

      const savedDraft = db.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 9,
        issueDate: '2026-09-30',
        paymentTerms: 'Net 15',
        notes: 'Original saved note',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: agencyA.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const previewBytes = await renderDraftPreviewPdf(db, {
        id: savedDraft.id,
        invoiceNumber: 'CUSTOM-SEP-01',
        agencyId: agencyB.id,
        billingYear: 2026,
        billingMonth: 9,
        issueDate: '2026-09-29',
        paymentTerms: 'Due upon receipt',
        notes: 'Unsaved edited note for Harbourview',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agencyB.rateTiers[0].id,
            rateTierName: agencyB.rateTiers[0].name,
            serviceNote: 'Edited unsaved session summary',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 20000,
            payoutSplitPercent: 60,
          },
        ],
      });

      const previewDoc = await PDFDocument.load(previewBytes);
      const previewText = extractPdfContentText(previewDoc);
      expect(previewText).toContain('CUSTOM-SEP-01');
      expect(previewText).not.toContain('(Preview)');
      expect(previewText).toContain('Harbourview Therapy');
      expect(previewText).toContain('Unsaved edited note for Harbourview');
      expect(previewText).toContain('Edited unsaved session summary');
      expect(previewText).toContain('HST (13%)');
      expect(previewText).toContain('$1,200.00');
      expect(previewText).toContain('$1,356.00');

      // Stored draft in SQLite must remain untouched
      const reloaded = db.getInvoice(savedDraft.id)!;
      expect(reloaded.invoiceNumber).toBe(savedDraft.invoiceNumber);
      expect(reloaded.agencyId).toBe(agencyA.id);
      expect(reloaded.notes).toBe('Original saved note');
      expect(reloaded.totalHours).toBe(5);
      expect(reloaded.netEarningsCents).toBe(40000);
      expect(reloaded.lastExportedPath).toBeNull();
    } finally {
      db.close();
    }
  });

  it('renders synced agency metadata, signatories, tax, and recalculated rates on saved Draft PDFs while keeping Sent PDFs immutable', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = seedTestAgency(db);
      const draftInv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const sentInv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-30',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(sentInv.id, 'Sent');

      db.saveAgency({
        id: agency.id,
        name: 'Maple Grove Clinical Partners',
        address: '900 University Ave',
        email: 'ap@mgclinical.example',
        notes: '',
        defaultPayoutSplit: 60,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '777888999 RT0001',
        rateTiers: [
          {
            id: agency.rateTiers[0].id,
            name: '$200/hr Updated Tier',
            billingType: 'hourly',
            grossRateCents: 20000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'Updated Clinical Lead', title: 'RSW' }],
      });

      // Draft PDF reflects synced Agency name, address, signatory, tier, split, tax, and Invoice Total
      // 10h @ $200 * 60% = $1,200.00 net + 13% HST ($156.00) = $1,356.00 total
      const draftBytes = await renderSavedInvoicePreviewPdf(db, draftInv.id);
      const draftDoc = await PDFDocument.load(draftBytes);
      const draftText = extractPdfContentText(draftDoc);
      expect(draftText).toContain('Maple Grove Clinical Partners');
      expect(draftText).toContain('900 University Ave');
      expect(draftText).toContain('Updated Clinical Lead');
      expect(draftText).toContain('$200/hr Updated Tier');
      expect(draftText).toContain('HST (13%)');
      expect(draftText).toContain('$1,200.00');
      expect(draftText).toContain('$1,356.00');

      // Sent PDF remains 100% immutable with original snapshot ($800.00, no HST, original name/tier)
      const sentBytes = await renderSavedInvoicePreviewPdf(db, sentInv.id);
      const sentDoc = await PDFDocument.load(sentBytes);
      const sentText = extractPdfContentText(sentDoc);
      expect(sentText).toContain('Maple Grove Counselling');
      expect(sentText).not.toContain('Maple Grove Clinical Partners');
      expect(sentText).not.toContain('HST (13%)');
      expect(sentText).toContain('$800.00');
    } finally {
      db.close();
    }
  });

  it('adopts live Agency tax when previewing edits to a reopened Draft while leaving the unedited saved Draft untouched until saved', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = seedTestAgency(db); // taxEnabled: false initially
      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 10,
        issueDate: '2026-10-31',
        paymentTerms: 'Net 15',
        notes: 'Original note',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(inv.id, 'Sent');

      // Agency enables 13% HST while invoice is Sent
      db.saveAgency({
        id: agency.id,
        name: 'Maple Grove Clinical Partners',
        address: '900 University Ave',
        email: 'ap@mgclinical.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '777888999 RT0001',
        rateTiers: [
          {
            id: agency.rateTiers[0].id,
            name: agency.rateTiers[0].name,
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'Updated Signer', title: 'RSW' }],
      });

      const reopened = db.updateInvoiceStatus(inv.id, 'Draft');

      // Saved preview on unedited reopened Draft preserves historical snapshot (no HST, original agency)
      const uneditedBytes = await renderSavedInvoicePreviewPdf(db, reopened.id);
      const uneditedText = extractPdfContentText(await PDFDocument.load(uneditedBytes));
      expect(uneditedText).toContain('Maple Grove Counselling');
      expect(uneditedText).not.toContain('HST (13%)');
      expect(uneditedText).toContain('$800.00');

      // Draft edit preview adopts live Agency tax (13% HST -> $104.00 tax, $904.00 total)
      const editedPreviewBytes = await renderDraftPreviewPdf(db, {
        id: reopened.id,
        agencyId: agency.id,
        billingYear: reopened.billingYear,
        billingMonth: reopened.billingMonth,
        issueDate: reopened.issueDate,
        paymentTerms: reopened.paymentTerms,
        notes: 'Edited note in preview',
        includePractitionerSignature: reopened.includePractitionerSignature,
        lineItems: [
          {
            rateTierId: reopened.lineItems[0].rateTierId,
            rateTierName: reopened.lineItems[0].rateTierName,
            serviceNote: reopened.lineItems[0].serviceNote,
            billingType: reopened.lineItems[0].billingType,
            quantity: 10,
            grossRateCents: reopened.lineItems[0].grossRateCents,
            payoutSplitPercent: reopened.lineItems[0].payoutSplitPercent,
          },
        ],
      });
      const editedPreviewText = extractPdfContentText(await PDFDocument.load(editedPreviewBytes));
      expect(editedPreviewText).toContain('Maple Grove Clinical Partners');
      expect(editedPreviewText).toContain('HST (13%)');
      expect(editedPreviewText).toContain('777888999 RT0001');
      expect(editedPreviewText).toContain('$104.00');
      expect(editedPreviewText).toContain('$904.00');

      // SQLite record remains untouched by preview
      const reloaded = db.getInvoice(reopened.id)!;
      expect(reloaded.taxEnabled).toBe(false);
      expect(reloaded.taxCents).toBe(0);
    } finally {
      db.close();
    }
  });

  it('permits blob PDF frames/objects in index.html CSP while keeping strict offline script rules', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const cspMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
    expect(cspMatch).not.toBeNull();
    const csp = cspMatch![1];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-src 'self' blob:");
    expect(csp).toContain("object-src 'self' blob:");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('https:');
  });
});

describe('exportInvoicePdf & automatic Issue Date on Draft export', () => {
  it('stamps local export date onto ISSUE DATE and Practitioner signature Date, syncs SQLite, and triggers AutoBackup for Draft exports', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-export-date-'));
    const backupDir = path.join(tmpDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        credentials: 'MSW, RSW',
        signatureDataUrl: SAMPLE_PNG_DATA_URL,
        signatureMethod: 'draw',
        autoBackupFolder: backupDir,
      });
      const agency = seedTestAgency(db);
      const draft = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-20',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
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

      // Previewing an older Draft renders today's local date (header + signature) without mutating SQLite
      const exportDay = new Date(2026, 11, 29, 22, 30, 0); // late evening local: 2026-12-29
      const previewBytes = await renderSavedInvoicePreviewPdf(db, draft.id, exportDay);
      const previewText = extractPdfContentText(await PDFDocument.load(previewBytes));
      expect(previewText.split('\n').filter((line) => line === '2026-12-29')).toHaveLength(2);
      expect(previewText).not.toContain('2026-12-20');
      expect(db.getInvoice(draft.id)?.issueDate).toBe('2026-12-20');

      // Exporting the Draft writes PDF with 2026-12-29 in both ISSUE DATE and Practitioner signature Date,
      // updates SQLite, leaves Agency Signatory date fields blank, and runs automatic Backup Snapshot
      const autoBackup = new AutoBackupService();
      const onIssueDateUpdated = vi.fn(() => {
        autoBackup.runIfConfigured(db, exportDay);
      });

      const exported = await exportInvoicePdf({
        db,
        invoiceId: draft.id,
        exportDir: tmpDir,
        resolveTargetPath: (defaultPath) => defaultPath,
        writePdfFile: (targetPath, pdfBytes) => {
          fs.writeFileSync(targetPath, Buffer.from(pdfBytes));
        },
        onIssueDateUpdated,
        now: exportDay,
      });

      expect(exported).not.toBeNull();
      expect(onIssueDateUpdated).toHaveBeenCalledTimes(1);
      expect(autoBackup.getStatus().lastSnapshotPath).toContain(backupDir);

      const exportedDoc = await PDFDocument.load(fs.readFileSync(exported!.filePath));
      const exportedText = extractPdfContentText(exportedDoc);
      expect(exportedText.split('\n').filter((line) => line === '2026-12-29')).toHaveLength(2);
      expect(exportedText).not.toContain('2026-12-20');
      // Agency signatory date fields remain blank fillable fields
      expect(exportedDoc.getForm().getTextField('agency_signatory_1_date').getText()).toBeUndefined();
      expect(exportedDoc.getForm().getTextField('agency_signatory_2_date').getText()).toBeUndefined();

      const updatedDraft = db.getInvoice(draft.id)!;
      expect(updatedDraft.issueDate).toBe('2026-12-29');
      expect(updatedDraft.lastExportedPath).toBe(exported!.filePath);

      // Re-exporting the same Draft on the same day does NOT trigger another Issue Date backup
      onIssueDateUpdated.mockClear();
      await exportInvoicePdf({
        db,
        invoiceId: draft.id,
        exportDir: tmpDir,
        resolveTargetPath: (defaultPath) => defaultPath,
        writePdfFile: (targetPath, pdfBytes) => {
          fs.writeFileSync(targetPath, Buffer.from(pdfBytes));
        },
        onIssueDateUpdated,
        now: exportDay,
      });
      expect(onIssueDateUpdated).not.toHaveBeenCalled();

      // Editing & saving the Draft preserves its stored issueDate rather than accepting manual overrides
      const resaved = db.saveInvoice({
        id: draft.id,
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '1999-01-01',
        paymentTerms: 'Net 30',
        notes: 'Updated note',
        includePractitionerSignature: true,
        lineItems: updatedDraft.lineItems,
      });
      expect(resaved.issueDate).toBe('2026-12-29');
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps Practitioner signature Date blank in wet-sign mode, ignores canceled Save As, and freezes locked Sent/Paid Invoices until reopened', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-export-locked-'));
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        signatureDataUrl: SAMPLE_PNG_DATA_URL,
        signatureMethod: 'draw',
      });
      const agency = seedTestAgency(db);

      // 1. Wet-sign Draft: header ISSUE DATE updates to export day, practitioner_date stays blank fillable field
      const wetSignDraft = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-25',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 4,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const wetExportDay = new Date(2026, 11, 1, 10, 0, 0); // 2026-12-01
      const wetResult = await exportInvoicePdf({
        db,
        invoiceId: wetSignDraft.id,
        exportDir: tmpDir,
        resolveTargetPath: (defaultPath) => defaultPath,
        writePdfFile: (targetPath, pdfBytes) => {
          fs.writeFileSync(targetPath, Buffer.from(pdfBytes));
        },
        now: wetExportDay,
      });
      const wetDoc = await PDFDocument.load(fs.readFileSync(wetResult!.filePath));
      const wetText = extractPdfContentText(wetDoc);
      // Appears only once (header ISSUE DATE), NOT stamped on signature line
      expect(wetText.split('\n').filter((line) => line === '2026-12-01')).toHaveLength(1);
      expect(wetDoc.getForm().getTextField('practitioner_date').getText()).toBeUndefined();
      expect(db.getInvoice(wetSignDraft.id)?.issueDate).toBe('2026-12-01');

      // 2. Canceled Save As does not write, does not update SQLite issueDate, and does not run backup callback
      const onBackup = vi.fn();
      const writeSpy = vi.fn();
      const canceled = await exportInvoicePdf({
        db,
        invoiceId: wetSignDraft.id,
        exportDir: tmpDir,
        resolveTargetPath: () => null,
        writePdfFile: writeSpy,
        onIssueDateUpdated: onBackup,
        now: new Date(2026, 11, 28, 12, 0, 0),
      });
      expect(canceled).toBeNull();
      expect(writeSpy).not.toHaveBeenCalled();
      expect(onBackup).not.toHaveBeenCalled();
      expect(db.getInvoice(wetSignDraft.id)?.issueDate).toBe('2026-12-01');

      // 3. Locked Sent & Paid Invoices preserve frozen Issue Date on status change, preview, and re-export
      const signedDraft = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-20',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 6,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      await exportInvoicePdf({
        db,
        invoiceId: signedDraft.id,
        exportDir: tmpDir,
        resolveTargetPath: (defaultPath) => defaultPath,
        writePdfFile: (targetPath, pdfBytes) => {
          fs.writeFileSync(targetPath, Buffer.from(pdfBytes));
        },
        now: new Date(2026, 11, 31, 16, 0, 0), // 2026-12-31
      });
      expect(db.getInvoice(signedDraft.id)?.issueDate).toBe('2026-12-31');

      // Marking Sent (or Paid) leaves Issue Date untouched
      const sent = db.updateInvoiceStatus(signedDraft.id, 'Sent');
      expect(sent.issueDate).toBe('2026-12-31');

      // Re-exporting and previewing locked Sent Invoice months later keeps 2026-12-31 frozen
      const aprilDate = new Date(2027, 3, 15, 9, 0, 0); // 2027-04-15
      const sentPreviewText = extractPdfContentText(
        await PDFDocument.load(await renderSavedInvoicePreviewPdf(db, sent.id, aprilDate)),
      );
      expect(sentPreviewText.split('\n').filter((line) => line === '2026-12-31')).toHaveLength(2);
      expect(sentPreviewText).not.toContain('2027-04-15');

      const lockedBackupSpy = vi.fn();
      const lockedReexport = await exportInvoicePdf({
        db,
        invoiceId: sent.id,
        exportDir: tmpDir,
        resolveTargetPath: (defaultPath) => defaultPath,
        writePdfFile: (targetPath, pdfBytes) => {
          fs.writeFileSync(targetPath, Buffer.from(pdfBytes));
        },
        onIssueDateUpdated: lockedBackupSpy,
        now: aprilDate,
      });
      const lockedReexportText = extractPdfContentText(
        await PDFDocument.load(fs.readFileSync(lockedReexport!.filePath)),
      );
      expect(lockedReexportText.split('\n').filter((line) => line === '2026-12-31')).toHaveLength(2);
      expect(lockedReexportText).not.toContain('2027-04-15');
      expect(db.getInvoice(sent.id)?.issueDate).toBe('2026-12-31');
      expect(lockedBackupSpy).not.toHaveBeenCalled();

      // Paid stays frozen too
      const paid = db.updateInvoiceStatus(sent.id, 'Paid');
      expect(paid.issueDate).toBe('2026-12-31');
      const paidRecord = db.recordInvoicePdfExport(paid.id, lockedReexport!.filePath, '2027-04-15');
      expect(paidRecord.issueDateChanged).toBe(false);
      expect(paidRecord.invoice.issueDate).toBe('2026-12-31');

      // Reopening as Draft and exporting refreshes both PDF dates and SQLite Issue Date to 2027-04-15
      db.updateInvoiceStatus(paid.id, 'Draft');
      const reopenedExport = await exportInvoicePdf({
        db,
        invoiceId: paid.id,
        exportDir: tmpDir,
        resolveTargetPath: (defaultPath) => defaultPath,
        writePdfFile: (targetPath, pdfBytes) => {
          fs.writeFileSync(targetPath, Buffer.from(pdfBytes));
        },
        onIssueDateUpdated: lockedBackupSpy,
        now: aprilDate,
      });
      const reopenedText = extractPdfContentText(
        await PDFDocument.load(fs.readFileSync(reopenedExport!.filePath)),
      );
      expect(reopenedText.split('\n').filter((line) => line === '2027-04-15')).toHaveLength(2);
      expect(reopenedText).not.toContain('2026-12-31');
      expect(db.getInvoice(paid.id)?.issueDate).toBe('2027-04-15');
      expect(lockedBackupSpy).toHaveBeenCalledTimes(1);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
