export const BACKUP_REMINDER_OVERDUE_DAYS = 14;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface BackupReminderStatus {
  hasBackedUp: boolean;
  daysSinceLastBackup: number | null;
  relativeLabel: string;
  isOverdue: boolean;
}

function getDaysSinceLastBackup(
  lastBackupAt: string | null | undefined,
  now: Date = new Date(),
): number | null {
  const trimmed = lastBackupAt?.trim();
  if (!trimmed) {
    return null;
  }
  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    return null;
  }
  const elapsedMs = now.getTime() - parsedMs;
  if (elapsedMs <= 0) {
    return 0;
  }
  return Math.floor(elapsedMs / MS_PER_DAY);
}

export function formatLastBackupLabel(
  lastBackupAt: string | null | undefined,
  now: Date = new Date(),
): string {
  const days = getDaysSinceLastBackup(lastBackupAt, now);
  if (days === null) {
    return 'Never backed up';
  }
  if (days === 0) {
    return 'Today';
  }
  if (days === 1) {
    return 'Yesterday';
  }
  return `${days} days ago`;
}

export function isBackupOverdue(
  lastBackupAt: string | null | undefined,
  invoiceCount: number,
  now: Date = new Date(),
): boolean {
  if (invoiceCount <= 0) {
    return false;
  }
  const days = getDaysSinceLastBackup(lastBackupAt, now);
  return days === null || days >= BACKUP_REMINDER_OVERDUE_DAYS;
}

export function getBackupReminderStatus(
  lastBackupAt: string | null | undefined,
  invoiceCount: number,
  now: Date = new Date(),
): BackupReminderStatus {
  const daysSinceLastBackup = getDaysSinceLastBackup(lastBackupAt, now);
  return {
    hasBackedUp: daysSinceLastBackup !== null,
    daysSinceLastBackup,
    relativeLabel: formatLastBackupLabel(lastBackupAt, now),
    isOverdue: isBackupOverdue(lastBackupAt, invoiceCount, now),
  };
}
