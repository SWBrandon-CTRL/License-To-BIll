import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { getAgencyDeleteBlockerMessage } from '../../shared/agencyLifecycle';
import {
  buildSignatoriesSnapshot,
  clampSplitPercent,
  computeInvoiceTotals,
  type ComputedLineItem,
  extractInvoiceNumberSequence,
  formatInvoiceNumber,
  formatLocalIsoDate,
  MONTH_SHORT_NAMES,
  normalizeTaxSetAsidePercent,
  resolveDraftInvoiceNumber,
  resolveDraftTaxSnapshot,
  roundQuantity,
} from '../../shared/billing';
import {
  isAllowedExportedPdfPath,
  isAllowedExportedPdfPathAnyOs,
  isValidLocalFolderPathAnyOs,
  resolveBackupExportFolder,
} from '../../shared/platformPath';
import { DEFAULT_UI_THEME, normalizeUiTheme } from '../../shared/themes';
import { sanitizeSignatureDataUrl } from '../security';
import type {
  Agency,
  AgencySaveInput,
  BackupPayload,
  BillingType,
  DashboardChartSeries,
  DashboardSummary,
  DashboardTaxSetAsideSummary,
  Invoice,
  InvoiceLineItem,
  InvoiceLineItemInput,
  InvoiceSaveInput,
  InvoiceSignatorySnapshot,
  InvoiceStatus,
  MonthlyEarningsPoint,
  MonthlyTargetsInput,
  Practitioner,
  PractitionerUpdateInput,
  RateTier,
  Signatory,
  SignatureMethod,
} from '../../shared/types';

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function resolveSqlWasmPath(): string {
  const candidates = [
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(__dirname, '..', '..', '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resourcesPath) {
    candidates.unshift(
      path.join(resourcesPath, 'app.asar', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
      path.join(resourcesPath, 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    );
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return require.resolve('sql.js/dist/sql-wasm.wasm');
}

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const wasmPath = resolveSqlWasmPath();
    const wasmBuf = fs.readFileSync(wasmPath);
    const wasmBinary = wasmBuf.buffer.slice(
      wasmBuf.byteOffset,
      wasmBuf.byteOffset + wasmBuf.byteLength,
    );
    sqlJsPromise = initSqlJs({ wasmBinary });
  }
  return sqlJsPromise;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeConfiguredFolderPath(folderPath: string | null | undefined): string | null {
  if (folderPath === null || folderPath === undefined) {
    return null;
  }
  const trimmed = folderPath.trim();
  if (!trimmed) {
    return null;
  }
  if (!isValidLocalFolderPathAnyOs(trimmed)) {
    throw new Error('Folder path must be a local absolute path (network shares and relative traversal are not allowed).');
  }
  return trimmed;
}

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeMonthlyNetTargetCents(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

function normalizeMonthlyHoursTarget(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  const rounded = roundQuantity(num);
  return rounded > 0 ? rounded : null;
}

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS practitioner (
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
  invoice_prefix TEXT NOT NULL DEFAULT 'LTB',
  monthly_net_target_cents INTEGER,
  monthly_hours_target REAL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agencies (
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
  tax_set_aside_percent REAL,
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_tiers (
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

CREATE TABLE IF NOT EXISTS signatories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agency_id INTEGER NOT NULL,
  label TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invoices (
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
  practitioner_name_snapshot TEXT,
  practitioner_credentials_snapshot TEXT,
  practitioner_ocswssw_snapshot TEXT,
  practitioner_address_snapshot TEXT,
  practitioner_phone_snapshot TEXT,
  practitioner_email_snapshot TEXT,
  practitioner_signature_snapshot TEXT,
  practitioner_snapshot_locked INTEGER NOT NULL DEFAULT 0,
  last_exported_path TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (agency_id) REFERENCES agencies(id)
);

CREATE TABLE IF NOT EXISTS invoice_line_items (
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

CREATE INDEX IF NOT EXISTS idx_invoices_period ON invoices(billing_year, billing_month);
CREATE INDEX IF NOT EXISTS idx_invoices_agency ON invoices(agency_id);
CREATE INDEX IF NOT EXISTS idx_rate_tiers_agency ON rate_tiers(agency_id);
CREATE INDEX IF NOT EXISTS idx_signatories_agency ON signatories(agency_id);
CREATE INDEX IF NOT EXISTS idx_line_items_invoice ON invoice_line_items(invoice_id);
`;

type SqlRow = Record<string, unknown>;

export class LicenseToBillDatabase {
  private db: Database;
  private readonly dbPath: string;

  private constructor(db: Database, dbPath: string) {
    this.db = db;
    this.dbPath = dbPath;
  }

  static async open(dbPath: string): Promise<LicenseToBillDatabase> {
    const SQL = await getSqlJs();
    let db: Database;

    if (dbPath !== ':memory:' && fs.existsSync(dbPath)) {
      const fileBuffer = fs.readFileSync(dbPath);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
    }

    const instance = new LicenseToBillDatabase(db, dbPath);
    instance.initializeSchemaAndSeed();
    return instance;
  }

  close(): void {
    this.db.close();
  }

  getPath(): string {
    return this.dbPath;
  }

  private persist(): void {
    if (this.dbPath === ':memory:') {
      return;
    }
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const data = this.db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data), { mode: 0o600 });
    fs.renameSync(tmpPath, this.dbPath);
  }

  private queryAll(sql: string, params: unknown[] = []): SqlRow[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params as (string | number | null | Uint8Array)[]);
      const rows: SqlRow[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  private queryOne(sql: string, params: unknown[] = []): SqlRow | null {
    const rows = this.queryAll(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  private run(sql: string, params: unknown[] = []): void {
    this.db.run(sql, params as (string | number | null | Uint8Array)[]);
  }

  private lastInsertId(): number {
    const row = this.queryOne('SELECT last_insert_rowid() AS id');
    return Number(row?.id ?? 0);
  }

  private initializeSchemaAndSeed(): void {
    this.db.exec(SCHEMA_SQL);
    const practitionerColumns = this.queryAll('PRAGMA table_info(practitioner)');
    const practitionerColumnNames = new Set(
      practitionerColumns.map((col) => String(col.name ?? '')),
    );
    let migrated = false;
    if (!practitionerColumnNames.has('ocswssw_number')) {
      this.run("ALTER TABLE practitioner ADD COLUMN ocswssw_number TEXT NOT NULL DEFAULT ''");
      migrated = true;
    }
    if (!practitionerColumnNames.has('auto_backup_folder')) {
      this.run('ALTER TABLE practitioner ADD COLUMN auto_backup_folder TEXT');
      migrated = true;
    }
    if (!practitionerColumnNames.has('last_backup_at')) {
      this.run('ALTER TABLE practitioner ADD COLUMN last_backup_at TEXT');
      migrated = true;
    }
    if (!practitionerColumnNames.has('theme')) {
      this.run(
        "ALTER TABLE practitioner ADD COLUMN theme TEXT NOT NULL DEFAULT 'tuxedo' CHECK (theme IN ('tuxedo', 'dossier', 'silver-birch'))",
      );
      migrated = true;
    }
    if (!practitionerColumnNames.has('invoice_prefix')) {
      this.run("ALTER TABLE practitioner ADD COLUMN invoice_prefix TEXT NOT NULL DEFAULT 'LTB'");
      migrated = true;
    }
    if (!practitionerColumnNames.has('monthly_net_target_cents')) {
      this.run('ALTER TABLE practitioner ADD COLUMN monthly_net_target_cents INTEGER');
      migrated = true;
    }
    if (!practitionerColumnNames.has('monthly_hours_target')) {
      this.run('ALTER TABLE practitioner ADD COLUMN monthly_hours_target REAL');
      migrated = true;
    }

    const agencyColumns = this.queryAll('PRAGMA table_info(agencies)');
    const agencyColumnNames = new Set(agencyColumns.map((col) => String(col.name ?? '')));
    if (!agencyColumnNames.has('tax_set_aside_percent')) {
      this.run('ALTER TABLE agencies ADD COLUMN tax_set_aside_percent REAL');
      migrated = true;
    }

    const invoiceColumns = this.queryAll('PRAGMA table_info(invoices)');
    const invoiceColumnNames = new Set(invoiceColumns.map((col) => String(col.name ?? '')));
    const invoiceSnapshotColumns: Array<[string, string]> = [
      ['practitioner_name_snapshot', 'TEXT'],
      ['practitioner_credentials_snapshot', 'TEXT'],
      ['practitioner_ocswssw_snapshot', 'TEXT'],
      ['practitioner_address_snapshot', 'TEXT'],
      ['practitioner_phone_snapshot', 'TEXT'],
      ['practitioner_email_snapshot', 'TEXT'],
      ['practitioner_signature_snapshot', 'TEXT'],
      ['practitioner_snapshot_locked', 'INTEGER NOT NULL DEFAULT 0'],
    ];
    for (const [colName, colDef] of invoiceSnapshotColumns) {
      if (!invoiceColumnNames.has(colName)) {
        this.run(`ALTER TABLE invoices ADD COLUMN ${colName} ${colDef}`);
        migrated = true;
      }
    }

    const existing = this.queryOne('SELECT id FROM practitioner WHERE id = 1');
    if (!existing) {
      const ts = nowIso();
      this.run(
        `INSERT INTO practitioner (
          id, full_name, credentials, ocswssw_number, address, phone, email, signature_data_url, signature_method, pdf_export_folder, theme, updated_at
        ) VALUES (1, '', '', '', '', '', '', NULL, NULL, NULL, ?, ?)`,
        [DEFAULT_UI_THEME, ts],
      );
      migrated = true;
    }

    const unbackfilled = this.queryOne(
      "SELECT COUNT(*) AS cnt FROM invoices WHERE status IN ('Sent', 'Paid') AND practitioner_snapshot_locked = 0",
    );
    if (Number(unbackfilled?.cnt ?? 0) > 0) {
      const prac = this.getPractitioner();
      this.run(
        `UPDATE invoices
         SET practitioner_name_snapshot = ?,
             practitioner_credentials_snapshot = ?,
             practitioner_ocswssw_snapshot = ?,
             practitioner_address_snapshot = ?,
             practitioner_phone_snapshot = ?,
             practitioner_email_snapshot = ?,
             practitioner_signature_snapshot = ?,
             practitioner_snapshot_locked = 1
         WHERE status IN ('Sent', 'Paid') AND practitioner_snapshot_locked = 0`,
        [
          prac.fullName,
          prac.credentials,
          prac.ocswsswNumber,
          prac.address,
          prac.phone,
          prac.email,
          prac.signatureDataUrl,
        ],
      );
      migrated = true;
    }

    if (migrated) {
      this.persist();
    }
  }

  getPractitioner(): Practitioner {
    const row = this.queryOne('SELECT * FROM practitioner WHERE id = 1');
    if (!row) {
      throw new Error('Practitioner record is missing.');
    }
    return {
      id: Number(row.id),
      fullName: String(row.full_name ?? ''),
      credentials: String(row.credentials ?? ''),
      ocswsswNumber: String(row.ocswssw_number ?? ''),
      address: String(row.address ?? ''),
      phone: String(row.phone ?? ''),
      email: String(row.email ?? ''),
      signatureDataUrl: row.signature_data_url ? String(row.signature_data_url) : null,
      signatureMethod: row.signature_method ? (String(row.signature_method) as SignatureMethod) : null,
      pdfExportFolder: row.pdf_export_folder ? String(row.pdf_export_folder) : null,
      autoBackupFolder: row.auto_backup_folder ? String(row.auto_backup_folder) : null,
      lastBackupAt: row.last_backup_at ? String(row.last_backup_at) : null,
      theme: normalizeUiTheme(row.theme),
      monthlyNetTargetCents: normalizeMonthlyNetTargetCents(row.monthly_net_target_cents),
      monthlyHoursTarget: normalizeMonthlyHoursTarget(row.monthly_hours_target),
      updatedAt: String(row.updated_at ?? ''),
    };
  }

  updatePractitioner(input: PractitionerUpdateInput): Practitioner {
    const ts = nowIso();
    const existing = this.getPractitioner();
    const safeSignatureDataUrl = sanitizeSignatureDataUrl(input.signatureDataUrl, { strict: true });
    const safeSignatureMethod = safeSignatureDataUrl ? input.signatureMethod : null;
    const safePdfExportFolder = normalizeConfiguredFolderPath(input.pdfExportFolder);
    const nextAutoBackupFolder =
      input.autoBackupFolder !== undefined
        ? normalizeConfiguredFolderPath(input.autoBackupFolder)
        : existing.autoBackupFolder;
    const nextTheme =
      input.theme !== undefined ? normalizeUiTheme(input.theme) : existing.theme;
    const nextMonthlyNetTargetCents =
      input.monthlyNetTargetCents !== undefined
        ? normalizeMonthlyNetTargetCents(input.monthlyNetTargetCents)
        : existing.monthlyNetTargetCents;
    const nextMonthlyHoursTarget =
      input.monthlyHoursTarget !== undefined
        ? normalizeMonthlyHoursTarget(input.monthlyHoursTarget)
        : existing.monthlyHoursTarget;
    this.run(
      `UPDATE practitioner
       SET full_name = ?, credentials = ?, ocswssw_number = ?, address = ?, phone = ?, email = ?,
           signature_data_url = ?, signature_method = ?, pdf_export_folder = ?, auto_backup_folder = ?,
           theme = ?, monthly_net_target_cents = ?, monthly_hours_target = ?, updated_at = ?
       WHERE id = 1`,
      [
        input.fullName.trim(),
        input.credentials.trim(),
        (input.ocswsswNumber ?? '').trim(),
        input.address.trim(),
        input.phone.trim(),
        input.email.trim(),
        safeSignatureDataUrl,
        safeSignatureMethod,
        safePdfExportFolder,
        nextAutoBackupFolder,
        nextTheme,
        nextMonthlyNetTargetCents,
        nextMonthlyHoursTarget,
        ts,
      ],
    );
    this.persist();
    return this.getPractitioner();
  }

  updateMonthlyTargets(input: MonthlyTargetsInput): Practitioner {
    const ts = nowIso();
    const nextNetTarget = normalizeMonthlyNetTargetCents(input.monthlyNetTargetCents);
    const nextHoursTarget = normalizeMonthlyHoursTarget(input.monthlyHoursTarget);
    this.run(
      `UPDATE practitioner
       SET monthly_net_target_cents = ?, monthly_hours_target = ?, updated_at = ?
       WHERE id = 1`,
      [nextNetTarget, nextHoursTarget, ts],
    );
    this.persist();
    return this.getPractitioner();
  }

  recordLastBackupAt(isoTimestamp: string = nowIso()): Practitioner {
    const trimmed = isoTimestamp.trim() || nowIso();
    this.run('UPDATE practitioner SET last_backup_at = ? WHERE id = 1', [trimmed]);
    this.persist();
    return this.getPractitioner();
  }

  private mapRateTier(row: SqlRow): RateTier {
    return {
      id: Number(row.id),
      agencyId: Number(row.agency_id),
      name: String(row.name),
      billingType: String(row.billing_type) as BillingType,
      grossRateCents: Number(row.gross_rate_cents),
      payoutSplitOverride:
        row.payout_split_override === null || row.payout_split_override === undefined
          ? null
          : Number(row.payout_split_override),
      isArchived: Number(row.is_archived) === 1,
      sortOrder: Number(row.sort_order),
    };
  }

  private mapSignatory(row: SqlRow): Signatory {
    return {
      id: Number(row.id),
      agencyId: Number(row.agency_id),
      label: String(row.label),
      title: String(row.title ?? ''),
      sortOrder: Number(row.sort_order),
    };
  }

  private hydrateAgency(row: SqlRow): Agency {
    const agencyId = Number(row.id);
    const rateTiers = this.queryAll(
      'SELECT * FROM rate_tiers WHERE agency_id = ? ORDER BY is_archived ASC, sort_order ASC, id ASC',
      [agencyId],
    ).map((r) => this.mapRateTier(r));
    const signatories = this.queryAll(
      'SELECT * FROM signatories WHERE agency_id = ? ORDER BY sort_order ASC, id ASC',
      [agencyId],
    ).map((r) => this.mapSignatory(r));

    return {
      id: agencyId,
      name: String(row.name),
      address: String(row.address ?? ''),
      email: String(row.email ?? ''),
      notes: String(row.notes ?? ''),
      defaultPayoutSplit: Number(row.default_payout_split),
      taxEnabled: Number(row.tax_enabled) === 1,
      taxLabel: String(row.tax_label ?? 'HST'),
      taxRatePercent: Number(row.tax_rate_percent ?? 13),
      taxNumber: String(row.tax_number ?? ''),
      taxSetAsidePercent: normalizeTaxSetAsidePercent(
        row.tax_set_aside_percent === null || row.tax_set_aside_percent === undefined
          ? null
          : Number(row.tax_set_aside_percent),
      ),
      isArchived: Number(row.is_archived) === 1,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      rateTiers,
      signatories,
    };
  }

  listAgencies(includeArchived = true): Agency[] {
    const sql = includeArchived
      ? 'SELECT * FROM agencies ORDER BY is_archived ASC, name COLLATE NOCASE ASC'
      : 'SELECT * FROM agencies WHERE is_archived = 0 ORDER BY name COLLATE NOCASE ASC';
    return this.queryAll(sql).map((r) => this.hydrateAgency(r));
  }

  getAgency(agencyId: number): Agency | null {
    const row = this.queryOne('SELECT * FROM agencies WHERE id = ?', [agencyId]);
    return row ? this.hydrateAgency(row) : null;
  }

  saveAgency(input: AgencySaveInput): Agency {
    return this.saveAgencyWithDraftSync(input).agency;
  }

  saveAgencyWithDraftSync(input: AgencySaveInput): { agency: Agency; syncedDraftCount: number } {
    const name = input.name.trim();
    if (!name) {
      throw new Error('Agency name is required.');
    }
    const ts = nowIso();
    const trimmedAddress = input.address.trim();
    const trimmedEmail = input.email.trim();
    const trimmedNotes = input.notes.trim();
    const defaultSplit = clampSplitPercent(input.defaultPayoutSplit);
    const taxEnabled = Boolean(input.taxEnabled);
    const taxLabel = input.taxLabel.trim() || 'HST';
    const taxRate = Math.max(0, Math.min(100, Number(input.taxRatePercent) || 0));
    const taxNumber = input.taxNumber.trim();

    let agencyId: number;
    let syncedDraftCount = 0;
    this.db.run('BEGIN TRANSACTION');
    try {
      if (input.id) {
        agencyId = input.id;
        let nextTaxSetAsidePercent: number | null;
        if (input.taxSetAsidePercent !== undefined) {
          nextTaxSetAsidePercent = normalizeTaxSetAsidePercent(input.taxSetAsidePercent);
        } else {
          const existingRow = this.queryOne(
            'SELECT tax_set_aside_percent FROM agencies WHERE id = ?',
            [agencyId],
          );
          nextTaxSetAsidePercent = normalizeTaxSetAsidePercent(
            existingRow?.tax_set_aside_percent === null ||
              existingRow?.tax_set_aside_percent === undefined
              ? null
              : Number(existingRow.tax_set_aside_percent),
          );
        }
        this.run(
          `UPDATE agencies
           SET name = ?, address = ?, email = ?, notes = ?,
               default_payout_split = ?, tax_enabled = ?, tax_label = ?,
               tax_rate_percent = ?, tax_number = ?, tax_set_aside_percent = ?, updated_at = ?
           WHERE id = ?`,
          [
            name,
            trimmedAddress,
            trimmedEmail,
            trimmedNotes,
            defaultSplit,
            taxEnabled ? 1 : 0,
            taxLabel,
            taxRate,
            taxNumber,
            nextTaxSetAsidePercent,
            ts,
            agencyId,
          ],
        );
      } else {
        const nextTaxSetAsidePercent = normalizeTaxSetAsidePercent(input.taxSetAsidePercent);
        this.run(
          `INSERT INTO agencies (
            name, address, email, notes, default_payout_split,
            tax_enabled, tax_label, tax_rate_percent, tax_number, tax_set_aside_percent,
            is_archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [
            name,
            trimmedAddress,
            trimmedEmail,
            trimmedNotes,
            defaultSplit,
            taxEnabled ? 1 : 0,
            taxLabel,
            taxRate,
            taxNumber,
            nextTaxSetAsidePercent,
            ts,
            ts,
          ],
        );
        agencyId = this.lastInsertId();
      }

      // Sync rate tiers: preserve archived/referenced tiers safely
      const existingTierRows = this.queryAll('SELECT id FROM rate_tiers WHERE agency_id = ?', [agencyId]);
      const existingTierIds = new Set(existingTierRows.map((r) => Number(r.id)));
      const keptTierIds = new Set<number>();

      input.rateTiers.forEach((tier, idx) => {
        const tierName = tier.name.trim();
        if (!tierName) return;
        const billingType: BillingType = tier.billingType === 'flat' ? 'flat' : 'hourly';
        const grossCents = Math.max(0, Math.round(tier.grossRateCents));
        const splitOverride =
          tier.payoutSplitOverride === null || tier.payoutSplitOverride === undefined
            ? null
            : clampSplitPercent(tier.payoutSplitOverride);
        const archived = tier.isArchived ? 1 : 0;

        if (tier.id && existingTierIds.has(tier.id)) {
          keptTierIds.add(tier.id);
          this.run(
            `UPDATE rate_tiers
             SET name = ?, billing_type = ?, gross_rate_cents = ?,
                 payout_split_override = ?, is_archived = ?, sort_order = ?
             WHERE id = ? AND agency_id = ?`,
            [tierName, billingType, grossCents, splitOverride, archived, idx, tier.id, agencyId],
          );
        } else {
          this.run(
            `INSERT INTO rate_tiers (
              agency_id, name, billing_type, gross_rate_cents, payout_split_override, is_archived, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [agencyId, tierName, billingType, grossCents, splitOverride, archived, idx],
          );
          keptTierIds.add(this.lastInsertId());
        }
      });

      for (const oldId of existingTierIds) {
        if (!keptTierIds.has(oldId)) {
          const ref = this.queryOne('SELECT COUNT(*) AS cnt FROM invoice_line_items WHERE rate_tier_id = ?', [oldId]);
          if (Number(ref?.cnt ?? 0) > 0) {
            this.run('UPDATE rate_tiers SET is_archived = 1 WHERE id = ?', [oldId]);
          } else {
            this.run('DELETE FROM rate_tiers WHERE id = ?', [oldId]);
          }
        }
      }

      // Replace signatories cleanly (snapshots on locked invoices protect historical PDFs)
      this.run('DELETE FROM signatories WHERE agency_id = ?', [agencyId]);
      input.signatories.forEach((sig, idx) => {
        const label = sig.label.trim() || `Authorized Signature ${idx + 1}`;
        this.run(
          `INSERT INTO signatories (agency_id, label, title, sort_order) VALUES (?, ?, ?, ?)`,
          [agencyId, label, sig.title.trim(), idx],
        );
      });

      // Live synchronization into existing Draft invoices for this agency (ADR 0006)
      if (input.id) {
        syncedDraftCount = this.syncAgencyDraftInvoices(agencyId, {
          name,
          address: trimmedAddress,
          email: trimmedEmail,
          defaultSplit,
          taxEnabled,
          taxLabel,
          taxRate,
          taxNumber,
          ts,
        });
      }

      this.db.run('COMMIT');
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }

    this.persist();
    const saved = this.getAgency(agencyId);
    if (!saved) {
      throw new Error('Failed to load saved agency.');
    }
    return { agency: saved, syncedDraftCount };
  }

  private syncAgencyDraftInvoices(
    agencyId: number,
    agencySnapshot: {
      name: string;
      address: string;
      email: string;
      defaultSplit: number;
      taxEnabled: boolean;
      taxLabel: string;
      taxRate: number;
      taxNumber: string;
      ts: string;
    },
  ): number {
    const draftRows = this.queryAll(
      `SELECT id FROM invoices WHERE agency_id = ? AND status = 'Draft'`,
      [agencyId],
    );
    if (draftRows.length === 0) {
      return 0;
    }

    const tierRows = this.queryAll(
      'SELECT id, name, billing_type, gross_rate_cents, payout_split_override FROM rate_tiers WHERE agency_id = ?',
      [agencyId],
    );
    const tiersById = new Map<
      number,
      {
        name: string;
        billingType: BillingType;
        grossRateCents: number;
        payoutSplitOverride: number | null;
      }
    >();
    for (const r of tierRows) {
      tiersById.set(Number(r.id), {
        name: String(r.name),
        billingType: String(r.billing_type) as BillingType,
        grossRateCents: Number(r.gross_rate_cents),
        payoutSplitOverride:
          r.payout_split_override === null || r.payout_split_override === undefined
            ? null
            : Number(r.payout_split_override),
      });
    }

    const signatories: Signatory[] = this.queryAll(
      'SELECT * FROM signatories WHERE agency_id = ? ORDER BY sort_order ASC, id ASC',
      [agencyId],
    ).map((r) => ({
      id: Number(r.id),
      agencyId: Number(r.agency_id),
      label: String(r.label),
      title: String(r.title ?? ''),
      sortOrder: Number(r.sort_order),
    }));
    const signatoriesSnapshotJson = JSON.stringify(buildSignatoriesSnapshot({ signatories }));

    for (const draftRow of draftRows) {
      const draftId = Number(draftRow.id);
      const existingLines = this.queryAll(
        'SELECT * FROM invoice_line_items WHERE invoice_id = ? ORDER BY sort_order ASC, id ASC',
        [draftId],
      ).map((r) => this.mapLineItem(r));

      const syncedInputs: InvoiceLineItemInput[] = existingLines.map((line) => {
        if (line.rateTierId !== null) {
          const tier = tiersById.get(line.rateTierId);
          if (tier) {
            return {
              rateTierId: line.rateTierId,
              rateTierName: tier.name,
              serviceNote: line.serviceNote,
              billingType: tier.billingType,
              quantity: line.quantity,
              grossRateCents: tier.grossRateCents,
              payoutSplitPercent: tier.payoutSplitOverride ?? agencySnapshot.defaultSplit,
            };
          }
        }
        return {
          rateTierId: line.rateTierId,
          rateTierName: line.rateTierName,
          serviceNote: line.serviceNote,
          billingType: line.billingType,
          quantity: line.quantity,
          grossRateCents: line.grossRateCents,
          payoutSplitPercent: line.payoutSplitPercent,
        };
      });

      const totals = computeInvoiceTotals(syncedInputs, {
        taxEnabled: agencySnapshot.taxEnabled,
        taxRatePercent: agencySnapshot.taxRate,
      });

      this.run(
        `UPDATE invoices
         SET agency_name_snapshot = ?,
             agency_address_snapshot = ?,
             agency_email_snapshot = ?,
             signatories_snapshot_json = ?,
             tax_enabled = ?,
             tax_label = ?,
             tax_rate_percent = ?,
             tax_number = ?,
             total_hours = ?,
             gross_billed_cents = ?,
             net_earnings_cents = ?,
             tax_cents = ?,
             invoice_total_cents = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          agencySnapshot.name,
          agencySnapshot.address,
          agencySnapshot.email,
          signatoriesSnapshotJson,
          agencySnapshot.taxEnabled ? 1 : 0,
          agencySnapshot.taxLabel,
          agencySnapshot.taxRate,
          agencySnapshot.taxNumber,
          totals.totalHours,
          totals.grossBilledCents,
          totals.netEarningsCents,
          totals.taxCents,
          totals.invoiceTotalCents,
          agencySnapshot.ts,
          draftId,
        ],
      );

      this.run('DELETE FROM invoice_line_items WHERE invoice_id = ?', [draftId]);
      this.insertInvoiceLineItems(draftId, totals.computedLines);
    }

    return draftRows.length;
  }

  setAgencyArchived(agencyId: number, isArchived: boolean): Agency {
    this.run('UPDATE agencies SET is_archived = ?, updated_at = ? WHERE id = ?', [
      isArchived ? 1 : 0,
      nowIso(),
      agencyId,
    ]);
    this.persist();
    const agency = this.getAgency(agencyId);
    if (!agency) {
      throw new Error('Agency not found.');
    }
    return agency;
  }

  deleteAgency(agencyId: number): void {
    this.db.run('BEGIN TRANSACTION');
    try {
      const existing = this.queryOne('SELECT id, name FROM agencies WHERE id = ?', [agencyId]);
      if (!existing) {
        throw new Error('Agency not found.');
      }

      const invoiceCounts = this.queryAll(
        'SELECT status, COUNT(*) AS cnt FROM invoices WHERE agency_id = ? GROUP BY status',
        [agencyId],
      );
      let draftCount = 0;
      let finalizedCount = 0;
      for (const row of invoiceCounts) {
        const count = Number(row.cnt ?? 0);
        if (String(row.status) === 'Draft') {
          draftCount += count;
        } else {
          finalizedCount += count;
        }
      }

      const blocker = getAgencyDeleteBlockerMessage(String(existing.name), {
        draftCount,
        finalizedCount,
      });
      if (blocker) {
        throw new Error(blocker);
      }

      this.run('DELETE FROM agencies WHERE id = ?', [agencyId]);
      this.db.run('COMMIT');
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }

    this.persist();
  }

  private mapLineItem(row: SqlRow): InvoiceLineItem {
    return {
      id: Number(row.id),
      invoiceId: Number(row.invoice_id),
      rateTierId: row.rate_tier_id === null || row.rate_tier_id === undefined ? null : Number(row.rate_tier_id),
      rateTierName: String(row.rate_tier_name),
      serviceNote: String(row.service_note ?? ''),
      billingType: String(row.billing_type) as BillingType,
      quantity: roundQuantity(Number(row.quantity)),
      grossRateCents: Number(row.gross_rate_cents),
      payoutSplitPercent: Number(row.payout_split_percent),
      netRateCents: Number(row.net_rate_cents),
      grossBilledCents: Number(row.gross_billed_cents),
      netEarningsCents: Number(row.net_earnings_cents),
      sortOrder: Number(row.sort_order),
    };
  }

  private hydrateInvoice(row: SqlRow): Invoice {
    const invoiceId = Number(row.id);
    const lineItems = this.queryAll(
      'SELECT * FROM invoice_line_items WHERE invoice_id = ? ORDER BY sort_order ASC, id ASC',
      [invoiceId],
    ).map((r) => this.mapLineItem(r));

    let signatoriesSnapshot: InvoiceSignatorySnapshot[] = [];
    try {
      const parsed = JSON.parse(String(row.signatories_snapshot_json ?? '[]'));
      if (Array.isArray(parsed)) {
        signatoriesSnapshot = parsed.map((s) => ({
          label: String(s?.label ?? ''),
          title: String(s?.title ?? ''),
        }));
      }
    } catch {
      signatoriesSnapshot = [];
    }

    return {
      id: invoiceId,
      invoiceNumber: String(row.invoice_number),
      agencyId: Number(row.agency_id),
      agencyNameSnapshot: String(row.agency_name_snapshot),
      agencyAddressSnapshot: String(row.agency_address_snapshot ?? ''),
      agencyEmailSnapshot: String(row.agency_email_snapshot ?? ''),
      billingYear: Number(row.billing_year),
      billingMonth: Number(row.billing_month),
      issueDate: String(row.issue_date),
      paymentTerms: String(row.payment_terms ?? ''),
      notes: String(row.notes ?? ''),
      status: String(row.status) as InvoiceStatus,
      includePractitionerSignature: Number(row.include_practitioner_signature) === 1,
      taxEnabled: Number(row.tax_enabled) === 1,
      taxLabel: String(row.tax_label ?? 'HST'),
      taxRatePercent: Number(row.tax_rate_percent ?? 13),
      taxNumber: String(row.tax_number ?? ''),
      totalHours: roundQuantity(Number(row.total_hours)),
      grossBilledCents: Number(row.gross_billed_cents),
      netEarningsCents: Number(row.net_earnings_cents),
      taxCents: Number(row.tax_cents),
      invoiceTotalCents: Number(row.invoice_total_cents),
      signatoriesSnapshot,
      practitionerSnapshotLocked: Number(row.practitioner_snapshot_locked ?? 0) === 1,
      practitionerNameSnapshot:
        row.practitioner_name_snapshot === null || row.practitioner_name_snapshot === undefined
          ? null
          : String(row.practitioner_name_snapshot),
      practitionerCredentialsSnapshot:
        row.practitioner_credentials_snapshot === null ||
        row.practitioner_credentials_snapshot === undefined
          ? null
          : String(row.practitioner_credentials_snapshot),
      practitionerOcswsswSnapshot:
        row.practitioner_ocswssw_snapshot === null || row.practitioner_ocswssw_snapshot === undefined
          ? null
          : String(row.practitioner_ocswssw_snapshot),
      practitionerAddressSnapshot:
        row.practitioner_address_snapshot === null || row.practitioner_address_snapshot === undefined
          ? null
          : String(row.practitioner_address_snapshot),
      practitionerPhoneSnapshot:
        row.practitioner_phone_snapshot === null || row.practitioner_phone_snapshot === undefined
          ? null
          : String(row.practitioner_phone_snapshot),
      practitionerEmailSnapshot:
        row.practitioner_email_snapshot === null || row.practitioner_email_snapshot === undefined
          ? null
          : String(row.practitioner_email_snapshot),
      practitionerSignatureSnapshot:
        row.practitioner_signature_snapshot === null ||
        row.practitioner_signature_snapshot === undefined
          ? null
          : String(row.practitioner_signature_snapshot),
      lineItems,
      lastExportedPath: row.last_exported_path ? String(row.last_exported_path) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  getInvoice(invoiceId: number): Invoice | null {
    const row = this.queryOne('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    return row ? this.hydrateInvoice(row) : null;
  }

  listInvoices(filters?: {
    agencyId?: number | null;
    year?: number | null;
    status?: InvoiceStatus | null;
  }): Invoice[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters?.agencyId) {
      conditions.push('agency_id = ?');
      params.push(filters.agencyId);
    }
    if (filters?.year) {
      conditions.push('billing_year = ?');
      params.push(filters.year);
    }
    if (filters?.status) {
      conditions.push('status = ?');
      params.push(filters.status);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM invoices ${where} ORDER BY billing_year DESC, billing_month DESC, id DESC`;
    return this.queryAll(sql, params).map((r) => this.hydrateInvoice(r));
  }

  checkDuplicateBillingPeriod(
    agencyId: number,
    billingYear: number,
    billingMonth: number,
    excludeInvoiceId?: number | null,
  ): Invoice[] {
    const params: unknown[] = [agencyId, billingYear, billingMonth];
    let sql = `SELECT * FROM invoices WHERE agency_id = ? AND billing_year = ? AND billing_month = ?`;
    if (excludeInvoiceId) {
      sql += ` AND id != ?`;
      params.push(excludeInvoiceId);
    }
    sql += ' ORDER BY id ASC';
    return this.queryAll(sql, params).map((r) => this.hydrateInvoice(r));
  }

  getNextInvoiceNumber(
    billingYear: number,
    billingMonth: number,
    excludeInvoiceId?: number | null,
  ): string {
    const periodSegment = `${billingYear}-${String(billingMonth).padStart(2, '0')}-`;
    const params: unknown[] = [`%${periodSegment}%`];
    let sql = 'SELECT invoice_number FROM invoices WHERE invoice_number LIKE ?';
    if (excludeInvoiceId) {
      sql += ' AND id != ?';
      params.push(excludeInvoiceId);
    }
    const rows = this.queryAll(sql, params);
    let maxSeq = 0;
    for (const row of rows) {
      const seq = extractInvoiceNumberSequence(
        String(row.invoice_number),
        billingYear,
        billingMonth,
      );
      if (seq !== null && seq > maxSeq) {
        maxSeq = seq;
      }
    }
    return formatInvoiceNumber(billingYear, billingMonth, maxSeq + 1);
  }

  private assertInvoiceNumberAvailable(
    invoiceNumber: string,
    excludeInvoiceId?: number | null,
  ): void {
    const params: unknown[] = [invoiceNumber];
    let sql = 'SELECT id FROM invoices WHERE invoice_number = ?';
    if (excludeInvoiceId) {
      sql += ' AND id != ?';
      params.push(excludeInvoiceId);
    }
    const collision = this.queryOne(sql, params);
    if (collision) {
      throw new Error(
        `Invoice number "${invoiceNumber}" is already in use. Choose a different invoice number.`,
      );
    }
  }

  private insertInvoiceLineItems(invoiceId: number, computedLines: ComputedLineItem[]): void {
    computedLines.forEach((line, idx) => {
      this.run(
        `INSERT INTO invoice_line_items (
          invoice_id, rate_tier_id, rate_tier_name, service_note, billing_type,
          quantity, gross_rate_cents, payout_split_percent, net_rate_cents,
          gross_billed_cents, net_earnings_cents, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invoiceId,
          line.rateTierId,
          line.rateTierName.trim(),
          line.serviceNote.trim(),
          line.billingType,
          line.quantity,
          line.grossRateCents,
          line.payoutSplitPercent,
          line.netRateCents,
          line.grossBilledCents,
          line.netEarningsCents,
          idx,
        ],
      );
    });
  }

  saveInvoice(input: InvoiceSaveInput): Invoice {
    if (input.billingMonth < 1 || input.billingMonth > 12) {
      throw new Error('Billing month must be between 1 and 12.');
    }
    const agency = this.getAgency(input.agencyId);
    if (!agency) {
      throw new Error('Selected agency was not found.');
    }

    const activeLineInputs = input.lineItems.filter((item) => item.quantity > 0);
    if (activeLineInputs.length === 0) {
      throw new Error('Add at least one rate tier with hours or quantity greater than 0.');
    }

    const ts = nowIso();
    const signatoriesSnapshot = buildSignatoriesSnapshot(agency);
    let invoiceId: number;

    this.db.run('BEGIN TRANSACTION');
    try {
      if (input.id) {
        const existing = this.getInvoice(input.id);
        if (!existing) {
          throw new Error('Invoice not found.');
        }
        if (existing.status !== 'Draft') {
          throw new Error(
            `Invoice ${existing.invoiceNumber} is locked as ${existing.status}. Reopen it as Draft before making edits.`,
          );
        }

        const { taxEnabled, taxLabel, taxRatePercent, taxNumber } = resolveDraftTaxSnapshot(agency);

        const totals = computeInvoiceTotals(activeLineInputs, { taxEnabled, taxRatePercent });

        const invoiceNumber = resolveDraftInvoiceNumber({
          existing,
          billingYear: input.billingYear,
          billingMonth: input.billingMonth,
          requestedNumber: input.invoiceNumber,
          getNextNumber: () =>
            this.getNextInvoiceNumber(input.billingYear, input.billingMonth, existing.id),
        });
        this.assertInvoiceNumberAvailable(invoiceNumber, existing.id);

        this.run(
          `UPDATE invoices
           SET invoice_number = ?, agency_id = ?,
               agency_name_snapshot = ?, agency_address_snapshot = ?, agency_email_snapshot = ?,
               billing_year = ?, billing_month = ?, payment_terms = ?, notes = ?,
               include_practitioner_signature = ?,
               tax_enabled = ?, tax_label = ?, tax_rate_percent = ?, tax_number = ?,
               total_hours = ?, gross_billed_cents = ?, net_earnings_cents = ?,
               tax_cents = ?, invoice_total_cents = ?,
               signatories_snapshot_json = ?, updated_at = ?
           WHERE id = ?`,
          [
            invoiceNumber,
            agency.id,
            agency.name,
            agency.address,
            agency.email,
            input.billingYear,
            input.billingMonth,
            input.paymentTerms.trim(),
            input.notes.trim(),
            input.includePractitionerSignature ? 1 : 0,
            taxEnabled ? 1 : 0,
            taxLabel,
            taxRatePercent,
            taxNumber,
            totals.totalHours,
            totals.grossBilledCents,
            totals.netEarningsCents,
            totals.taxCents,
            totals.invoiceTotalCents,
            JSON.stringify(signatoriesSnapshot),
            ts,
            existing.id,
          ],
        );

        this.run('DELETE FROM invoice_line_items WHERE invoice_id = ?', [existing.id]);
        this.insertInvoiceLineItems(existing.id, totals.computedLines);
        invoiceId = existing.id;
      } else {
        const { taxEnabled, taxLabel, taxRatePercent, taxNumber } = resolveDraftTaxSnapshot(agency);
        const totals = computeInvoiceTotals(activeLineInputs, { taxEnabled, taxRatePercent });
        const invoiceNumber = resolveDraftInvoiceNumber({
          billingYear: input.billingYear,
          billingMonth: input.billingMonth,
          requestedNumber: input.invoiceNumber,
          getNextNumber: () => this.getNextInvoiceNumber(input.billingYear, input.billingMonth),
        });
        this.assertInvoiceNumberAvailable(invoiceNumber);

        this.run(
          `INSERT INTO invoices (
            invoice_number, agency_id, agency_name_snapshot, agency_address_snapshot, agency_email_snapshot,
            billing_year, billing_month, issue_date, payment_terms, notes, status,
            include_practitioner_signature, tax_enabled, tax_label, tax_rate_percent, tax_number,
            total_hours, gross_billed_cents, net_earnings_cents, tax_cents, invoice_total_cents,
            signatories_snapshot_json, last_exported_path, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          [
            invoiceNumber,
            agency.id,
            agency.name,
            agency.address,
            agency.email,
            input.billingYear,
            input.billingMonth,
            input.issueDate.trim() || formatLocalIsoDate(),
            input.paymentTerms.trim(),
            input.notes.trim(),
            input.includePractitionerSignature ? 1 : 0,
            taxEnabled ? 1 : 0,
            taxLabel,
            taxRatePercent,
            taxNumber,
            totals.totalHours,
            totals.grossBilledCents,
            totals.netEarningsCents,
            totals.taxCents,
            totals.invoiceTotalCents,
            JSON.stringify(signatoriesSnapshot),
            ts,
            ts,
          ],
        );
        invoiceId = this.lastInsertId();
        this.insertInvoiceLineItems(invoiceId, totals.computedLines);
      }

      this.db.run('COMMIT');
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }

    this.persist();
    const saved = this.getInvoice(invoiceId);
    if (!saved) {
      throw new Error('Failed to load saved invoice.');
    }
    return saved;
  }

  updateInvoiceStatus(invoiceId: number, status: InvoiceStatus): Invoice {
    if (!(['Draft', 'Sent', 'Paid'] as const).includes(status)) {
      throw new Error(`Invalid invoice status: ${status}`);
    }
    const existing = this.getInvoice(invoiceId);
    if (!existing) {
      throw new Error('Invoice not found.');
    }
    const ts = nowIso();
    if (status === 'Draft') {
      this.run(
        `UPDATE invoices
         SET status = 'Draft',
             practitioner_name_snapshot = NULL,
             practitioner_credentials_snapshot = NULL,
             practitioner_ocswssw_snapshot = NULL,
             practitioner_address_snapshot = NULL,
             practitioner_phone_snapshot = NULL,
             practitioner_email_snapshot = NULL,
             practitioner_signature_snapshot = NULL,
             practitioner_snapshot_locked = 0,
             updated_at = ?
         WHERE id = ?`,
        [ts, invoiceId],
      );
    } else if ((status === 'Sent' || status === 'Paid') && !existing.practitionerSnapshotLocked) {
      const prac = this.getPractitioner();
      this.run(
        `UPDATE invoices
         SET status = ?,
             practitioner_name_snapshot = ?,
             practitioner_credentials_snapshot = ?,
             practitioner_ocswssw_snapshot = ?,
             practitioner_address_snapshot = ?,
             practitioner_phone_snapshot = ?,
             practitioner_email_snapshot = ?,
             practitioner_signature_snapshot = ?,
             practitioner_snapshot_locked = 1,
             updated_at = ?
         WHERE id = ?`,
        [
          status,
          prac.fullName,
          prac.credentials,
          prac.ocswsswNumber,
          prac.address,
          prac.phone,
          prac.email,
          prac.signatureDataUrl,
          ts,
          invoiceId,
        ],
      );
    } else {
      this.run('UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?', [status, ts, invoiceId]);
    }
    this.persist();
    return this.getInvoice(invoiceId)!;
  }

  recordInvoicePdfExport(
    invoiceId: number,
    filePath: string,
    exportDate?: string,
  ): { invoice: Invoice; issueDateChanged: boolean } {
    const existing = this.getInvoice(invoiceId);
    if (!existing) {
      throw new Error('Invoice not found.');
    }
    const trimmed = filePath.trim();
    if (!isAllowedExportedPdfPathAnyOs(trimmed)) {
      throw new Error('Exported PDF path must be a valid local .pdf file path.');
    }
    const normalizedExportDate =
      exportDate && /^\d{4}-\d{2}-\d{2}$/.test(exportDate.trim()) ? exportDate.trim() : null;
    const shouldUpdateIssueDate =
      existing.status === 'Draft' &&
      normalizedExportDate !== null &&
      normalizedExportDate !== existing.issueDate;

    if (shouldUpdateIssueDate) {
      this.run(
        'UPDATE invoices SET last_exported_path = ?, issue_date = ?, updated_at = ? WHERE id = ?',
        [trimmed, normalizedExportDate, nowIso(), invoiceId],
      );
    } else {
      this.run('UPDATE invoices SET last_exported_path = ?, updated_at = ? WHERE id = ?', [
        trimmed,
        nowIso(),
        invoiceId,
      ]);
    }
    this.persist();
    return {
      invoice: this.getInvoice(invoiceId)!,
      issueDateChanged: shouldUpdateIssueDate,
    };
  }

  recordExportedPdfPath(invoiceId: number, filePath: string): Invoice {
    return this.recordInvoicePdfExport(invoiceId, filePath).invoice;
  }

  deleteDraftInvoice(invoiceId: number): void {
    const existing = this.getInvoice(invoiceId);
    if (!existing) {
      throw new Error('Invoice not found.');
    }
    if (existing.status !== 'Draft') {
      throw new Error('Only Draft invoices can be deleted. Reopen as Draft first if you really want to delete it.');
    }
    this.run('DELETE FROM invoices WHERE id = ?', [invoiceId]);
    this.persist();
  }

  private buildMonthlySeries(invoices: Invoice[]): MonthlyEarningsPoint[] {
    const series: MonthlyEarningsPoint[] = MONTH_SHORT_NAMES.map((label, idx) => ({
      month: idx + 1,
      label,
      netEarningsCents: 0,
      totalHours: 0,
      invoiceCount: 0,
      paidNetCents: 0,
      sentNetCents: 0,
      draftNetCents: 0,
      paidHours: 0,
      sentHours: 0,
      draftHours: 0,
    }));

    for (const inv of invoices) {
      const bucket = series[inv.billingMonth - 1];
      if (!bucket) continue;
      bucket.netEarningsCents += inv.netEarningsCents;
      bucket.totalHours += inv.totalHours;
      bucket.invoiceCount += 1;

      if (inv.status === 'Paid') {
        bucket.paidNetCents += inv.netEarningsCents;
        bucket.paidHours += inv.totalHours;
      } else if (inv.status === 'Sent') {
        bucket.sentNetCents += inv.netEarningsCents;
        bucket.sentHours += inv.totalHours;
      } else {
        bucket.draftNetCents += inv.netEarningsCents;
        bucket.draftHours += inv.totalHours;
      }
    }

    for (const bucket of series) {
      bucket.totalHours = roundQuantity(bucket.totalHours);
      bucket.paidHours = roundQuantity(bucket.paidHours);
      bucket.sentHours = roundQuantity(bucket.sentHours);
      bucket.draftHours = roundQuantity(bucket.draftHours);
    }

    return series;
  }

  getDashboardChartSeries(year: number, agencyId?: number | null): DashboardChartSeries {
    const normalizedAgencyId = agencyId ?? null;
    const yearInvoices = this.listInvoices({ year, agencyId: normalizedAgencyId });
    const priorYearInvoices = this.listInvoices({ year: year - 1, agencyId: normalizedAgencyId });

    return {
      year,
      agencyId: normalizedAgencyId,
      monthlySeries: this.buildMonthlySeries(yearInvoices),
      priorYearSeries: this.buildMonthlySeries(priorYearInvoices),
      hasPriorYearData: priorYearInvoices.length > 0,
    };
  }

  getDashboardSummary(year: number, agencyId?: number | null): DashboardSummary {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const practitioner = this.getPractitioner();
    const allFiltered = this.listInvoices({ agencyId: agencyId ?? null });
    const yearInvoices = allFiltered.filter((inv) => inv.billingYear === year);
    const priorYearInvoices = allFiltered.filter((inv) => inv.billingYear === year - 1);

    const yearsSet = new Set<number>([currentYear, year]);
    for (const inv of allFiltered) {
      yearsSet.add(inv.billingYear);
    }
    const availableYears = Array.from(yearsSet).sort((a, b) => b - a);

    const monthlySeries = this.buildMonthlySeries(yearInvoices);
    const priorYearSeries = this.buildMonthlySeries(priorYearInvoices);
    const hasPriorYearData = priorYearInvoices.length > 0;

    let ytdNetCents = 0;
    let ytdHoursRaw = 0;
    let paidYtdNetCents = 0;

    for (const inv of yearInvoices) {
      ytdNetCents += inv.netEarningsCents;
      ytdHoursRaw += inv.totalHours;
      if (inv.status === 'Paid') {
        paidYtdNetCents += inv.netEarningsCents;
      }
    }

    const currentMonthInvoices = allFiltered.filter(
      (inv) => inv.billingYear === currentYear && inv.billingMonth === currentMonth,
    );
    const currentMonthNetCents = currentMonthInvoices.reduce((acc, inv) => acc + inv.netEarningsCents, 0);
    const currentMonthPaidNetCents = currentMonthInvoices.reduce(
      (acc, inv) => (inv.status === 'Paid' ? acc + inv.netEarningsCents : acc),
      0,
    );
    const currentMonthHours = roundQuantity(
      currentMonthInvoices.reduce((acc, inv) => acc + inv.totalHours, 0),
    );

    // Pending Sent balance across all periods for the active agency filter
    const pendingSentCents = allFiltered
      .filter((inv) => inv.status === 'Sent')
      .reduce((acc, inv) => acc + inv.netEarningsCents, 0);

    // Per-Agency Estimated Tax / CPP Set-Aside (strictly on Net Earnings, excluding HST/GST)
    const allAgencies = this.listAgencies(true);
    const agencyRateMap = new Map<number, number>();
    for (const ag of allAgencies) {
      if (ag.taxSetAsidePercent !== null && ag.taxSetAsidePercent > 0) {
        agencyRateMap.set(ag.id, ag.taxSetAsidePercent);
      }
    }

    const invoiceAgencyIdsInView = new Set<number>();
    for (const inv of yearInvoices) {
      invoiceAgencyIdsInView.add(inv.agencyId);
    }
    for (const inv of currentMonthInvoices) {
      invoiceAgencyIdsInView.add(inv.agencyId);
    }

    const selectedAgencyRate = agencyId ? (agencyRateMap.get(agencyId) ?? 0) : 0;
    const hasConfiguredRate = agencyId
      ? selectedAgencyRate > 0
      : allAgencies.some(
          (ag) =>
            (ag.taxSetAsidePercent ?? 0) > 0 &&
            (!ag.isArchived || invoiceAgencyIdsInView.has(ag.id)),
        );

    let currentMonthReserveCents = 0;
    let ytdReserveCents = 0;
    if (hasConfiguredRate) {
      for (const inv of currentMonthInvoices) {
        const rate = agencyRateMap.get(inv.agencyId) ?? 0;
        if (rate > 0) {
          currentMonthReserveCents += Math.round((inv.netEarningsCents * rate) / 100);
        }
      }
      for (const inv of yearInvoices) {
        const rate = agencyRateMap.get(inv.agencyId) ?? 0;
        if (rate > 0) {
          ytdReserveCents += Math.round((inv.netEarningsCents * rate) / 100);
        }
      }
    }

    const currentMonthTakeHomeCents = currentMonthNetCents - currentMonthReserveCents;
    const ytdTakeHomeCents = ytdNetCents - ytdReserveCents;

    const effectiveRatePercent = !hasConfiguredRate
      ? 0
      : agencyId
        ? selectedAgencyRate
        : ytdNetCents > 0
          ? Math.round((ytdReserveCents / ytdNetCents) * 10000) / 100
          : 0;

    const currentMonthEffectiveRatePercent = !hasConfiguredRate
      ? 0
      : agencyId
        ? selectedAgencyRate
        : currentMonthNetCents > 0
          ? Math.round((currentMonthReserveCents / currentMonthNetCents) * 10000) / 100
          : 0;

    const taxSetAside: DashboardTaxSetAsideSummary = {
      hasConfiguredRate,
      currentMonthReserveCents,
      currentMonthTakeHomeCents,
      currentMonthEffectiveRatePercent,
      ytdReserveCents,
      ytdTakeHomeCents,
      effectiveRatePercent,
    };

    return {
      year,
      agencyId: agencyId ?? null,
      currentYear,
      currentMonth,
      currentMonthNetCents,
      currentMonthPaidNetCents,
      currentMonthHours,
      ytdNetCents,
      ytdHours: roundQuantity(ytdHoursRaw),
      pendingSentCents,
      paidYtdNetCents,
      availableYears,
      monthlySeries,
      priorYearSeries,
      hasPriorYearData,
      monthlyNetTargetCents: practitioner.monthlyNetTargetCents,
      monthlyHoursTarget: practitioner.monthlyHoursTarget,
      recentInvoices: allFiltered.slice(0, 8),
      taxSetAside,
    };
  }

  exportBackupPayload(exportedAt?: string): BackupPayload {
    const practitioner = this.getPractitioner();
    const timestamp = exportedAt ?? nowIso();
    return {
      schemaVersion: 2,
      exportedAt: timestamp,
      appName: 'License to Bill',
      practitioner: exportedAt
        ? {
            ...practitioner,
            lastBackupAt: exportedAt,
          }
        : practitioner,
      agencies: this.listAgencies(true),
      invoices: this.listInvoices(),
    };
  }

  restoreBackupPayload(
    payload: BackupPayload,
    platform: NodeJS.Platform = process.platform,
  ): { invoiceCount: number; agencyCount: number } {
    if (
      !isPlainObject(payload) ||
      payload.appName !== 'License to Bill' ||
      (payload.schemaVersion !== 1 && payload.schemaVersion !== 2)
    ) {
      throw new Error('Invalid backup file format.');
    }
    if (
      !isPlainObject(payload.practitioner) ||
      !Array.isArray(payload.agencies) ||
      !Array.isArray(payload.invoices)
    ) {
      throw new Error('Backup file is missing required data sections.');
    }
    for (const ag of payload.agencies) {
      if (!isPlainObject(ag)) {
        throw new Error('Invalid agency entry in backup file.');
      }
      if (ag.rateTiers !== undefined && (!Array.isArray(ag.rateTiers) || !ag.rateTiers.every(isPlainObject))) {
        throw new Error('Invalid rate tier entry in backup file.');
      }
      if (ag.signatories !== undefined && (!Array.isArray(ag.signatories) || !ag.signatories.every(isPlainObject))) {
        throw new Error('Invalid signatory entry in backup file.');
      }
    }
    for (const inv of payload.invoices) {
      if (!isPlainObject(inv)) {
        throw new Error('Invalid invoice entry in backup file.');
      }
      if (inv.lineItems !== undefined && (!Array.isArray(inv.lineItems) || !inv.lineItems.every(isPlainObject))) {
        throw new Error('Invalid invoice line item entry in backup file.');
      }
    }

    const existingPracRow = this.queryOne(
      'SELECT pdf_export_folder, auto_backup_folder FROM practitioner WHERE id = 1',
    );
    const existingExportFolder = existingPracRow?.pdf_export_folder
      ? String(existingPracRow.pdf_export_folder)
      : null;
    const existingAutoBackupFolder = existingPracRow?.auto_backup_folder
      ? String(existingPracRow.auto_backup_folder)
      : null;

    this.db.run('BEGIN TRANSACTION');
    try {
      this.run('DELETE FROM invoice_line_items');
      this.run('DELETE FROM invoices');
      this.run('DELETE FROM signatories');
      this.run('DELETE FROM rate_tiers');
      this.run('DELETE FROM agencies');
      this.run('DELETE FROM practitioner');

      const p = payload.practitioner;
      const safeExportFolder = resolveBackupExportFolder(
        p.pdfExportFolder,
        existingExportFolder,
        platform,
      );
      const safeAutoBackupFolder = resolveBackupExportFolder(
        p.autoBackupFolder,
        existingAutoBackupFolder,
        platform,
      );
      const safeLastBackupAt =
        typeof p.lastBackupAt === 'string' && p.lastBackupAt.trim()
          ? p.lastBackupAt.trim()
          : null;
      const safeTheme = normalizeUiTheme(p.theme);
      const safeMonthlyNetTargetCents = normalizeMonthlyNetTargetCents(p.monthlyNetTargetCents);
      const safeMonthlyHoursTarget = normalizeMonthlyHoursTarget(p.monthlyHoursTarget);
      const safePractitionerSignature = sanitizeSignatureDataUrl(p.signatureDataUrl, {
        strict: false,
      });
      const safePractitionerSignatureMethod =
        safePractitionerSignature &&
        (p.signatureMethod === 'draw' || p.signatureMethod === 'type' || p.signatureMethod === 'upload')
          ? p.signatureMethod
          : null;
      this.run(
        `INSERT INTO practitioner (
          id, full_name, credentials, ocswssw_number, address, phone, email,
          signature_data_url, signature_method, pdf_export_folder, auto_backup_folder, last_backup_at,
          theme, monthly_net_target_cents, monthly_hours_target, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          asString(p.fullName),
          asString(p.credentials),
          asString(p.ocswsswNumber),
          asString(p.address),
          asString(p.phone),
          asString(p.email),
          safePractitionerSignature,
          safePractitionerSignatureMethod,
          safeExportFolder,
          safeAutoBackupFolder,
          safeLastBackupAt,
          safeTheme,
          safeMonthlyNetTargetCents,
          safeMonthlyHoursTarget,
          asString(p.updatedAt, nowIso()),
        ],
      );

      for (const ag of payload.agencies) {
        const agId = asFiniteNumber(ag.id);
        this.run(
          `INSERT INTO agencies (
            id, name, address, email, notes, default_payout_split,
            tax_enabled, tax_label, tax_rate_percent, tax_number, tax_set_aside_percent,
            is_archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            agId,
            asString(ag.name),
            asString(ag.address),
            asString(ag.email),
            asString(ag.notes),
            clampSplitPercent(asFiniteNumber(ag.defaultPayoutSplit, 50)),
            ag.taxEnabled ? 1 : 0,
            asString(ag.taxLabel, 'HST'),
            Math.max(0, Math.min(100, asFiniteNumber(ag.taxRatePercent, 13))),
            asString(ag.taxNumber),
            normalizeTaxSetAsidePercent(ag.taxSetAsidePercent),
            ag.isArchived ? 1 : 0,
            asString(ag.createdAt, nowIso()),
            asString(ag.updatedAt, nowIso()),
          ],
        );

        for (const rt of ag.rateTiers ?? []) {
          const billingType: BillingType = rt.billingType === 'flat' ? 'flat' : 'hourly';
          this.run(
            `INSERT INTO rate_tiers (
              id, agency_id, name, billing_type, gross_rate_cents, payout_split_override, is_archived, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              asFiniteNumber(rt.id),
              agId,
              asString(rt.name),
              billingType,
              asFiniteNumber(rt.grossRateCents, 0),
              rt.payoutSplitOverride === null || rt.payoutSplitOverride === undefined
                ? null
                : clampSplitPercent(asFiniteNumber(rt.payoutSplitOverride, 0)),
              rt.isArchived ? 1 : 0,
              asFiniteNumber(rt.sortOrder, 0),
            ],
          );
        }

        for (const sig of ag.signatories ?? []) {
          this.run(
            `INSERT INTO signatories (id, agency_id, label, title, sort_order) VALUES (?, ?, ?, ?, ?)`,
            [
              asFiniteNumber(sig.id),
              agId,
              asString(sig.label),
              asString(sig.title),
              asFiniteNumber(sig.sortOrder, 0),
            ],
          );
        }
      }

      for (const inv of payload.invoices) {
        const invId = asFiniteNumber(inv.id);
        const status: InvoiceStatus =
          inv.status === 'Sent' || inv.status === 'Paid' ? inv.status : 'Draft';
        const isLockedStatus = status === 'Sent' || status === 'Paid';
        const hasLockedSnapshot = Boolean(inv.practitionerSnapshotLocked);
        const practitionerSnapshotLocked = isLockedStatus ? 1 : 0;
        const practitionerNameSnapshot = isLockedStatus
          ? hasLockedSnapshot
            ? asString(inv.practitionerNameSnapshot)
            : asString(p.fullName)
          : null;
        const practitionerCredentialsSnapshot = isLockedStatus
          ? hasLockedSnapshot
            ? asString(inv.practitionerCredentialsSnapshot)
            : asString(p.credentials)
          : null;
        const practitionerOcswsswSnapshot = isLockedStatus
          ? hasLockedSnapshot
            ? asString(inv.practitionerOcswsswSnapshot)
            : asString(p.ocswsswNumber)
          : null;
        const practitionerAddressSnapshot = isLockedStatus
          ? hasLockedSnapshot
            ? asString(inv.practitionerAddressSnapshot)
            : asString(p.address)
          : null;
        const practitionerPhoneSnapshot = isLockedStatus
          ? hasLockedSnapshot
            ? asString(inv.practitionerPhoneSnapshot)
            : asString(p.phone)
          : null;
        const practitionerEmailSnapshot = isLockedStatus
          ? hasLockedSnapshot
            ? asString(inv.practitionerEmailSnapshot)
            : asString(p.email)
          : null;
        const practitionerSignatureSnapshot = isLockedStatus
          ? sanitizeSignatureDataUrl(
              hasLockedSnapshot ? inv.practitionerSignatureSnapshot : safePractitionerSignature,
              { strict: false },
            )
          : null;
        const safeLastExportedPath = isAllowedExportedPdfPath(inv.lastExportedPath, platform)
          ? inv.lastExportedPath.trim()
          : null;
        const safeSignatoriesSnapshot = Array.isArray(inv.signatoriesSnapshot)
          ? inv.signatoriesSnapshot.filter(isPlainObject).map((s) => ({
              label: asString(s.label),
              title: asString(s.title),
            }))
          : [];

        this.run(
          `INSERT INTO invoices (
            id, invoice_number, agency_id, agency_name_snapshot, agency_address_snapshot, agency_email_snapshot,
            billing_year, billing_month, issue_date, payment_terms, notes, status,
            include_practitioner_signature, tax_enabled, tax_label, tax_rate_percent, tax_number,
            total_hours, gross_billed_cents, net_earnings_cents, tax_cents, invoice_total_cents,
            signatories_snapshot_json,
            practitioner_name_snapshot, practitioner_credentials_snapshot, practitioner_ocswssw_snapshot,
            practitioner_address_snapshot, practitioner_phone_snapshot, practitioner_email_snapshot,
            practitioner_signature_snapshot, practitioner_snapshot_locked,
            last_exported_path, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            invId,
            asString(inv.invoiceNumber),
            asFiniteNumber(inv.agencyId),
            asString(inv.agencyNameSnapshot),
            asString(inv.agencyAddressSnapshot),
            asString(inv.agencyEmailSnapshot),
            asFiniteNumber(inv.billingYear),
            asFiniteNumber(inv.billingMonth),
            asString(inv.issueDate),
            asString(inv.paymentTerms),
            asString(inv.notes),
            status,
            inv.includePractitionerSignature ? 1 : 0,
            inv.taxEnabled ? 1 : 0,
            asString(inv.taxLabel, 'HST'),
            Math.max(0, Math.min(100, asFiniteNumber(inv.taxRatePercent, 13))),
            asString(inv.taxNumber),
            asFiniteNumber(inv.totalHours, 0),
            asFiniteNumber(inv.grossBilledCents, 0),
            asFiniteNumber(inv.netEarningsCents, 0),
            asFiniteNumber(inv.taxCents, 0),
            asFiniteNumber(inv.invoiceTotalCents, 0),
            JSON.stringify(safeSignatoriesSnapshot),
            practitionerNameSnapshot,
            practitionerCredentialsSnapshot,
            practitionerOcswsswSnapshot,
            practitionerAddressSnapshot,
            practitionerPhoneSnapshot,
            practitionerEmailSnapshot,
            practitionerSignatureSnapshot,
            practitionerSnapshotLocked,
            safeLastExportedPath,
            asString(inv.createdAt, nowIso()),
            asString(inv.updatedAt, nowIso()),
          ],
        );

        for (const line of inv.lineItems ?? []) {
          const lineBillingType: BillingType = line.billingType === 'flat' ? 'flat' : 'hourly';
          this.run(
            `INSERT INTO invoice_line_items (
              id, invoice_id, rate_tier_id, rate_tier_name, service_note, billing_type,
              quantity, gross_rate_cents, payout_split_percent, net_rate_cents,
              gross_billed_cents, net_earnings_cents, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              asFiniteNumber(line.id),
              invId,
              line.rateTierId === null || line.rateTierId === undefined
                ? null
                : asFiniteNumber(line.rateTierId),
              asString(line.rateTierName),
              asString(line.serviceNote),
              lineBillingType,
              asFiniteNumber(line.quantity, 0),
              asFiniteNumber(line.grossRateCents, 0),
              clampSplitPercent(asFiniteNumber(line.payoutSplitPercent, 50)),
              asFiniteNumber(line.netRateCents, 0),
              asFiniteNumber(line.grossBilledCents, 0),
              asFiniteNumber(line.netEarningsCents, 0),
              asFiniteNumber(line.sortOrder, 0),
            ],
          );
        }
      }

      this.db.run('COMMIT');
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }

    this.persist();
    return {
      agencyCount: payload.agencies.length,
      invoiceCount: payload.invoices.length,
    };
  }
}
