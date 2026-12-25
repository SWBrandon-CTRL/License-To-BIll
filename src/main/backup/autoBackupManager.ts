import fs from 'node:fs';
import path from 'node:path';
import { isCompatibleOsPath } from '../../shared/platformPath';
import type { AutoBackupStatus, BackupPayload, Practitioner } from '../../shared/types';

export const MAX_AUTO_BACKUP_SNAPSHOTS = 10;

const AUTO_BACKUP_FILENAME_PATTERN =
  /^LicenseToBill_AutoBackup_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})(?:-(\d{2}))?\.json$/;

export interface WriteAutoBackupOptions {
  folderPath: string | null | undefined;
  payload: BackupPayload;
  now?: Date;
  platform?: NodeJS.Platform;
}

export type AutoBackupWriteResult =
  | {
      ok: true;
      filePath: string;
      fileName: string;
      timestamp: string;
      prunedCount: number;
    }
  | {
      ok: false;
      error: string;
      timestamp: string;
    };

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatAutoBackupFilename(date: Date, collisionIndex = 0): string {
  const stamp = [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate()),
  ].join('-');
  const time = [pad2(date.getHours()), pad2(date.getMinutes()), pad2(date.getSeconds())].join('-');
  const suffix = collisionIndex > 0 ? `-${pad2(collisionIndex)}` : '';
  return `LicenseToBill_AutoBackup_${stamp}_${time}${suffix}.json`;
}

export function isAutoBackupFilename(fileName: string): boolean {
  return AUTO_BACKUP_FILENAME_PATTERN.test(fileName);
}

interface ParsedSnapshotEntry {
  fileName: string;
  timestampKey: string;
  collisionIndex: number;
}

function parseSnapshotEntry(fileName: string): ParsedSnapshotEntry | null {
  const match = AUTO_BACKUP_FILENAME_PATTERN.exec(fileName);
  if (!match) {
    return null;
  }
  return {
    fileName,
    timestampKey: match[1],
    collisionIndex: match[2] ? Number.parseInt(match[2], 10) : 0,
  };
}

function compareSnapshotsNewestFirst(a: ParsedSnapshotEntry, b: ParsedSnapshotEntry): number {
  if (a.timestampKey !== b.timestampKey) {
    return b.timestampKey.localeCompare(a.timestampKey);
  }
  return b.collisionIndex - a.collisionIndex;
}

function isExistingDirectory(dirPath: string): boolean {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

export function resolveManualBackupDialogFolder(
  autoBackupFolder: string | null | undefined,
  defaultDownloadsFolder: string,
  platform: NodeJS.Platform = process.platform,
  directoryExists: (dirPath: string) => boolean = isExistingDirectory,
): string {
  if (isCompatibleOsPath(autoBackupFolder, platform)) {
    const trimmed = autoBackupFolder!.trim();
    if (directoryExists(trimmed)) {
      return trimmed;
    }
  }
  return defaultDownloadsFolder;
}

export function writeAutoBackupSnapshot(options: WriteAutoBackupOptions): AutoBackupWriteResult {
  const now = options.now ?? new Date();
  const timestamp = now.toISOString();
  const platform = options.platform ?? process.platform;

  const trimmedFolder = options.folderPath?.trim();
  if (!trimmedFolder || !isCompatibleOsPath(trimmedFolder, platform)) {
    return {
      ok: false,
      error: 'Automatic backup folder is not configured for this operating system.',
      timestamp,
    };
  }

  let tmpPath: string | null = null;
  try {
    let stats: fs.Stats;
    try {
      stats = fs.statSync(trimmedFolder);
    } catch {
      return {
        ok: false,
        error: `Automatic backup folder is unavailable: ${trimmedFolder}`,
        timestamp,
      };
    }

    if (!stats.isDirectory()) {
      return {
        ok: false,
        error: `Automatic backup path is not a folder: ${trimmedFolder}`,
        timestamp,
      };
    }

    let fileName = formatAutoBackupFilename(now, 0);
    let targetPath = path.join(trimmedFolder, fileName);
    let collisionIndex = 1;
    while (fs.existsSync(targetPath) && collisionIndex <= 99) {
      fileName = formatAutoBackupFilename(now, collisionIndex);
      targetPath = path.join(trimmedFolder, fileName);
      collisionIndex += 1;
    }

    const serialized = JSON.stringify(options.payload, null, 2);
    tmpPath = path.join(
      trimmedFolder,
      `.ltb-autobackup-${process.pid}-${now.getTime()}-${Math.random().toString(16).slice(2, 8)}.tmp`,
    );
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, targetPath);
    tmpPath = null;

    const entries = fs.readdirSync(trimmedFolder, { withFileTypes: true });
    const autoSnapshots: ParsedSnapshotEntry[] = [];
    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      const parsed = parseSnapshotEntry(entry.name);
      if (parsed) {
        autoSnapshots.push(parsed);
      }
    }

    autoSnapshots.sort(compareSnapshotsNewestFirst);
    const excess = autoSnapshots.slice(MAX_AUTO_BACKUP_SNAPSHOTS);
    let prunedCount = 0;
    for (const oldEntry of excess) {
      try {
        fs.unlinkSync(path.join(trimmedFolder, oldEntry.fileName));
        prunedCount += 1;
      } catch {
        // Leave locked/in-use older snapshot intact without failing the backup write
      }
    }

    return {
      ok: true,
      filePath: targetPath,
      fileName,
      timestamp,
      prunedCount,
    };
  } catch (err) {
    if (tmpPath) {
      try {
        if (fs.existsSync(tmpPath)) {
          fs.unlinkSync(tmpPath);
        }
      } catch {
        // Best-effort cleanup
      }
    }
    const reason = err instanceof Error ? err.message : 'Unable to write automatic backup snapshot.';
    return {
      ok: false,
      error: `Automatic backup failed: ${reason}`,
      timestamp,
    };
  }
}

export interface AutoBackupDatabasePort {
  getPractitioner(): Practitioner;
  exportBackupPayload(exportedAt?: string): BackupPayload;
  recordLastBackupAt(isoTimestamp?: string): Practitioner;
}

export interface AutoBackupRunResult {
  triggered: boolean;
  ok: boolean;
  status: AutoBackupStatus;
}

export class AutoBackupService {
  private status: AutoBackupStatus = {
    lastAttemptAt: null,
    lastError: null,
    lastSnapshotPath: null,
  };

  getStatus(): AutoBackupStatus {
    return { ...this.status };
  }

  clearError(): void {
    this.status = {
      ...this.status,
      lastError: null,
    };
  }

  runIfConfigured(
    db: AutoBackupDatabasePort,
    now: Date = new Date(),
    platform: NodeJS.Platform = process.platform,
  ): AutoBackupRunResult {
    const practitioner = db.getPractitioner();
    const configuredFolder = practitioner.autoBackupFolder?.trim();
    if (!configuredFolder) {
      return {
        triggered: false,
        ok: true,
        status: this.getStatus(),
      };
    }

    let payload: BackupPayload;
    try {
      payload = db.exportBackupPayload(now.toISOString());
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unable to export backup payload.';
      this.status = {
        ...this.status,
        lastAttemptAt: now.toISOString(),
        lastError: `Automatic backup failed: ${reason}`,
      };
      return {
        triggered: true,
        ok: false,
        status: this.getStatus(),
      };
    }

    const writeResult = writeAutoBackupSnapshot({
      folderPath: configuredFolder,
      payload,
      now,
      platform,
    });

    if (writeResult.ok) {
      try {
        db.recordLastBackupAt(writeResult.timestamp);
      } catch {
        // Snapshot already succeeded on disk; never fail the invoice operation
      }
      this.status = {
        lastAttemptAt: writeResult.timestamp,
        lastError: null,
        lastSnapshotPath: writeResult.filePath,
      };
      return {
        triggered: true,
        ok: true,
        status: this.getStatus(),
      };
    }

    this.status = {
      ...this.status,
      lastAttemptAt: writeResult.timestamp,
      lastError: writeResult.error,
    };
    return {
      triggered: true,
      ok: false,
      status: this.getStatus(),
    };
  }
}
