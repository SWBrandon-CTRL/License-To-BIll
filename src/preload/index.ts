import { contextBridge, ipcRenderer } from 'electron';
import type {
  AgencySaveInput,
  InvoiceDraftPreviewInput,
  InvoiceSaveInput,
  InvoiceStatus,
  LicenseToBillApi,
  MonthlyTargetsInput,
  PractitionerUpdateInput,
} from '../shared/types';

const api: LicenseToBillApi = {
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  getPractitioner: () => ipcRenderer.invoke('practitioner:get'),
  updatePractitioner: (input: PractitionerUpdateInput) =>
    ipcRenderer.invoke('practitioner:update', input),
  updateMonthlyTargets: (input: MonthlyTargetsInput) =>
    ipcRenderer.invoke('practitioner:updateTargets', input),
  listAgencies: (includeArchived = true) => ipcRenderer.invoke('agencies:list', includeArchived),
  saveAgency: (input: AgencySaveInput) => ipcRenderer.invoke('agencies:save', input),
  setAgencyArchived: (agencyId: number, isArchived: boolean) =>
    ipcRenderer.invoke('agencies:setArchived', agencyId, isArchived),
  deleteAgency: (agencyId: number) => ipcRenderer.invoke('agencies:delete', agencyId),
  listInvoices: (filters?: {
    agencyId?: number | null;
    year?: number | null;
    status?: InvoiceStatus | null;
  }) => ipcRenderer.invoke('invoices:list', filters),
  getInvoice: (invoiceId: number) => ipcRenderer.invoke('invoices:get', invoiceId),
  checkDuplicateBillingPeriod: (
    agencyId: number,
    billingYear: number,
    billingMonth: number,
    excludeInvoiceId?: number | null,
  ) =>
    ipcRenderer.invoke(
      'invoices:checkDuplicate',
      agencyId,
      billingYear,
      billingMonth,
      excludeInvoiceId,
    ),
  getNextInvoiceNumber: (
    billingYear: number,
    billingMonth: number,
    excludeInvoiceId?: number | null,
  ) => ipcRenderer.invoke('invoices:nextNumber', billingYear, billingMonth, excludeInvoiceId),
  saveInvoice: (input: InvoiceSaveInput) => ipcRenderer.invoke('invoices:save', input),
  updateInvoiceStatus: (invoiceId: number, status: InvoiceStatus) =>
    ipcRenderer.invoke('invoices:updateStatus', invoiceId, status),
  deleteDraftInvoice: (invoiceId: number) => ipcRenderer.invoke('invoices:deleteDraft', invoiceId),
  getDashboardSummary: (year: number, agencyId?: number | null) =>
    ipcRenderer.invoke('dashboard:summary', year, agencyId),
  getDashboardChartSeries: (year: number, agencyId?: number | null) =>
    ipcRenderer.invoke('dashboard:chartSeries', year, agencyId),
  exportInvoicePdf: (invoiceId: number, saveAs = false) =>
    ipcRenderer.invoke('pdf:export', invoiceId, saveAs),
  previewSavedInvoicePdf: (invoiceId: number) =>
    ipcRenderer.invoke('pdf:previewSaved', invoiceId),
  previewDraftInvoicePdf: (input: InvoiceDraftPreviewInput) =>
    ipcRenderer.invoke('pdf:previewDraft', input),
  exportAnnualCsv: (year: number, agencyId?: number | null) =>
    ipcRenderer.invoke('reports:exportAnnualCsv', year, agencyId),
  exportAnnualSummaryPdf: (year: number, agencyId?: number | null) =>
    ipcRenderer.invoke('reports:exportAnnualSummaryPdf', year, agencyId),
  exportMonthlySummaryPdf: (year: number, month: number, agencyId?: number | null) =>
    ipcRenderer.invoke('reports:exportMonthlySummaryPdf', year, month, agencyId),
  chooseExportFolder: () => ipcRenderer.invoke('dialog:chooseExportFolder'),
  chooseAutoBackupFolder: () => ipcRenderer.invoke('dialog:chooseAutoBackupFolder'),
  openPath: (targetPath: string) => ipcRenderer.invoke('shell:openPath', targetPath),
  showItemInFolder: (targetPath: string) => ipcRenderer.invoke('shell:showItemInFolder', targetPath),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  getAutoBackupStatus: () => ipcRenderer.invoke('backup:getAutoStatus'),
};

contextBridge.exposeInMainWorld('licenseToBill', api);
