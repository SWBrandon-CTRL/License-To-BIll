import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
  screen,
  session,
  shell,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildAnnualCsvFileName,
  buildAnnualReportData,
  buildAnnualSummaryPdfFileName,
  serializeAnnualCsv,
} from '../shared/annualReport';
import { buildPdfFileName, formatBillingPeriod } from '../shared/billing';
import {
  buildMonthlyReportData,
  buildMonthlySummaryPdfFileName,
} from '../shared/monthlyReport';
import {
  resolveDefaultDownloadsFolder,
  resolveEffectiveExportFolder,
} from '../shared/platformPath';
import { getThemeWindowBackground, normalizeUiTheme } from '../shared/themes';
import type {
  AgencySaveInput,
  InvoiceDraftPreviewInput,
  InvoiceSaveInput,
  InvoiceStatus,
  MonthlyTargetsInput,
  PractitionerUpdateInput,
  ReportExportResult,
} from '../shared/types';
import {
  AutoBackupService,
  resolveManualBackupDialogFolder,
} from './backup/autoBackupManager';
import { LicenseToBillDatabase } from './db/database';
import { generateAnnualSummaryPdfBytes } from './pdf/generateAnnualSummaryPdf';
import { generateInvoicePdfBytes } from './pdf/generateInvoicePdf';
import { generateMonthlySummaryPdfBytes } from './pdf/generateMonthlySummaryPdf';
import {
  renderDraftPreviewPdf,
  renderSavedInvoicePreviewPdf,
} from './pdf/previewInvoicePdf';
import {
  isAllowedNavigationUrl,
  isAllowedSessionRequestUrl,
  isApprovedFolderUpdate,
  isAuthorizedIpcSender,
  isSafeShellOpenPath,
  normalizePathForCompare,
  readValidatedBackupFile,
  resolveAllowedDevServerUrl,
} from './security';
import {
  type DisplayWorkArea,
  getWindowStatePath,
  loadWindowState,
  resolveWindowLaunchConfig,
  saveWindowState,
  WindowStateTracker,
} from './windowState';

let mainWindow: BrowserWindow | null = null;
let database: LicenseToBillDatabase | null = null;
const autoBackupService = new AutoBackupService();
const sessionExportedPaths = new Set<string>();
const approvedExportFolders = new Set<string>();
const approvedAutoBackupFolders = new Set<string>();

function handleMainFrameIpc<TArgs extends unknown[], TResult>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: TArgs) => TResult | Promise<TResult>,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isAuthorizedIpcSender(event.senderFrame, mainWindow?.webContents.mainFrame)) {
      throw new Error('Unauthorized IPC sender.');
    }
    return handler(event, ...(args as TArgs));
  });
}

function rememberExportedPath(filePath: string): void {
  sessionExportedPaths.add(normalizePathForCompare(filePath));
}

function collectKnownExportPaths(db: LicenseToBillDatabase): Set<string> {
  const known = new Set<string>(sessionExportedPaths);
  for (const invoice of db.listInvoices()) {
    if (invoice.lastExportedPath) {
      known.add(normalizePathForCompare(invoice.lastExportedPath));
    }
  }
  const lastAutoSnapshot = autoBackupService.getStatus().lastSnapshotPath;
  if (lastAutoSnapshot) {
    known.add(normalizePathForCompare(lastAutoSnapshot));
  }
  return known;
}

function getDb(): LicenseToBillDatabase {
  if (!database) {
    throw new Error('Database has not been initialized.');
  }
  return database;
}

function getDefaultExportFolder(): string {
  let downloadsPath: string | null = null;
  try {
    downloadsPath = app.getPath('downloads');
  } catch {
    downloadsPath = null;
  }
  return resolveDefaultDownloadsFolder(downloadsPath, app.getPath('home'));
}

function resolveIconPath(): string | undefined {
  const preferredExt = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const fallbackExt = process.platform === 'win32' ? 'icon.png' : 'icon.ico';
  const candidates = [
    path.join(__dirname, '..', '..', 'build', preferredExt),
    path.join(__dirname, '..', '..', 'build', fallbackExt),
    path.join(process.cwd(), 'build', preferredExt),
    path.join(process.cwd(), 'build', fallbackExt),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function createWindow(): void {
  const primaryDisplay = screen.getPrimaryDisplay();
  const displays: DisplayWorkArea[] = screen.getAllDisplays().map((display) => ({
    x: display.workArea.x,
    y: display.workArea.y,
    width: display.workArea.width,
    height: display.workArea.height,
    isPrimary: display.id === primaryDisplay.id,
  }));

  const windowStatePath = getWindowStatePath(app.getPath('userData'));
  const savedState = loadWindowState(windowStatePath);
  const practitioner = getDb().getPractitioner();
  const launchConfig = resolveWindowLaunchConfig({
    savedState,
    displays,
    theme: practitioner.theme,
  });

  const win = new BrowserWindow({
    x: launchConfig.x,
    y: launchConfig.y,
    width: launchConfig.width,
    height: launchConfig.height,
    minWidth: launchConfig.minWidth,
    minHeight: launchConfig.minHeight,
    title: 'License to Bill',
    backgroundColor: launchConfig.backgroundColor,
    icon: resolveIconPath(),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow = win;

  const windowStateTracker = new WindowStateTracker(
    {
      x: launchConfig.x,
      y: launchConfig.y,
      width: launchConfig.width,
      height: launchConfig.height,
      isMaximized: launchConfig.isMaximized,
    },
    (nextState) => {
      try {
        saveWindowState(windowStatePath, nextState);
      } catch {
        // Ignore transient filesystem errors so window interactions never crash.
      }
    },
  );

  const captureSnapshot = () => ({
    bounds: win.getNormalBounds(),
    isMaximized: win.isMaximized(),
    isMinimized: win.isMinimized(),
    isFullScreen: win.isFullScreen(),
  });

  win.on('resize', () => {
    if (!win.isDestroyed()) {
      windowStateTracker.handleBoundsChange(captureSnapshot());
    }
  });

  win.on('move', () => {
    if (!win.isDestroyed()) {
      windowStateTracker.handleBoundsChange(captureSnapshot());
    }
  });

  win.on('maximize', () => {
    if (!win.isDestroyed()) {
      windowStateTracker.handleMaximize();
    }
  });

  win.on('unmaximize', () => {
    if (!win.isDestroyed()) {
      windowStateTracker.handleUnmaximize(win.getNormalBounds());
    }
  });

  win.on('close', () => {
    if (!win.isDestroyed()) {
      windowStateTracker.handleClose(captureSnapshot());
    }
  });

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    if (launchConfig.isMaximized) {
      win.maximize();
    }
    win.show();
  });

  const initialTheme = normalizeUiTheme(practitioner.theme);
  const devServerUrl = resolveAllowedDevServerUrl(process.env.VITE_DEV_SERVER_URL, app.isPackaged);
  const distIndexPath = path.join(__dirname, '..', '..', 'dist', 'index.html');
  const allowedAppUrl = devServerUrl
    ? devServerUrl.toString()
    : pathToFileURL(distIndexPath).toString();

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedNavigationUrl(targetUrl, allowedAppUrl)) {
      event.preventDefault();
    }
  });

  if (devServerUrl) {
    const url = new URL(devServerUrl.toString());
    url.searchParams.set('theme', initialTheme);
    void win.loadURL(url.toString());
  } else {
    void win.loadFile(distIndexPath, {
      query: { theme: initialTheme },
    });
  }

  win.on('closed', () => {
    windowStateTracker.dispose();
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  handleMainFrameIpc('app:getInfo', () => ({
    dbPath: getDb().getPath(),
    defaultExportFolder: getDefaultExportFolder(),
    version: app.getVersion(),
  }));

  handleMainFrameIpc('practitioner:get', () => getDb().getPractitioner());

  handleMainFrameIpc('practitioner:update', (_event, input: PractitionerUpdateInput) => {
    const db = getDb();
    const existing = db.getPractitioner();
    if (
      !isApprovedFolderUpdate({
        requestedFolder: input.pdfExportFolder,
        currentFolder: existing.pdfExportFolder,
        approvedFolders: approvedExportFolders,
      })
    ) {
      throw new Error('PDF export folder must be chosen through the folder picker dialog.');
    }
    if (
      !isApprovedFolderUpdate({
        requestedFolder: input.autoBackupFolder,
        currentFolder: existing.autoBackupFolder,
        approvedFolders: approvedAutoBackupFolders,
      })
    ) {
      throw new Error('Automatic backup folder must be chosen through the folder picker dialog.');
    }
    const previousAutoBackupFolder = existing.autoBackupFolder;
    const updated = db.updatePractitioner(input);
    if (updated.autoBackupFolder !== previousAutoBackupFolder) {
      autoBackupService.clearError();
    }
    mainWindow?.setBackgroundColor(getThemeWindowBackground(updated.theme));
    return updated;
  });

  handleMainFrameIpc('practitioner:updateTargets', (_event, input: MonthlyTargetsInput) =>
    getDb().updateMonthlyTargets(input),
  );

  handleMainFrameIpc('agencies:list', (_event, includeArchived: boolean = true) =>
    getDb().listAgencies(includeArchived),
  );

  handleMainFrameIpc('agencies:save', (_event, input: AgencySaveInput) => {
    const db = getDb();
    const { agency, syncedDraftCount } = db.saveAgencyWithDraftSync(input);
    if (syncedDraftCount > 0) {
      autoBackupService.runIfConfigured(db);
    }
    return agency;
  });

  handleMainFrameIpc('agencies:setArchived', (_event, agencyId: number, isArchived: boolean) =>
    getDb().setAgencyArchived(agencyId, isArchived),
  );

  handleMainFrameIpc('agencies:delete', (_event, agencyId: number) =>
    getDb().deleteAgency(agencyId),
  );

  handleMainFrameIpc(
    'invoices:list',
    (
      _event,
      filters?: {
        agencyId?: number | null;
        year?: number | null;
        status?: InvoiceStatus | null;
      },
    ) => getDb().listInvoices(filters),
  );

  handleMainFrameIpc('invoices:get', (_event, invoiceId: number) => getDb().getInvoice(invoiceId));

  handleMainFrameIpc(
    'invoices:checkDuplicate',
    (
      _event,
      agencyId: number,
      billingYear: number,
      billingMonth: number,
      excludeInvoiceId?: number | null,
    ) => getDb().checkDuplicateBillingPeriod(agencyId, billingYear, billingMonth, excludeInvoiceId),
  );

  handleMainFrameIpc(
    'invoices:nextNumber',
    (_event, billingYear: number, billingMonth: number, excludeInvoiceId?: number | null) =>
      getDb().getNextInvoiceNumber(billingYear, billingMonth, excludeInvoiceId),
  );

  handleMainFrameIpc('invoices:save', (_event, input: InvoiceSaveInput) => {
    const db = getDb();
    const saved = db.saveInvoice(input);
    autoBackupService.runIfConfigured(db);
    return saved;
  });

  handleMainFrameIpc('invoices:updateStatus', (_event, invoiceId: number, status: InvoiceStatus) => {
    const db = getDb();
    const updated = db.updateInvoiceStatus(invoiceId, status);
    autoBackupService.runIfConfigured(db);
    return updated;
  });

  handleMainFrameIpc('invoices:deleteDraft', (_event, invoiceId: number) =>
    getDb().deleteDraftInvoice(invoiceId),
  );

  handleMainFrameIpc('dashboard:summary', (_event, year: number, agencyId?: number | null) =>
    getDb().getDashboardSummary(year, agencyId),
  );

  handleMainFrameIpc('dashboard:chartSeries', (_event, year: number, agencyId?: number | null) =>
    getDb().getDashboardChartSeries(year, agencyId),
  );

  handleMainFrameIpc('pdf:export', async (_event, invoiceId: number, saveAs: boolean = false) => {
    const db = getDb();
    const invoice = db.getInvoice(invoiceId);
    if (!invoice) {
      throw new Error('Invoice not found.');
    }
    const practitioner = db.getPractitioner();
    const pdfBytes = await generateInvoicePdfBytes(invoice, practitioner);
    const fileName = buildPdfFileName(invoice.invoiceNumber, invoice.agencyNameSnapshot);
    const exportDir = resolveEffectiveExportFolder(
      practitioner.pdfExportFolder,
      getDefaultExportFolder(),
    );

    if (!fs.existsSync(exportDir)) {
      fs.mkdirSync(exportDir, { recursive: true });
    }

    let targetPath: string;
    if (saveAs) {
      const result = await dialog.showSaveDialog(mainWindow ?? undefined!, {
        title: 'Export Invoice PDF',
        defaultPath: path.join(exportDir, fileName),
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
      if (result.canceled || !result.filePath) {
        return null;
      }
      targetPath = result.filePath;
    } else {
      targetPath = path.join(exportDir, fileName);
    }

    fs.writeFileSync(targetPath, Buffer.from(pdfBytes), { mode: 0o600 });
    rememberExportedPath(targetPath);
    db.recordExportedPdfPath(invoiceId, targetPath);

    return {
      filePath: targetPath,
      fileName: path.basename(targetPath),
    };
  });

  handleMainFrameIpc('pdf:previewSaved', async (_event, invoiceId: number) =>
    renderSavedInvoicePreviewPdf(getDb(), invoiceId),
  );

  handleMainFrameIpc('pdf:previewDraft', async (_event, input: InvoiceDraftPreviewInput) =>
    renderDraftPreviewPdf(getDb(), input),
  );

  const saveReportExportDialog = async (options: {
    dialogTitle: string;
    filterName: string;
    extension: 'csv' | 'pdf';
    defaultFileName: string;
    invoiceCount: number;
    writeFile: (
      filePath: string,
      practitioner: ReturnType<LicenseToBillDatabase['getPractitioner']>,
    ) => Promise<void> | void;
  }): Promise<ReportExportResult> => {
    const practitioner = getDb().getPractitioner();
    const exportDir = resolveEffectiveExportFolder(
      practitioner.pdfExportFolder,
      getDefaultExportFolder(),
    );
    if (!fs.existsSync(exportDir)) {
      fs.mkdirSync(exportDir, { recursive: true });
    }

    const result = await dialog.showSaveDialog(mainWindow ?? undefined!, {
      title: options.dialogTitle,
      defaultPath: path.join(exportDir, options.defaultFileName),
      filters: [{ name: options.filterName, extensions: [options.extension] }],
    });
    if (result.canceled || !result.filePath) {
      return { status: 'canceled' };
    }

    await options.writeFile(result.filePath, practitioner);
    rememberExportedPath(result.filePath);

    return {
      status: 'exported',
      filePath: result.filePath,
      fileName: path.basename(result.filePath),
      invoiceCount: options.invoiceCount,
    };
  };

  const handleAnnualReportExport = async (
    year: number,
    agencyId: number | null | undefined,
    options: {
      dialogTitle: string;
      filterName: string;
      extension: 'csv' | 'pdf';
      buildFileName: (reportYear: number, agencyScopeName: string | null) => string;
      writeFile: (
        filePath: string,
        report: ReturnType<typeof buildAnnualReportData>,
        practitioner: ReturnType<LicenseToBillDatabase['getPractitioner']>,
      ) => Promise<void> | void;
    },
  ): Promise<ReportExportResult> => {
    const db = getDb();
    const normalizedAgencyId = agencyId ?? null;
    const invoices = db.listInvoices({ year, agencyId: normalizedAgencyId });
    const agencyName =
      normalizedAgencyId !== null ? (db.getAgency(normalizedAgencyId)?.name ?? null) : null;
    const report = buildAnnualReportData(invoices, {
      year,
      agencyId: normalizedAgencyId,
      agencyName,
    });

    if (report.invoices.length === 0) {
      return { status: 'empty' };
    }

    return saveReportExportDialog({
      dialogTitle: options.dialogTitle,
      filterName: options.filterName,
      extension: options.extension,
      defaultFileName: options.buildFileName(year, report.agencyScopeName),
      invoiceCount: report.totals.invoiceCount,
      writeFile: (filePath, practitioner) => options.writeFile(filePath, report, practitioner),
    });
  };

  handleMainFrameIpc(
    'reports:exportAnnualCsv',
    async (_event, year: number, agencyId?: number | null) =>
      handleAnnualReportExport(year, agencyId, {
        dialogTitle: `Export ${year} Annual CSV Ledger`,
        filterName: 'CSV Spreadsheet',
        extension: 'csv',
        buildFileName: buildAnnualCsvFileName,
        writeFile: (filePath, report) => {
          fs.writeFileSync(filePath, serializeAnnualCsv(report), {
            encoding: 'utf8',
            mode: 0o600,
          });
        },
      }),
  );

  handleMainFrameIpc(
    'reports:exportAnnualSummaryPdf',
    async (_event, year: number, agencyId?: number | null) =>
      handleAnnualReportExport(year, agencyId, {
        dialogTitle: `Export ${year} Annual Earnings Summary PDF`,
        filterName: 'PDF Document',
        extension: 'pdf',
        buildFileName: buildAnnualSummaryPdfFileName,
        writeFile: async (filePath, report, practitioner) => {
          const pdfBytes = await generateAnnualSummaryPdfBytes(report, practitioner);
          fs.writeFileSync(filePath, Buffer.from(pdfBytes), { mode: 0o600 });
        },
      }),
  );

  handleMainFrameIpc(
    'reports:exportMonthlySummaryPdf',
    async (_event, year: number, month: number, agencyId?: number | null) => {
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        throw new Error('Invalid Billing Period selected for Monthly Summary export.');
      }

      const db = getDb();
      const normalizedAgencyId = agencyId ?? null;
      const invoices = db.listInvoices({ year, agencyId: normalizedAgencyId });
      const agencyName =
        normalizedAgencyId !== null ? (db.getAgency(normalizedAgencyId)?.name ?? null) : null;
      const report = buildMonthlyReportData(invoices, {
        year,
        month,
        agencyId: normalizedAgencyId,
        agencyName,
      });

      if (report.invoices.length === 0) {
        return { status: 'empty' as const };
      }

      return saveReportExportDialog({
        dialogTitle: `Export ${formatBillingPeriod(year, month)} Monthly Summary PDF`,
        filterName: 'PDF Document',
        extension: 'pdf',
        defaultFileName: buildMonthlySummaryPdfFileName(year, month, report.agencyScopeName),
        invoiceCount: report.totals.invoiceCount,
        writeFile: async (filePath, practitioner) => {
          const pdfBytes = await generateMonthlySummaryPdfBytes(report, practitioner);
          fs.writeFileSync(filePath, Buffer.from(pdfBytes), { mode: 0o600 });
        },
      });
    },
  );

  const chooseDirectory = async (title: string, defaultPath: string): Promise<string | null> => {
    const result = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      title,
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  };

  handleMainFrameIpc('dialog:chooseExportFolder', async () => {
    const practitioner = getDb().getPractitioner();
    const defaultDir = resolveEffectiveExportFolder(
      practitioner.pdfExportFolder,
      getDefaultExportFolder(),
    );
    const chosen = await chooseDirectory('Select Default PDF Export Folder', defaultDir);
    if (chosen) {
      approvedExportFolders.add(normalizePathForCompare(chosen));
    }
    return chosen;
  });

  handleMainFrameIpc('dialog:chooseAutoBackupFolder', async () => {
    const practitioner = getDb().getPractitioner();
    const defaultDir = resolveManualBackupDialogFolder(
      practitioner.autoBackupFolder,
      getDefaultExportFolder(),
    );
    const chosen = await chooseDirectory('Select Automatic Local Backup Folder', defaultDir);
    if (chosen) {
      approvedAutoBackupFolders.add(normalizePathForCompare(chosen));
    }
    return chosen;
  });

  handleMainFrameIpc('shell:openPath', async (_event, targetPath: string) => {
    if (!targetPath) return;
    const knownAllowedPaths = collectKnownExportPaths(getDb());
    if (
      !isSafeShellOpenPath(targetPath, {
        allowedExtensions: ['.pdf', '.csv'],
        knownAllowedPaths,
      })
    ) {
      throw new Error('Blocked opening disallowed file path.');
    }
    await shell.openPath(targetPath.trim());
  });

  handleMainFrameIpc('shell:showItemInFolder', (_event, targetPath: string) => {
    if (!targetPath) return;
    const knownAllowedPaths = collectKnownExportPaths(getDb());
    if (
      !isSafeShellOpenPath(targetPath, {
        allowedExtensions: ['.pdf', '.csv', '.json'],
        knownAllowedPaths,
      })
    ) {
      throw new Error('Blocked revealing disallowed file path.');
    }
    shell.showItemInFolder(targetPath.trim());
  });

  handleMainFrameIpc('backup:export', async () => {
    const db = getDb();
    const practitioner = db.getPractitioner();
    const defaultBackupDir = resolveManualBackupDialogFolder(
      practitioner.autoBackupFolder,
      getDefaultExportFolder(),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    const result = await dialog.showSaveDialog(mainWindow ?? undefined!, {
      title: 'Export License to Bill Backup',
      defaultPath: path.join(defaultBackupDir, `LicenseToBill_Backup_${stamp}.json`),
      filters: [{ name: 'License to Bill Backup (JSON)', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) {
      return null;
    }
    const backupTimestamp = new Date().toISOString();
    const payload = db.exportBackupPayload(backupTimestamp);
    fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    rememberExportedPath(result.filePath);
    db.recordLastBackupAt(backupTimestamp);
    return result.filePath;
  });

  handleMainFrameIpc('backup:restore', async () => {
    const db = getDb();
    const practitioner = db.getPractitioner();
    const defaultBackupDir = resolveManualBackupDialogFolder(
      practitioner.autoBackupFolder,
      getDefaultExportFolder(),
    );
    const result = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      title: 'Restore License to Bill Backup',
      defaultPath: defaultBackupDir,
      filters: [{ name: 'License to Bill Backup (JSON)', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { restored: false, invoiceCount: 0, agencyCount: 0 };
    }
    const parsed = readValidatedBackupFile(result.filePaths[0]);
    const stats = db.restoreBackupPayload(parsed);
    autoBackupService.clearError();
    mainWindow?.setBackgroundColor(getThemeWindowBackground(db.getPractitioner().theme));
    return { restored: true, ...stats };
  });

  handleMainFrameIpc('backup:getAutoStatus', () => autoBackupService.getStatus());
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('app.licensetobill');
    }
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });
    session.defaultSession.setPermissionCheckHandler(() => false);
    const devServerUrl = resolveAllowedDevServerUrl(process.env.VITE_DEV_SERVER_URL, app.isPackaged);
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: !isAllowedSessionRequestUrl(details.url, devServerUrl) });
    });

    const dbPath = path.join(app.getPath('userData'), 'license-to-bill.sqlite');
    database = await LicenseToBillDatabase.open(dbPath);
    registerIpcHandlers();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      database?.close();
      app.quit();
    }
  });
}
