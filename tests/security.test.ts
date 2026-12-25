import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import zlib from 'node:zlib';
import { buildPostInstScript, buildPostRmScript } from '../scripts/deb-packager.mjs';
import { LicenseToBillDatabase } from '../src/main/db/database';
import { executeEmailInvoiceAction } from '../src/main/emailInvoiceAction';
import { generateInvoicePdfBytes } from '../src/main/pdf/generateInvoicePdf';
import {
  isAllowedNavigationUrl,
  isAllowedSessionRequestUrl,
  isApprovedFolderUpdate,
  isAuthorizedIpcSender,
  isSafeShellOpenPath,
  normalizePathForCompare,
  parseSignatureImageDataUrl,
  readValidatedBackupFile,
  resolveAllowedDevServerUrl,
  sanitizeSignatureDataUrl,
} from '../src/main/security';
import { buildAnnualReportData, escapeCsvCell, serializeAnnualCsv } from '../src/shared/annualReport';
import { isAllowedExportedPdfPath, isCompatibleOsPath } from '../src/shared/platformPath';
import type { BackupPayload, Invoice, Practitioner } from '../src/shared/types';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('Main-process dev server & navigation guards', () => {
  it('only allows localhost VITE_DEV_SERVER_URL when unpackaged', () => {
    expect(resolveAllowedDevServerUrl('http://localhost:5173', false)?.origin).toBe(
      'http://localhost:5173',
    );
    expect(resolveAllowedDevServerUrl('http://127.0.0.1:5173', false)?.origin).toBe(
      'http://127.0.0.1:5173',
    );
    // Packaged builds must NEVER honor VITE_DEV_SERVER_URL
    expect(resolveAllowedDevServerUrl('http://localhost:5173', true)).toBeNull();
    // Remote origins must NEVER be allowed even in dev mode
    expect(resolveAllowedDevServerUrl('https://evil.example', false)).toBeNull();
    expect(resolveAllowedDevServerUrl('file:///C:/Windows/win.ini', false)).toBeNull();
    expect(resolveAllowedDevServerUrl('javascript:alert(1)', false)).toBeNull();
    expect(resolveAllowedDevServerUrl('', false)).toBeNull();
  });

  it('blocks unexpected webContents navigations outside the app URL', () => {
    const prodFileUrl = 'file:///C:/Program%20Files/License%20to%20Bill/resources/app/dist/index.html';
    expect(isAllowedNavigationUrl(`${prodFileUrl}?theme=dossier`, prodFileUrl)).toBe(true);
    expect(isAllowedNavigationUrl('https://attacker.example/phish', prodFileUrl)).toBe(false);
    expect(isAllowedNavigationUrl('file:///C:/Windows/System32/calc.exe', prodFileUrl)).toBe(false);
    expect(isAllowedNavigationUrl('javascript:alert(1)', prodFileUrl)).toBe(false);

    const devUrl = 'http://localhost:5173';
    expect(isAllowedNavigationUrl('http://localhost:5173/?theme=tuxedo', devUrl)).toBe(true);
    expect(isAllowedNavigationUrl('http://evil.example/', devUrl)).toBe(false);
    expect(isAllowedNavigationUrl('http://localhost:8080/', devUrl)).toBe(false);
  });
});

describe('Shell openPath / showItemInFolder path allowlisting', () => {
  it('allows only known existing local PDF/CSV files and blocks executables, UNC shares, traversal, and unknown files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-sec-shell-'));
    try {
      const pdfFile = path.join(tmpDir, 'invoice.pdf');
      const csvFile = path.join(tmpDir, 'ledger.csv');
      const exeFile = path.join(tmpDir, 'evil.exe');
      const unknownPdf = path.join(tmpDir, 'other.pdf');
      fs.writeFileSync(pdfFile, '%PDF-1.4');
      fs.writeFileSync(csvFile, 'a,b');
      fs.writeFileSync(exeFile, 'MZ');
      fs.writeFileSync(unknownPdf, '%PDF-1.4');

      const known = new Set([
        normalizePathForCompare(pdfFile),
        normalizePathForCompare(csvFile),
        normalizePathForCompare(exeFile),
      ]);

      expect(
        isSafeShellOpenPath(pdfFile, {
          allowedExtensions: ['.pdf', '.csv'],
          knownAllowedPaths: known,
        }),
      ).toBe(true);
      expect(
        isSafeShellOpenPath(csvFile, {
          allowedExtensions: ['.pdf', '.csv'],
          knownAllowedPaths: known,
        }),
      ).toBe(true);

      // Disallowed extension even if in known set
      expect(
        isSafeShellOpenPath(exeFile, {
          allowedExtensions: ['.pdf', '.csv'],
          knownAllowedPaths: known,
        }),
      ).toBe(false);

      // Unknown PDF outside recorded exports
      expect(
        isSafeShellOpenPath(unknownPdf, {
          allowedExtensions: ['.pdf', '.csv'],
          knownAllowedPaths: known,
        }),
      ).toBe(false);

      // UNC path & traversal rejected
      expect(
        isSafeShellOpenPath('\\\\attacker.example\\share\\invoice.pdf', {
          allowedExtensions: ['.pdf'],
          platform: 'win32',
          fileExists: () => true,
        }),
      ).toBe(false);
      expect(
        isSafeShellOpenPath('C:\\Users\\alex\\..\\Windows\\invoice.pdf', {
          allowedExtensions: ['.pdf'],
          platform: 'win32',
          fileExists: () => true,
        }),
      ).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects UNC paths, traversal, control characters, and non-PDFs in platformPath helpers', () => {
    expect(isCompatibleOsPath('\\\\server\\share\\folder', 'win32')).toBe(false);
    expect(isCompatibleOsPath('//server/share/folder', 'linux')).toBe(false);
    expect(isCompatibleOsPath('/home/alex/../etc', 'linux')).toBe(false);
    expect(isCompatibleOsPath('C:\\Users\\alex\0\\Downloads', 'win32')).toBe(false);

    expect(isAllowedExportedPdfPath('C:\\Users\\alex\\Downloads\\inv.pdf', 'win32')).toBe(true);
    expect(isAllowedExportedPdfPath('C:\\Users\\alex\\Downloads\\inv.exe', 'win32')).toBe(false);
    expect(isAllowedExportedPdfPath('\\\\evil\\share\\inv.pdf', 'win32')).toBe(false);
    expect(isAllowedExportedPdfPath('/home/alex/Downloads/inv.PDF', 'linux')).toBe(true);
    expect(isAllowedExportedPdfPath('/home/alex/Downloads/inv.sh', 'linux')).toBe(false);
  });

  it('never calls showItemInFolder for non-PDF or UNC lastExportedPath when emailing an invoice', async () => {
    const openExternal = vi.fn(async () => undefined);
    const showItemInFolder = vi.fn();

    const practitioner: Practitioner = {
      id: 1,
      fullName: 'Jordan Taylor',
      credentials: 'MSW',
      ocswsswNumber: '812345',
      address: '100 Main St',
      phone: '555-0100',
      email: 'jordan@practice.example',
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

    const invoice: Invoice = {
      id: 1,
      invoiceNumber: '2026-12-001',
      agencyId: 1,
      agencyNameSnapshot: 'Maple Grove',
      agencyAddressSnapshot: '',
      agencyEmailSnapshot: 'billing@maplegrove.example',
      billingYear: 2026,
      billingMonth: 12,
      issueDate: '2026-12-31',
      paymentTerms: 'Net 15',
      notes: '',
      status: 'Sent',
      includePractitionerSignature: false,
      taxEnabled: false,
      taxLabel: 'HST',
      taxRatePercent: 0,
      taxNumber: '',
      totalHours: 1,
      grossBilledCents: 16000,
      netEarningsCents: 8000,
      taxCents: 0,
      invoiceTotalCents: 8000,
      signatoriesSnapshot: [],
      practitionerSnapshotLocked: true,
      practitionerNameSnapshot: 'Jordan Taylor',
      practitionerCredentialsSnapshot: 'MSW',
      practitionerOcswsswSnapshot: '812345',
      practitionerAddressSnapshot: '100 Main St',
      practitionerPhoneSnapshot: '555-0100',
      practitionerEmailSnapshot: 'jordan@practice.example',
      practitionerSignatureSnapshot: null,
      lineItems: [],
      lastExportedPath: '\\\\attacker.example\\share\\payload.pdf',
      createdAt: '2026-12-31T00:00:00.000Z',
      updatedAt: '2026-12-31T00:00:00.000Z',
    };

    const result = await executeEmailInvoiceAction(invoice, practitioner, {
      openExternal,
      showItemInFolder,
    });

    expect(result.fileRevealed).toBe(false);
    expect(result.fileMissing).toBe(true);
    expect(result.openedMailClient).toBe(true);
    expect(showItemInFolder).not.toHaveBeenCalled();
  });
});

describe('Signature data URL & backup restore sanitization', () => {
  it('validates signature data URLs and rejects SVG/script/remote URLs', () => {
    expect(sanitizeSignatureDataUrl(null, { strict: true })).toBeNull();
    expect(sanitizeSignatureDataUrl('', { strict: true })).toBeNull();
    expect(sanitizeSignatureDataUrl(SAMPLE_PNG_DATA_URL, { strict: true })).toBe(SAMPLE_PNG_DATA_URL);

    expect(() =>
      sanitizeSignatureDataUrl('data:image/svg+xml;base64,PHN2Zy8+', { strict: true }),
    ).toThrow();
    expect(() => sanitizeSignatureDataUrl('https://evil.example/sig.png', { strict: true })).toThrow();
    expect(() => sanitizeSignatureDataUrl('javascript:alert(1)', { strict: true })).toThrow();

    // Non-strict mode (backup restore) strips invalid signatures cleanly to null
    expect(sanitizeSignatureDataUrl('data:image/svg+xml;base64,PHN2Zy8+', { strict: false })).toBeNull();
    expect(sanitizeSignatureDataUrl('https://evil.example/sig.png', { strict: false })).toBeNull();
  });

  it('strips malicious UNC/executable paths and invalid signatures during backup restore', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Harbour Counselling',
        address: '100 Harbour St',
        email: 'billing@harbour.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });
      const inv = db.saveInvoice({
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
            quantity: 2,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(inv.id, 'Sent');

      const crafted: BackupPayload = db.exportBackupPayload();
      crafted.practitioner.pdfExportFolder = '\\\\attacker.example\\share\\pdfs';
      crafted.practitioner.autoBackupFolder = '\\\\attacker.example\\share\\exfil';
      crafted.practitioner.signatureDataUrl = 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4=';
      crafted.invoices[0].lastExportedPath = 'C:\\Windows\\System32\\calc.exe';
      crafted.invoices[0].practitionerSignatureSnapshot = 'https://attacker.example/track.png';

      db.restoreBackupPayload(crafted, 'win32');

      const restoredPrac = db.getPractitioner();
      const restoredInv = db.getInvoice(inv.id)!;
      expect(restoredPrac.pdfExportFolder).toBeNull();
      expect(restoredPrac.autoBackupFolder).toBeNull();
      expect(restoredPrac.signatureDataUrl).toBeNull();
      expect(restoredInv.lastExportedPath).toBeNull();
      expect(restoredInv.practitionerSignatureSnapshot).toBeNull();
    } finally {
      db.close();
    }
  });

  it('rejects UNC folders and invalid signature URLs on practitioner update and non-JSON backup files', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-sec-backup-'));
    try {
      const prac = db.getPractitioner();
      expect(() =>
        db.updatePractitioner({
          ...prac,
          autoBackupFolder: '\\\\attacker.example\\share',
        }),
      ).toThrow();
      expect(() =>
        db.updatePractitioner({
          ...prac,
          signatureDataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
          signatureMethod: 'upload',
        }),
      ).toThrow();

      const badJsonPath = path.join(tmpDir, 'bad.json');
      fs.writeFileSync(badJsonPath, '{not valid json', 'utf8');
      expect(() => readValidatedBackupFile(badJsonPath)).toThrow('not valid JSON');
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('CSV formula injection protection', () => {
  it('neutralizes leading formula prefixes while keeping pure numbers unquoted', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd|\' /C calc\'!A0')).toBe("'+cmd|' /C calc'!A0");
    expect(escapeCsvCell('-2+3+cmd|\' /C calc\'!A0')).toBe("'-2+3+cmd|' /C calc'!A0");
    expect(escapeCsvCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1");
    expect(escapeCsvCell('  =1+1')).toBe("'  =1+1");
    expect(escapeCsvCell('=HYPERLINK("http://evil.example","click")')).toBe(
      `"'=HYPERLINK(""http://evil.example"",""click"")"`,
    );

    // Pure numeric strings (including negative decimals) remain untouched
    expect(escapeCsvCell('800.00')).toBe('800.00');
    expect(escapeCsvCell('-125.50')).toBe('-125.50');
    expect(escapeCsvCell('10.00')).toBe('10.00');
  });

  it('neutralizes dangerous agency names and notes in serialized annual CSV exports', () => {
    const invoice: Invoice = {
      id: 1,
      invoiceNumber: '2026-01-001',
      agencyId: 1,
      agencyNameSnapshot: '=CMD|"/C calc"!A0',
      agencyAddressSnapshot: '',
      agencyEmailSnapshot: '',
      billingYear: 2026,
      billingMonth: 1,
      issueDate: '2026-01-31',
      paymentTerms: '',
      notes: '+1+1, check formula',
      status: 'Paid',
      includePractitionerSignature: false,
      taxEnabled: false,
      taxLabel: 'HST',
      taxRatePercent: 0,
      taxNumber: '',
      totalHours: 2,
      grossBilledCents: 32000,
      netEarningsCents: 16000,
      taxCents: 0,
      invoiceTotalCents: 16000,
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
      createdAt: '2026-01-31T00:00:00.000Z',
      updatedAt: '2026-01-31T00:00:00.000Z',
    };

    const report = buildAnnualReportData([invoice], { year: 2026 });
    const csv = serializeAnnualCsv(report);
    const lines = csv.split('\r\n');

    expect(lines[1]).toContain(`"'=CMD|""/C calc""!A0"`);
    expect(lines[1]).toContain(`"'+1+1, check formula"`);
  });
});

describe('Final audit hardening controls', () => {
  it('enforces offline-only Electron session requests and blocks outbound network egress', () => {
    expect(isAllowedSessionRequestUrl('file:///C:/app/dist/index.html', null)).toBe(true);
    expect(isAllowedSessionRequestUrl('blob:null/1234-5678', null)).toBe(true);
    expect(isAllowedSessionRequestUrl('data:image/png;base64,abc', null)).toBe(true);
    expect(isAllowedSessionRequestUrl('https://tracker.example/beacon', null)).toBe(false);
    expect(isAllowedSessionRequestUrl('http://localhost:5173/', null)).toBe(false);
    expect(isAllowedSessionRequestUrl('ws://localhost:5173/', null)).toBe(false);

    const devUrl = resolveAllowedDevServerUrl('http://localhost:5173', false);
    expect(devUrl).not.toBeNull();
    expect(isAllowedSessionRequestUrl('http://localhost:5173/src/main.tsx', devUrl)).toBe(true);
    expect(isAllowedSessionRequestUrl('ws://localhost:5173/', devUrl)).toBe(true);
    expect(isAllowedSessionRequestUrl('http://localhost:8080/api', devUrl)).toBe(false);
    expect(isAllowedSessionRequestUrl('https://evil.example/exfil', devUrl)).toBe(false);
  });

  it('requires dialog approval for new export/backup folders and verifies IPC sender frame', () => {
    const approved = new Set([normalizePathForCompare('C:\\Users\\alex\\ChosenFolder', 'win32')]);

    // Clearing/resetting or preserving existing DB folder is allowed
    expect(
      isApprovedFolderUpdate({
        requestedFolder: null,
        currentFolder: 'C:\\Users\\alex\\Existing',
        approvedFolders: approved,
        platform: 'win32',
      }),
    ).toBe(true);
    expect(
      isApprovedFolderUpdate({
        requestedFolder: 'C:\\Users\\alex\\Existing',
        currentFolder: 'C:\\Users\\alex\\Existing',
        approvedFolders: approved,
        platform: 'win32',
      }),
    ).toBe(true);
    // Dialog-approved folder is allowed (case-insensitive on Windows)
    expect(
      isApprovedFolderUpdate({
        requestedFolder: 'c:\\users\\alex\\chosenfolder',
        currentFolder: null,
        approvedFolders: approved,
        platform: 'win32',
      }),
    ).toBe(true);
    // Arbitrary unapproved path from renderer is blocked
    expect(
      isApprovedFolderUpdate({
        requestedFolder: 'C:\\Users\\alex\\AppData\\Roaming\\Startup',
        currentFolder: null,
        approvedFolders: approved,
        platform: 'win32',
      }),
    ).toBe(false);

    const mainFrame = { id: 1 };
    const subframe = { id: 2 };
    expect(isAuthorizedIpcSender(mainFrame, mainFrame)).toBe(true);
    expect(isAuthorizedIpcSender(subframe, mainFrame)).toBe(false);
    expect(isAuthorizedIpcSender(null, mainFrame)).toBe(false);
    expect(isAuthorizedIpcSender(mainFrame, null)).toBe(false);
  });

  it('rejects Windows Alternate Data Streams and spoofed non-PNG/JPEG signature magic bytes', () => {
    expect(isCompatibleOsPath('C:\\Users\\alex\\Downloads\\evil.exe:invoice.pdf', 'win32')).toBe(
      false,
    );
    expect(
      isAllowedExportedPdfPath('C:\\Users\\alex\\Downloads\\evil.exe:invoice.pdf', 'win32'),
    ).toBe(false);

    // Valid PNG magic passes; fake HTML base64 with image/png header is rejected
    expect(parseSignatureImageDataUrl(SAMPLE_PNG_DATA_URL)).not.toBeNull();
    const fakePng = `data:image/png;base64,${Buffer.from('<html>not a png</html>').toString('base64')}`;
    expect(parseSignatureImageDataUrl(fakePng)).toBeNull();
    expect(() => sanitizeSignatureDataUrl(fakePng, { strict: true })).toThrow();
    expect(sanitizeSignatureDataUrl(fakePng, { strict: false })).toBeNull();

    // Valid JPEG magic (FF D8 FF) passes
    const tinyJpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64')}`;
    expect(parseSignatureImageDataUrl(tinyJpeg)?.mime).toBe('jpeg');
    expect(sanitizeSignatureDataUrl(tinyJpeg, { strict: true })).toBe(tinyJpeg);
  });

  it('clamps numeric bounds and coerces malformed snapshot fields during backup restore', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Harbour Counselling',
        address: '100 Harbour St',
        email: 'billing@harbour.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: 55,
          },
        ],
        signatories: [],
      });
      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-20',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 2,
            grossRateCents: 16000,
            payoutSplitPercent: 55,
          },
        ],
      });
      db.updateInvoiceStatus(inv.id, 'Sent');

      const crafted = db.exportBackupPayload() as unknown as Record<string, unknown>;
      const ag = (crafted.agencies as Array<Record<string, unknown>>)[0];
      ag.defaultPayoutSplit = 999;
      ag.taxRatePercent = -25;
      (ag.rateTiers as Array<Record<string, unknown>>)[0].payoutSplitOverride = 250;

      const restoredInvInput = (crafted.invoices as Array<Record<string, unknown>>)[0];
      restoredInvInput.taxRatePercent = 400;
      restoredInvInput.practitionerNameSnapshot = { malicious: true };
      restoredInvInput.signatoriesSnapshot = ['bad', { label: 'Director', title: 123 }];
      (restoredInvInput.lineItems as Array<Record<string, unknown>>)[0].payoutSplitPercent = -10;

      db.restoreBackupPayload(crafted as unknown as BackupPayload, 'win32');

      const restoredAg = db.getAgency(agency.id)!;
      expect(restoredAg.defaultPayoutSplit).toBe(100);
      expect(restoredAg.taxRatePercent).toBe(0);
      expect(restoredAg.rateTiers[0].payoutSplitOverride).toBe(100);

      const restoredInv = db.getInvoice(inv.id)!;
      expect(restoredInv.taxRatePercent).toBe(100);
      expect(restoredInv.practitionerNameSnapshot).toBe('');
      expect(restoredInv.signatoriesSnapshot).toEqual([{ label: 'Director', title: '' }]);
      expect(restoredInv.lineItems[0].payoutSplitPercent).toBe(0);
    } finally {
      db.close();
    }
  });

  it('hardens index.html CSP, removes dormant email IPC surface, validates Debian script args, and keeps PDF privacy notice with notes', async () => {
    const repoRoot = path.resolve(__dirname, '..');
    const indexHtml = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
    expect(indexHtml).toContain("base-uri 'none'");
    expect(indexHtml).toContain("form-action 'none'");
    expect(indexHtml).toContain("connect-src 'self' blob:");

    const preloadSrc = fs.readFileSync(path.join(repoRoot, 'src', 'preload', 'index.ts'), 'utf8');
    const mainSrc = fs.readFileSync(path.join(repoRoot, 'src', 'main', 'index.ts'), 'utf8');
    expect(preloadSrc).not.toContain('invoices:email');
    expect(mainSrc).not.toContain("'invoices:email'");
    expect(mainSrc).toContain('will-attach-webview');
    expect(mainSrc).toContain('onBeforeRequest');

    expect(() =>
      buildPostInstScript({ executableName: "bad'name", installDir: '/opt/License to Bill' }),
    ).toThrow(/Unsafe Debian/);
    expect(() =>
      buildPostRmScript({ executableName: 'license-to-bill', installDir: '/opt/bad;rm' }),
    ).toThrow(/Unsafe Debian/);

    // Verify invoice PDF preserves CLIENT PRIVACY NOTICE even when invoice notes are populated
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const prac = db.getPractitioner();
      const agency = db.saveAgency({
        name: 'Cedar Creek',
        address: '10 Main St',
        email: '',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 0,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });
      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 15',
        notes: 'Please pay via EFT.',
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
      const pdfBytes = await generateInvoicePdfBytes(inv, prac);
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const decoded: string[] = [];
      for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
        if (obj instanceof PDFRawStream) {
          const filter = obj.dict.get(PDFName.of('Filter'));
          const raw = obj.getContents();
          try {
            const buf =
              filter && filter.toString().includes('FlateDecode') ? zlib.inflateSync(raw) : raw;
            const streamStr = Buffer.from(buf).toString('latin1');
            for (const m of streamStr.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
              decoded.push(Buffer.from(m[1], 'hex').toString('latin1'));
            }
          } catch {
            // ignore non-text streams
          }
        }
      }
      const text = decoded.join('\n');
      expect(text).toContain('Please pay via EFT.');
      expect(text).toContain('CLIENT PRIVACY NOTICE');
    } finally {
      db.close();
    }
  });
});
