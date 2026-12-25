import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { LicenseToBillDatabase } from '../src/main/db/database';

describe('LicenseToBillDatabase', () => {
  it('initializes a blank practitioner profile with zero agencies or invoices on first run', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const prac = db.getPractitioner();
      expect(prac.fullName).toBe('');
      expect(prac.credentials).toBe('');
      expect(prac.ocswsswNumber).toBe('');
      expect(prac.address).toBe('');
      expect(prac.phone).toBe('');
      expect(prac.email).toBe('');
      expect(prac.signatureDataUrl).toBeNull();
      expect(prac.signatureMethod).toBeNull();
      expect(prac.pdfExportFolder).toBeNull();

      expect(db.listAgencies(true)).toHaveLength(0);
      expect(db.listInvoices()).toHaveLength(0);
    } finally {
      db.close();
    }
  });

  it('defaults missing practitioner fullName to empty string when restoring a backup', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const backup = db.exportBackupPayload();
      const backupWithoutName = {
        ...backup,
        practitioner: {
          ...backup.practitioner,
          fullName: undefined as unknown as string,
        },
      };
      db.restoreBackupPayload(backupWithoutName);
      expect(db.getPractitioner().fullName).toBe('');
    } finally {
      db.close();
    }
  });

  it('locks Sent/Paid invoices, preserves historical split snapshots, and supports backup/restore', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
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

      const inv1 = db.saveInvoice({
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
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
          {
            rateTierId: agency.rateTiers[1].id,
            rateTierName: agency.rateTiers[1].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 12000,
            payoutSplitPercent: 50,
          },
        ],
      });

      expect(inv1.invoiceNumber).toBe('2026-12-001');
      expect(inv1.totalHours).toBe(15);
      expect(inv1.grossBilledCents).toBe(220000);
      expect(inv1.netEarningsCents).toBe(110000);
      expect(inv1.status).toBe('Draft');

      // Duplicate check warns, yet supplemental -002 succeeds
      const dupes = db.checkDuplicateBillingPeriod(agency.id, 2026, 12);
      expect(dupes).toHaveLength(1);

      const inv2 = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: '',
        notes: 'Supplemental',
        includePractitionerSignature: false,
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
      expect(inv2.invoiceNumber).toBe('2026-12-002');

      // Mark Sent -> locked against edits & deletion
      db.updateInvoiceStatus(inv1.id, 'Sent');
      expect(() =>
        db.saveInvoice({
          id: inv1.id,
          agencyId: agency.id,
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-31',
          paymentTerms: '',
          notes: 'Attempted edit',
          includePractitionerSignature: true,
          lineItems: inv1.lineItems,
        }),
      ).toThrow(/locked/i);
      expect(() => db.deleteDraftInvoice(inv1.id)).toThrow(/Draft/i);

      // Updating agency split to 60% never retroactively alters locked Sent inv1,
      // while automatically syncing existing Draft inv2 (ADR 0006)
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: 60,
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
        signatories: agency.signatories.map((s) => ({
          id: s.id,
          label: s.label,
          title: s.title,
        })),
      });

      const reloadedInv1 = db.getInvoice(inv1.id)!;
      expect(reloadedInv1.netEarningsCents).toBe(110000);
      expect(reloadedInv1.lineItems[0].payoutSplitPercent).toBe(50);

      const reloadedInv2 = db.getInvoice(inv2.id)!;
      expect(reloadedInv2.netEarningsCents).toBe(19200); // 2h @ $160 * 60% = $192
      expect(reloadedInv2.lineItems[0].payoutSplitPercent).toBe(60);

      // Dashboard summary
      const summary = db.getDashboardSummary(2026, agency.id);
      expect(summary.ytdNetCents).toBe(129200); // $1,100 (Sent) + $192 (synced Draft)
      expect(summary.pendingSentCents).toBe(110000);
      expect(summary.monthlySeries[11].totalHours).toBe(17);

      // Update practitioner OCSWSSW number and verify persistence + backup/restore
      const updatedPrac = db.updatePractitioner({
        ...db.getPractitioner(),
        ocswsswNumber: '845901',
      });
      expect(updatedPrac.ocswsswNumber).toBe('845901');

      // Backup & restore into fresh DB
      const backup = db.exportBackupPayload();
      const db2 = await LicenseToBillDatabase.open(':memory:');
      try {
        const res = db2.restoreBackupPayload(backup);
        expect(res.agencyCount).toBe(1);
        expect(res.invoiceCount).toBe(2);
        expect(db2.getInvoice(inv1.id)?.invoiceNumber).toBe('2026-12-001');
        expect(db2.getPractitioner().ocswsswNumber).toBe('845901');
      } finally {
        db2.close();
      }
    } finally {
      db.close();
    }
  });

  it('migrates an existing v1.1.0 database missing ocswssw_number without losing data', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-migrate-'));
    const dbFile = path.join(tmpDir, 'legacy.sqlite');
    try {
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
      });
      const legacy = new SQL.Database();
      legacy.exec(`
        CREATE TABLE practitioner (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          full_name TEXT NOT NULL,
          credentials TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          signature_data_url TEXT,
          signature_method TEXT,
          pdf_export_folder TEXT,
          updated_at TEXT NOT NULL
        );
        INSERT INTO practitioner (id, full_name, credentials, address, phone, email, updated_at)
        VALUES (1, 'Jordan Taylor', 'MSW, RSW', '123 Test St', '555-0100', 'jordan@practice.example', '2026-01-01T00:00:00.000Z');
      `);
      fs.writeFileSync(dbFile, Buffer.from(legacy.export()));
      legacy.close();

      const migrated = await LicenseToBillDatabase.open(dbFile);
      try {
        const prac = migrated.getPractitioner();
        expect(prac.fullName).toBe('Jordan Taylor');
        expect(prac.credentials).toBe('MSW, RSW');
        expect(prac.ocswsswNumber).toBe('');

        const updated = migrated.updatePractitioner({
          ...prac,
          ocswsswNumber: '812345',
        });
        expect(updated.ocswsswNumber).toBe('812345');
      } finally {
        migrated.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('preserves existing v1.2.0 practitioner, agency, and invoice data untouched on reopen', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-preserve-'));
    const dbFile = path.join(tmpDir, 'existing-v120.sqlite');
    try {
      const initial = await LicenseToBillDatabase.open(dbFile);
      let savedInvoiceId = 0;
      try {
        initial.updatePractitioner({
          ...initial.getPractitioner(),
          fullName: 'Alex Morgan',
          credentials: 'RP',
          ocswsswNumber: '900123',
          address: '42 Elm Street',
          phone: '555-0142',
          email: 'alex@practice.example',
        });
        const agency = initial.saveAgency({
          name: 'Harbour View Therapy',
          address: '200 Lake Ave',
          email: 'ap@harbourview.example',
          notes: '',
          defaultPayoutSplit: 55,
          taxEnabled: false,
          taxLabel: 'HST',
          taxRatePercent: 13,
          taxNumber: '',
          rateTiers: [
            {
              name: 'Standard Session',
              billingType: 'hourly',
              grossRateCents: 18000,
              payoutSplitOverride: null,
              isArchived: false,
            },
          ],
          signatories: [{ label: 'Clinical Director', title: 'MSW' }],
        });
        const inv = initial.saveInvoice({
          agencyId: agency.id,
          billingYear: 2026,
          billingMonth: 10,
          issueDate: '2026-10-31',
          paymentTerms: 'Net 15',
          notes: 'Existing record',
          includePractitionerSignature: false,
          lineItems: [
            {
              rateTierId: agency.rateTiers[0].id,
              rateTierName: agency.rateTiers[0].name,
              serviceNote: '',
              billingType: 'hourly',
              quantity: 8,
              grossRateCents: 18000,
              payoutSplitPercent: 55,
            },
          ],
        });
        savedInvoiceId = inv.id;
      } finally {
        initial.close();
      }

      const reopened = await LicenseToBillDatabase.open(dbFile);
      try {
        const prac = reopened.getPractitioner();
        expect(prac.fullName).toBe('Alex Morgan');
        expect(prac.credentials).toBe('RP');
        expect(prac.ocswsswNumber).toBe('900123');
        expect(prac.email).toBe('alex@practice.example');

        const agencies = reopened.listAgencies(true);
        expect(agencies).toHaveLength(1);
        expect(agencies[0].name).toBe('Harbour View Therapy');
        expect(agencies[0].rateTiers).toHaveLength(1);
        expect(agencies[0].signatories).toHaveLength(1);

        const inv = reopened.getInvoice(savedInvoiceId);
        expect(inv).not.toBeNull();
        expect(inv!.invoiceNumber).toBe('2026-10-001');
        expect(inv!.notes).toBe('Existing record');
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('defaults practitioner theme to tuxedo and persists theme updates across reopen', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-theme-'));
    const dbFile = path.join(tmpDir, 'theme.sqlite');
    try {
      const db = await LicenseToBillDatabase.open(dbFile);
      try {
        const initial = db.getPractitioner();
        expect(initial.theme).toBe('tuxedo');

        const dossier = db.updatePractitioner({
          ...initial,
          theme: 'dossier',
        });
        expect(dossier.theme).toBe('dossier');

        // Updating profile fields without explicitly specifying theme preserves current theme
        const { theme: _omitted, ...profileWithoutTheme } = dossier;
        const preserved = db.updatePractitioner({
          ...profileWithoutTheme,
          credentials: 'MSW',
        });
        expect(preserved.theme).toBe('dossier');
        expect(preserved.credentials).toBe('MSW');

        const silverBirch = db.updatePractitioner({
          ...preserved,
          theme: 'silver-birch',
        });
        expect(silverBirch.theme).toBe('silver-birch');
      } finally {
        db.close();
      }

      const reopened = await LicenseToBillDatabase.open(dbFile);
      try {
        expect(reopened.getPractitioner().theme).toBe('silver-birch');
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('round-trips theme in v2.0.0 backups and defaults missing or invalid theme in v1.2.0 backups to tuxedo', async () => {
    const source = await LicenseToBillDatabase.open(':memory:');
    const target = await LicenseToBillDatabase.open(':memory:');
    try {
      source.updatePractitioner({
        ...source.getPractitioner(),
        theme: 'silver-birch',
      });

      const v2Backup = source.exportBackupPayload();
      expect(v2Backup.schemaVersion).toBe(2);
      expect(v2Backup.practitioner.theme).toBe('silver-birch');

      target.restoreBackupPayload(v2Backup);
      expect(target.getPractitioner().theme).toBe('silver-birch');

      // Simulate an older v1.2.0 backup JSON omitting theme (schemaVersion 1)
      const v12Backup = JSON.parse(JSON.stringify(v2Backup));
      v12Backup.schemaVersion = 1;
      delete v12Backup.practitioner.theme;
      target.restoreBackupPayload(v12Backup);
      expect(target.getPractitioner().theme).toBe('tuxedo');

      // Simulate a backup with an unrecognized theme string
      const invalidThemeBackup = JSON.parse(JSON.stringify(v2Backup));
      invalidThemeBackup.practitioner.theme = 'midnight-neon';
      target.restoreBackupPayload(invalidThemeBackup);
      expect(target.getPractitioner().theme).toBe('tuxedo');
    } finally {
      source.close();
      target.close();
    }
  });

  it('migrates an existing v1.2.0 database missing theme column without losing data', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-migrate-v12-'));
    const dbFile = path.join(tmpDir, 'v12.sqlite');
    try {
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
      });
      const legacy = new SQL.Database();
      legacy.exec(`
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
          updated_at TEXT NOT NULL
        );
        INSERT INTO practitioner (id, full_name, credentials, ocswssw_number, address, phone, email, updated_at)
        VALUES (1, 'Alex Rivera', 'RP', '901234', '100 Main St', '555-0199', 'alex@example.com', '2026-06-01T00:00:00.000Z');
      `);
      fs.writeFileSync(dbFile, Buffer.from(legacy.export()));
      legacy.close();

      const migrated = await LicenseToBillDatabase.open(dbFile);
      try {
        const prac = migrated.getPractitioner();
        expect(prac.fullName).toBe('Alex Rivera');
        expect(prac.ocswsswNumber).toBe('901234');
        expect(prac.theme).toBe('tuxedo');

        const updated = migrated.updatePractitioner({
          ...prac,
          theme: 'dossier',
        });
        expect(updated.theme).toBe('dossier');
      } finally {
        migrated.close();
      }

      const reopened = await LicenseToBillDatabase.open(dbFile);
      try {
        expect(reopened.getPractitioner().theme).toBe('dossier');
        expect(reopened.getPractitioner().ocswsswNumber).toBe('901234');
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('freezes practitioner snapshot on lock (Draft -> Sent/Paid), keeps drafts live, and preserves blank snapshots', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const sigA =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
      const sigB =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

      const agency = db.saveAgency({
        name: 'Cedar Counselling',
        address: '10 Cedar Ave',
        email: 'billing@cedar.example',
        notes: '',
        defaultPayoutSplit: 60,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Hour',
            billingType: 'hourly',
            grossRateCents: 15000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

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
              quantity: 4,
              grossRateCents: 15000,
              payoutSplitPercent: 60,
            },
          ],
        });

      // Blank practitioner locked directly to Paid preserves blank fields explicitly
      const blankDraft = makeDraft(1);
      expect(blankDraft.practitionerSnapshotLocked).toBe(false);
      expect(blankDraft.practitionerNameSnapshot).toBeNull();
      expect(blankDraft.practitionerSignatureSnapshot).toBeNull();

      const lockedBlank = db.updateInvoiceStatus(blankDraft.id, 'Paid');
      expect(lockedBlank.practitionerSnapshotLocked).toBe(true);
      expect(lockedBlank.practitionerNameSnapshot).toBe('');
      expect(lockedBlank.practitionerCredentialsSnapshot).toBe('');
      expect(lockedBlank.practitionerOcswsswSnapshot).toBe('');
      expect(lockedBlank.practitionerAddressSnapshot).toBe('');
      expect(lockedBlank.practitionerPhoneSnapshot).toBe('');
      expect(lockedBlank.practitionerEmailSnapshot).toBe('');
      expect(lockedBlank.practitionerSignatureSnapshot).toBeNull();

      // Populate profile A and lock a second invoice to Sent while keeping a third in Draft
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        credentials: 'MSW, RSW',
        ocswsswNumber: '812345',
        address: '100 Old Office Rd, London, ON',
        phone: '555-0100',
        email: 'jordan@old.example',
        signatureDataUrl: sigA,
        signatureMethod: 'draw',
      });

      const sentDraft = makeDraft(2);
      const openDraft = makeDraft(3);
      const lockedSent = db.updateInvoiceStatus(sentDraft.id, 'Sent');

      expect(lockedSent.practitionerSnapshotLocked).toBe(true);
      expect(lockedSent.practitionerNameSnapshot).toBe('Jordan Taylor');
      expect(lockedSent.practitionerCredentialsSnapshot).toBe('MSW, RSW');
      expect(lockedSent.practitionerOcswsswSnapshot).toBe('812345');
      expect(lockedSent.practitionerAddressSnapshot).toBe('100 Old Office Rd, London, ON');
      expect(lockedSent.practitionerPhoneSnapshot).toBe('555-0100');
      expect(lockedSent.practitionerEmailSnapshot).toBe('jordan@old.example');
      expect(lockedSent.practitionerSignatureSnapshot).toBe(sigA);

      // Update profile to B in Settings
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Dr. Jordan Taylor-Smith',
        credentials: 'PhD, RSW',
        ocswsswNumber: '999999',
        address: '200 New Clinic Blvd, Toronto, ON',
        phone: '555-0999',
        email: 'jordan@new.example',
        signatureDataUrl: sigB,
        signatureMethod: 'upload',
      });

      // Transitioning Sent -> Paid preserves the original frozen snapshot from when it was Sent
      const paidAfterProfileEdit = db.updateInvoiceStatus(lockedSent.id, 'Paid');
      expect(paidAfterProfileEdit.practitionerSnapshotLocked).toBe(true);
      expect(paidAfterProfileEdit.practitionerNameSnapshot).toBe('Jordan Taylor');
      expect(paidAfterProfileEdit.practitionerAddressSnapshot).toBe('100 Old Office Rd, London, ON');
      expect(paidAfterProfileEdit.practitionerSignatureSnapshot).toBe(sigA);

      // Blank-locked Paid invoice remains blank
      const reloadedBlank = db.getInvoice(lockedBlank.id)!;
      expect(reloadedBlank.practitionerSnapshotLocked).toBe(true);
      expect(reloadedBlank.practitionerNameSnapshot).toBe('');
      expect(reloadedBlank.practitionerSignatureSnapshot).toBeNull();

      // Open Draft remains unlocked with null snapshot fields
      const reloadedDraft = db.getInvoice(openDraft.id)!;
      expect(reloadedDraft.practitionerSnapshotLocked).toBe(false);
      expect(reloadedDraft.practitionerNameSnapshot).toBeNull();
      expect(reloadedDraft.practitionerSignatureSnapshot).toBeNull();
    } finally {
      db.close();
    }
  });

  it('clears the frozen practitioner snapshot when reopening a locked invoice to Draft and captures updated details on re-lock', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const sigOld =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
      const sigNew =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Original Name',
        credentials: 'MSW',
        ocswsswNumber: '111111',
        address: '1 First St',
        phone: '555-0001',
        email: 'old@example.com',
        signatureDataUrl: sigOld,
        signatureMethod: 'draw',
      });

      const agency = db.saveAgency({
        name: 'Birch Clinic',
        address: '20 Birch St',
        email: 'ap@birch.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Session',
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
        billingMonth: 6,
        issueDate: '2026-06-30',
        paymentTerms: '',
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

      const sent = db.updateInvoiceStatus(inv.id, 'Sent');
      expect(sent.practitionerSnapshotLocked).toBe(true);
      expect(sent.practitionerNameSnapshot).toBe('Original Name');

      // Update practitioner profile
      db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Updated Name',
        credentials: 'MSW, RSW',
        ocswsswNumber: '222222',
        address: '2 Second Ave',
        phone: '555-0002',
        email: 'new@example.com',
        signatureDataUrl: sigNew,
        signatureMethod: 'type',
      });

      // Reopen as Draft -> clears frozen snapshot completely
      const reopened = db.updateInvoiceStatus(inv.id, 'Draft');
      expect(reopened.status).toBe('Draft');
      expect(reopened.practitionerSnapshotLocked).toBe(false);
      expect(reopened.practitionerNameSnapshot).toBeNull();
      expect(reopened.practitionerCredentialsSnapshot).toBeNull();
      expect(reopened.practitionerOcswsswSnapshot).toBeNull();
      expect(reopened.practitionerAddressSnapshot).toBeNull();
      expect(reopened.practitionerPhoneSnapshot).toBeNull();
      expect(reopened.practitionerEmailSnapshot).toBeNull();
      expect(reopened.practitionerSignatureSnapshot).toBeNull();

      // Re-lock as Sent -> captures updated live profile
      const relocked = db.updateInvoiceStatus(inv.id, 'Sent');
      expect(relocked.practitionerSnapshotLocked).toBe(true);
      expect(relocked.practitionerNameSnapshot).toBe('Updated Name');
      expect(relocked.practitionerCredentialsSnapshot).toBe('MSW, RSW');
      expect(relocked.practitionerOcswsswSnapshot).toBe('222222');
      expect(relocked.practitionerAddressSnapshot).toBe('2 Second Ave');
      expect(relocked.practitionerPhoneSnapshot).toBe('555-0002');
      expect(relocked.practitionerEmailSnapshot).toBe('new@example.com');
      expect(relocked.practitionerSignatureSnapshot).toBe(sigNew);
    } finally {
      db.close();
    }
  });

  it('migrates a pre-v2.1.0 SQLite database by adding snapshot columns and backfilling Sent/Paid invoices once while leaving Drafts live', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-migrate-v21-'));
    const dbFile = path.join(tmpDir, 'pre-v21.sqlite');
    const legacySig =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    try {
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
      });
      const legacy = new SQL.Database();
      legacy.exec(`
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
          theme TEXT NOT NULL DEFAULT 'tuxedo',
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
        CREATE TABLE invoices (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          invoice_number TEXT NOT NULL UNIQUE,
          agency_id INTEGER NOT NULL,
          agency_name_snapshot TEXT NOT NULL,
          agency_address_snapshot TEXT NOT NULL DEFAULT '',
          agency_email_snapshot TEXT NOT NULL DEFAULT '',
          billing_year INTEGER NOT NULL,
          billing_month INTEGER NOT NULL,
          issue_date TEXT NOT NULL,
          payment_terms TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Draft',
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
          updated_at TEXT NOT NULL
        );
        INSERT INTO practitioner (
          id, full_name, credentials, ocswssw_number, address, phone, email, signature_data_url, signature_method, updated_at
        ) VALUES (
          1, 'Legacy Clinician', 'MSW, RSW', '800555', '77 Legacy Way', '555-0177', 'legacy@example.com', '${legacySig}', 'draw', '2026-01-01T00:00:00.000Z'
        );
        INSERT INTO agencies (id, name, created_at, updated_at)
        VALUES (1, 'Legacy Agency', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
        INSERT INTO invoices (id, invoice_number, agency_id, agency_name_snapshot, billing_year, billing_month, issue_date, status, created_at, updated_at)
        VALUES
          (1, 'LTB-2026-01-1', 1, 'Legacy Agency', 2026, 1, '2026-01-31', 'Paid', '2026-01-31T00:00:00.000Z', '2026-01-31T00:00:00.000Z'),
          (2, 'LTB-2026-02-1', 1, 'Legacy Agency', 2026, 2, '2026-02-28', 'Sent', '2026-02-28T00:00:00.000Z', '2026-02-28T00:00:00.000Z'),
          (3, 'LTB-2026-03-1', 1, 'Legacy Agency', 2026, 3, '2026-03-31', 'Draft', '2026-03-31T00:00:00.000Z', '2026-03-31T00:00:00.000Z');
      `);
      fs.writeFileSync(dbFile, Buffer.from(legacy.export()));
      legacy.close();

      const migrated = await LicenseToBillDatabase.open(dbFile);
      try {
        const paid = migrated.getInvoice(1)!;
        const sent = migrated.getInvoice(2)!;
        const draft = migrated.getInvoice(3)!;

        for (const locked of [paid, sent]) {
          expect(locked.practitionerSnapshotLocked).toBe(true);
          expect(locked.practitionerNameSnapshot).toBe('Legacy Clinician');
          expect(locked.practitionerCredentialsSnapshot).toBe('MSW, RSW');
          expect(locked.practitionerOcswsswSnapshot).toBe('800555');
          expect(locked.practitionerAddressSnapshot).toBe('77 Legacy Way');
          expect(locked.practitionerPhoneSnapshot).toBe('555-0177');
          expect(locked.practitionerEmailSnapshot).toBe('legacy@example.com');
          expect(locked.practitionerSignatureSnapshot).toBe(legacySig);
        }

        expect(draft.practitionerSnapshotLocked).toBe(false);
        expect(draft.practitionerNameSnapshot).toBeNull();
        expect(draft.practitionerSignatureSnapshot).toBeNull();

        // Update practitioner after migration
        migrated.updatePractitioner({
          ...migrated.getPractitioner(),
          fullName: 'Moved Clinician',
          address: '999 New Office Ave',
          signatureDataUrl: null,
          signatureMethod: null,
        });
      } finally {
        migrated.close();
      }

      // Reopen migrated DB -> backfilled snapshots persist and are not overwritten
      const reopened = await LicenseToBillDatabase.open(dbFile);
      try {
        const paidAgain = reopened.getInvoice(1)!;
        const sentAgain = reopened.getInvoice(2)!;
        const draftAgain = reopened.getInvoice(3)!;

        expect(paidAgain.practitionerNameSnapshot).toBe('Legacy Clinician');
        expect(paidAgain.practitionerAddressSnapshot).toBe('77 Legacy Way');
        expect(paidAgain.practitionerSignatureSnapshot).toBe(legacySig);
        expect(sentAgain.practitionerNameSnapshot).toBe('Legacy Clinician');
        expect(draftAgain.practitionerSnapshotLocked).toBe(false);
        expect(draftAgain.practitionerNameSnapshot).toBeNull();
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('exports schemaVersion 2 backups with practitioner snapshots and restores both v2 and legacy v1 backups with automatic backfill', async () => {
    const source = await LicenseToBillDatabase.open(':memory:');
    const targetV2 = await LicenseToBillDatabase.open(':memory:');
    const targetV1 = await LicenseToBillDatabase.open(':memory:');
    const sigA =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const sigB =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    try {
      source.updatePractitioner({
        ...source.getPractitioner(),
        fullName: 'Profile A',
        credentials: 'MSW',
        ocswsswNumber: '100001',
        address: '10 Old St',
        phone: '555-1111',
        email: 'a@example.com',
        signatureDataUrl: sigA,
        signatureMethod: 'draw',
      });

      const agency = source.saveAgency({
        name: 'Oakwood Therapy',
        address: '50 Oak St',
        email: 'billing@oakwood.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Session',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const makeInv = (month: number) =>
        source.saveInvoice({
          agencyId: agency.id,
          billingYear: 2026,
          billingMonth: month,
          issueDate: `2026-${String(month).padStart(2, '0')}-28`,
          paymentTerms: '',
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

      const paidInv = source.updateInvoiceStatus(makeInv(1).id, 'Paid');
      const sentInv = source.updateInvoiceStatus(makeInv(2).id, 'Sent');
      const draftInv = makeInv(3);

      // Update live practitioner to Profile B after locking paidInv & sentInv
      source.updatePractitioner({
        ...source.getPractitioner(),
        fullName: 'Profile B',
        credentials: 'PhD, RSW',
        ocswsswNumber: '200002',
        address: '20 New Ave',
        phone: '555-2222',
        email: 'b@example.com',
        signatureDataUrl: sigB,
        signatureMethod: 'upload',
      });

      const v2Payload = source.exportBackupPayload();
      expect(v2Payload.schemaVersion).toBe(2);

      // Restore v2 backup -> locked invoices keep Profile A snapshot, live practitioner is Profile B, draft stays live
      targetV2.restoreBackupPayload(v2Payload);
      expect(targetV2.getPractitioner().fullName).toBe('Profile B');
      expect(targetV2.getPractitioner().signatureDataUrl).toBe(sigB);

      const restoredPaidV2 = targetV2.getInvoice(paidInv.id)!;
      expect(restoredPaidV2.practitionerSnapshotLocked).toBe(true);
      expect(restoredPaidV2.practitionerNameSnapshot).toBe('Profile A');
      expect(restoredPaidV2.practitionerCredentialsSnapshot).toBe('MSW');
      expect(restoredPaidV2.practitionerOcswsswSnapshot).toBe('100001');
      expect(restoredPaidV2.practitionerAddressSnapshot).toBe('10 Old St');
      expect(restoredPaidV2.practitionerPhoneSnapshot).toBe('555-1111');
      expect(restoredPaidV2.practitionerEmailSnapshot).toBe('a@example.com');
      expect(restoredPaidV2.practitionerSignatureSnapshot).toBe(sigA);

      const restoredDraftV2 = targetV2.getInvoice(draftInv.id)!;
      expect(restoredDraftV2.practitionerSnapshotLocked).toBe(false);
      expect(restoredDraftV2.practitionerNameSnapshot).toBeNull();
      expect(restoredDraftV2.practitionerSignatureSnapshot).toBeNull();

      // Simulate a legacy v1 backup where invoices omit all practitioner snapshot fields
      const legacyV1Payload = JSON.parse(JSON.stringify(v2Payload));
      legacyV1Payload.schemaVersion = 1;
      for (const inv of legacyV1Payload.invoices) {
        delete inv.practitionerSnapshotLocked;
        delete inv.practitionerNameSnapshot;
        delete inv.practitionerCredentialsSnapshot;
        delete inv.practitionerOcswsswSnapshot;
        delete inv.practitionerAddressSnapshot;
        delete inv.practitionerPhoneSnapshot;
        delete inv.practitionerEmailSnapshot;
        delete inv.practitionerSignatureSnapshot;
      }

      targetV1.restoreBackupPayload(legacyV1Payload);

      // Sent and Paid invoices in legacy v1 backup are auto-backfilled with restored practitioner (Profile B)
      for (const id of [paidInv.id, sentInv.id]) {
        const backfilled = targetV1.getInvoice(id)!;
        expect(backfilled.practitionerSnapshotLocked).toBe(true);
        expect(backfilled.practitionerNameSnapshot).toBe('Profile B');
        expect(backfilled.practitionerCredentialsSnapshot).toBe('PhD, RSW');
        expect(backfilled.practitionerOcswsswSnapshot).toBe('200002');
        expect(backfilled.practitionerAddressSnapshot).toBe('20 New Ave');
        expect(backfilled.practitionerPhoneSnapshot).toBe('555-2222');
        expect(backfilled.practitionerEmailSnapshot).toBe('b@example.com');
        expect(backfilled.practitionerSignatureSnapshot).toBe(sigB);
      }

      // Draft invoice in legacy v1 backup stays live
      const restoredDraftV1 = targetV1.getInvoice(draftInv.id)!;
      expect(restoredDraftV1.practitionerSnapshotLocked).toBe(false);
      expect(restoredDraftV1.practitionerNameSnapshot).toBeNull();
      expect(restoredDraftV1.practitionerSignatureSnapshot).toBeNull();

      // Unsupported schemaVersion is rejected cleanly
      const invalidVersionPayload = { ...v2Payload, schemaVersion: 3 };
      expect(() => targetV1.restoreBackupPayload(invalidVersionPayload)).toThrow(
        /Invalid backup file format/i,
      );
    } finally {
      source.close();
      targetV2.close();
      targetV1.close();
    }
  });

  it('omits invoicePrefix from Practitioner and migrates pre-v2.2.0 DBs cleanly without losing data', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-prefix-'));
    const legacyFile = path.join(tmpDir, 'legacy-v210.sqlite');
    try {
      // Simulate a v2.1.0 database that has invoice_prefix = 'MGT-2026' stored in SQLite
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
      });
      const legacy = new SQL.Database();
      legacy.exec(`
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
          theme TEXT NOT NULL DEFAULT 'tuxedo',
          invoice_prefix TEXT NOT NULL DEFAULT 'LTB',
          updated_at TEXT NOT NULL
        );
        INSERT INTO practitioner (id, full_name, invoice_prefix, updated_at)
        VALUES (1, 'Taylor Morgan', 'MGT-2026', '2026-09-01T00:00:00.000Z');
      `);
      fs.writeFileSync(legacyFile, Buffer.from(legacy.export()));
      legacy.close();

      const migrated = await LicenseToBillDatabase.open(legacyFile);
      try {
        const prac = migrated.getPractitioner();
        expect(prac.fullName).toBe('Taylor Morgan');
        expect('invoicePrefix' in prac).toBe(false);
        expect(migrated.getNextInvoiceNumber(2026, 12)).toBe('2026-12-001');
      } finally {
        migrated.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('generates prefix-free YYYY-MM-NNN numbers while preserving existing prefixed numbers and continuing sequences seamlessly', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-legacy-seq-'));
    const dbFile = path.join(tmpDir, 'legacy-prefixed.sqlite');
    try {
      const dbInit = await LicenseToBillDatabase.open(dbFile);
      let agencyId = 0;
      let rateTierId = 0;
      try {
        const agency = dbInit.saveAgency({
          name: 'Pinecrest Therapy',
          address: '50 Pine Rd',
          email: 'billing@pinecrest.example',
          notes: '',
          defaultPayoutSplit: 50,
          taxEnabled: false,
          taxLabel: 'HST',
          taxRatePercent: 13,
          taxNumber: '',
          rateTiers: [
            {
              name: 'Standard Session',
              billingType: 'hourly',
              grossRateCents: 16000,
              payoutSplitOverride: null,
              isArchived: false,
            },
          ],
          signatories: [],
        });
        agencyId = agency.id;
        rateTierId = agency.rateTiers[0].id;
        dbInit.saveInvoice({
          agencyId,
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-15',
          paymentTerms: '',
          notes: 'Legacy invoice 1',
          includePractitionerSignature: false,
          lineItems: [
            {
              rateTierId,
              rateTierName: 'Standard Session',
              serviceNote: '',
              billingType: 'hourly',
              quantity: 2,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            },
          ],
        });
        dbInit.saveInvoice({
          agencyId,
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-16',
          paymentTerms: '',
          notes: 'Legacy invoice 2',
          includePractitionerSignature: false,
          lineItems: [
            {
              rateTierId,
              rateTierName: 'Standard Session',
              serviceNote: '',
              billingType: 'hourly',
              quantity: 2,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            },
          ],
        });
      } finally {
        dbInit.close();
      }

      // Rewrite saved invoice_numbers directly in raw SQLite to simulate v2.0/v2.1 legacy prefixed invoices
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
      });
      const rawDb = new SQL.Database(fs.readFileSync(dbFile));
      rawDb.run("UPDATE invoices SET invoice_number = 'LTB-2026-12-1' WHERE id = 1");
      rawDb.run("UPDATE invoices SET invoice_number = 'CUSTOM-2026-12-003' WHERE id = 2");
      fs.writeFileSync(dbFile, Buffer.from(rawDb.export()));
      rawDb.close();

      const db = await LicenseToBillDatabase.open(dbFile);
      try {
        // Existing prefixed historical numbers remain completely untouched
        expect(db.getInvoice(1)?.invoiceNumber).toBe('LTB-2026-12-1');
        expect(db.getInvoice(2)?.invoiceNumber).toBe('CUSTOM-2026-12-003');

        // Next generated number detects highest sequence (3) across legacy prefixed formats and assigns 2026-12-004
        expect(db.getNextInvoiceNumber(2026, 12)).toBe('2026-12-004');
        const nextInv = db.saveInvoice({
          agencyId,
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-31',
          paymentTerms: '',
          notes: '',
          includePractitionerSignature: false,
          lineItems: [
            {
              rateTierId,
              rateTierName: 'Standard Session',
              serviceNote: '',
              billingType: 'hourly',
              quantity: 3,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            },
          ],
        });
        expect(nextInv.invoiceNumber).toBe('2026-12-004');
        expect(db.getNextInvoiceNumber(2026, 12)).toBe('2026-12-005');
        // Legacy invoices still untouched
        expect(db.getInvoice(1)?.invoiceNumber).toBe('LTB-2026-12-1');
        expect(db.getInvoice(2)?.invoiceNumber).toBe('CUSTOM-2026-12-003');
      } finally {
        db.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports manual Draft invoice number overrides, preserves overrides across Billing Period changes, and rejects duplicates cleanly', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Cedar Creek Counselling',
        address: '200 Cedar Ave',
        email: 'billing@cedar.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Session',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
            isArchived: false,
          },
        ],
        signatories: [],
      });

      const baseLine = {
        rateTierId: agency.rateTiers[0].id,
        rateTierName: 'Standard Session',
        serviceNote: '',
        billingType: 'hourly' as const,
        quantity: 4,
        grossRateCents: 16000,
        payoutSplitPercent: 50,
      };

      // Creating a Draft with a manual invoice number trims and stores it verbatim
      const customDraft = db.saveInvoice({
        agencyId: agency.id,
        invoiceNumber: '  AGENCY-2026-A  ',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [baseLine],
      });
      expect(customDraft.invoiceNumber).toBe('AGENCY-2026-A');

      // Updating the Draft and changing Billing Period preserves explicit custom override
      const movedCustom = db.saveInvoice({
        id: customDraft.id,
        agencyId: agency.id,
        invoiceNumber: 'AGENCY-2026-A',
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-30',
        paymentTerms: '',
        notes: 'Moved period with override',
        includePractitionerSignature: false,
        lineItems: [baseLine],
      });
      expect(movedCustom.invoiceNumber).toBe('AGENCY-2026-A');
      expect(movedCustom.billingMonth).toBe(11);

      // Creating a Draft with a duplicate invoice number throws a clear user-facing error
      expect(() =>
        db.saveInvoice({
          agencyId: agency.id,
          invoiceNumber: 'AGENCY-2026-A',
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-31',
          paymentTerms: '',
          notes: '',
          includePractitionerSignature: false,
          lineItems: [baseLine],
        }),
      ).toThrow(/already in use/i);

      // Creating a Draft with blank invoiceNumber auto-generates prefix-free 3-digit zero-padded number
      const autoDraft = db.saveInvoice({
        agencyId: agency.id,
        invoiceNumber: '   ',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [baseLine],
      });
      expect(autoDraft.invoiceNumber).toBe('2026-12-001');

      // Updating autoDraft to collide with customDraft is rejected cleanly without altering autoDraft
      expect(() =>
        db.saveInvoice({
          id: autoDraft.id,
          agencyId: agency.id,
          invoiceNumber: 'AGENCY-2026-A',
          billingYear: 2026,
          billingMonth: 12,
          issueDate: '2026-12-31',
          paymentTerms: '',
          notes: '',
          includePractitionerSignature: false,
          lineItems: [baseLine],
        }),
      ).toThrow(/already in use/i);
      expect(db.getInvoice(autoDraft.id)?.invoiceNumber).toBe('2026-12-001');

      // Updating autoDraft without supplying invoiceNumber when Billing Period changes auto-regenerates
      const movedAuto = db.saveInvoice({
        id: autoDraft.id,
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 10,
        issueDate: '2026-10-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [baseLine],
      });
      expect(movedAuto.invoiceNumber).toBe('2026-10-001');

      // Updating an existing Draft with a new custom override updates its invoice number cleanly
      const renamedDraft = db.saveInvoice({
        id: autoDraft.id,
        agencyId: agency.id,
        invoiceNumber: 'INV-OCT-SPECIAL',
        billingYear: 2026,
        billingMonth: 10,
        issueDate: '2026-10-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [baseLine],
      });
      expect(renamedDraft.invoiceNumber).toBe('INV-OCT-SPECIAL');

      // Clearing invoiceNumber to empty string on an existing Draft reverts to auto-generated number
      const revertedDraft = db.saveInvoice({
        id: autoDraft.id,
        agencyId: agency.id,
        invoiceNumber: '',
        billingYear: 2026,
        billingMonth: 10,
        issueDate: '2026-10-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [baseLine],
      });
      expect(revertedDraft.invoiceNumber).toBe('2026-10-001');
    } finally {
      db.close();
    }
  });

  it('restores legacy v1 and v2 Backup Snapshots containing invoicePrefix and grossBilledCents silently without errors', async () => {
    const source = await LicenseToBillDatabase.open(':memory:');
    const target = await LicenseToBillDatabase.open(':memory:');
    try {
      source.updatePractitioner({
        ...source.getPractitioner(),
        fullName: 'Jordan Taylor',
      });

      const v2Backup = source.exportBackupPayload();
      expect(v2Backup.schemaVersion).toBe(2);
      expect('invoicePrefix' in v2Backup.practitioner).toBe(false);

      // Simulate a v2.1.0 backup JSON carrying legacy invoicePrefix
      const legacyV21Backup = JSON.parse(JSON.stringify(v2Backup));
      legacyV21Backup.practitioner.invoicePrefix = 'JT-26';
      target.restoreBackupPayload(legacyV21Backup);
      expect(target.getPractitioner().fullName).toBe('Jordan Taylor');
      expect('invoicePrefix' in target.getPractitioner()).toBe(false);
      expect(target.getNextInvoiceNumber(2026, 12)).toBe('2026-12-001');

      // Legacy v1 backup omitting invoicePrefix restores cleanly
      const v1Backup = JSON.parse(JSON.stringify(v2Backup));
      v1Backup.schemaVersion = 1;
      target.restoreBackupPayload(v1Backup);
      expect(target.getPractitioner().fullName).toBe('Jordan Taylor');

      // Unsupported schemaVersion is rejected
      const unsupportedBackup = JSON.parse(JSON.stringify(v2Backup));
      unsupportedBackup.schemaVersion = 99;
      expect(() => target.restoreBackupPayload(unsupportedBackup)).toThrow(/Invalid backup/i);
    } finally {
      source.close();
      target.close();
    }
  });

  it('persists per-agency taxSetAsidePercent with normalization and migrates pre-v2.1.0 agencies tables', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-tax-set-aside-'));
    const dbFile = path.join(tmpDir, 'legacy-v20.sqlite');
    try {
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
      });
      const legacy = new SQL.Database();
      legacy.exec(`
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
        INSERT INTO agencies (
          id, name, address, email, notes, default_payout_split,
          tax_enabled, tax_label, tax_rate_percent, tax_number,
          is_archived, created_at, updated_at
        ) VALUES (
          1, 'Legacy Clinic', '', '', '', 50, 0, 'HST', 13, '', 0,
          '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'
        );
      `);
      fs.writeFileSync(dbFile, Buffer.from(legacy.export()));
      legacy.close();

      const db = await LicenseToBillDatabase.open(dbFile);
      try {
        const migratedAgency = db.getAgency(1)!;
        expect(migratedAgency.name).toBe('Legacy Clinic');
        expect(migratedAgency.taxSetAsidePercent).toBeNull();

        // Update with a decimal set-aside rate
        const withRate = db.saveAgency({
          id: migratedAgency.id,
          name: migratedAgency.name,
          address: migratedAgency.address,
          email: migratedAgency.email,
          notes: migratedAgency.notes,
          defaultPayoutSplit: migratedAgency.defaultPayoutSplit,
          taxEnabled: migratedAgency.taxEnabled,
          taxLabel: migratedAgency.taxLabel,
          taxRatePercent: migratedAgency.taxRatePercent,
          taxNumber: migratedAgency.taxNumber,
          taxSetAsidePercent: 27.5,
          rateTiers: [],
          signatories: [],
        });
        expect(withRate.taxSetAsidePercent).toBe(27.5);

        // Omitting taxSetAsidePercent on update preserves existing rate
        const preserved = db.saveAgency({
          id: withRate.id,
          name: 'Legacy Clinic Renamed',
          address: '',
          email: '',
          notes: '',
          defaultPayoutSplit: 50,
          taxEnabled: false,
          taxLabel: 'HST',
          taxRatePercent: 13,
          taxNumber: '',
          rateTiers: [],
          signatories: [],
        });
        expect(preserved.taxSetAsidePercent).toBe(27.5);

        // Passing 0 disables set-aside (normalizes to null)
        const disabled = db.saveAgency({
          id: preserved.id,
          name: preserved.name,
          address: '',
          email: '',
          notes: '',
          defaultPayoutSplit: 50,
          taxEnabled: false,
          taxLabel: 'HST',
          taxRatePercent: 13,
          taxNumber: '',
          taxSetAsidePercent: 0,
          rateTiers: [],
          signatories: [],
        });
        expect(disabled.taxSetAsidePercent).toBeNull();

        // Creating a new agency clamps > 100 to 100 and persists across reopen
        const clamped = db.saveAgency({
          name: 'Northside Therapy',
          address: '',
          email: '',
          notes: '',
          defaultPayoutSplit: 60,
          taxEnabled: false,
          taxLabel: 'HST',
          taxRatePercent: 13,
          taxNumber: '',
          taxSetAsidePercent: 125,
          rateTiers: [],
          signatories: [],
        });
        expect(clamped.taxSetAsidePercent).toBe(100);
      } finally {
        db.close();
      }

      const reopened = await LicenseToBillDatabase.open(dbFile);
      try {
        expect(reopened.getAgency(1)?.taxSetAsidePercent).toBeNull();
        const northside = reopened.listAgencies(true).find((a) => a.name === 'Northside Therapy');
        expect(northside?.taxSetAsidePercent).toBe(100);
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('hides tax set-aside when zero, excludes collected HST/GST, and reconciles reserve + take-home to the exact cent', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const otherMonth = currentMonth === 1 ? 2 : 1;
      const mmCurrent = String(currentMonth).padStart(2, '0');
      const mmOther = String(otherMonth).padStart(2, '0');

      const agency = db.saveAgency({
        name: 'Taxable Practice',
        address: '100 King St',
        email: 'billing@taxable.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '123456789 RT0001',
        taxSetAsidePercent: null,
        rateTiers: [
          {
            name: 'Standard Hourly',
            billingType: 'hourly',
            grossRateCents: 20000, // $200 gross -> $100 net at 50%
            payoutSplitOverride: null,
          },
          {
            name: 'Odd-Cent Flat',
            billingType: 'flat',
            grossRateCents: 66666, // $666.66 gross -> $333.33 net at 50%
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      // Current month: 10 hrs -> $1,000.00 net + $130.00 HST = $1,130.00 total
      const invCurrent = db.saveInvoice({
        agencyId: agency.id,
        billingYear: currentYear,
        billingMonth: currentMonth,
        issueDate: `${currentYear}-${mmCurrent}-28`,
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
            grossRateCents: 20000,
            payoutSplitPercent: 50,
          },
        ],
      });
      expect(invCurrent.netEarningsCents).toBe(100000);
      expect(invCurrent.taxCents).toBe(13000);
      expect(invCurrent.invoiceTotalCents).toBe(113000);

      // Earlier/other month in same year: 1 flat -> $333.33 net + $43.33 HST = $376.66 total
      const invOther = db.saveInvoice({
        agencyId: agency.id,
        billingYear: currentYear,
        billingMonth: otherMonth,
        issueDate: `${currentYear}-${mmOther}-28`,
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[1].id,
            rateTierName: agency.rateTiers[1].name,
            serviceNote: '',
            billingType: 'flat',
            quantity: 1,
            grossRateCents: 66666,
            payoutSplitPercent: 50,
          },
        ],
      });
      expect(invOther.netEarningsCents).toBe(33333);
      expect(invOther.taxCents).toBe(4333);

      // With taxSetAsidePercent disabled (null), panel stays hidden
      const hiddenSummary = db.getDashboardSummary(currentYear, null);
      expect(hiddenSummary.taxSetAside.hasConfiguredRate).toBe(false);
      expect(hiddenSummary.taxSetAside.currentMonthReserveCents).toBe(0);
      expect(hiddenSummary.taxSetAside.currentMonthTakeHomeCents).toBe(100000);
      expect(hiddenSummary.taxSetAside.ytdReserveCents).toBe(0);
      expect(hiddenSummary.taxSetAside.ytdTakeHomeCents).toBe(133333);
      expect(hiddenSummary.taxSetAside.effectiveRatePercent).toBe(0);

      // Configure 27.5% set-aside on the agency
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: agency.defaultPayoutSplit,
        taxEnabled: agency.taxEnabled,
        taxLabel: agency.taxLabel,
        taxRatePercent: agency.taxRatePercent,
        taxNumber: agency.taxNumber,
        taxSetAsidePercent: 27.5,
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

      const activeSummary = db.getDashboardSummary(currentYear, agency.id);
      expect(activeSummary.taxSetAside.hasConfiguredRate).toBe(true);
      // Current month: 27.5% of $1,000.00 net = $275.00 (27500), strictly excluding $130 HST
      expect(activeSummary.taxSetAside.currentMonthReserveCents).toBe(27500);
      expect(activeSummary.taxSetAside.currentMonthTakeHomeCents).toBe(72500);
      expect(
        activeSummary.taxSetAside.currentMonthReserveCents +
          activeSummary.taxSetAside.currentMonthTakeHomeCents,
      ).toBe(activeSummary.currentMonthNetCents);

      // YTD: $275.00 + round(33333 * 27.5 / 100 = 9166.575 -> 9167) = 36667 cents reserve
      expect(activeSummary.taxSetAside.ytdReserveCents).toBe(36667);
      expect(activeSummary.taxSetAside.ytdTakeHomeCents).toBe(96666);
      expect(
        activeSummary.taxSetAside.ytdReserveCents + activeSummary.taxSetAside.ytdTakeHomeCents,
      ).toBe(activeSummary.ytdNetCents);
      expect(activeSummary.taxSetAside.effectiveRatePercent).toBe(27.5);
    } finally {
      db.close();
    }
  });

  it('computes multi-agency weighted tax set-aside across agencies and recalculates live without mutating locked invoices', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const otherMonth = currentMonth === 1 ? 2 : 1;

      const agencyA = db.saveAgency({
        name: 'Agency Alpha',
        address: '',
        email: '',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '111',
        taxSetAsidePercent: 25,
        rateTiers: [
          {
            name: 'Standard',
            billingType: 'hourly',
            grossRateCents: 20000, // $100 net/hr
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const agencyB = db.saveAgency({
        name: 'Agency Beta',
        address: '',
        email: '',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        taxSetAsidePercent: 30,
        rateTiers: [
          {
            name: 'Standard',
            billingType: 'hourly',
            grossRateCents: 20000, // $100 net/hr
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const agencyC = db.saveAgency({
        name: 'Agency Gamma',
        address: '',
        email: '',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        taxSetAsidePercent: null,
        rateTiers: [
          {
            name: 'Standard',
            billingType: 'hourly',
            grossRateCents: 20000, // $100 net/hr
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const makeInv = (
        agency: ReturnType<typeof db.saveAgency>,
        month: number,
        hours: number,
      ) =>
        db.saveInvoice({
          agencyId: agency.id,
          billingYear: currentYear,
          billingMonth: month,
          issueDate: `${currentYear}-${String(month).padStart(2, '0')}-28`,
          paymentTerms: 'Net 15',
          notes: '',
          includePractitionerSignature: false,
          lineItems: [
            {
              rateTierId: agency.rateTiers[0].id,
              rateTierName: agency.rateTiers[0].name,
              serviceNote: '',
              billingType: 'hourly',
              quantity: hours,
              grossRateCents: 20000,
              payoutSplitPercent: 50,
            },
          ],
        });

      // Agency A (25%, +13% HST): $1,000 current month + $800 other month = $1,800 YTD net
      const invACurrent = makeInv(agencyA, currentMonth, 10);
      const invAOther = makeInv(agencyA, otherMonth, 8);
      db.updateInvoiceStatus(invACurrent.id, 'Paid');
      db.updateInvoiceStatus(invAOther.id, 'Sent');

      // Agency B (30%): $500 current month + $1,200 other month = $1,700 YTD net
      makeInv(agencyB, currentMonth, 5);
      makeInv(agencyB, otherMonth, 12);

      // Agency C (0%/disabled): $500 current month + $1,000 other month = $1,500 YTD net
      makeInv(agencyC, currentMonth, 5);
      makeInv(agencyC, otherMonth, 10);

      // All Agencies view:
      // Current Month Net = $2,000 (200000); Reserve = $250 + $150 + $0 = $400 (40000); Take-Home = $1,600 (160000); Rate = 20%
      // YTD Net = $5,000 (500000); Reserve = $450 + $510 + $0 = $960 (96000); Take-Home = $4,040 (404000); Rate = 19.2%
      const allSummary = db.getDashboardSummary(currentYear, null);
      expect(allSummary.currentMonthNetCents).toBe(200000);
      expect(allSummary.ytdNetCents).toBe(500000);
      expect(allSummary.taxSetAside).toEqual({
        hasConfiguredRate: true,
        currentMonthReserveCents: 40000,
        currentMonthTakeHomeCents: 160000,
        currentMonthEffectiveRatePercent: 20,
        ytdReserveCents: 96000,
        ytdTakeHomeCents: 404000,
        effectiveRatePercent: 19.2,
      });

      // Filtering to Agency C (disabled) hides panel
      const gammaSummary = db.getDashboardSummary(currentYear, agencyC.id);
      expect(gammaSummary.taxSetAside.hasConfiguredRate).toBe(false);
      expect(gammaSummary.taxSetAside.ytdReserveCents).toBe(0);
      expect(gammaSummary.taxSetAside.ytdTakeHomeCents).toBe(150000);

      // Filtering to Agency B (30%) shows exact 30% figures
      const betaSummary = db.getDashboardSummary(currentYear, agencyB.id);
      expect(betaSummary.taxSetAside.hasConfiguredRate).toBe(true);
      expect(betaSummary.taxSetAside.currentMonthReserveCents).toBe(15000);
      expect(betaSummary.taxSetAside.currentMonthTakeHomeCents).toBe(35000);
      expect(betaSummary.taxSetAside.ytdReserveCents).toBe(51000);
      expect(betaSummary.taxSetAside.ytdTakeHomeCents).toBe(119000);
      expect(betaSummary.taxSetAside.effectiveRatePercent).toBe(30);

      // Updating Agency A from 25% -> 20% recalculates live without mutating locked invoices
      const beforeInvA = db.getInvoice(invACurrent.id)!;
      db.saveAgency({
        id: agencyA.id,
        name: agencyA.name,
        address: agencyA.address,
        email: agencyA.email,
        notes: agencyA.notes,
        defaultPayoutSplit: agencyA.defaultPayoutSplit,
        taxEnabled: agencyA.taxEnabled,
        taxLabel: agencyA.taxLabel,
        taxRatePercent: agencyA.taxRatePercent,
        taxNumber: agencyA.taxNumber,
        taxSetAsidePercent: 20,
        rateTiers: agencyA.rateTiers.map((t) => ({
          id: t.id,
          name: t.name,
          billingType: t.billingType,
          grossRateCents: t.grossRateCents,
          payoutSplitOverride: t.payoutSplitOverride,
          isArchived: t.isArchived,
        })),
        signatories: [],
      });

      const afterInvA = db.getInvoice(invACurrent.id)!;
      expect(afterInvA.netEarningsCents).toBe(beforeInvA.netEarningsCents);
      expect(afterInvA.taxCents).toBe(beforeInvA.taxCents);
      expect(afterInvA.invoiceTotalCents).toBe(beforeInvA.invoiceTotalCents);
      expect(afterInvA.updatedAt).toBe(beforeInvA.updatedAt);

      // New All Agencies YTD Reserve = ($1,800 * 20% = $360) + $510 + $0 = $870 (87000)
      const recalculated = db.getDashboardSummary(currentYear, null);
      expect(recalculated.taxSetAside.ytdReserveCents).toBe(87000);
      expect(recalculated.taxSetAside.ytdTakeHomeCents).toBe(413000);
      expect(recalculated.taxSetAside.effectiveRatePercent).toBe(17.4);
      // Current Month Reserve = ($1,000 * 20% = $200) + $150 + $0 = $350 (35000)
      expect(recalculated.taxSetAside.currentMonthReserveCents).toBe(35000);
      expect(recalculated.taxSetAside.currentMonthTakeHomeCents).toBe(165000);
      expect(recalculated.taxSetAside.currentMonthEffectiveRatePercent).toBe(17.5);
    } finally {
      db.close();
    }
  });

  it('exports schemaVersion 2 backups with per-agency taxSetAsidePercent and defaults to disabled on legacy v1 restore', async () => {
    const source = await LicenseToBillDatabase.open(':memory:');
    const targetV2 = await LicenseToBillDatabase.open(':memory:');
    const targetV1 = await LicenseToBillDatabase.open(':memory:');
    try {
      const configured = source.saveAgency({
        name: 'Configured Agency',
        address: '',
        email: '',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        taxSetAsidePercent: 28.5,
        rateTiers: [],
        signatories: [],
      });
      const disabled = source.saveAgency({
        name: 'Disabled Agency',
        address: '',
        email: '',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        taxSetAsidePercent: null,
        rateTiers: [],
        signatories: [],
      });

      const backup = source.exportBackupPayload();
      expect(backup.schemaVersion).toBe(2);
      expect(backup.agencies.find((a) => a.id === configured.id)?.taxSetAsidePercent).toBe(28.5);
      expect(backup.agencies.find((a) => a.id === disabled.id)?.taxSetAsidePercent).toBeNull();

      // v2 round-trip preserves exact taxSetAsidePercent values
      targetV2.restoreBackupPayload(backup);
      expect(targetV2.getAgency(configured.id)?.taxSetAsidePercent).toBe(28.5);
      expect(targetV2.getAgency(disabled.id)?.taxSetAsidePercent).toBeNull();

      // Legacy v1 restore omitting taxSetAsidePercent defaults cleanly to null (disabled)
      const legacyV1 = JSON.parse(JSON.stringify(backup));
      legacyV1.schemaVersion = 1;
      for (const ag of legacyV1.agencies) {
        delete ag.taxSetAsidePercent;
      }
      targetV1.restoreBackupPayload(legacyV1);
      expect(targetV1.getAgency(configured.id)?.taxSetAsidePercent).toBeNull();
      expect(targetV1.getAgency(disabled.id)?.taxSetAsidePercent).toBeNull();
      expect(targetV1.getDashboardSummary(2026, null).taxSetAside.hasConfiguredRate).toBe(false);

      // Unsupported schemaVersion is rejected
      const unsupported = JSON.parse(JSON.stringify(backup));
      unsupported.schemaVersion = 99;
      expect(() => targetV1.restoreBackupPayload(unsupported)).toThrow(/Invalid backup file format/i);
    } finally {
      source.close();
      targetV2.close();
      targetV1.close();
    }
  });

  it('persists, updates, and clears global monthly targets across reopen and preserves them on profile updates', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-targets-'));
    const dbFile = path.join(tmpDir, 'targets.sqlite');
    try {
      const db = await LicenseToBillDatabase.open(dbFile);
      try {
        const initial = db.getPractitioner();
        expect(initial.monthlyNetTargetCents).toBeNull();
        expect(initial.monthlyHoursTarget).toBeNull();

        const saved = db.updateMonthlyTargets({
          monthlyNetTargetCents: 650000,
          monthlyHoursTarget: 82.5,
        });
        expect(saved.monthlyNetTargetCents).toBe(650000);
        expect(saved.monthlyHoursTarget).toBe(82.5);

        // Unrelated practitioner profile update without target fields preserves existing targets
        const {
          monthlyNetTargetCents: _net,
          monthlyHoursTarget: _hrs,
          ...profileWithoutTargets
        } = saved;
        const afterProfileUpdate = db.updatePractitioner({
          ...profileWithoutTargets,
          fullName: 'Dr. Jordan Taylor',
        });
        expect(afterProfileUpdate.fullName).toBe('Dr. Jordan Taylor');
        expect(afterProfileUpdate.monthlyNetTargetCents).toBe(650000);
        expect(afterProfileUpdate.monthlyHoursTarget).toBe(82.5);
      } finally {
        db.close();
      }

      const reopened = await LicenseToBillDatabase.open(dbFile);
      try {
        expect(reopened.getPractitioner().monthlyNetTargetCents).toBe(650000);
        expect(reopened.getPractitioner().monthlyHoursTarget).toBe(82.5);

        // Zero or negative values clear to null
        const cleared = reopened.updateMonthlyTargets({
          monthlyNetTargetCents: 0,
          monthlyHoursTarget: -5,
        });
        expect(cleared.monthlyNetTargetCents).toBeNull();
        expect(cleared.monthlyHoursTarget).toBeNull();
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('migrates a v2.0.0 database missing monthly target columns and round-trips v2 backups while restoring legacy v1 backups', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-migrate-v20-'));
    const dbFile = path.join(tmpDir, 'v20.sqlite');
    const targetDb = await LicenseToBillDatabase.open(':memory:');
    try {
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength),
      });
      const legacyV20 = new SQL.Database();
      legacyV20.exec(`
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
          theme TEXT NOT NULL DEFAULT 'tuxedo',
          updated_at TEXT NOT NULL
        );
        INSERT INTO practitioner (id, full_name, credentials, ocswssw_number, address, phone, email, theme, updated_at)
        VALUES (1, 'Morgan Ellis', 'MSW, RSW', '811222', '50 Oak Ave', '555-0111', 'morgan@practice.example', 'dossier', '2026-09-01T00:00:00.000Z');
      `);
      fs.writeFileSync(dbFile, Buffer.from(legacyV20.export()));
      legacyV20.close();

      const migrated = await LicenseToBillDatabase.open(dbFile);
      try {
        const prac = migrated.getPractitioner();
        expect(prac.fullName).toBe('Morgan Ellis');
        expect(prac.theme).toBe('dossier');
        expect(prac.monthlyNetTargetCents).toBeNull();
        expect(prac.monthlyHoursTarget).toBeNull();

        migrated.updateMonthlyTargets({
          monthlyNetTargetCents: 720000,
          monthlyHoursTarget: 90,
        });

        const v2Backup = migrated.exportBackupPayload();
        expect(v2Backup.schemaVersion).toBe(2);
        expect(v2Backup.practitioner.monthlyNetTargetCents).toBe(720000);
        expect(v2Backup.practitioner.monthlyHoursTarget).toBe(90);

        targetDb.restoreBackupPayload(v2Backup);
        expect(targetDb.getPractitioner().monthlyNetTargetCents).toBe(720000);
        expect(targetDb.getPractitioner().monthlyHoursTarget).toBe(90);

        // Legacy schemaVersion: 1 backup missing target columns restores cleanly with null targets
        const legacyV1Backup = JSON.parse(JSON.stringify(v2Backup));
        legacyV1Backup.schemaVersion = 1;
        delete legacyV1Backup.practitioner.monthlyNetTargetCents;
        delete legacyV1Backup.practitioner.monthlyHoursTarget;

        targetDb.restoreBackupPayload(legacyV1Backup);
        expect(targetDb.getPractitioner().fullName).toBe('Morgan Ellis');
        expect(targetDb.getPractitioner().monthlyNetTargetCents).toBeNull();
        expect(targetDb.getPractitioner().monthlyHoursTarget).toBeNull();
      } finally {
        migrated.close();
      }
    } finally {
      targetDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('aggregates Paid/Sent/Draft monthly splits, prior-year YoY series, hasPriorYearData, and monthly targets in DashboardSummary', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      db.updateMonthlyTargets({
        monthlyNetTargetCents: 500000,
        monthlyHoursTarget: 60,
      });

      const agencyA = db.saveAgency({
        name: 'Maple Grove Counselling',
        address: '100 Main St',
        email: 'billing@maplegrove.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Hourly Standard',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
          {
            name: 'Assessment Flat',
            billingType: 'flat',
            grossRateCents: 40000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const agencyB = db.saveAgency({
        name: 'Cedar Creek Wellness',
        address: '200 River Rd',
        email: 'ap@cedarcreek.example',
        notes: '',
        defaultPayoutSplit: 60,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Hourly Specialist',
            billingType: 'hourly',
            grossRateCents: 20000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      // 2026 March (month 3) for Agency A: 1 Paid ($800 net, 10 hrs), 1 Sent ($400 net, 2.5 hrs + $200 flat = $400 net, 2.5 hrs), 1 Draft ($160 net, 2 hrs)
      const invPaid = db.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 3,
        issueDate: '2026-03-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: agencyA.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(invPaid.id, 'Paid');

      const invSent = db.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 3,
        issueDate: '2026-03-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: agencyA.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 2.5,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
          {
            rateTierId: agencyA.rateTiers[1].id,
            rateTierName: agencyA.rateTiers[1].name,
            serviceNote: '',
            billingType: 'flat',
            quantity: 1,
            grossRateCents: 40000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(invSent.id, 'Sent');

      db.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 3,
        issueDate: '2026-03-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: agencyA.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 2,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      // 2025 March (prior year) for Agency A only: Paid $640 net, 8 hrs
      const invPrior = db.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2025,
        billingMonth: 3,
        issueDate: '2025-03-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: agencyA.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 8,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(invPrior.id, 'Paid');

      // 2026 May for Agency B only (no 2025 activity for Agency B)
      const invB = db.saveInvoice({
        agencyId: agencyB.id,
        billingYear: 2026,
        billingMonth: 5,
        issueDate: '2026-05-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agencyB.rateTiers[0].id,
            rateTierName: agencyB.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 20000,
            payoutSplitPercent: 60,
          },
        ],
      });
      db.updateInvoiceStatus(invB.id, 'Sent');

      // All agencies for 2026
      const allSummary = db.getDashboardSummary(2026, null);
      expect(allSummary.monthlyNetTargetCents).toBe(500000);
      expect(allSummary.monthlyHoursTarget).toBe(60);
      expect(allSummary.hasPriorYearData).toBe(true);
      expect(allSummary.priorYearSeries).toHaveLength(12);

      const mar2026 = allSummary.monthlySeries[2];
      expect(mar2026.netEarningsCents).toBe(136000); // 80000 + 40000 + 16000
      expect(mar2026.paidNetCents).toBe(80000);
      expect(mar2026.sentNetCents).toBe(40000);
      expect(mar2026.draftNetCents).toBe(16000);
      expect(mar2026.totalHours).toBe(14.5); // 10 + 2.5 + 2 (flat excluded)
      expect(mar2026.paidHours).toBe(10);
      expect(mar2026.sentHours).toBe(2.5);
      expect(mar2026.draftHours).toBe(2);

      const mar2025 = allSummary.priorYearSeries[2];
      expect(mar2025.netEarningsCents).toBe(64000);
      expect(mar2025.paidNetCents).toBe(64000);
      expect(mar2025.sentNetCents).toBe(0);
      expect(mar2025.draftNetCents).toBe(0);
      expect(mar2025.totalHours).toBe(8);
      expect(mar2025.paidHours).toBe(8);

      // Filtered to Agency B for 2026: has no 2025 invoices -> hasPriorYearData is false
      const agencyBSummary = db.getDashboardSummary(2026, agencyB.id);
      expect(agencyBSummary.hasPriorYearData).toBe(false);
      expect(agencyBSummary.priorYearSeries.every((p) => p.netEarningsCents === 0)).toBe(true);
      expect(agencyBSummary.monthlySeries[4].sentNetCents).toBe(60000);
      expect(agencyBSummary.monthlySeries[4].sentHours).toBe(5);
      expect(agencyBSummary.monthlySeries[2].netEarningsCents).toBe(0);

      // Querying 2025 (no 2024 data) -> hasPriorYearData is false
      const summary2025 = db.getDashboardSummary(2025, agencyA.id);
      expect(summary2025.hasPriorYearData).toBe(false);

      // Dashboard omits gross fields and exposes independent getDashboardChartSeries(year, chartAgencyId)
      expect('currentMonthGrossCents' in allSummary).toBe(false);
      expect('ytdGrossCents' in allSummary).toBe(false);
      expect('grossBilledCents' in allSummary.monthlySeries[2]).toBe(false);

      const chartAll = db.getDashboardChartSeries(2026, null);
      expect(chartAll.year).toBe(2026);
      expect(chartAll.agencyId).toBeNull();
      expect(chartAll.hasPriorYearData).toBe(true);
      expect(chartAll.monthlySeries[2].paidNetCents).toBe(80000);
      expect(chartAll.monthlySeries[2].sentNetCents).toBe(40000);
      expect(chartAll.monthlySeries[2].draftNetCents).toBe(16000);
      expect(chartAll.priorYearSeries[2].netEarningsCents).toBe(64000);

      const chartAgencyB = db.getDashboardChartSeries(2026, agencyB.id);
      expect(chartAgencyB.year).toBe(2026);
      expect(chartAgencyB.agencyId).toBe(agencyB.id);
      expect(chartAgencyB.hasPriorYearData).toBe(false);
      expect(chartAgencyB.monthlySeries[4].sentNetCents).toBe(60000);
      expect(chartAgencyB.monthlySeries[2].netEarningsCents).toBe(0);
    } finally {
      db.close();
    }
  });

  it('computes currentMonthPaidNetCents strictly for Paid invoices in the current calendar month and persists 3+ agencies with decimal splits', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const mm = String(currentMonth).padStart(2, '0');

      const ag1 = db.saveAgency({
        name: 'First Agency',
        address: '10 First St',
        email: 'a@first.example',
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
        signatories: [{ label: 'Director 1', title: 'MSW' }],
      });
      const ag2 = db.saveAgency({
        name: 'Second Agency',
        address: '20 Second St',
        email: 'b@second.example',
        notes: '',
        defaultPayoutSplit: 60,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard',
            billingType: 'hourly',
            grossRateCents: 15000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'Director 2', title: 'RP' }],
      });
      const ag3 = db.saveAgency({
        name: 'Third Agency Decimal',
        address: '30 Third Ave',
        email: 'c@third.example',
        notes: '',
        defaultPayoutSplit: 52.25,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Custom Decimal Tier',
            billingType: 'hourly',
            grossRateCents: 18000,
            payoutSplitOverride: 66.67,
          },
        ],
        signatories: [
          { label: 'Lead A', title: 'Clinical Lead' },
          { label: 'Lead B', title: 'Operations' },
        ],
      });

      const allAgencies = db.listAgencies(true);
      expect(allAgencies).toHaveLength(3);
      const reloadedAg3 = db.getAgency(ag3.id)!;
      expect(reloadedAg3.defaultPayoutSplit).toBe(52.25);
      expect(reloadedAg3.rateTiers[0].payoutSplitOverride).toBe(66.67);
      expect(reloadedAg3.signatories).toHaveLength(2);

      // Current month: 1 Paid ($800 net) on ag1, 1 Sent ($450 net) on ag2, 1 Draft ($160 net) on ag1
      const invPaid = db.saveInvoice({
        agencyId: ag1.id,
        billingYear: currentYear,
        billingMonth: currentMonth,
        issueDate: `${currentYear}-${mm}-15`,
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: ag1.rateTiers[0].id,
            rateTierName: 'Standard',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(invPaid.id, 'Paid');

      const invSent = db.saveInvoice({
        agencyId: ag2.id,
        billingYear: currentYear,
        billingMonth: currentMonth,
        issueDate: `${currentYear}-${mm}-16`,
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: ag2.rateTiers[0].id,
            rateTierName: 'Standard',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 15000,
            payoutSplitPercent: 60,
          },
        ],
      });
      db.updateInvoiceStatus(invSent.id, 'Sent');

      db.saveInvoice({
        agencyId: ag1.id,
        billingYear: currentYear,
        billingMonth: currentMonth,
        issueDate: `${currentYear}-${mm}-17`,
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: ag1.rateTiers[0].id,
            rateTierName: 'Standard',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 2,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const allDash = db.getDashboardSummary(currentYear, null);
      expect(allDash.currentMonthNetCents).toBe(141000); // 80000 + 45000 + 16000
      expect(allDash.currentMonthPaidNetCents).toBe(80000);

      const ag2Dash = db.getDashboardSummary(currentYear, ag2.id);
      expect(ag2Dash.currentMonthNetCents).toBe(45000);
      expect(ag2Dash.currentMonthPaidNetCents).toBe(0);
    } finally {
      db.close();
    }
  });

  it('permanently deletes an unused Agency along with its Rate Tiers and Signatories and persists the deletion', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-delete-agency-'));
    const dbPath = path.join(tmpDir, 'ltb.sqlite');
    const db = await LicenseToBillDatabase.open(dbPath);
    try {
      const kept = db.saveAgency({
        name: 'Kept Counselling',
        address: '10 Keep Rd',
        email: 'kept@example.com',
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
            isArchived: false,
          },
        ],
        signatories: [{ label: 'Kept Signer', title: 'Director' }],
      });

      const unused = db.saveAgency({
        name: 'Accidental Mistyped Agency',
        address: '99 Typo Ave',
        email: 'typo@example.com',
        notes: 'Created by mistake',
        defaultPayoutSplit: 55,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Individual',
            billingType: 'hourly',
            grossRateCents: 18000,
            payoutSplitOverride: 60,
            isArchived: false,
          },
          {
            name: 'Report Fee',
            billingType: 'flat',
            grossRateCents: 25000,
            payoutSplitOverride: null,
            isArchived: false,
          },
        ],
        signatories: [
          { label: 'Signer One', title: 'Supervisor' },
          { label: 'Signer Two', title: 'Manager' },
        ],
      });

      expect(unused.rateTiers).toHaveLength(2);
      expect(unused.signatories).toHaveLength(2);

      db.deleteAgency(unused.id);

      expect(db.getAgency(unused.id)).toBeNull();
      expect(db.listAgencies(true).map((a) => a.id)).toEqual([kept.id]);

      // Verify deleting a missing agency fails clearly
      expect(() => db.deleteAgency(unused.id)).toThrow(/Agency not found/i);

      // Reopen persisted SQLite file and verify foreign-key cascade removed child rows too
      const reloaded = await LicenseToBillDatabase.open(dbPath);
      try {
        expect(reloaded.getAgency(unused.id)).toBeNull();
        expect(reloaded.listAgencies(true).map((a) => a.id)).toEqual([kept.id]);
      } finally {
        reloaded.close();
      }

      const SQL = await initSqlJs();
      const rawDb = new SQL.Database(fs.readFileSync(dbPath));
      try {
        const tierCount = Number(
          rawDb.exec(`SELECT COUNT(*) FROM rate_tiers WHERE agency_id = ${unused.id}`)[0]
            ?.values[0]?.[0] ?? 0,
        );
        const sigCount = Number(
          rawDb.exec(`SELECT COUNT(*) FROM signatories WHERE agency_id = ${unused.id}`)[0]
            ?.values[0]?.[0] ?? 0,
        );
        expect(tierCount).toBe(0);
        expect(sigCount).toBe(0);
      } finally {
        rawDb.close();
      }
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('blocks deleting an Agency with Draft, Sent, or Paid Invoices and allows deletion once Drafts are removed', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const makeAgency = (name: string) =>
        db.saveAgency({
          name,
          address: '',
          email: '',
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
              isArchived: false,
            },
          ],
          signatories: [],
        });

      const makeInvoice = (agencyId: number, tierId: number, month: number) =>
        db.saveInvoice({
          agencyId,
          billingYear: 2026,
          billingMonth: month,
          issueDate: `2026-${String(month).padStart(2, '0')}-15`,
          paymentTerms: '',
          notes: '',
          includePractitionerSignature: false,
          lineItems: [
            {
              rateTierId: tierId,
              rateTierName: 'Standard',
              serviceNote: '',
              billingType: 'hourly',
              quantity: 2,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            },
          ],
        });

      const draftOnlyAgency = makeAgency('Draft Only Clinic');
      const draftInv = makeInvoice(draftOnlyAgency.id, draftOnlyAgency.rateTiers[0].id, 1);

      expect(() => db.deleteAgency(draftOnlyAgency.id)).toThrow(/Archive Agency/i);
      expect(() => db.deleteAgency(draftOnlyAgency.id)).toThrow(/delete its Draft/i);
      expect(db.getAgency(draftOnlyAgency.id)).not.toBeNull();
      expect(db.getInvoice(draftInv.id)).not.toBeNull();

      // After removing all Draft invoices, deletion succeeds
      db.deleteDraftInvoice(draftInv.id);
      db.deleteAgency(draftOnlyAgency.id);
      expect(db.getAgency(draftOnlyAgency.id)).toBeNull();

      // Agency with a Sent invoice is blocked
      const sentAgency = makeAgency('Sent History Clinic');
      const sentInv = makeInvoice(sentAgency.id, sentAgency.rateTiers[0].id, 2);
      db.updateInvoiceStatus(sentInv.id, 'Sent');

      expect(() => db.deleteAgency(sentAgency.id)).toThrow(/Archive Agency/i);
      expect(db.getAgency(sentAgency.id)).not.toBeNull();
      expect(db.getInvoice(sentInv.id)).not.toBeNull();

      // Agency with a Paid invoice is blocked
      const paidAgency = makeAgency('Paid History Clinic');
      const paidInv = makeInvoice(paidAgency.id, paidAgency.rateTiers[0].id, 3);
      db.updateInvoiceStatus(paidInv.id, 'Paid');

      expect(() => db.deleteAgency(paidAgency.id)).toThrow(/Archive Agency/i);
      expect(db.getAgency(paidAgency.id)).not.toBeNull();
      expect(db.getInvoice(paidInv.id)).not.toBeNull();
    } finally {
      db.close();
    }
  });

  it('separates active vs. archived Agencies in listAgencies and permits deleting an unused archived Agency', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const makeAgency = (name: string) =>
        db.saveAgency({
          name,
          address: '',
          email: '',
          notes: '',
          defaultPayoutSplit: 50,
          taxEnabled: false,
          taxLabel: 'HST',
          taxRatePercent: 13,
          taxNumber: '',
          rateTiers: [],
          signatories: [],
        });

      const activeA = makeAgency('Active Alpha');
      const activeB = makeAgency('Active Beta');
      const retired = makeAgency('Retired Unused Clinic');

      db.setAgencyArchived(retired.id, true);

      expect(db.listAgencies(false).map((a) => a.id)).toEqual([activeA.id, activeB.id]);
      expect(db.listAgencies(true).map((a) => a.id)).toEqual([activeA.id, activeB.id, retired.id]);
      expect(db.listAgencies(true).find((a) => a.id === retired.id)?.isArchived).toBe(true);

      // Deleting an unused archived Agency removes it from both views
      db.deleteAgency(retired.id);
      expect(db.listAgencies(false).map((a) => a.id)).toEqual([activeA.id, activeB.id]);
      expect(db.listAgencies(true).map((a) => a.id)).toEqual([activeA.id, activeB.id]);
    } finally {
      db.close();
    }
  });
});

describe('Live Agency synchronization into existing Draft Invoices (ADR 0006)', () => {
  it('propagates agency name, address, billing email, signatories, and tax updates to all existing Draft invoices and recalculates tax and total', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Maple Grove Counselling',
        address: '100 Main St',
        email: 'old-billing@maplegrove.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Rate',
            billingType: 'hourly',
            grossRateCents: 20000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'Clinical Director', title: 'MSW' }],
      });

      const draft1 = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-30',
        paymentTerms: 'Net 15',
        notes: 'November draft',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: 'Counselling',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 20000,
            payoutSplitPercent: 50,
          },
        ],
      });

      const draft2 = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 30',
        notes: 'December draft',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 20000,
            payoutSplitPercent: 50,
          },
        ],
      });

      expect(draft1.netEarningsCents).toBe(100000);
      expect(draft1.taxCents).toBe(0);
      expect(draft1.invoiceTotalCents).toBe(100000);
      expect(draft2.netEarningsCents).toBe(50000);
      expect(draft2.taxCents).toBe(0);
      expect(draft2.invoiceTotalCents).toBe(50000);

      // Update agency metadata, signatories, and enable 13% HST
      const { syncedDraftCount } = db.saveAgencyWithDraftSync({
        id: agency.id,
        name: 'Maple Grove Wellness Group',
        address: '250 King St W, Suite 400',
        email: 'ap@maplegrovewellness.example',
        notes: '',
        defaultPayoutSplit: 50,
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
        signatories: [
          { label: 'Practice Lead', title: 'RSW' },
          { label: 'Finance Manager', title: 'CPA' },
        ],
      });

      expect(syncedDraftCount).toBe(2);

      const synced1 = db.getInvoice(draft1.id)!;
      expect(synced1.agencyNameSnapshot).toBe('Maple Grove Wellness Group');
      expect(synced1.agencyAddressSnapshot).toBe('250 King St W, Suite 400');
      expect(synced1.agencyEmailSnapshot).toBe('ap@maplegrovewellness.example');
      expect(synced1.signatoriesSnapshot).toEqual([
        { label: 'Practice Lead', title: 'RSW' },
        { label: 'Finance Manager', title: 'CPA' },
      ]);
      expect(synced1.taxEnabled).toBe(true);
      expect(synced1.taxLabel).toBe('HST');
      expect(synced1.taxRatePercent).toBe(13);
      expect(synced1.taxNumber).toBe('123456789 RT0001');
      expect(synced1.netEarningsCents).toBe(100000);
      expect(synced1.taxCents).toBe(13000);
      expect(synced1.invoiceTotalCents).toBe(113000);
      expect(synced1.notes).toBe('November draft');
      expect(synced1.paymentTerms).toBe('Net 15');

      const synced2 = db.getInvoice(draft2.id)!;
      expect(synced2.agencyNameSnapshot).toBe('Maple Grove Wellness Group');
      expect(synced2.taxEnabled).toBe(true);
      expect(synced2.taxCents).toBe(6500);
      expect(synced2.invoiceTotalCents).toBe(56500);

      // Disable tax and clear signatories -> Drafts recalculate back to tax-exempt
      db.saveAgency({
        id: agency.id,
        name: 'Maple Grove Wellness Group',
        address: '250 King St W, Suite 400',
        email: 'ap@maplegrovewellness.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'GST',
        taxRatePercent: 5,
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

      const afterExempt = db.getInvoice(draft1.id)!;
      expect(afterExempt.taxEnabled).toBe(false);
      expect(afterExempt.taxCents).toBe(0);
      expect(afterExempt.invoiceTotalCents).toBe(100000);
      expect(afterExempt.signatoriesSnapshot).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('updates linked Draft line items when Default Payout Split or Rate Tier details change and recalculates Your Rate, Net Earnings, hours, tax, and Invoice Total', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Cedar Creek Therapy',
        address: '42 River Rd',
        email: 'billing@cedarcreek.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '111222333 RT0001',
        rateTiers: [
          {
            name: 'Standard Hourly',
            billingType: 'hourly',
            grossRateCents: 16000, // $160
            payoutSplitOverride: null, // inherits 50% -> $80/hr
          },
          {
            name: 'Intake Assessment',
            billingType: 'hourly',
            grossRateCents: 20000, // $200
            payoutSplitOverride: 70, // override 70% -> $140/hr
          },
          {
            name: 'Report Writing',
            billingType: 'flat',
            grossRateCents: 10000, // $100
            payoutSplitOverride: null, // inherits 50% -> $50
          },
        ],
        signatories: [],
      });

      const [stdTier, intakeTier, reportTier] = agency.rateTiers;

      const draft = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: stdTier.id,
            rateTierName: stdTier.name,
            serviceNote: 'Individual sessions',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
          {
            rateTierId: intakeTier.id,
            rateTierName: intakeTier.name,
            serviceNote: 'Initial intakes',
            billingType: 'hourly',
            quantity: 2,
            grossRateCents: 20000,
            payoutSplitPercent: 70,
          },
          {
            rateTierId: reportTier.id,
            rateTierName: reportTier.name,
            serviceNote: 'Progress summary',
            billingType: 'flat',
            quantity: 3,
            grossRateCents: 10000,
            payoutSplitPercent: 50,
          },
        ],
      });

      expect(draft.totalHours).toBe(12); // 10 + 2 (flat excluded)
      expect(draft.netEarningsCents).toBe(123000); // $800 + $280 + $150

      // Now update:
      // - defaultPayoutSplit: 50 -> 60
      // - stdTier: rename -> "Clinical Session", rate $160 -> $180, keep override null (inherits 60% -> $108/hr, 10h = $1,080)
      // - intakeTier: convert hourly -> flat, rate $200 -> $250, clear override 70 -> null (inherits 60% -> $150, qty 2 = $300)
      // - reportTier: convert flat -> hourly, rate $100 -> $120, set override null -> 75% ($90/hr, 3h = $270)
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: 60,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '111222333 RT0001',
        rateTiers: [
          {
            id: stdTier.id,
            name: 'Clinical Session',
            billingType: 'hourly',
            grossRateCents: 18000,
            payoutSplitOverride: null,
          },
          {
            id: intakeTier.id,
            name: 'Flat Intake Package',
            billingType: 'flat',
            grossRateCents: 25000,
            payoutSplitOverride: null,
          },
          {
            id: reportTier.id,
            name: 'Hourly Report Writing',
            billingType: 'hourly',
            grossRateCents: 12000,
            payoutSplitOverride: 75,
          },
        ],
        signatories: [],
      });

      const updated = db.getInvoice(draft.id)!;
      expect(updated.lineItems).toHaveLength(3);

      // Line 0: Clinical Session, hourly, qty 10 preserved, note preserved, $180 @ 60% = $108/hr -> $1,080
      expect(updated.lineItems[0]).toMatchObject({
        rateTierId: stdTier.id,
        rateTierName: 'Clinical Session',
        serviceNote: 'Individual sessions',
        billingType: 'hourly',
        quantity: 10,
        grossRateCents: 18000,
        payoutSplitPercent: 60,
        netRateCents: 10800,
        grossBilledCents: 180000,
        netEarningsCents: 108000,
      });

      // Line 1: Flat Intake Package, flat, qty 2 preserved, note preserved, $250 @ 60% = $150 -> $300
      expect(updated.lineItems[1]).toMatchObject({
        rateTierId: intakeTier.id,
        rateTierName: 'Flat Intake Package',
        serviceNote: 'Initial intakes',
        billingType: 'flat',
        quantity: 2,
        grossRateCents: 25000,
        payoutSplitPercent: 60,
        netRateCents: 15000,
        grossBilledCents: 50000,
        netEarningsCents: 30000,
      });

      // Line 2: Hourly Report Writing, hourly, qty 3 preserved, note preserved, $120 @ 75% = $90/hr -> $270
      expect(updated.lineItems[2]).toMatchObject({
        rateTierId: reportTier.id,
        rateTierName: 'Hourly Report Writing',
        serviceNote: 'Progress summary',
        billingType: 'hourly',
        quantity: 3,
        grossRateCents: 12000,
        payoutSplitPercent: 75,
        netRateCents: 9000,
        grossBilledCents: 36000,
        netEarningsCents: 27000,
      });

      // Invoice totals recalculated:
      // totalHours = 10 + 3 = 13 (intakeTier became flat, reportTier became hourly)
      // grossBilledCents = 180000 + 50000 + 36000 = 266000
      // netEarningsCents = 108000 + 30000 + 27000 = 165000 ($1,650.00)
      // taxCents = round(165000 * 13 / 100) = 21450 ($214.50)
      // invoiceTotalCents = 165000 + 21450 = 186450 ($1,864.50)
      expect(updated.totalHours).toBe(13);
      expect(updated.grossBilledCents).toBe(266000);
      expect(updated.netEarningsCents).toBe(165000);
      expect(updated.taxCents).toBe(21450);
      expect(updated.invoiceTotalCents).toBe(186450);
    } finally {
      db.close();
    }
  });

  it('preserves custom/unlinked Draft line items (rateTierId === null) while still recalculating invoice-level tax', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Harbour Counselling',
        address: '10 Pier Rd',
        email: 'billing@harbour.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Rate',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const draft = db.saveInvoice({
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
            rateTierName: 'Standard Rate',
            serviceNote: 'Preset work',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
          {
            rateTierId: null,
            rateTierName: 'One-off Supervision Workshop',
            serviceNote: 'Custom engagement',
            billingType: 'flat',
            quantity: 2,
            grossRateCents: 12500, // $125 @ 80% = $100 each -> $200 net
            payoutSplitPercent: 80,
          },
        ],
      });

      // Change default split to 60%, change preset tier rate to $200, and enable 13% HST
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: 60,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '999888777 RT0001',
        rateTiers: [
          {
            id: agency.rateTiers[0].id,
            name: 'Updated Standard Rate',
            billingType: 'hourly',
            grossRateCents: 20000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const updated = db.getInvoice(draft.id)!;
      expect(updated.lineItems).toHaveLength(2);

      // Linked row updated: 5h @ $200 * 60% = $600 (60000)
      expect(updated.lineItems[0]).toMatchObject({
        rateTierId: agency.rateTiers[0].id,
        rateTierName: 'Updated Standard Rate',
        grossRateCents: 20000,
        payoutSplitPercent: 60,
        netRateCents: 12000,
        netEarningsCents: 60000,
      });

      // Custom/unlinked row preserved 100% untouched: 2 flat @ $125 * 80% = $200 (20000)
      expect(updated.lineItems[1]).toMatchObject({
        rateTierId: null,
        rateTierName: 'One-off Supervision Workshop',
        serviceNote: 'Custom engagement',
        billingType: 'flat',
        quantity: 2,
        grossRateCents: 12500,
        payoutSplitPercent: 80,
        netRateCents: 10000,
        grossBilledCents: 25000,
        netEarningsCents: 20000,
      });

      // Invoice totals combine synced linked row ($600) + preserved custom row ($200) = $800 + 13% HST ($104) = $904
      expect(updated.totalHours).toBe(5);
      expect(updated.netEarningsCents).toBe(80000);
      expect(updated.taxCents).toBe(10400);
      expect(updated.invoiceTotalCents).toBe(90400);
    } finally {
      db.close();
    }
  });

  it('preserves existing Draft line items and their entered hours when archiving or removing a Rate Tier', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Oakwood Wellness',
        address: '50 Oak St',
        email: 'ap@oakwood.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Rate',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
          {
            name: 'Legacy Sliding Scale',
            billingType: 'hourly',
            grossRateCents: 10000,
            payoutSplitOverride: 60,
          },
        ],
        signatories: [],
      });

      const [stdTier, legacyTier] = agency.rateTiers;

      const draft = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: stdTier.id,
            rateTierName: stdTier.name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 8,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
          {
            rateTierId: legacyTier.id,
            rateTierName: legacyTier.name,
            serviceNote: 'Retained hours',
            billingType: 'hourly',
            quantity: 4.5,
            grossRateCents: 10000,
            payoutSplitPercent: 60,
          },
        ],
      });

      // 1) Explicitly archive legacyTier (and edit its name)
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            id: stdTier.id,
            name: stdTier.name,
            billingType: stdTier.billingType,
            grossRateCents: stdTier.grossRateCents,
            payoutSplitOverride: stdTier.payoutSplitOverride,
            isArchived: false,
          },
          {
            id: legacyTier.id,
            name: 'Legacy Sliding Scale (Retired)',
            billingType: 'hourly',
            grossRateCents: 10000,
            payoutSplitOverride: 60,
            isArchived: true,
          },
        ],
        signatories: [],
      });

      const afterExplicitArchive = db.getInvoice(draft.id)!;
      expect(afterExplicitArchive.lineItems).toHaveLength(2);
      expect(afterExplicitArchive.lineItems[1]).toMatchObject({
        rateTierId: legacyTier.id,
        rateTierName: 'Legacy Sliding Scale (Retired)',
        serviceNote: 'Retained hours',
        quantity: 4.5,
        grossRateCents: 10000,
        payoutSplitPercent: 60,
        netEarningsCents: 27000, // 4.5 * $60
      });
      expect(afterExplicitArchive.totalHours).toBe(12.5);

      // 2) Omit legacyTier from input.rateTiers completely -> auto-archived in DB, Draft row & hours still preserved
      db.saveAgency({
        id: agency.id,
        name: agency.name,
        address: agency.address,
        email: agency.email,
        notes: agency.notes,
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            id: stdTier.id,
            name: stdTier.name,
            billingType: stdTier.billingType,
            grossRateCents: stdTier.grossRateCents,
            payoutSplitOverride: stdTier.payoutSplitOverride,
            isArchived: false,
          },
        ],
        signatories: [],
      });

      const afterOmit = db.getInvoice(draft.id)!;
      expect(afterOmit.lineItems).toHaveLength(2);
      expect(afterOmit.lineItems[1].rateTierId).toBe(legacyTier.id);
      expect(afterOmit.lineItems[1].quantity).toBe(4.5);
      expect(afterOmit.totalHours).toBe(12.5);
      expect(afterOmit.netEarningsCents).toBe(91000); // $640 + $270
    } finally {
      db.close();
    }
  });

  it('keeps Sent and Paid invoices and other agencies Drafts 100% immutable and reports exact syncedDraftCount', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agencyA = db.saveAgency({
        name: 'Agency Alpha',
        address: '1 Alpha Way',
        email: 'alpha@example.com',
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
        signatories: [{ label: 'Original Signer', title: 'Director' }],
      });

      const agencyB = db.saveAgency({
        name: 'Agency Beta',
        address: '2 Beta Way',
        email: 'beta@example.com',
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

      const sentA = db.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 10,
        issueDate: '2026-10-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: 'Standard',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      const lockedSent = db.updateInvoiceStatus(sentA.id, 'Sent');

      const paidA = db.saveInvoice({
        agencyId: agencyA.id,
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-30',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agencyA.rateTiers[0].id,
            rateTierName: 'Standard',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      const lockedPaid = db.updateInvoiceStatus(paidA.id, 'Paid');

      const draftB = db.saveInvoice({
        agencyId: agencyB.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        paymentTerms: '',
        notes: '',
        includePractitionerSignature: false,
        lineItems: [
          {
            rateTierId: agencyB.rateTiers[0].id,
            rateTierName: 'Standard',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 4,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });

      // Agency Alpha currently has 0 Drafts -> syncedDraftCount must be 0
      const resultNoDrafts = db.saveAgencyWithDraftSync({
        id: agencyA.id,
        name: 'Agency Alpha Renamed',
        address: '999 New St',
        email: 'new-alpha@example.com',
        notes: '',
        defaultPayoutSplit: 70,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '555666777 RT0001',
        rateTiers: [
          {
            id: agencyA.rateTiers[0].id,
            name: 'Premium Rate',
            billingType: 'hourly',
            grossRateCents: 22000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'New Signer', title: 'VP' }],
      });

      expect(resultNoDrafts.syncedDraftCount).toBe(0);

      // Sent and Paid invoices for Agency A are 100% immutable
      expect(db.getInvoice(lockedSent.id)).toEqual(lockedSent);
      expect(db.getInvoice(lockedPaid.id)).toEqual(lockedPaid);

      // Agency B's Draft invoice is 100% untouched
      expect(db.getInvoice(draftB.id)).toEqual(draftB);
    } finally {
      db.close();
    }
  });

  it('preserves historical Agency details and line-item rates when reopening a locked invoice as Draft, and syncs only on a subsequent Agency save', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Pinecrest Counselling',
        address: '10 Pine St',
        email: 'old@pinecrest.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Rate',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'Old Director', title: 'MSW' }],
      });

      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 10,
        issueDate: '2026-10-31',
        paymentTerms: 'Net 15',
        notes: 'Original note',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: 'Standard Rate',
            serviceNote: 'Counselling',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(inv.id, 'Paid');

      // Update Agency settings while invoice is Paid -> invoice stays immutable
      const updatedAgency = db.saveAgency({
        id: agency.id,
        name: 'Pinecrest Health Group',
        address: '500 Bay St',
        email: 'billing@pinecresthealth.example',
        notes: '',
        defaultPayoutSplit: 60,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '123123123 RT0001',
        rateTiers: [
          {
            id: agency.rateTiers[0].id,
            name: 'Updated Clinical Rate',
            billingType: 'hourly',
            grossRateCents: 20000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'New Clinical Lead', title: 'RSW' }],
      });

      // Reopen Paid invoice as Draft -> historical Agency details, tax, signatories, and rates MUST be preserved
      const reopened = db.updateInvoiceStatus(inv.id, 'Draft');
      expect(reopened.status).toBe('Draft');
      expect(reopened.agencyNameSnapshot).toBe('Pinecrest Counselling');
      expect(reopened.agencyAddressSnapshot).toBe('10 Pine St');
      expect(reopened.agencyEmailSnapshot).toBe('old@pinecrest.example');
      expect(reopened.signatoriesSnapshot).toEqual([{ label: 'Old Director', title: 'MSW' }]);
      expect(reopened.taxEnabled).toBe(false);
      expect(reopened.taxCents).toBe(0);
      expect(reopened.netEarningsCents).toBe(80000);
      expect(reopened.invoiceTotalCents).toBe(80000);
      expect(reopened.lineItems[0]).toMatchObject({
        rateTierName: 'Standard Rate',
        grossRateCents: 16000,
        payoutSplitPercent: 50,
        netRateCents: 8000,
        netEarningsCents: 80000,
      });

      // Subsequent Agency save now propagates current Agency settings into this reopened Draft
      const { syncedDraftCount } = db.saveAgencyWithDraftSync({
        id: updatedAgency.id,
        name: updatedAgency.name,
        address: updatedAgency.address,
        email: updatedAgency.email,
        notes: updatedAgency.notes,
        defaultPayoutSplit: updatedAgency.defaultPayoutSplit,
        taxEnabled: updatedAgency.taxEnabled,
        taxLabel: updatedAgency.taxLabel,
        taxRatePercent: updatedAgency.taxRatePercent,
        taxNumber: updatedAgency.taxNumber,
        rateTiers: updatedAgency.rateTiers.map((t) => ({
          id: t.id,
          name: t.name,
          billingType: t.billingType,
          grossRateCents: t.grossRateCents,
          payoutSplitOverride: t.payoutSplitOverride,
          isArchived: t.isArchived,
        })),
        signatories: updatedAgency.signatories.map((s) => ({
          id: s.id,
          label: s.label,
          title: s.title,
        })),
      });

      expect(syncedDraftCount).toBe(1);
      const afterAgencySave = db.getInvoice(inv.id)!;
      expect(afterAgencySave.agencyNameSnapshot).toBe('Pinecrest Health Group');
      expect(afterAgencySave.agencyAddressSnapshot).toBe('500 Bay St');
      expect(afterAgencySave.agencyEmailSnapshot).toBe('billing@pinecresthealth.example');
      expect(afterAgencySave.signatoriesSnapshot).toEqual([
        { label: 'New Clinical Lead', title: 'RSW' },
      ]);
      expect(afterAgencySave.taxEnabled).toBe(true);
      expect(afterAgencySave.lineItems[0]).toMatchObject({
        rateTierName: 'Updated Clinical Rate',
        grossRateCents: 20000,
        payoutSplitPercent: 60,
        netRateCents: 12000,
        netEarningsCents: 120000,
      });
      expect(afterAgencySave.netEarningsCents).toBe(120000);
      expect(afterAgencySave.taxCents).toBe(15600);
      expect(afterAgencySave.invoiceTotalCents).toBe(135600);

      // Subsequent Draft edit & save continues applying the synced tax configuration (13% HST)
      const afterDraftEdit = db.saveInvoice({
        id: afterAgencySave.id,
        agencyId: updatedAgency.id,
        billingYear: afterAgencySave.billingYear,
        billingMonth: afterAgencySave.billingMonth,
        issueDate: afterAgencySave.issueDate,
        paymentTerms: afterAgencySave.paymentTerms,
        notes: 'Adjusted hours after sync',
        includePractitionerSignature: afterAgencySave.includePractitionerSignature,
        lineItems: [
          {
            rateTierId: afterAgencySave.lineItems[0].rateTierId,
            rateTierName: afterAgencySave.lineItems[0].rateTierName,
            serviceNote: afterAgencySave.lineItems[0].serviceNote,
            billingType: afterAgencySave.lineItems[0].billingType,
            quantity: 11,
            grossRateCents: afterAgencySave.lineItems[0].grossRateCents,
            payoutSplitPercent: afterAgencySave.lineItems[0].payoutSplitPercent,
          },
        ],
      });
      expect(afterDraftEdit.taxEnabled).toBe(true);
      expect(afterDraftEdit.netEarningsCents).toBe(132000); // 11h @ $120
      expect(afterDraftEdit.taxCents).toBe(17160); // 13% of $1,320
      expect(afterDraftEdit.invoiceTotalCents).toBe(149160);
    } finally {
      db.close();
    }
  });

  it('keeps historical tax untouched when reopening a Sent invoice as Draft, then adopts live Agency tax when that Draft is edited and saved', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const agency = db.saveAgency({
        name: 'Cedar Creek Counselling',
        address: '20 Cedar Rd',
        email: 'billing@cedarcreek.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Session',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'Original Signer', title: 'MSW' }],
      });

      const inv = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 9,
        issueDate: '2026-09-30',
        paymentTerms: 'Net 15',
        notes: 'Original note',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: 'Standard Session',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      db.updateInvoiceStatus(inv.id, 'Sent');

      // Agency later enables 13% HST while the invoice is Sent
      db.saveAgency({
        id: agency.id,
        name: 'Cedar Creek Health',
        address: '99 Cedar Ave',
        email: 'ap@cedarcreekhealth.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: true,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '555666777 RT0001',
        rateTiers: [
          {
            id: agency.rateTiers[0].id,
            name: 'Standard Session',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [{ label: 'New Clinical Director', title: 'RSW' }],
      });

      // (a) Reopening as Draft leaves historical tax, agency snapshot, and totals untouched
      const reopened = db.updateInvoiceStatus(inv.id, 'Draft');
      expect(reopened.status).toBe('Draft');
      expect(reopened.agencyNameSnapshot).toBe('Cedar Creek Counselling');
      expect(reopened.taxEnabled).toBe(false);
      expect(reopened.taxCents).toBe(0);
      expect(reopened.netEarningsCents).toBe(80000);
      expect(reopened.invoiceTotalCents).toBe(80000);

      // (b) Editing and saving the Draft adopts live Agency tax and recalculates taxCents & invoiceTotalCents
      const savedAfterEdit = db.saveInvoice({
        id: reopened.id,
        agencyId: agency.id,
        billingYear: reopened.billingYear,
        billingMonth: reopened.billingMonth,
        issueDate: reopened.issueDate,
        paymentTerms: reopened.paymentTerms,
        notes: 'Updated note after reopen',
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

      expect(savedAfterEdit.agencyNameSnapshot).toBe('Cedar Creek Health');
      expect(savedAfterEdit.taxEnabled).toBe(true);
      expect(savedAfterEdit.taxLabel).toBe('HST');
      expect(savedAfterEdit.taxRatePercent).toBe(13);
      expect(savedAfterEdit.taxNumber).toBe('555666777 RT0001');
      expect(savedAfterEdit.netEarningsCents).toBe(80000);
      expect(savedAfterEdit.taxCents).toBe(10400); // 13% of $800.00
      expect(savedAfterEdit.invoiceTotalCents).toBe(90400);
    } finally {
      db.close();
    }
  });
});
