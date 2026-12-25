export type BillingType = 'hourly' | 'flat';

export type InvoiceStatus = 'Draft' | 'Sent' | 'Paid';

export type SignatureMethod = 'draw' | 'type' | 'upload';

export type UiTheme = 'tuxedo' | 'dossier' | 'silver-birch';

export interface Practitioner {
  id: number;
  fullName: string;
  credentials: string;
  ocswsswNumber: string;
  address: string;
  phone: string;
  email: string;
  signatureDataUrl: string | null;
  signatureMethod: SignatureMethod | null;
  pdfExportFolder: string | null;
  autoBackupFolder: string | null;
  lastBackupAt: string | null;
  theme: UiTheme;
  monthlyNetTargetCents: number | null;
  monthlyHoursTarget: number | null;
  updatedAt: string;
}

export interface MonthlyTargetsInput {
  monthlyNetTargetCents: number | null;
  monthlyHoursTarget: number | null;
}

export interface PractitionerUpdateInput {
  fullName: string;
  credentials: string;
  ocswsswNumber: string;
  address: string;
  phone: string;
  email: string;
  signatureDataUrl: string | null;
  signatureMethod: SignatureMethod | null;
  pdfExportFolder: string | null;
  autoBackupFolder?: string | null;
  theme?: UiTheme;
  monthlyNetTargetCents?: number | null;
  monthlyHoursTarget?: number | null;
}

export interface Signatory {
  id: number;
  agencyId: number;
  label: string;
  title: string;
  sortOrder: number;
}

export interface SignatoryInput {
  id?: number;
  label: string;
  title: string;
}

export interface RateTier {
  id: number;
  agencyId: number;
  name: string;
  billingType: BillingType;
  grossRateCents: number;
  payoutSplitOverride: number | null;
  isArchived: boolean;
  sortOrder: number;
}

export interface RateTierInput {
  id?: number;
  name: string;
  billingType: BillingType;
  grossRateCents: number;
  payoutSplitOverride: number | null;
  isArchived?: boolean;
}

export interface Agency {
  id: number;
  name: string;
  address: string;
  email: string;
  notes: string;
  defaultPayoutSplit: number;
  taxEnabled: boolean;
  taxLabel: string;
  taxRatePercent: number;
  taxNumber: string;
  taxSetAsidePercent: number | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  rateTiers: RateTier[];
  signatories: Signatory[];
}

export interface AgencySaveInput {
  id?: number;
  name: string;
  address: string;
  email: string;
  notes: string;
  defaultPayoutSplit: number;
  taxEnabled: boolean;
  taxLabel: string;
  taxRatePercent: number;
  taxNumber: string;
  taxSetAsidePercent?: number | null;
  rateTiers: RateTierInput[];
  signatories: SignatoryInput[];
}

export interface InvoiceSignatorySnapshot {
  label: string;
  title: string;
}

export interface InvoiceLineItem {
  id: number;
  invoiceId: number;
  rateTierId: number | null;
  rateTierName: string;
  serviceNote: string;
  billingType: BillingType;
  quantity: number;
  grossRateCents: number;
  payoutSplitPercent: number;
  netRateCents: number;
  grossBilledCents: number;
  netEarningsCents: number;
  sortOrder: number;
}

export interface InvoiceLineItemInput {
  rateTierId: number | null;
  rateTierName: string;
  serviceNote: string;
  billingType: BillingType;
  quantity: number;
  grossRateCents: number;
  payoutSplitPercent: number;
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  agencyId: number;
  agencyNameSnapshot: string;
  agencyAddressSnapshot: string;
  agencyEmailSnapshot: string;
  billingYear: number;
  billingMonth: number;
  issueDate: string;
  paymentTerms: string;
  notes: string;
  status: InvoiceStatus;
  includePractitionerSignature: boolean;
  taxEnabled: boolean;
  taxLabel: string;
  taxRatePercent: number;
  taxNumber: string;
  totalHours: number;
  grossBilledCents: number;
  netEarningsCents: number;
  taxCents: number;
  invoiceTotalCents: number;
  signatoriesSnapshot: InvoiceSignatorySnapshot[];
  practitionerSnapshotLocked: boolean;
  practitionerNameSnapshot: string | null;
  practitionerCredentialsSnapshot: string | null;
  practitionerOcswsswSnapshot: string | null;
  practitionerAddressSnapshot: string | null;
  practitionerPhoneSnapshot: string | null;
  practitionerEmailSnapshot: string | null;
  practitionerSignatureSnapshot: string | null;
  lineItems: InvoiceLineItem[];
  lastExportedPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceSaveInput {
  id?: number;
  invoiceNumber?: string;
  agencyId: number;
  billingYear: number;
  billingMonth: number;
  issueDate: string;
  paymentTerms: string;
  notes: string;
  includePractitionerSignature: boolean;
  lineItems: InvoiceLineItemInput[];
}

export type InvoiceDraftPreviewInput = InvoiceSaveInput;

export interface MonthlyEarningsPoint {
  month: number;
  label: string;
  netEarningsCents: number;
  totalHours: number;
  invoiceCount: number;
  paidNetCents: number;
  sentNetCents: number;
  draftNetCents: number;
  paidHours: number;
  sentHours: number;
  draftHours: number;
}

export interface DashboardChartSeries {
  year: number;
  agencyId: number | null;
  monthlySeries: MonthlyEarningsPoint[];
  priorYearSeries: MonthlyEarningsPoint[];
  hasPriorYearData: boolean;
}

export interface DashboardTaxSetAsideSummary {
  hasConfiguredRate: boolean;
  currentMonthReserveCents: number;
  currentMonthTakeHomeCents: number;
  currentMonthEffectiveRatePercent: number;
  ytdReserveCents: number;
  ytdTakeHomeCents: number;
  effectiveRatePercent: number;
}

export interface DashboardSummary {
  year: number;
  agencyId: number | null;
  currentYear: number;
  currentMonth: number;
  currentMonthNetCents: number;
  currentMonthPaidNetCents: number;
  currentMonthHours: number;
  ytdNetCents: number;
  ytdHours: number;
  pendingSentCents: number;
  paidYtdNetCents: number;
  availableYears: number[];
  monthlySeries: MonthlyEarningsPoint[];
  priorYearSeries: MonthlyEarningsPoint[];
  hasPriorYearData: boolean;
  monthlyNetTargetCents: number | null;
  monthlyHoursTarget: number | null;
  recentInvoices: Invoice[];
  taxSetAside: DashboardTaxSetAsideSummary;
}

export interface PdfExportResult {
  filePath: string;
  fileName: string;
}

export interface EmailInvoiceResult {
  openedMailClient: boolean;
  fileRevealed: boolean;
  fileMissing: boolean;
}

export type ReportExportKind = 'csv' | 'pdf' | 'monthly-pdf';

export type ReportExportResult =
  | { status: 'exported'; filePath: string; fileName: string; invoiceCount: number }
  | { status: 'empty' }
  | { status: 'canceled' };

export type AnnualReportExportResult = ReportExportResult;

export type MonthlyReportExportResult = ReportExportResult;

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  appName: 'License to Bill';
  practitioner: Practitioner;
  agencies: Agency[];
  invoices: Invoice[];
}

export interface AutoBackupStatus {
  lastAttemptAt: string | null;
  lastError: string | null;
  lastSnapshotPath: string | null;
}

export interface AppInfo {
  dbPath: string;
  defaultExportFolder: string;
  version: string;
}

export interface LicenseToBillApi {
  getAppInfo: () => Promise<AppInfo>;
  getPractitioner: () => Promise<Practitioner>;
  updatePractitioner: (input: PractitionerUpdateInput) => Promise<Practitioner>;
  updateMonthlyTargets: (input: MonthlyTargetsInput) => Promise<Practitioner>;
  listAgencies: (includeArchived?: boolean) => Promise<Agency[]>;
  saveAgency: (input: AgencySaveInput) => Promise<Agency>;
  setAgencyArchived: (agencyId: number, isArchived: boolean) => Promise<Agency>;
  deleteAgency: (agencyId: number) => Promise<void>;
  listInvoices: (filters?: {
    agencyId?: number | null;
    year?: number | null;
    status?: InvoiceStatus | null;
  }) => Promise<Invoice[]>;
  getInvoice: (invoiceId: number) => Promise<Invoice | null>;
  checkDuplicateBillingPeriod: (
    agencyId: number,
    billingYear: number,
    billingMonth: number,
    excludeInvoiceId?: number | null,
  ) => Promise<Invoice[]>;
  getNextInvoiceNumber: (
    billingYear: number,
    billingMonth: number,
    excludeInvoiceId?: number | null,
  ) => Promise<string>;
  saveInvoice: (input: InvoiceSaveInput) => Promise<Invoice>;
  updateInvoiceStatus: (invoiceId: number, status: InvoiceStatus) => Promise<Invoice>;
  deleteDraftInvoice: (invoiceId: number) => Promise<void>;
  getDashboardSummary: (year: number, agencyId?: number | null) => Promise<DashboardSummary>;
  getDashboardChartSeries: (
    year: number,
    agencyId?: number | null,
  ) => Promise<DashboardChartSeries>;
  exportInvoicePdf: (invoiceId: number, saveAs?: boolean) => Promise<PdfExportResult | null>;
  previewSavedInvoicePdf: (invoiceId: number) => Promise<Uint8Array>;
  previewDraftInvoicePdf: (input: InvoiceDraftPreviewInput) => Promise<Uint8Array>;
  exportAnnualCsv: (year: number, agencyId?: number | null) => Promise<AnnualReportExportResult>;
  exportAnnualSummaryPdf: (
    year: number,
    agencyId?: number | null,
  ) => Promise<AnnualReportExportResult>;
  exportMonthlySummaryPdf: (
    year: number,
    month: number,
    agencyId?: number | null,
  ) => Promise<MonthlyReportExportResult>;
  chooseExportFolder: () => Promise<string | null>;
  chooseAutoBackupFolder: () => Promise<string | null>;
  openPath: (targetPath: string) => Promise<void>;
  showItemInFolder: (targetPath: string) => Promise<void>;
  exportBackup: () => Promise<string | null>;
  restoreBackup: () => Promise<{ restored: boolean; invoiceCount: number; agencyCount: number }>;
  getAutoBackupStatus: () => Promise<AutoBackupStatus>;
}
