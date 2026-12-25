import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import {
  AutoBackupService,
  isAutoBackupFilename,
  MAX_AUTO_BACKUP_SNAPSHOTS,
  resolveManualBackupDialogFolder,
  writeAutoBackupSnapshot,
} from '../src/main/backup/autoBackupManager';
import { LicenseToBillDatabase } from '../src/main/db/database';
import {
  BACKUP_REMINDER_OVERDUE_DAYS,
  formatLastBackupLabel,
  getBackupReminderStatus,
  isBackupOverdue,
} from '../src/shared/backupReminder';
import type { BackupPayload } from '../src/shared/types';

describe('Backup Reminder Logic', () => {
  it('suppresses overdue reminders when zero invoices exist and triggers at 14+ days or never when invoices exist', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');

    expect(BACKUP_REMINDER_OVERDUE_DAYS).toBe(14);

    // Zero invoices -> never overdue regardless of backup history
    expect(isBackupOverdue(null, 0, now)).toBe(false);
    expect(isBackupOverdue(undefined, 0, now)).toBe(false);
    expect(isBackupOverdue('2026-01-01T00:00:00.000Z', 0, now)).toBe(false);

    // One or more invoices with no backup -> overdue
    expect(isBackupOverdue(null, 1, now)).toBe(true);
    expect(isBackupOverdue('', 3, now)).toBe(true);
    expect(isBackupOverdue('not-a-date', 2, now)).toBe(true);

    // Recent backup (today, 1 day ago, 13 days 23h ago) -> NOT overdue
    expect(isBackupOverdue('2026-12-20T10:00:00.000Z', 1, now)).toBe(false);
    expect(isBackupOverdue('2026-12-19T12:00:00.000Z', 1, now)).toBe(false);
    expect(isBackupOverdue('2026-12-06T12:01:00.000Z', 5, now)).toBe(false);

    // Exactly 14 days ago or older -> overdue
    expect(isBackupOverdue('2026-12-06T12:00:00.000Z', 1, now)).toBe(true);
    expect(isBackupOverdue('2026-11-01T00:00:00.000Z', 4, now)).toBe(true);

    // Slight clock skew in future -> treated as Today, NOT overdue
    expect(isBackupOverdue('2026-12-20T13:00:00.000Z', 2, now)).toBe(false);
  });

  it('formats human-readable relative backup labels and status summaries', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');

    expect(formatLastBackupLabel(null, now)).toBe('Never backed up');
    expect(formatLastBackupLabel(undefined, now)).toBe('Never backed up');
    expect(formatLastBackupLabel('2026-12-20T08:00:00.000Z', now)).toBe('Today');
    expect(formatLastBackupLabel('2026-12-19T08:00:00.000Z', now)).toBe('Yesterday');
    expect(formatLastBackupLabel('2026-12-15T12:00:00.000Z', now)).toBe('5 days ago');
    expect(formatLastBackupLabel('2026-12-06T12:00:00.000Z', now)).toBe('14 days ago');

    expect(getBackupReminderStatus(null, 2, now)).toEqual({
      hasBackedUp: false,
      daysSinceLastBackup: null,
      relativeLabel: 'Never backed up',
      isOverdue: true,
    });

    expect(getBackupReminderStatus('2026-12-18T12:00:00.000Z', 2, now)).toEqual({
      hasBackedUp: true,
      daysSinceLastBackup: 2,
      relativeLabel: '2 days ago',
      isOverdue: false,
    });

    expect(getBackupReminderStatus('2026-12-01T12:00:00.000Z', 0, now)).toEqual({
      hasBackedUp: true,
      daysSinceLastBackup: 19,
      relativeLabel: '19 days ago',
      isOverdue: false,
    });
  });
});

describe('Practitioner auto-backup persistence, migration & cross-OS restore', () => {
  it('persists autoBackupFolder and lastBackupAt and preserves them across profile updates', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const initial = db.getPractitioner();
      expect(initial.autoBackupFolder).toBeNull();
      expect(initial.lastBackupAt).toBeNull();

      const withFolder = db.updatePractitioner({
        ...initial,
        autoBackupFolder: 'C:\\Users\\alex\\OneDrive\\LicenseToBillBackups',
      });
      expect(withFolder.autoBackupFolder).toBe('C:\\Users\\alex\\OneDrive\\LicenseToBillBackups');
      expect(withFolder.lastBackupAt).toBeNull();

      const backupTimestamp = '2026-12-17T15:30:00.000Z';
      // Stamping exportBackupPayload(timestamp) stamps both exportedAt and practitioner.lastBackupAt without mutating DB yet
      const stampedPayload = db.exportBackupPayload(backupTimestamp);
      expect(stampedPayload.exportedAt).toBe(backupTimestamp);
      expect(stampedPayload.practitioner.lastBackupAt).toBe(backupTimestamp);
      expect(db.getPractitioner().lastBackupAt).toBeNull();

      const afterBackup = db.recordLastBackupAt(backupTimestamp);
      expect(afterBackup.lastBackupAt).toBe(backupTimestamp);
      expect(afterBackup.autoBackupFolder).toBe('C:\\Users\\alex\\OneDrive\\LicenseToBillBackups');

      // Updating profile fields without passing autoBackupFolder preserves both fields
      const afterProfileEdit = db.updatePractitioner({
        fullName: 'Alex Morgan',
        credentials: 'MSW, RSW',
        ocswsswNumber: '812345',
        address: '100 Main St',
        phone: '555-0199',
        email: 'alex@example.com',
        signatureDataUrl: null,
        signatureMethod: null,
        pdfExportFolder: null,
      });
      expect(afterProfileEdit.autoBackupFolder).toBe(
        'C:\\Users\\alex\\OneDrive\\LicenseToBillBackups',
      );
      expect(afterProfileEdit.lastBackupAt).toBe(backupTimestamp);

      // Explicitly passing null clears autoBackupFolder while keeping lastBackupAt
      const afterDisable = db.updatePractitioner({
        ...afterProfileEdit,
        autoBackupFolder: null,
      });
      expect(afterDisable.autoBackupFolder).toBeNull();
      expect(afterDisable.lastBackupAt).toBe(backupTimestamp);
    } finally {
      db.close();
    }
  });

  it('migrates a legacy v1.2.0 SQLite database missing auto_backup_folder and last_backup_at without losing data', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-v120-migrate-'));
    const dbFile = path.join(tmpDir, 'v120.sqlite');
    try {
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasmBuf.buffer.slice(
          wasmBuf.byteOffset,
          wasmBuf.byteOffset + wasmBuf.byteLength,
        ),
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
        INSERT INTO practitioner (
          id, full_name, credentials, ocswssw_number, address, phone, email, pdf_export_folder, updated_at
        ) VALUES (
          1, 'Alex Morgan', 'RSW', '800123', '42 Maple Rd', '555-0101', 'alex@example.com', 'C:\\Users\\alex\\Downloads', '2026-06-01T00:00:00.000Z'
        );
      `);
      fs.writeFileSync(dbFile, Buffer.from(legacy.export()));
      legacy.close();

      const migrated = await LicenseToBillDatabase.open(dbFile);
      try {
        const prac = migrated.getPractitioner();
        expect(prac.fullName).toBe('Alex Morgan');
        expect(prac.ocswsswNumber).toBe('800123');
        expect(prac.pdfExportFolder).toBe('C:\\Users\\alex\\Downloads');
        expect(prac.autoBackupFolder).toBeNull();
        expect(prac.lastBackupAt).toBeNull();

        migrated.updatePractitioner({
          ...prac,
          autoBackupFolder: 'C:\\Users\\alex\\OneDrive\\Backups',
        });
        migrated.recordLastBackupAt('2026-12-17T10:00:00.000Z');

        const reloaded = migrated.getPractitioner();
        expect(reloaded.autoBackupFolder).toBe('C:\\Users\\alex\\OneDrive\\Backups');
        expect(reloaded.lastBackupAt).toBe('2026-12-17T10:00:00.000Z');
      } finally {
        migrated.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('restores v1.2.0 backups gracefully and applies cross-OS path compatibility to autoBackupFolder', async () => {
    const winDb = await LicenseToBillDatabase.open(':memory:');
    const linuxDb = await LicenseToBillDatabase.open(':memory:');
    const freshLinuxDb = await LicenseToBillDatabase.open(':memory:');
    const sameOsWinDb = await LicenseToBillDatabase.open(':memory:');
    try {
      const winAutoFolder = 'C:\\Users\\alex\\OneDrive\\LTB_Backups';
      const linuxAutoFolder = '/home/alex/Drive/LTB_Backups';
      const backupStamp = '2026-12-17T14:00:00.000Z';

      const winPrac = winDb.getPractitioner();
      winDb.updatePractitioner({
        ...winPrac,
        fullName: 'Alex Morgan',
        autoBackupFolder: winAutoFolder,
      });
      winDb.recordLastBackupAt(backupStamp);
      const winPayload = winDb.exportBackupPayload();

      expect(winPayload.schemaVersion).toBe(2);
      expect(winPayload.practitioner.autoBackupFolder).toBe(winAutoFolder);
      expect(winPayload.practitioner.lastBackupAt).toBe(backupStamp);

      // Same-OS Windows -> Windows preserves autoBackupFolder and lastBackupAt
      sameOsWinDb.restoreBackupPayload(winPayload, 'win32');
      expect(sameOsWinDb.getPractitioner().autoBackupFolder).toBe(winAutoFolder);
      expect(sameOsWinDb.getPractitioner().lastBackupAt).toBe(backupStamp);

      // Cross-OS Windows -> Linux with existing Linux auto-backup folder keeps Linux folder
      const linuxPrac = linuxDb.getPractitioner();
      linuxDb.updatePractitioner({
        ...linuxPrac,
        autoBackupFolder: linuxAutoFolder,
      });
      linuxDb.restoreBackupPayload(winPayload, 'linux');
      expect(linuxDb.getPractitioner().autoBackupFolder).toBe(linuxAutoFolder);
      expect(linuxDb.getPractitioner().lastBackupAt).toBe(backupStamp);

      // Cross-OS Windows -> fresh Linux with no configured folder falls back to null
      freshLinuxDb.restoreBackupPayload(winPayload, 'linux');
      expect(freshLinuxDb.getPractitioner().autoBackupFolder).toBeNull();
      expect(freshLinuxDb.getPractitioner().lastBackupAt).toBe(backupStamp);

      // Backward compatibility: restoring a v1.2.0 backup lacking autoBackupFolder & lastBackupAt
      const legacyV120Payload = {
        schemaVersion: 1,
        exportedAt: '2026-05-01T12:00:00.000Z',
        appName: 'License to Bill' as const,
        practitioner: {
          id: 1,
          fullName: 'Alex Morgan',
          credentials: 'MSW',
          ocswsswNumber: '800123',
          address: '100 Main St',
          phone: '555-0100',
          email: 'alex@example.com',
          signatureDataUrl: null,
          signatureMethod: null,
          pdfExportFolder: 'C:\\Users\\alex\\Downloads',
          updatedAt: '2026-05-01T12:00:00.000Z',
        },
        agencies: [],
        invoices: [],
      } as unknown as BackupPayload;

      // On Linux with an existing compatible autoBackupFolder, v1.2.0 restore preserves it & sets lastBackupAt to null
      linuxDb.restoreBackupPayload(legacyV120Payload, 'linux');
      expect(linuxDb.getPractitioner().autoBackupFolder).toBe(linuxAutoFolder);
      expect(linuxDb.getPractitioner().lastBackupAt).toBeNull();

      // On fresh Linux with no existing folder, v1.2.0 restore defaults both to null
      freshLinuxDb.restoreBackupPayload(legacyV120Payload, 'linux');
      expect(freshLinuxDb.getPractitioner().autoBackupFolder).toBeNull();
      expect(freshLinuxDb.getPractitioner().lastBackupAt).toBeNull();
    } finally {
      winDb.close();
      linuxDb.close();
      freshLinuxDb.close();
      sameOsWinDb.close();
    }
  });
});

describe('Automatic Backup Snapshot Manager', () => {
  it('writes a valid restorable timestamped JSON Backup Snapshot and handles same-second collisions safely', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-autobackup-write-'));
    const db = await LicenseToBillDatabase.open(':memory:');
    const restoredDb = await LicenseToBillDatabase.open(':memory:');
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
            name: 'Standard Session',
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
        issueDate: '2026-12-17',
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

      const payload = db.exportBackupPayload();
      const fixedDate = new Date(2026, 11, 17, 14, 30, 5);

      const first = writeAutoBackupSnapshot({
        folderPath: tmpDir,
        payload,
        now: fixedDate,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) throw new Error('Expected first snapshot write to succeed');

      expect(first.fileName).toBe('LicenseToBill_AutoBackup_2026-12-17_14-30-05.json');
      expect(isAutoBackupFilename(first.fileName)).toBe(true);
      expect(fs.existsSync(first.filePath)).toBe(true);

      // Snapshot file is valid restorable BackupPayload JSON
      const parsed = JSON.parse(fs.readFileSync(first.filePath, 'utf8')) as BackupPayload;
      const stats = restoredDb.restoreBackupPayload(parsed);
      expect(stats.invoiceCount).toBe(1);
      expect(restoredDb.getInvoice(inv.id)?.invoiceNumber).toBe(inv.invoiceNumber);

      // Same-second collision creates a distinct valid auto-backup filename without overwriting
      const second = writeAutoBackupSnapshot({
        folderPath: tmpDir,
        payload,
        now: fixedDate,
      });
      expect(second.ok).toBe(true);
      if (!second.ok) throw new Error('Expected second same-second snapshot write to succeed');
      expect(second.fileName).not.toBe(first.fileName);
      expect(isAutoBackupFilename(second.fileName)).toBe(true);
      expect(fs.existsSync(first.filePath)).toBe(true);
      expect(fs.existsSync(second.filePath)).toBe(true);
    } finally {
      db.close();
      restoredDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('retains strictly the 10 most recent auto-snapshots while never touching manual backups or unrelated files', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-autobackup-rotate-'));
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      expect(MAX_AUTO_BACKUP_SNAPSHOTS).toBe(10);

      // Seed manual backups, near-miss filenames, unrelated files, and a lookalike subdirectory
      const protectedFiles = [
        'LicenseToBill_Backup_2026-11-01.json',
        'LicenseToBill_Backup_2026-12-01.json',
        'LicenseToBill_AutoBackup_manual_copy.json',
        'LicenseToBill_AutoBackup_2026-12-01.json',
        'Practice_Notes.txt',
        '2026_Taxes.pdf',
      ];
      for (const name of protectedFiles) {
        expect(isAutoBackupFilename(name)).toBe(false);
        fs.writeFileSync(path.join(tmpDir, name), `protected:${name}`, 'utf8');
      }
      const lookalikeDir = 'LicenseToBill_AutoBackup_2020-01-01_00-00-00.json';
      fs.mkdirSync(path.join(tmpDir, lookalikeDir));

      const payload = db.exportBackupPayload();

      // Write 13 snapshots across 13 distinct timestamps
      const writtenNames: string[] = [];
      for (let i = 1; i <= 13; i += 1) {
        const res = writeAutoBackupSnapshot({
          folderPath: tmpDir,
          payload,
          now: new Date(2026, 11, 1, 9, 0, i),
        });
        expect(res.ok).toBe(true);
        if (res.ok) {
          writtenNames.push(res.fileName);
        }
      }

      const entries = fs.readdirSync(tmpDir);
      const remainingAutoFiles = entries
        .filter((name) => {
          const full = path.join(tmpDir, name);
          return fs.statSync(full).isFile() && isAutoBackupFilename(name);
        })
        .sort();

      // Only the 10 newest snapshots (04..13) remain; oldest 3 (01..03) were pruned
      expect(remainingAutoFiles).toHaveLength(10);
      expect(remainingAutoFiles).toEqual(writtenNames.slice(3).sort());
      for (const prunedName of writtenNames.slice(0, 3)) {
        expect(fs.existsSync(path.join(tmpDir, prunedName))).toBe(false);
      }

      // Every manual backup, unrelated file, and lookalike directory is untouched
      for (const name of protectedFiles) {
        const full = path.join(tmpDir, name);
        expect(fs.existsSync(full)).toBe(true);
        expect(fs.readFileSync(full, 'utf8')).toBe(`protected:${name}`);
      }
      expect(fs.statSync(path.join(tmpDir, lookalikeDir)).isDirectory()).toBe(true);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns a non-blocking failure result without throwing when the backup folder is unreachable or invalid', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-autobackup-fail-'));
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const payload = db.exportBackupPayload();
      const missingFolder = path.join(tmpDir, 'unplugged-drive', 'Backups');

      const missingResult = writeAutoBackupSnapshot({
        folderPath: missingFolder,
        payload,
      });
      expect(missingResult.ok).toBe(false);
      if (!missingResult.ok) {
        expect(missingResult.error.length).toBeGreaterThan(0);
      }
      // Does NOT silently recreate a missing/moved backup folder
      expect(fs.existsSync(missingFolder)).toBe(false);

      // Path pointing to an existing regular file instead of a directory
      const fileNotDir = path.join(tmpDir, 'not-a-directory.txt');
      fs.writeFileSync(fileNotDir, 'hello', 'utf8');
      const fileResult = writeAutoBackupSnapshot({
        folderPath: fileNotDir,
        payload,
      });
      expect(fileResult.ok).toBe(false);

      // Foreign-OS path returns non-blocking error
      const foreignPath = process.platform === 'win32' ? '/home/alex/Backups' : 'C:\\Users\\alex\\Backups';
      const foreignResult = writeAutoBackupSnapshot({
        folderPath: foreignPath,
        payload,
      });
      expect(foreignResult.ok).toBe(false);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('defaults manual backup dialogs to a valid existing auto-backup folder, falling back to OS Downloads', () => {
    const winDownloads = 'C:\\Users\\alex\\Downloads';
    const winAuto = 'C:\\Users\\alex\\OneDrive\\LTB_Backups';
    const linuxDownloads = '/home/alex/Downloads';
    const linuxAuto = '/home/alex/Drive/LTB_Backups';

    // Configured, OS-compatible, and existing -> uses auto-backup folder
    expect(
      resolveManualBackupDialogFolder(winAuto, winDownloads, 'win32', () => true),
    ).toBe(winAuto);
    expect(
      resolveManualBackupDialogFolder(linuxAuto, linuxDownloads, 'linux', () => true),
    ).toBe(linuxAuto);

    // Configured but currently unreachable/missing on disk -> falls back to Downloads
    expect(
      resolveManualBackupDialogFolder(winAuto, winDownloads, 'win32', () => false),
    ).toBe(winDownloads);

    // Foreign-OS auto-backup folder -> falls back to Downloads
    expect(
      resolveManualBackupDialogFolder(winAuto, linuxDownloads, 'linux', () => true),
    ).toBe(linuxDownloads);

    // Unconfigured -> falls back to Downloads
    expect(
      resolveManualBackupDialogFolder(null, winDownloads, 'win32', () => true),
    ).toBe(winDownloads);
  });

  it('coordinates non-blocking database backups: updates lastBackupAt on success and records warning without failing on unreachable folder', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-autobackup-service-'));
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const service = new AutoBackupService();

      // When disabled (no folder configured), does nothing and leaves status clean
      const skipped = service.runIfConfigured(db, new Date(2026, 11, 17, 10, 0, 0));
      expect(skipped.triggered).toBe(false);
      expect(db.getPractitioner().lastBackupAt).toBeNull();
      expect(service.getStatus().lastError).toBeNull();

      // Configure valid folder -> triggers snapshot & updates lastBackupAt
      db.updatePractitioner({
        ...db.getPractitioner(),
        autoBackupFolder: tmpDir,
      });
      const okRun = service.runIfConfigured(db, new Date(2026, 11, 17, 10, 5, 0));
      expect(okRun.triggered).toBe(true);
      expect(okRun.ok).toBe(true);
      expect(db.getPractitioner().lastBackupAt).toBe(
        new Date(2026, 11, 17, 10, 5, 0).toISOString(),
      );
      expect(service.getStatus().lastError).toBeNull();
      expect(service.getStatus().lastSnapshotPath).toContain(tmpDir);

      // Point to an unreachable folder -> does not throw, preserves previous lastBackupAt, records warning
      const missingDir = path.join(tmpDir, 'missing-drive');
      db.updatePractitioner({
        ...db.getPractitioner(),
        autoBackupFolder: missingDir,
      });
      const failedRun = service.runIfConfigured(db, new Date(2026, 11, 17, 10, 10, 0));
      expect(failedRun.triggered).toBe(true);
      expect(failedRun.ok).toBe(false);
      expect(service.getStatus().lastError).toBeTruthy();
      // Previous successful backup timestamp is preserved
      expect(db.getPractitioner().lastBackupAt).toBe(
        new Date(2026, 11, 17, 10, 5, 0).toISOString(),
      );

      // Clearing error resets warning cleanly (e.g., when practitioner disables or changes folder)
      service.clearError();
      expect(service.getStatus().lastError).toBeNull();
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
