import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Database,
  Download,
  FolderOpen,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { getBackupReminderStatus } from '../../shared/backupReminder';
import { normalizeUiTheme, UI_THEME_OPTIONS } from '../../shared/themes';
import type {
  AppInfo,
  AutoBackupStatus,
  Practitioner,
  SignatureMethod,
  UiTheme,
} from '../../shared/types';
import { SignaturePad } from '../components/SignaturePad';
import { formatIpcError } from '../utils/formatIpcError';

interface SettingsViewProps {
  practitioner: Practitioner;
  appInfo: AppInfo | null;
  invoiceCount: number;
  autoBackupStatus: AutoBackupStatus | null;
  onPractitionerUpdated: (updated: Practitioner) => void;
  onDataRestored: () => Promise<void>;
  onNotify: (message: string, variant?: 'default' | 'warning') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  practitioner,
  appInfo,
  invoiceCount,
  autoBackupStatus,
  onPractitionerUpdated,
  onDataRestored,
  onNotify,
}) => {
  const [fullName, setFullName] = useState(practitioner.fullName);
  const [credentials, setCredentials] = useState(practitioner.credentials);
  const [ocswsswNumber, setOcswsswNumber] = useState(practitioner.ocswsswNumber);
  const [address, setAddress] = useState(practitioner.address);
  const [phone, setPhone] = useState(practitioner.phone);
  const [email, setEmail] = useState(practitioner.email);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(
    practitioner.signatureDataUrl,
  );
  const [signatureMethod, setSignatureMethod] = useState<SignatureMethod | null>(
    practitioner.signatureMethod,
  );
  const [pdfExportFolder, setPdfExportFolder] = useState<string | null>(
    practitioner.pdfExportFolder,
  );
  const [autoBackupFolder, setAutoBackupFolder] = useState<string | null>(
    practitioner.autoBackupFolder,
  );
  const [activeTheme, setActiveTheme] = useState<UiTheme>(normalizeUiTheme(practitioner.theme));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(practitioner.fullName);
    setCredentials(practitioner.credentials);
    setOcswsswNumber(practitioner.ocswsswNumber);
    setAddress(practitioner.address);
    setPhone(practitioner.phone);
    setEmail(practitioner.email);
    setSignatureDataUrl(practitioner.signatureDataUrl);
    setSignatureMethod(practitioner.signatureMethod);
    setPdfExportFolder(practitioner.pdfExportFolder);
    setAutoBackupFolder(practitioner.autoBackupFolder);
  }, [
    practitioner.fullName,
    practitioner.credentials,
    practitioner.ocswsswNumber,
    practitioner.address,
    practitioner.phone,
    practitioner.email,
    practitioner.signatureDataUrl,
    practitioner.signatureMethod,
    practitioner.pdfExportFolder,
    practitioner.autoBackupFolder,
  ]);

  useEffect(() => {
    setActiveTheme(normalizeUiTheme(practitioner.theme));
  }, [practitioner.theme]);

  const persistProfile = async (
    overrides?: {
      signatureDataUrl?: string | null;
      signatureMethod?: SignatureMethod | null;
      pdfExportFolder?: string | null;
      autoBackupFolder?: string | null;
      theme?: UiTheme;
    },
    notifyMessage = 'Settings saved.',
  ) => {
    setSaving(true);
    try {
      const updated = await window.licenseToBill.updatePractitioner({
        fullName,
        credentials,
        ocswsswNumber,
        address,
        phone,
        email,
        signatureDataUrl:
          overrides && 'signatureDataUrl' in overrides
            ? overrides.signatureDataUrl ?? null
            : signatureDataUrl,
        signatureMethod:
          overrides && 'signatureMethod' in overrides
            ? overrides.signatureMethod ?? null
            : signatureMethod,
        pdfExportFolder:
          overrides && 'pdfExportFolder' in overrides
            ? overrides.pdfExportFolder ?? null
            : pdfExportFolder,
        autoBackupFolder:
          overrides && 'autoBackupFolder' in overrides
            ? overrides.autoBackupFolder ?? null
            : autoBackupFolder,
        theme: overrides && 'theme' in overrides ? overrides.theme : activeTheme,
      });
      onPractitionerUpdated(updated);
      onNotify(notifyMessage);
    } catch (err) {
      onNotify(formatIpcError(err, 'Failed to save settings.'), 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectTheme = async (nextTheme: UiTheme) => {
    const previousTheme = activeTheme;
    const option = UI_THEME_OPTIONS.find((item) => item.id === nextTheme);
    setActiveTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    try {
      const updated = await window.licenseToBill.updatePractitioner({
        fullName: practitioner.fullName,
        credentials: practitioner.credentials,
        ocswsswNumber: practitioner.ocswsswNumber,
        address: practitioner.address,
        phone: practitioner.phone,
        email: practitioner.email,
        signatureDataUrl: practitioner.signatureDataUrl,
        signatureMethod: practitioner.signatureMethod,
        pdfExportFolder: practitioner.pdfExportFolder,
        autoBackupFolder: practitioner.autoBackupFolder,
        theme: nextTheme,
      });
      onPractitionerUpdated(updated);
      if (option) {
        onNotify(`Theme set to ${option.name} (${option.modeLabel}).`);
      }
    } catch (err) {
      setActiveTheme(previousTheme);
      document.documentElement.dataset.theme = previousTheme;
      onNotify(formatIpcError(err, 'Failed to save theme.'), 'warning');
    }
  };

  const handleChooseFolder = async () => {
    const chosen = await window.licenseToBill.chooseExportFolder();
    if (chosen) {
      setPdfExportFolder(chosen);
      await persistProfile({ pdfExportFolder: chosen });
    }
  };

  const handleResetExportFolder = async () => {
    setPdfExportFolder(null);
    await persistProfile({ pdfExportFolder: null }, 'PDF export folder reset to Downloads.');
  };

  const handleChooseAutoBackupFolder = async () => {
    const chosen = await window.licenseToBill.chooseAutoBackupFolder();
    if (chosen) {
      setAutoBackupFolder(chosen);
      await persistProfile({ autoBackupFolder: chosen }, 'Automatic backup folder updated.');
    }
  };

  const handleDisableAutoBackup = async () => {
    setAutoBackupFolder(null);
    await persistProfile(
      { autoBackupFolder: null },
      'Automatic backups disabled. Existing snapshot files were left untouched.',
    );
  };

  const customExportFolder = pdfExportFolder?.trim() || null;
  const hasCustomExportFolder = Boolean(customExportFolder);
  const effectiveExportFolder = customExportFolder || appInfo?.defaultExportFolder || 'Downloads';

  const configuredAutoBackupFolder = autoBackupFolder?.trim() || null;
  const hasAutoBackupFolder = Boolean(configuredAutoBackupFolder);
  const backupReminder = getBackupReminderStatus(practitioner.lastBackupAt, invoiceCount);
  const formattedLastBackupDate = practitioner.lastBackupAt
    ? new Date(practitioner.lastBackupAt).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : null;

  const handleExportBackup = async () => {
    try {
      const savedPath = await window.licenseToBill.exportBackup();
      if (savedPath) {
        const refreshedPractitioner = await window.licenseToBill.getPractitioner();
        onPractitionerUpdated(refreshedPractitioner);
        onNotify(`Backup saved to ${savedPath}`);
      }
    } catch (err) {
      onNotify(formatIpcError(err, 'Failed to export backup.'), 'warning');
    }
  };

  const handleRestoreBackup = async () => {
    const confirmed = window.confirm(
      'Restoring a backup will replace all current practitioner settings, agencies, and invoices with the backup file contents. Continue?',
    );
    if (!confirmed) return;
    try {
      const result = await window.licenseToBill.restoreBackup();
      if (result.restored) {
        await onDataRestored();
        onNotify(
          `Restored backup (${result.agencyCount} agencies, ${result.invoiceCount} invoices).`,
        );
      }
    } catch (err) {
      onNotify(formatIpcError(err, 'Failed to restore backup.'), 'warning');
    }
  };

  return (
    <div className="space-y-6 pb-10 max-w-4xl">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-text">
          Configuration
        </p>
        <h1 className="text-2xl font-semibold text-ivory tracking-tight mt-0.5">
          Practitioner Profile, Signature &amp; Backups
        </h1>
      </div>

      {/* Appearance / Visual Theme */}
      <div className="tuxedo-card p-6 space-y-4">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver flex items-center gap-2">
            <Palette className="w-4 h-4 text-gold-text" />
            Appearance &amp; Visual Theme
          </h2>
          <p className="text-xs text-silver-muted mt-1">
            Switch workspace styling instantly. Exported Invoice PDFs always remain in crisp Formal
            Stationery white-paper styling.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {UI_THEME_OPTIONS.map((option) => {
            const isSelected = activeTheme === option.id;
            const { swatches } = option;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => void handleSelectTheme(option.id)}
                className={`group text-left rounded-xl border p-3.5 transition focus:outline-none focus:ring-2 focus:ring-gold/50 ${
                  isSelected
                    ? 'border-gold bg-obsidian-elevated ring-2 ring-gold/35 shadow-goldGlow'
                    : 'border-[var(--card-border)] bg-obsidian-recessed/60 hover:border-gold/60'
                }`}
              >
                {/* Live Mini Workspace Preview */}
                <div
                  className="rounded-lg overflow-hidden border flex h-24 mb-3 select-none"
                  style={{
                    backgroundColor: swatches.canvas,
                    borderColor: swatches.border,
                  }}
                >
                  {/* Mini Sidebar */}
                  <div
                    className="w-[28%] h-full p-2 flex flex-col justify-between border-r"
                    style={{
                      backgroundColor: swatches.sidebar,
                      borderColor: swatches.border,
                    }}
                  >
                    <div className="space-y-1.5">
                      <div
                        className="h-2 w-full rounded-sm"
                        style={{ backgroundColor: swatches.accent }}
                      />
                      <div
                        className="h-1.5 w-4/5 rounded-full opacity-90"
                        style={{ backgroundColor: swatches.sidebarText }}
                      />
                      <div
                        className="h-1.5 w-3/5 rounded-full opacity-55"
                        style={{ backgroundColor: swatches.sidebarText }}
                      />
                    </div>
                    <div
                      className="h-2.5 w-full rounded-sm opacity-30"
                      style={{ backgroundColor: swatches.sidebarText }}
                    />
                  </div>

                  {/* Mini Main Canvas */}
                  <div className="flex-1 p-2 flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <div
                        className="h-1.5 w-14 rounded-full"
                        style={{ backgroundColor: swatches.text }}
                      />
                      <span
                        className="inline-block h-2.5 px-1.5 rounded-full"
                        style={{ backgroundColor: swatches.positive }}
                      />
                    </div>

                    {/* Mini Card with Bar Chart */}
                    <div
                      className="flex-1 rounded-md border px-2 py-1.5 flex items-end justify-between gap-1"
                      style={{
                        backgroundColor: swatches.card,
                        borderColor: swatches.border,
                      }}
                    >
                      <div className="space-y-1 self-start">
                        <div
                          className="h-1.5 w-9 rounded-full"
                          style={{ backgroundColor: swatches.text }}
                        />
                        <div
                          className="h-1 w-6 rounded-full"
                          style={{ backgroundColor: swatches.secondaryText }}
                        />
                      </div>
                      <div className="flex items-end gap-1 h-8">
                        <span
                          className="w-2 rounded-t-sm"
                          style={{ height: '42%', backgroundColor: swatches.accent }}
                        />
                        <span
                          className="w-2 rounded-t-sm"
                          style={{ height: '72%', backgroundColor: swatches.accent }}
                        />
                        <span
                          className="w-2 rounded-t-sm"
                          style={{ height: '58%', backgroundColor: swatches.accent }}
                        />
                        <span
                          className="w-2 rounded-t-sm"
                          style={{ height: '94%', backgroundColor: swatches.accent }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Label & Description */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ivory truncate">{option.name}</div>
                    <div className="text-[11px] font-medium text-gold-light">
                      {option.modeLabel}
                    </div>
                  </div>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gold px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold-ink shrink-0">
                      <Check className="w-3 h-3" />
                      Active
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-silver-muted mt-1.5 leading-relaxed">
                  {option.description}
                </p>

                {/* Palette Swatch Strip */}
                <div className="mt-3 flex items-center gap-1.5" aria-hidden="true">
                  {[
                    swatches.canvas,
                    swatches.sidebar,
                    swatches.card,
                    swatches.text,
                    swatches.secondaryText,
                    swatches.accent,
                    swatches.positive,
                  ].map((hex, idx) => (
                    <span
                      key={`${option.id}-${hex}-${idx}`}
                      className="h-3.5 w-3.5 rounded-full border border-black/20"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Practitioner Details */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void persistProfile();
        }}
        className="tuxedo-card p-6 space-y-4"
      >
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver">
          Practitioner Header Info (Printed on Invoices)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
          <div className="md:col-span-2">
            <label className="tuxedo-label">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Jordan Taylor"
              className="tuxedo-input"
            />
          </div>
          <div className="md:col-span-2">
            <label className="tuxedo-label">Credentials (Optional)</label>
            <input
              type="text"
              value={credentials}
              onChange={(e) => setCredentials(e.target.value)}
              placeholder="e.g., RP, MSW, RSW"
              className="tuxedo-input"
            />
          </div>
          <div className="md:col-span-2">
            <label className="tuxedo-label">OCSWSSW Number (Optional)</label>
            <input
              type="text"
              value={ocswsswNumber}
              onChange={(e) => setOcswsswNumber(e.target.value)}
              placeholder="e.g., 812345"
              className="tuxedo-input font-num"
            />
          </div>
          <div className="md:col-span-6">
            <label className="tuxedo-label">Practice Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, City, Province, Postal Code"
              className="tuxedo-input"
            />
          </div>
          <div className="md:col-span-3">
            <label className="tuxedo-label">Phone Number</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g., 555-0199"
              className="tuxedo-input font-num"
            />
          </div>
          <div className="md:col-span-3">
            <label className="tuxedo-label">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g., name@practice.ca"
              className="tuxedo-input"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button type="submit" disabled={saving} className="btn-gold">
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Electronic Signature Studio */}
      <div className="tuxedo-card p-6 space-y-4">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver">
            Electronic Signature Studio
          </h2>
          <p className="text-xs text-silver-muted mt-0.5">
            Save your signature once to automatically stamp it onto exported PDF invoices (you can
            still uncheck it per invoice whenever you want to hand-sign).
          </p>
        </div>

        <SignaturePad
          initialDataUrl={signatureDataUrl}
          initialMethod={signatureMethod}
          defaultSignerName={fullName}
          onSaveSignature={(dataUrl, method) => {
            setSignatureDataUrl(dataUrl);
            setSignatureMethod(method);
            void persistProfile({ signatureDataUrl: dataUrl, signatureMethod: method });
          }}
        />
      </div>

      {/* Default PDF Export Folder */}
      <div className="tuxedo-card p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver">
            Default PDF Export Folder
          </h2>
          <span className="text-[11px] font-medium text-silver-muted">
            {hasCustomExportFolder ? 'Custom folder' : 'Default: Downloads'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            title={effectiveExportFolder}
            className="flex-1 min-w-[260px] rounded-lg bg-obsidian-recessed border border-silver/15 px-3.5 py-2.5 text-xs font-num text-silver truncate"
          >
            {effectiveExportFolder}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleChooseFolder()}
            className="btn-silver"
          >
            <FolderOpen className="w-4 h-4" />
            Change Folder
          </button>
          {hasCustomExportFolder && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleResetExportFolder()}
              className="btn-ghost"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset to Downloads
            </button>
          )}
        </div>
        <p className="text-[11px] text-silver-muted">
          {hasCustomExportFolder
            ? 'One-click PDF exports save to your selected folder. '
            : 'By default, exported invoice PDFs save directly to your system Downloads folder. '}
          PDFs auto-name cleanly as{' '}
          <span className="font-num text-silver">YYYY-MM-NNN_Agency-Name.pdf</span>.
        </p>
      </div>

      {/* Local SQLite & Backups */}
      <div className="tuxedo-card p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver flex items-center gap-2">
              <Database className="w-4 h-4 text-gold-text" />
              Local Database &amp; Backups
            </h2>
            <p className="text-xs text-silver-muted mt-1">
              All billing data is stored privately in a local SQLite database on this device. Export
              a JSON Backup Snapshot anytime to keep a copy in OneDrive or Google Drive, or transfer
              between your Windows PC and Chromebook.
            </p>
          </div>
          <div
            title={formattedLastBackupDate ?? 'No backup recorded yet'}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium shrink-0 ${
              backupReminder.isOverdue
                ? 'theme-banner-warning'
                : backupReminder.hasBackedUp
                  ? 'border-gold/30 bg-obsidian-recessed text-ivory'
                  : 'border-silver/20 bg-obsidian-recessed text-silver-muted'
            }`}
          >
            {backupReminder.isOverdue ? (
              <AlertTriangle className="w-3.5 h-3.5 theme-banner-warning-icon" />
            ) : backupReminder.hasBackedUp ? (
              <ShieldCheck className="w-3.5 h-3.5 text-gold-text" />
            ) : (
              <Clock className="w-3.5 h-3.5 text-silver-muted" />
            )}
            <span>
              {backupReminder.hasBackedUp
                ? `Last backed up ${backupReminder.relativeLabel}`
                : 'Never backed up'}
            </span>
          </div>
        </div>

        {/* 14-Day Overdue Reminder */}
        {backupReminder.isOverdue && (
          <div className="rounded-lg theme-banner-warning px-4 py-3 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 theme-banner-warning-icon shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-semibold">
                Backup reminder:{' '}
                {backupReminder.hasBackedUp
                  ? `Last backed up ${backupReminder.relativeLabel}`
                  : 'No backup created yet'}
              </p>
              <p className="opacity-90">
                You have {invoiceCount} {invoiceCount === 1 ? 'invoice' : 'invoices'} stored on this
                device. Export a JSON backup or pick an Automatic Local Backup Folder below to
                protect your records.
              </p>
            </div>
          </div>
        )}

        {/* Non-blocking Auto-Backup Warning */}
        {autoBackupStatus?.lastError && (
          <div className="rounded-lg theme-banner-warning px-4 py-3 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 theme-banner-warning-icon shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-semibold">Automatic backup snapshot could not write</p>
              <p className="opacity-90 break-words">{autoBackupStatus.lastError}</p>
              <p className="text-[11px] opacity-80">
                Your invoices were still saved locally. Reconnect the folder, pick a new folder, or
                disable automatic backups below.
              </p>
            </div>
          </div>
        )}

        {/* Automatic Local Backup Folder */}
        <div className="pt-4 border-t border-silver/15 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver">
              Automatic Local Backup Folder
            </h3>
            <span className="text-[11px] font-medium text-silver-muted">
              {hasAutoBackupFolder ? 'Active — keeps 10 rotating snapshots' : 'Disabled'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div
              title={configuredAutoBackupFolder ?? 'Automatic backups disabled'}
              className={`flex-1 min-w-[260px] rounded-lg bg-obsidian-recessed border border-silver/15 px-3.5 py-2.5 text-xs truncate ${
                hasAutoBackupFolder ? 'font-num text-silver' : 'text-silver-muted'
              }`}
            >
              {configuredAutoBackupFolder ?? 'Disabled — manual backups only'}
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleChooseAutoBackupFolder()}
              className="btn-silver"
            >
              <FolderOpen className="w-4 h-4" />
              {hasAutoBackupFolder ? 'Change Folder' : 'Choose Folder'}
            </button>
            {hasAutoBackupFolder && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDisableAutoBackup()}
                className="btn-ghost"
              >
                <X className="w-3.5 h-3.5" />
                Disable
              </button>
            )}
          </div>
          <p className="text-[11px] text-silver-muted">
            Optional: pick a local folder (such as a private synced OneDrive or Google Drive folder)
            to quietly write a rotating{' '}
            <span className="font-num text-silver">
              LicenseToBill_AutoBackup_YYYY-MM-DD_HH-mm-ss.json
            </span>{' '}
            snapshot whenever you save an invoice or change its status. Retains the 10 most recent
            auto-snapshots without touching manual backups or other files. Disabling leaves existing
            files untouched.
          </p>
          <p className="text-[11px] text-silver-muted">
            <span className="font-semibold text-silver">Privacy note:</span> JSON backup files are
            stored unencrypted and include your practitioner details, registration number, saved
            signature image, and billing history. Choose a private, account-protected folder and
            never enter client names in invoice notes.
          </p>
        </div>

        {/* Local Database Path & Manual Export/Restore */}
        <div className="pt-4 border-t border-silver/15 space-y-3">
          {appInfo && (
            <div className="rounded-lg bg-obsidian-recessed border border-silver/15 px-3.5 py-2 text-[11px] font-num text-silver-muted truncate">
              Database: {appInfo.dbPath}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void handleExportBackup()} className="btn-gold">
              <Download className="w-4 h-4" />
              Export JSON Backup
            </button>
            <button type="button" onClick={() => void handleRestoreBackup()} className="btn-silver">
              <Upload className="w-4 h-4" />
              Restore from Backup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
