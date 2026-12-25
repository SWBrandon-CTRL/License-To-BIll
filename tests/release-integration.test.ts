import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { LicenseToBillDatabase } from '../src/main/db/database';
import { generateAnnualSummaryPdfBytes } from '../src/main/pdf/generateAnnualSummaryPdf';
import { generateInvoicePdfBytes } from '../src/main/pdf/generateInvoicePdf';
import { buildAnnualReportData, serializeAnnualCsv } from '../src/shared/annualReport';
import { buildInvoiceEmailDraft } from '../src/shared/emailInvoice';
import { DEFAULT_LEDGER_FILTER, queryLedgerInvoices } from '../src/shared/ledgerQuery';
import type { BackupPayload } from '../src/shared/types';

const REPO_ROOT = process.cwd();

const DISALLOWED_NATIVE_ADDONS = new Set([
  'better-sqlite3',
  'sqlite3',
  'sharp',
  'canvas',
  'node-gyp',
  'fsevents',
  'keytar',
  'robotjs',
  'node-pty',
  'bcrypt',
  'argon2',
  'bufferutil',
  'utf-8-validate',
]);

const SIG_PNG_A =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const SIG_PNG_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function extractPdfContentText(pdfDoc: PDFDocument): string {
  const chunks: string[] = [];
  for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      let raw: Buffer = Buffer.from(obj.contents);
      const filter = obj.dict.get(PDFName.of('Filter'));
      if (filter && filter.toString() === '/FlateDecode') {
        try {
          raw = zlib.inflateSync(raw);
        } catch {
          continue;
        }
      }
      const streamStr = raw.toString('latin1');
      const matches = streamStr.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g);
      for (const m of matches) {
        chunks.push(Buffer.from(m[1], 'hex').toString('latin1'));
      }
    }
  }
  return chunks.join('\n');
}

async function createV200SqlJsInstance() {
  const wasmPath = path.join(REPO_ROOT, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  const wasmBuf = fs.readFileSync(wasmPath);
  return initSqlJs({
    wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
  });
}

describe('Release v2.3.0 metadata & zero-native-addon invariants', () => {
  it('bumps package.json, package-lock.json, and renderer sidebar version fallback to 2.3.0 with zero native addons', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
    ) as {
      name: string;
      version: string;
      dependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
      build?: { win?: { artifactName?: string } };
    };
    const lock = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'package-lock.json'), 'utf8'),
    ) as {
      version: string;
      packages?: Record<string, { version?: string }>;
    };

    expect(pkg.version).toBe('2.3.0');
    expect(lock.version).toBe('2.3.0');
    expect(lock.packages?.['']?.version).toBe('2.3.0');

    // Verify expected release installer filenames resolve to 2.3.0
    const winArtifact = (pkg.build?.win?.artifactName ?? '')
      .replace('${version}', pkg.version)
      .replace('${ext}', 'exe');
    expect(winArtifact).toBe('License-to-Bill-Setup-2.3.0.exe');
    expect(`${pkg.name}_${pkg.version}_amd64.deb`).toBe('license-to-bill_2.3.0_amd64.deb');
    expect(`${pkg.name}_${pkg.version}_arm64.deb`).toBe('license-to-bill_2.3.0_arm64.deb');

    // Verify zero native addons in runtime dependencies
    const runtimeDeps = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.optionalDependencies ?? {}),
    ];
    for (const dep of runtimeDeps) {
      expect(DISALLOWED_NATIVE_ADDONS.has(dep)).toBe(false);
    }
    expect(runtimeDeps.sort()).toEqual(['lucide-react', 'pdf-lib', 'react', 'react-dom', 'sql.js']);

    // Verify sidebar version fallback is driven from package.json via __APP_VERSION__
    const appSource = fs.readFileSync(path.join(REPO_ROOT, 'src', 'renderer', 'App.tsx'), 'utf8');
    const viteConfigSource = fs.readFileSync(path.join(REPO_ROOT, 'vite.config.ts'), 'utf8');
    expect(appSource).not.toContain("?? '2.0.0'");
    expect(appSource).toContain('appInfo?.version ?? __APP_VERSION__');
    expect(viteConfigSource).toContain('__APP_VERSION__');
  });
});

describe('Release v2.1.0 end-to-end upgrade & Backup Snapshot integration', () => {
  it('upgrades a realistic v2.0.0 SQLite database: preserves data, backfills locked Practitioner snapshots, keeps Drafts live, and zero-pads only new invoice numbers', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-v200-upgrade-'));
    const dbFile = path.join(tmpDir, 'v200-practice.sqlite');

    try {
      const SQL = await createV200SqlJsInstance();
      const legacy = new SQL.Database();
      // Exact v2.0.0 schema (no invoice_prefix, monthly_*_target, tax_set_aside_percent, or practitioner_*_snapshot columns)
      legacy.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE practitioner (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          full_name TEXT NOT NULL,
          credentials TEXT NOT NULL DEFAULT '',
          ocswssw_number TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          signature_data_url TEXT,
          signature_method TEXT,
          pdf_export_folder TEXT,
          auto_backup_folder TEXT,
          last_backup_at TEXT,
          theme TEXT NOT NULL DEFAULT 'tuxedo' CHECK (theme IN ('tuxedo', 'dossier', 'silver-birch')),
          updated_at TEXT NOT NULL
        );
        CREATE TABLE agencies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          address TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          default_payout_split REAL NOT NULL DEFAULT 50,
          tax_enabled INTEGER NOT NULL DEFAULT 0,
          tax_label TEXT NOT NULL DEFAULT 'HST',
          tax_rate_percent REAL NOT NULL DEFAULT 13,
          tax_number TEXT NOT NULL DEFAULT '',
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE rate_tiers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          agency_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          billing_type TEXT NOT NULL DEFAULT 'hourly' CHECK (billing_type IN ('hourly', 'flat')),
          gross_rate_cents INTEGER NOT NULL DEFAULT 0,
          payout_split_override REAL,
          is_archived INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE
        );
        CREATE TABLE signatories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          agency_id INTEGER NOT NULL,
          label TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          sort_order INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE
        );
        CREATE TABLE invoices (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          invoice_number TEXT NOT NULL UNIQUE,
          agency_id INTEGER NOT NULL,
          agency_name_snapshot TEXT NOT NULL,
          agency_address_snapshot TEXT NOT NULL DEFAULT '',
          agency_email_snapshot TEXT NOT NULL DEFAULT '',
          billing_year INTEGER NOT NULL,
          billing_month INTEGER NOT NULL CHECK (billing_month >= 1 AND billing_month <= 12),
          issue_date TEXT NOT NULL,
          payment_terms TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Sent', 'Paid')),
          include_practitioner_signature INTEGER NOT NULL DEFAULT 1,
          tax_enabled INTEGER NOT NULL DEFAULT 0,
          tax_label TEXT NOT NULL DEFAULT 'HST',
          tax_rate_percent REAL NOT NULL DEFAULT 13,
          tax_number TEXT NOT NULL DEFAULT '',
          total_hours REAL NOT NULL DEFAULT 0,
          gross_billed_cents INTEGER NOT NULL DEFAULT 0,
          net_earnings_cents INTEGER NOT NULL DEFAULT 0,
          tax_cents INTEGER NOT NULL DEFAULT 0,
          invoice_total_cents INTEGER NOT NULL DEFAULT 0,
          signatories_snapshot_json TEXT NOT NULL DEFAULT '[]',
          last_exported_path TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (agency_id) REFERENCES agencies(id)
        );
        CREATE TABLE invoice_line_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          invoice_id INTEGER NOT NULL,
          rate_tier_id INTEGER,
          rate_tier_name TEXT NOT NULL,
          service_note TEXT NOT NULL DEFAULT '',
          billing_type TEXT NOT NULL DEFAULT 'hourly' CHECK (billing_type IN ('hourly', 'flat')),
          quantity REAL NOT NULL DEFAULT 0,
          gross_rate_cents INTEGER NOT NULL DEFAULT 0,
          payout_split_percent REAL NOT NULL DEFAULT 50,
          net_rate_cents INTEGER NOT NULL DEFAULT 0,
          gross_billed_cents INTEGER NOT NULL DEFAULT 0,
          net_earnings_cents INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
          FOREIGN KEY (rate_tier_id) REFERENCES rate_tiers(id) ON DELETE SET NULL
        );

        INSERT INTO practitioner (
          id, full_name, credentials, ocswssw_number, address, phone, email,
          signature_data_url, signature_method, pdf_export_folder, auto_backup_folder, last_backup_at,
          theme, updated_at
        ) VALUES (
          1, 'Morgan Ellis', 'MSW, RSW', '845120', '210 King St W, Suite 400', '416-555-0190',
          'morgan@practice.example', '${SIG_PNG_A}', 'draw', NULL, NULL, '2026-12-01T10:00:00.000Z',
          'dossier', '2026-12-01T10:00:00.000Z'
        );

        INSERT INTO agencies (
          id, name, address, email, notes, default_payout_split, tax_enabled, tax_label, tax_rate_percent,
          tax_number, is_archived, created_at, updated_at
        ) VALUES
          (1, 'Northstar Counselling', '500 Yonge St', 'billing@northstar.example', 'Monthly EFT', 60, 0, 'HST', 13, '', 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
          (2, 'Riverbend Associates', '88 Queen St', 'ap@riverbend.example', 'HST applies', 50, 1, 'HST', 13, '123456789RT0001', 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

        INSERT INTO rate_tiers (id, agency_id, name, billing_type, gross_rate_cents, payout_split_override, is_archived, sort_order) VALUES
          (1, 1, 'Individual Session', 'hourly', 16000, NULL, 0, 0),
          (2, 2, 'Clinical Assessment', 'hourly', 20000, 55, 0, 0);

        INSERT INTO signatories (id, agency_id, label, title, sort_order) VALUES
          (1, 1, 'Clinical Director', 'MSW, RSW', 0);

        INSERT INTO invoices (
          id, invoice_number, agency_id, agency_name_snapshot, agency_address_snapshot, agency_email_snapshot,
          billing_year, billing_month, issue_date, payment_terms, notes, status, include_practitioner_signature,
          tax_enabled, tax_label, tax_rate_percent, tax_number,
          total_hours, gross_billed_cents, net_earnings_cents, tax_cents, invoice_total_cents,
          signatories_snapshot_json, last_exported_path, created_at, updated_at
        ) VALUES
          (1, 'LTB-2026-11-1', 1, 'Northstar Counselling', '500 Yonge St', 'billing@northstar.example',
           2026, 11, '2026-11-30', 'Net 15', 'November caseload', 'Paid', 1,
           0, 'HST', 13, '', 10, 160000, 96000, 0, 96000,
           '[{"label":"Clinical Director","title":"MSW, RSW"}]', NULL, '2026-11-30T12:00:00.000Z', '2026-12-05T12:00:00.000Z'),
          (2, 'LTB-2026-12-1', 2, 'Riverbend Associates', '88 Queen St', 'ap@riverbend.example',
           2026, 12, '2026-12-15', 'Net 15', 'December assessments', 'Sent', 1,
           1, 'HST', 13, '123456789RT0001', 5, 100000, 55000, 7150, 62150,
           '[]', NULL, '2026-12-15T12:00:00.000Z', '2026-12-15T12:00:00.000Z'),
          (3, 'LTB-2026-12-2', 1, 'Northstar Counselling', '500 Yonge St', 'billing@northstar.example',
           2026, 12, '2026-12-20', 'Net 15', 'Open draft', 'Draft', 1,
           0, 'HST', 13, '', 4, 64000, 38400, 0, 38400,
           '[{"label":"Clinical Director","title":"MSW, RSW"}]', NULL, '2026-12-20T12:00:00.000Z', '2026-12-20T12:00:00.000Z');

        INSERT INTO invoice_line_items (
          id, invoice_id, rate_tier_id, rate_tier_name, service_note, billing_type, quantity,
          gross_rate_cents, payout_split_percent, net_rate_cents, gross_billed_cents, net_earnings_cents, sort_order
        ) VALUES
          (1, 1, 1, 'Individual Session', 'Adult intake', 'hourly', 10, 16000, 60, 9600, 160000, 96000, 0),
          (2, 2, 2, 'Clinical Assessment', 'Year-end report', 'hourly', 5, 20000, 55, 11000, 100000, 55000, 0),
          (3, 3, 1, 'Individual Session', 'Follow-up sessions', 'hourly', 4, 16000, 60, 9600, 64000, 38400, 0);
      `);
      fs.writeFileSync(dbFile, Buffer.from(legacy.export()));
      legacy.close();

      // Open with v2.1.0 LicenseToBillDatabase — triggers idempotent migration + backfill
      const migrated = await LicenseToBillDatabase.open(dbFile);
      try {
        const prac = migrated.getPractitioner();
        expect(prac.fullName).toBe('Morgan Ellis');
        expect(prac.credentials).toBe('MSW, RSW');
        expect(prac.ocswsswNumber).toBe('845120');
        expect(prac.signatureDataUrl).toBe(SIG_PNG_A);
        expect(prac.theme).toBe('dossier');
        expect('invoicePrefix' in prac).toBe(false);
        expect(prac.monthlyNetTargetCents).toBeNull();
        expect(prac.monthlyHoursTarget).toBeNull();

        const agencies = migrated.listAgencies(true);
        expect(agencies).toHaveLength(2);
        expect(agencies.every((a) => a.taxSetAsidePercent === null)).toBe(true);

        const paidInv = migrated.getInvoice(1)!;
        const sentInv = migrated.getInvoice(2)!;
        const draftInv = migrated.getInvoice(3)!;

        // Existing unpadded invoice numbers remain untouched
        expect(paidInv.invoiceNumber).toBe('LTB-2026-11-1');
        expect(sentInv.invoiceNumber).toBe('LTB-2026-12-1');
        expect(draftInv.invoiceNumber).toBe('LTB-2026-12-2');

        // Locked invoices were backfilled; Draft stays live
        for (const locked of [paidInv, sentInv]) {
          expect(locked.practitionerSnapshotLocked).toBe(true);
          expect(locked.practitionerNameSnapshot).toBe('Morgan Ellis');
          expect(locked.practitionerCredentialsSnapshot).toBe('MSW, RSW');
          expect(locked.practitionerOcswsswSnapshot).toBe('845120');
          expect(locked.practitionerAddressSnapshot).toBe('210 King St W, Suite 400');
          expect(locked.practitionerPhoneSnapshot).toBe('416-555-0190');
          expect(locked.practitionerEmailSnapshot).toBe('morgan@practice.example');
          expect(locked.practitionerSignatureSnapshot).toBe(SIG_PNG_A);
        }
        expect(draftInv.practitionerSnapshotLocked).toBe(false);
        expect(draftInv.practitionerNameSnapshot).toBeNull();
        expect(draftInv.practitionerSignatureSnapshot).toBeNull();

        // New invoice in 2026-12 increments past legacy unpadded 'LTB-2026-12-2' to prefix-free '2026-12-003'
        const newDecInv = migrated.saveInvoice({
          agencyId: 1,
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-28',
          paymentTerms: 'Net 15',
          notes: '',
          includePractitionerSignature: true,
          lineItems: [
            {
              rateTierId: 1,
              rateTierName: 'Individual Session',
              serviceNote: '',
              billingType: 'hourly',
              quantity: 2,
              grossRateCents: 16000,
              payoutSplitPercent: 60,
            },
          ],
        });
        expect(newDecInv.invoiceNumber).toBe('2026-12-003');

        // Subsequent Practitioner edits affect Draft PDFs/emails, not migrated locked invoices
        const updatedPrac = migrated.updatePractitioner({
          ...prac,
          fullName: 'Morgan Ellis-Vance',
          credentials: 'PhD, RSW',
          ocswsswNumber: '999000',
          address: '999 New Office Rd',
          signatureDataUrl: SIG_PNG_B,
        });

        const paidPdfBytes = await generateInvoicePdfBytes(migrated.getInvoice(1)!, updatedPrac);
        const paidPdfDoc = await PDFDocument.load(paidPdfBytes);
        const paidPdfText = extractPdfContentText(paidPdfDoc);
        expect(paidPdfDoc.getAuthor()).toBe('Morgan Ellis');
        expect(paidPdfText).toContain('Morgan Ellis');
        expect(paidPdfText).toContain('MSW, RSW');
        expect(paidPdfText).toContain('845120');
        expect(paidPdfText).not.toContain('Morgan Ellis-Vance');

        const draftPdfBytes = await generateInvoicePdfBytes(migrated.getInvoice(3)!, updatedPrac);
        const draftPdfDoc = await PDFDocument.load(draftPdfBytes);
        const draftPdfText = extractPdfContentText(draftPdfDoc);
        expect(draftPdfDoc.getAuthor()).toBe('Morgan Ellis-Vance');
        expect(draftPdfText).toContain('Morgan Ellis-Vance');
        expect(draftPdfText).toContain('PhD, RSW');
        expect(draftPdfText).toContain('999000');
      } finally {
        migrated.close();
      }

      // Reopen from disk to confirm migration & backfill persisted cleanly
      const reopened = await LicenseToBillDatabase.open(dbFile);
      try {
        expect('invoicePrefix' in reopened.getPractitioner()).toBe(false);
        expect(reopened.getInvoice(1)!.practitionerSnapshotLocked).toBe(true);
        expect(reopened.getInvoice(1)!.practitionerNameSnapshot).toBe('Morgan Ellis');
        expect(reopened.getInvoice(3)!.practitionerSnapshotLocked).toBe(false);
        expect(reopened.listInvoices().some((inv) => inv.invoiceNumber === '2026-12-003')).toBe(
          true,
        );
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('round-trips a v2 Backup Snapshot with all v2.1.0 fields intact across Dashboard, PDF, Email, Annual Exports, and Ledger Query seams', async () => {
    const source = await LicenseToBillDatabase.open(':memory:');
    const restored = await LicenseToBillDatabase.open(':memory:');

    try {
      // Configure Practitioner v2.1.0 fields before locking historical invoices
      source.updatePractitioner({
        ...source.getPractitioner(),
        fullName: 'Avery Chen',
        credentials: 'MSW, RSW',
        ocswsswNumber: '771122',
        address: '100 Bloor St W',
        phone: '416-555-0111',
        email: 'avery@practice.example',
        signatureDataUrl: SIG_PNG_A,
        signatureMethod: 'draw',
        theme: 'silver-birch',
        monthlyNetTargetCents: 400000,
        monthlyHoursTarget: 35,
      });

      const agencyA = source.saveAgency({
        name: 'Harbour Wellness',
        address: '12 Harbour Sq',
        email: 'billing@harbour.example',
        notes: 'HST-exempt',
        defaultPayoutSplit: 60,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        taxSetAsidePercent: 25,
        rateTiers: [
          {
            name: 'Individual Therapy',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'Director', title: 'MSW' }],
      });

      const agencyB = source.saveAgency({
        name: 'Cedar Clinic',
        address: '45 Cedar Rd',
        email: 'ap@cedar.example',
        notes: 'HST taxable',
        defaultPayoutSplit: 50,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '987654321RT0001',
        taxSetAsidePercent: 30,
        rateTiers: [
          {
            name: 'Couples Session',
            billingType: 'hourly',
            grossRateCents: 20000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      // Prior-year Paid invoice (2025) for YoY ghost bar verification
      const inv2025 = source.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2025,
        billingMonth: 3,
        issueDate: '2025-03-31',
        paymentTerms: 'Net 15',
        notes: 'Prior year baseline',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: 'Individual Therapy',
            serviceNote: 'Spring caseload',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 60,
          },
        ],
      });
      source.updateInvoiceStatus(inv2025.id, 'Paid');

      // 2026 Paid invoice (locked under 'Avery Chen' before profile update)
      const inv2026Paid = source.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 3,
        issueDate: '2026-03-31',
        paymentTerms: 'Net 15',
        notes: 'March caseload',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: 'Individual Therapy',
            serviceNote: 'Trauma-informed care',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 60,
          },
        ],
      });
      expect(inv2026Paid.invoiceNumber).toBe('2026-03-001');
      source.updateInvoiceStatus(inv2026Paid.id, 'Paid');

      // Update live Practitioner AFTER locking inv2026Paid
      source.updatePractitioner({
        ...source.getPractitioner(),
        fullName: 'Avery Chen-Park',
        credentials: 'PhD, RSW',
        address: '500 Bay St, Suite 900',
        signatureDataUrl: SIG_PNG_B,
      });

      // 2026 Sent invoice with custom manual invoice number override on taxable Agency B
      const inv2026SentCustom = source.saveInvoice({
        agencyId: agencyB.id,
        invoiceNumber: 'CEDAR-2026-CUSTOM',
        billingYear: 2026,
        billingMonth: 3,
        issueDate: '2026-03-31',
        paymentTerms: 'Net 30',
        notes: 'Custom agency sequence',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agencyB.rateTiers[0].id,
            rateTierName: 'Couples Session',
            serviceNote: 'Evening group',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 20000,
            payoutSplitPercent: 50,
          },
        ],
      });
      expect(inv2026SentCustom.invoiceNumber).toBe('CEDAR-2026-CUSTOM');
      source.updateInvoiceStatus(inv2026SentCustom.id, 'Sent');

      // 2026 Draft invoice (unlocked, should be excluded from annual reports)
      const inv2026Draft = source.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 4,
        issueDate: '2026-04-30',
        paymentTerms: 'Net 15',
        notes: 'Work in progress draft',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: 'Individual Therapy',
            serviceNote: 'Pending verification',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 16000,
            payoutSplitPercent: 60,
          },
        ],
      });
      expect(inv2026Draft.invoiceNumber).toBe('2026-04-001');

      const exported = source.exportBackupPayload('2026-04-30T15:00:00.000Z');
      expect(exported.schemaVersion).toBe(2);

      // Simulate serialization to disk and restore into a brand new database
      const roundTrippedPayload = JSON.parse(JSON.stringify(exported)) as BackupPayload;
      const restoreCounts = restored.restoreBackupPayload(roundTrippedPayload);
      expect(restoreCounts).toEqual({ agencyCount: 2, invoiceCount: 4 });

      // 1. Verify Practitioner settings round-tripped
      const prac = restored.getPractitioner();
      expect(prac.fullName).toBe('Avery Chen-Park');
      expect('invoicePrefix' in prac).toBe(false);
      expect(prac.monthlyNetTargetCents).toBe(400000);
      expect(prac.monthlyHoursTarget).toBe(35);
      expect(prac.theme).toBe('silver-birch');

      // 2. Verify Agencies & Tax Set-Aside rates round-tripped
      const agencies = restored.listAgencies(true);
      const restoredA = agencies.find((a) => a.name === 'Harbour Wellness')!;
      const restoredB = agencies.find((a) => a.name === 'Cedar Clinic')!;
      expect(restoredA.taxSetAsidePercent).toBe(25);
      expect(restoredB.taxSetAsidePercent).toBe(30);

      // 3. Verify Invoices, custom number, and locked Practitioner snapshots round-tripped
      const restoredPaid = restored.getInvoice(inv2026Paid.id)!;
      const restoredSent = restored.getInvoice(inv2026SentCustom.id)!;
      const restoredDraft = restored.getInvoice(inv2026Draft.id)!;

      expect(restoredPaid.practitionerSnapshotLocked).toBe(true);
      expect(restoredPaid.practitionerNameSnapshot).toBe('Avery Chen');
      expect(restoredPaid.practitionerSignatureSnapshot).toBe(SIG_PNG_A);

      expect(restoredSent.invoiceNumber).toBe('CEDAR-2026-CUSTOM');
      expect(restoredSent.practitionerSnapshotLocked).toBe(true);
      expect(restoredSent.practitionerNameSnapshot).toBe('Avery Chen-Park');

      expect(restoredDraft.practitionerSnapshotLocked).toBe(false);
      expect(restoredDraft.practitionerNameSnapshot).toBeNull();

      // 4. Verify Dashboard Summary (Tax Set-Aside strictly on Net, Paid/Sent/Draft splits, YoY & targets)
      // 2026 invoices:
      // - inv2026Paid (Agency A, 25%): net = 96,000c -> reserve = 24,000c
      // - inv2026SentCustom (Agency B, 30%, +13% HST = 13,000c): net = 100,000c -> reserve = 30,000c (HST excluded!)
      // - inv2026Draft (Agency A, 25%): net = 48,000c -> reserve = 12,000c
      // Total 2026 YTD net = 244,000c; Total reserve = 66,000c; Take-Home = 178,000c
      const summary = restored.getDashboardSummary(2026, null);
      expect(summary.ytdNetCents).toBe(244000);
      expect(summary.monthlyNetTargetCents).toBe(400000);
      expect(summary.monthlyHoursTarget).toBe(35);
      expect(summary.hasPriorYearData).toBe(true);
      expect(summary.priorYearSeries[2].netEarningsCents).toBe(96000); // March 2025
      expect(summary.monthlySeries[2].paidNetCents).toBe(96000); // March 2026 Paid
      expect(summary.monthlySeries[2].sentNetCents).toBe(100000); // March 2026 Sent
      expect(summary.monthlySeries[3].draftNetCents).toBe(48000); // April 2026 Draft
      expect(summary.taxSetAside.hasConfiguredRate).toBe(true);
      expect(summary.taxSetAside.ytdReserveCents).toBe(66000);
      expect(summary.taxSetAside.ytdTakeHomeCents).toBe(178000);
      expect(summary.taxSetAside.ytdReserveCents + summary.taxSetAside.ytdTakeHomeCents).toBe(
        summary.ytdNetCents,
      );

      // 5. Verify PDF & mailto: use frozen snapshot for locked invoice and live profile for Draft
      const paidPdfDoc = await PDFDocument.load(await generateInvoicePdfBytes(restoredPaid, prac));
      expect(paidPdfDoc.getAuthor()).toBe('Avery Chen');
      const paidEmail = buildInvoiceEmailDraft(restoredPaid, prac);
      expect(paidEmail.subject).toBe('Invoice 2026-03-001 - Avery Chen - March 2026');

      const draftPdfDoc = await PDFDocument.load(await generateInvoicePdfBytes(restoredDraft, prac));
      expect(draftPdfDoc.getAuthor()).toBe('Avery Chen-Park');

      // 6. Verify Annual CSV & 1-page Annual Earnings Summary PDF exclude Draft and include Paid/Sent
      const restoredInvoices = restored.listInvoices();
      const reportData = buildAnnualReportData(restoredInvoices, { year: 2026 });
      expect(reportData.totals.invoiceCount).toBe(2);
      expect(reportData.totals.netEarningsCents).toBe(196000);
      expect(reportData.totals.taxCents).toBe(13000);
      expect(reportData.columns.hasHours).toBe(true);
      expect(reportData.columns.hasTax).toBe(true);

      const csv = serializeAnnualCsv(reportData);
      expect(csv).toContain('2026-03-001');
      expect(csv).toContain('CEDAR-2026-CUSTOM');
      expect(csv).not.toContain('2026-04-001'); // Draft excluded
      expect(csv).not.toContain('Gross Billed');

      const annualPdfDoc = await PDFDocument.load(
        await generateAnnualSummaryPdfBytes(reportData, prac, { generatedDate: '2026-12-31' }),
      );
      expect(annualPdfDoc.getPageCount()).toBe(1);
      const annualPdfText = extractPdfContentText(annualPdfDoc);
      expect(annualPdfText).not.toContain('GROSS BILLED');
      expect(annualPdfText).not.toContain('Gross Billed');

      // 7. Verify Ledger search finds restored custom invoice number & service note
      const searchResult = queryLedgerInvoices(restoredInvoices, {
        ...DEFAULT_LEDGER_FILTER,
        searchQuery: 'evening group',
      });
      expect(searchResult.invoices.map((i) => i.invoiceNumber)).toEqual(['CEDAR-2026-CUSTOM']);
    } finally {
      source.close();
      restored.close();
    }
  });

  it('restores a legacy v1 Backup Snapshot with clean v2.1.0 defaults, cross-OS path safety, and automatic locked-invoice Practitioner snapshot backfill', async () => {
    const target = await LicenseToBillDatabase.open(':memory:');
    try {
      // Realistic v1 backup snapshot omitting invoicePrefix, monthly targets, taxSetAsidePercent, and practitioner snapshot columns
      const legacyV1Payload = {
        schemaVersion: 1,
        exportedAt: '2026-10-31T12:00:00.000Z',
        appName: 'License to Bill',
        practitioner: {
          id: 1,
          fullName: 'Taylor Brooks',
          credentials: 'MSW, RSW',
          ocswsswNumber: '654321',
          address: '75 Adelaide St E',
          phone: '416-555-0177',
          email: 'taylor@practice.example',
          signatureDataUrl: SIG_PNG_A,
          signatureMethod: 'draw',
          pdfExportFolder: 'C:\\Users\\taylor\\Downloads\\Invoices',
          autoBackupFolder: 'C:\\Users\\taylor\\OneDrive\\Backups',
          lastBackupAt: '2026-10-31T12:00:00.000Z',
          theme: 'tuxedo',
          updatedAt: '2026-10-31T12:00:00.000Z',
        },
        agencies: [
          {
            id: 10,
            name: 'Lakeshore Counselling',
            address: '10 Lakeshore Blvd',
            email: 'ap@lakeshore.example',
            notes: '',
            defaultPayoutSplit: 60,
            taxEnabled: false,
            taxLabel: 'HST',
            taxRatePercent: 13,
            taxNumber: '',
            isArchived: false,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            rateTiers: [
              {
                id: 100,
                agencyId: 10,
                name: 'Standard Hour',
                billingType: 'hourly',
                grossRateCents: 15000,
                payoutSplitOverride: null,
                isArchived: false,
                sortOrder: 0,
              },
            ],
            signatories: [{ id: 1, agencyId: 10, label: 'Clinical Lead', title: 'MSW', sortOrder: 0 }],
          },
        ],
        invoices: [
          {
            id: 200,
            invoiceNumber: 'LTB-2026-10-1',
            agencyId: 10,
            agencyNameSnapshot: 'Lakeshore Counselling',
            agencyAddressSnapshot: '10 Lakeshore Blvd',
            agencyEmailSnapshot: 'ap@lakeshore.example',
            billingYear: 2026,
            billingMonth: 10,
            issueDate: '2026-10-31',
            paymentTerms: 'Net 15',
            notes: 'Paid October invoice',
            status: 'Paid',
            includePractitionerSignature: true,
            taxEnabled: false,
            taxLabel: 'HST',
            taxRatePercent: 13,
            taxNumber: '',
            totalHours: 8,
            grossBilledCents: 120000,
            netEarningsCents: 72000,
            taxCents: 0,
            invoiceTotalCents: 72000,
            signatoriesSnapshot: [{ label: 'Clinical Lead', title: 'MSW' }],
            lastExportedPath: 'C:\\Users\\taylor\\Downloads\\Invoices\\LTB-2026-10-1_Lakeshore.pdf',
            createdAt: '2026-10-31T10:00:00.000Z',
            updatedAt: '2026-10-31T10:00:00.000Z',
            lineItems: [
              {
                id: 300,
                invoiceId: 200,
                rateTierId: 100,
                rateTierName: 'Standard Hour',
                serviceNote: '',
                billingType: 'hourly',
                quantity: 8,
                grossRateCents: 15000,
                payoutSplitPercent: 60,
                netRateCents: 9000,
                grossBilledCents: 120000,
                netEarningsCents: 72000,
                sortOrder: 0,
              },
            ],
          },
          {
            id: 201,
            invoiceNumber: 'LTB-2026-10-2',
            agencyId: 10,
            agencyNameSnapshot: 'Lakeshore Counselling',
            agencyAddressSnapshot: '10 Lakeshore Blvd',
            agencyEmailSnapshot: 'ap@lakeshore.example',
            billingYear: 2026,
            billingMonth: 10,
            issueDate: '2026-10-31',
            paymentTerms: 'Net 15',
            notes: 'Open draft invoice',
            status: 'Draft',
            includePractitionerSignature: true,
            taxEnabled: false,
            taxLabel: 'HST',
            taxRatePercent: 13,
            taxNumber: '',
            totalHours: 2,
            grossBilledCents: 30000,
            netEarningsCents: 18000,
            taxCents: 0,
            invoiceTotalCents: 18000,
            signatoriesSnapshot: [{ label: 'Clinical Lead', title: 'MSW' }],
            lastExportedPath: null,
            createdAt: '2026-10-31T11:00:00.000Z',
            updatedAt: '2026-10-31T11:00:00.000Z',
            lineItems: [
              {
                id: 301,
                invoiceId: 201,
                rateTierId: 100,
                rateTierName: 'Standard Hour',
                serviceNote: '',
                billingType: 'hourly',
                quantity: 2,
                grossRateCents: 15000,
                payoutSplitPercent: 60,
                netRateCents: 9000,
                grossBilledCents: 30000,
                netEarningsCents: 18000,
                sortOrder: 0,
              },
            ],
          },
        ],
      } as unknown as BackupPayload;

      // Restore Windows v1 backup onto Linux (Chromebook)
      const result = target.restoreBackupPayload(legacyV1Payload, 'linux');
      expect(result).toEqual({ agencyCount: 1, invoiceCount: 2 });

      const prac = target.getPractitioner();
      expect(prac.fullName).toBe('Taylor Brooks');
      expect('invoicePrefix' in prac).toBe(false);
      expect(prac.monthlyNetTargetCents).toBeNull();
      expect(prac.monthlyHoursTarget).toBeNull();
      expect(prac.pdfExportFolder).toBeNull(); // Windows path safely cleared on Linux
      expect(prac.autoBackupFolder).toBeNull();

      const agency = target.getAgency(10)!;
      expect(agency.taxSetAsidePercent).toBeNull();

      // Paid invoice auto-backfilled with restored Practitioner snapshot; Draft remains unlocked
      const paidInv = target.getInvoice(200)!;
      expect(paidInv.invoiceNumber).toBe('LTB-2026-10-1');
      expect(paidInv.lastExportedPath).toBeNull(); // Windows path safely cleared on Linux
      expect(paidInv.practitionerSnapshotLocked).toBe(true);
      expect(paidInv.practitionerNameSnapshot).toBe('Taylor Brooks');
      expect(paidInv.practitionerOcswsswSnapshot).toBe('654321');
      expect(paidInv.practitionerSignatureSnapshot).toBe(SIG_PNG_A);

      const draftInv = target.getInvoice(201)!;
      expect(draftInv.invoiceNumber).toBe('LTB-2026-10-2');
      expect(draftInv.practitionerSnapshotLocked).toBe(false);
      expect(draftInv.practitionerNameSnapshot).toBeNull();

      // Next auto-generated invoice for 2026-10 increments past legacy 'LTB-2026-10-2' to prefix-free '2026-10-003'
      expect(target.getNextInvoiceNumber(2026, 10)).toBe('2026-10-003');
    } finally {
      target.close();
    }
  });
});
