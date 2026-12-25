import React from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  FileDown,
  FileSpreadsheet,
  FileText,
  Landmark,
  Plus,
  Settings,
  TrendingUp,
} from 'lucide-react';
import {
  formatBillingPeriod,
  formatCad,
  formatHours,
  formatSplit,
  MONTH_NAMES,
} from '../../shared/billing';
import type {
  Agency,
  DashboardChartSeries,
  DashboardSummary,
  Invoice,
  InvoiceStatus,
  MonthlyTargetsInput,
  Practitioner,
  ReportExportKind,
} from '../../shared/types';
import { MonthlyChart } from '../components/MonthlyChart';
import { MonthlySummaryPopover } from '../components/MonthlySummaryPopover';
import { StatusBadge } from '../components/StatusBadge';

interface DashboardViewProps {
  summary: DashboardSummary | null;
  chartSeries: DashboardChartSeries | null;
  practitioner: Practitioner;
  agencies: Agency[];
  totalInvoiceCount: number;
  selectedYear: number;
  selectedAgencyId: number | null;
  chartAgencyId: number | null;
  onChangeYear: (year: number) => void;
  onChangeAgencyId: (agencyId: number | null) => void;
  onChangeChartAgencyId: (agencyId: number | null) => void;
  onNewInvoice: () => void;
  onOpenInvoice: (invoiceId: number) => void;
  onQuickStatus: (invoice: Invoice, nextStatus: InvoiceStatus) => void;
  onExportPdf: (invoiceId: number) => void;
  exportingReport?: ReportExportKind | null;
  onExportAnnualCsv: () => void;
  onExportAnnualSummaryPdf: () => void;
  onExportMonthlySummaryPdf: (year: number, month: number, agencyId: number | null) => void;
  onViewAllInvoices: () => void;
  onSelectMonth: (year: number, month: number) => void;
  onSaveMonthlyTargets: (targets: MonthlyTargetsInput) => Promise<void>;
  onGoToSettings: () => void;
  onGoToAgencies: () => void;
}

interface TaxSetAsideCardProps {
  periodLabel: string;
  netLabel: string;
  netCents: number;
  reserveCents: number;
  takeHomeCents: number;
  effectiveRatePercent: number;
  reservePercentWidth: number;
  showRateWhenZero: boolean;
}

const TaxSetAsideCard: React.FC<TaxSetAsideCardProps> = ({
  periodLabel,
  netLabel,
  netCents,
  reserveCents,
  takeHomeCents,
  effectiveRatePercent,
  reservePercentWidth,
  showRateWhenZero,
}) => (
  <div className="rounded-xl border border-silver/15 bg-obsidian-recessed/70 p-4 space-y-3">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-silver">
        {periodLabel}
      </span>
      <span className="text-[11px] font-num text-gold-text">
        {netCents > 0 || showRateWhenZero ? `${formatSplit(effectiveRatePercent)} effective` : '—'}
      </span>
    </div>

    <div className="grid grid-cols-2 gap-3">
      <div>
        <div className="text-[11px] text-silver-muted">Estimated Tax Reserve</div>
        <div className="mt-1 text-lg font-semibold font-num text-gold-light">
          {formatCad(reserveCents)}
        </div>
      </div>
      <div className="text-right">
        <div className="text-[11px] text-silver-muted">Estimated Take-Home</div>
        <div className="mt-1 text-lg font-semibold font-num text-positive">
          {formatCad(takeHomeCents)}
        </div>
      </div>
    </div>

    <div
      className="h-2 w-full rounded-full overflow-hidden bg-obsidian-surface border border-silver/20 flex"
      aria-hidden="true"
    >
      {netCents > 0 && (
        <>
          <div
            className="h-full bg-gold transition-all"
            style={{ width: `${reservePercentWidth}%` }}
          />
          <div
            className="h-full bg-positive/80 transition-all"
            style={{ width: `${Math.max(0, 100 - reservePercentWidth)}%` }}
          />
        </>
      )}
    </div>

    <div className="flex items-center justify-between text-[11px] text-silver-muted">
      <span>{netLabel}</span>
      <span className="font-num text-silver">{formatCad(netCents)}</span>
    </div>
  </div>
);

export const DashboardView: React.FC<DashboardViewProps> = ({
  summary,
  chartSeries,
  practitioner,
  agencies,
  totalInvoiceCount,
  selectedYear,
  selectedAgencyId,
  chartAgencyId,
  onChangeYear,
  onChangeAgencyId,
  onChangeChartAgencyId,
  onNewInvoice,
  onOpenInvoice,
  onQuickStatus,
  onExportPdf,
  exportingReport = null,
  onExportAnnualCsv,
  onExportAnnualSummaryPdf,
  onExportMonthlySummaryPdf,
  onViewAllInvoices,
  onSelectMonth,
  onSaveMonthlyTargets,
  onGoToSettings,
  onGoToAgencies,
}) => {
  const currentMonthLabel = summary
    ? `${MONTH_NAMES[summary.currentMonth - 1]} ${summary.currentYear}`
    : 'Current Month';

  const hasProfileName = practitioner.fullName.trim().length > 0;
  const hasAgencies = agencies.length > 0;
  const showSetupChecklist = totalInvoiceCount === 0 && (!hasProfileName || !hasAgencies);
  const selectedAgency =
    selectedAgencyId !== null ? agencies.find((ag) => ag.id === selectedAgencyId) ?? null : null;
  const exportScopeLabel = selectedAgency
    ? `${selectedYear} (${selectedAgency.name})`
    : `${selectedYear} (All Agencies)`;
  const taxSetAside = summary?.taxSetAside;
  const showTaxSetAside = Boolean(summary && taxSetAside?.hasConfiguredRate);

  const currentMonthReservePct =
    summary && taxSetAside && summary.currentMonthNetCents > 0
      ? Math.min(
          100,
          Math.max(0, (taxSetAside.currentMonthReserveCents / summary.currentMonthNetCents) * 100),
        )
      : 0;
  const ytdReservePct =
    summary && taxSetAside && summary.ytdNetCents > 0
      ? Math.min(100, Math.max(0, (taxSetAside.ytdReserveCents / summary.ytdNetCents) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-text">
            Practice Intelligence
          </p>
          <h1 className="text-2xl font-semibold text-ivory tracking-tight mt-0.5">
            Monthly Earnings Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by Agency"
            value={selectedAgencyId ?? ''}
            onChange={(e) => onChangeAgencyId(e.target.value ? Number(e.target.value) : null)}
            className="tuxedo-input w-auto min-w-[180px] py-2 text-xs"
          >
            <option value="">All Agencies</option>
            {agencies.map((ag) => (
              <option key={ag.id} value={ag.id}>
                {ag.name}
                {ag.isArchived ? ' (Archived)' : ''}
              </option>
            ))}
          </select>

          <select
            aria-label="Select Year"
            value={selectedYear}
            onChange={(e) => onChangeYear(Number(e.target.value))}
            className="tuxedo-input w-auto font-num py-2 text-xs"
          >
            {(summary?.availableYears ?? [selectedYear]).map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onExportAnnualCsv}
            disabled={exportingReport !== null}
            className="btn-silver py-2 px-3 text-xs"
            title={`Export finalized ${exportScopeLabel} invoices to CSV (excludes Drafts)`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-silver" />
            {exportingReport === 'csv' ? 'Exporting…' : 'Export CSV'}
          </button>

          <MonthlySummaryPopover
            year={selectedYear}
            defaultMonth={summary?.currentMonth ?? new Date().getMonth() + 1}
            agencyScopeLabel={selectedAgency?.name ?? 'All Agencies'}
            disabled={exportingReport !== null}
            isExporting={exportingReport === 'monthly-pdf'}
            onExport={(yr, mo) => onExportMonthlySummaryPdf(yr, mo, selectedAgencyId)}
          />

          <button
            type="button"
            onClick={onExportAnnualSummaryPdf}
            disabled={exportingReport !== null}
            className="btn-silver py-2 px-3 text-xs"
            title={`Export one-page ${exportScopeLabel} Annual Earnings Summary PDF (excludes Drafts)`}
          >
            <FileDown className="w-3.5 h-3.5 text-silver" />
            {exportingReport === 'pdf' ? 'Exporting…' : 'Annual Summary PDF'}
          </button>

          <button type="button" onClick={onNewInvoice} className="btn-gold">
            <Plus className="w-4 h-4" />
            New Invoice
          </button>
        </div>
      </div>

      {/* Guided Blank-Start Onboarding Checklist */}
      {showSetupChecklist && (
        <div className="tuxedo-card p-6 relative overflow-hidden border-gold/35">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-gold via-gold-light to-transparent" />
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-text">
                Getting Started
              </p>
              <h2 className="text-base font-semibold text-ivory mt-0.5">
                Set up your practice in two quick steps
              </h2>
            </div>
            <span className="text-xs font-num text-silver-muted">
              {(hasProfileName ? 1 : 0) + (hasAgencies ? 1 : 0)} / 2 completed
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={onGoToSettings}
              className={`text-left rounded-xl border p-4 transition flex items-start justify-between gap-3 ${
                hasProfileName
                  ? 'border-silver/15 bg-obsidian-recessed/50 hover:border-silver/30'
                  : 'border-gold/35 bg-obsidian-recessed hover:border-gold/70'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`mt-0.5 rounded-lg p-2 shrink-0 ${
                    hasProfileName
                      ? 'bg-positive/15 text-positive'
                      : 'bg-gold/15 text-gold-text'
                  }`}
                >
                  {hasProfileName ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Settings className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ivory">
                    1. Complete your Practitioner profile
                  </div>
                  <p className="text-xs text-silver-muted mt-1 leading-relaxed">
                    Add your name, credentials, optional OCSWSSW Number, contact details, and
                    electronic signature in Settings.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-gold-text shrink-0 mt-1" />
            </button>

            <button
              type="button"
              onClick={onGoToAgencies}
              className={`text-left rounded-xl border p-4 transition flex items-start justify-between gap-3 ${
                hasAgencies
                  ? 'border-silver/15 bg-obsidian-recessed/50 hover:border-silver/30'
                  : 'border-gold/35 bg-obsidian-recessed hover:border-gold/70'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`mt-0.5 rounded-lg p-2 shrink-0 ${
                    hasAgencies
                      ? 'bg-positive/15 text-positive'
                      : 'bg-gold/15 text-gold-text'
                  }`}
                >
                  {hasAgencies ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Building2 className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ivory">
                    2. Add your first Agency &amp; Rate Tiers
                  </div>
                  <p className="text-xs text-silver-muted mt-1 leading-relaxed">
                    Configure an Agency with its Payout Split, hourly or flat-fee Rate Tiers, and
                    optional Signatories.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-gold-text shrink-0 mt-1" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="tuxedo-card p-5 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-gold via-gold-light to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-silver">
              {currentMonthLabel} Net
            </span>
            <DollarSign className="w-4 h-4 text-gold-text" />
          </div>
          <div className="mt-3 text-2xl font-semibold font-num text-gold-light">
            {formatCad(summary?.currentMonthNetCents ?? 0)}
          </div>
          <div className="mt-1.5 text-xs text-silver-muted flex items-center justify-between">
            <span>Collected (Paid)</span>
            <span className="font-num font-medium text-positive">
              {formatCad(summary?.currentMonthPaidNetCents ?? 0)}
            </span>
          </div>
        </div>

        <div className="tuxedo-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-silver">
              {currentMonthLabel} Hours
            </span>
            <Clock className="w-4 h-4 text-silver" />
          </div>
          <div className="mt-3 text-2xl font-semibold font-num text-ivory">
            {formatHours(summary?.currentMonthHours ?? 0)}
            <span className="text-sm font-normal text-silver-muted ml-1">hrs</span>
          </div>
          <div className="mt-1.5 text-xs text-silver-muted flex items-center justify-between">
            <span>{selectedYear} YTD Hours</span>
            <span className="font-num text-silver">
              {formatHours(summary?.ytdHours ?? 0)} hrs
            </span>
          </div>
        </div>

        <div className="tuxedo-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-silver">
              {selectedYear} YTD Net Earnings
            </span>
            <TrendingUp className="w-4 h-4 text-silver" />
          </div>
          <div className="mt-3 text-2xl font-semibold font-num text-ivory">
            {formatCad(summary?.ytdNetCents ?? 0)}
          </div>
          <div className="mt-1.5 text-xs text-silver-muted flex items-center justify-between">
            <span>Collected (Paid)</span>
            <span className="font-num font-medium text-positive">
              {formatCad(summary?.paidYtdNetCents ?? 0)}
            </span>
          </div>
        </div>
      </div>

      {/* Estimated Tax / CPP Set-Aside Panel (hidden when no Agency in view has a rate > 0%) */}
      {showTaxSetAside && summary && taxSetAside && (
        <section
          aria-label="Estimated Tax and CPP Set-Aside"
          className="tuxedo-card p-5 relative overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-silver/15">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg p-2 bg-gold/15 border border-gold/25 text-gold-text shrink-0">
                <Landmark className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-ivory">
                  Estimated Tax / CPP Set-Aside
                </h2>
                <p className="text-xs text-silver-muted mt-0.5">
                  Calculated live on Net Earnings (excludes collected HST/GST)
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-num font-medium px-2.5 py-1 rounded-full bg-gold/15 border border-gold/30 text-gold-text">
              {selectedAgencyId !== null
                ? `${formatSplit(taxSetAside.effectiveRatePercent)} Set-Aside`
                : summary.ytdNetCents > 0
                  ? `Effective YTD: ${formatSplit(taxSetAside.effectiveRatePercent)}`
                  : 'Per-Agency Rates Active'}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <TaxSetAsideCard
              periodLabel={currentMonthLabel}
              netLabel="Net Earnings"
              netCents={summary.currentMonthNetCents}
              reserveCents={taxSetAside.currentMonthReserveCents}
              takeHomeCents={taxSetAside.currentMonthTakeHomeCents}
              effectiveRatePercent={taxSetAside.currentMonthEffectiveRatePercent}
              reservePercentWidth={currentMonthReservePct}
              showRateWhenZero={selectedAgencyId !== null}
            />
            <TaxSetAsideCard
              periodLabel={`${selectedYear} YTD`}
              netLabel={`${selectedYear} YTD Net Earnings`}
              netCents={summary.ytdNetCents}
              reserveCents={taxSetAside.ytdReserveCents}
              takeHomeCents={taxSetAside.ytdTakeHomeCents}
              effectiveRatePercent={taxSetAside.effectiveRatePercent}
              reservePercentWidth={ytdReservePct}
              showRateWhenZero={selectedAgencyId !== null}
            />
          </div>
        </section>
      )}

      {/* 12-Month Bar Chart */}
      <div className="tuxedo-card p-6">
        <MonthlyChart
          series={chartSeries?.monthlySeries ?? summary?.monthlySeries ?? []}
          priorYearSeries={chartSeries?.priorYearSeries ?? summary?.priorYearSeries ?? []}
          hasPriorYearData={chartSeries?.hasPriorYearData ?? summary?.hasPriorYearData ?? false}
          agencies={agencies}
          selectedAgencyId={chartAgencyId}
          onChangeAgencyId={onChangeChartAgencyId}
          year={selectedYear}
          currentYear={summary?.currentYear ?? selectedYear}
          currentMonth={summary?.currentMonth ?? 1}
          monthlyNetTargetCents={
            summary ? summary.monthlyNetTargetCents : practitioner.monthlyNetTargetCents
          }
          monthlyHoursTarget={
            summary ? summary.monthlyHoursTarget : practitioner.monthlyHoursTarget
          }
          onSelectMonth={onSelectMonth}
          onSaveTargets={onSaveMonthlyTargets}
        />
      </div>

      {/* Recent Invoices */}
      <div className="tuxedo-card overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-silver/15">
          <div>
            <h2 className="text-sm font-semibold text-ivory tracking-wide">Recent Invoices</h2>
            <p className="text-xs text-silver-muted mt-0.5">
              Click any invoice to inspect, export PDF, or update payment status
            </p>
          </div>
          <button type="button" onClick={onViewAllInvoices} className="btn-ghost text-gold-light">
            View All
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {!summary || summary.recentInvoices.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileText className="w-8 h-8 text-silver/40 mx-auto mb-3" />
            <p className="text-sm font-medium text-ivory">No invoices recorded yet</p>
            {!hasAgencies ? (
              <>
                <p className="text-xs text-silver-muted mt-1 mb-5 max-w-md mx-auto">
                  Add your first Agency and Rate Tiers before creating your first monthly Invoice.
                </p>
                <button type="button" onClick={onGoToAgencies} className="btn-gold">
                  <Building2 className="w-4 h-4" />
                  Add First Agency
                </button>
              </>
            ) : totalInvoiceCount === 0 ? (
              <>
                <p className="text-xs text-silver-muted mt-1 mb-5 max-w-md mx-auto">
                  Your Agencies are ready. Create your first monthly Invoice to populate your
                  earnings ledger.
                </p>
                <button type="button" onClick={onNewInvoice} className="btn-gold">
                  <Plus className="w-4 h-4" />
                  Create First Invoice
                </button>
              </>
            ) : (
              <p className="text-xs text-silver-muted mt-1 max-w-md mx-auto">
                No invoices match the selected Agency filter.
              </p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="theme-table-head text-[11px] uppercase tracking-[0.12em] text-silver-muted">
                  <th className="py-3 px-6 font-semibold">Invoice</th>
                  <th className="py-3 px-4 font-semibold">Agency</th>
                  <th className="py-3 px-4 font-semibold">Billing Period</th>
                  <th className="py-3 px-4 font-semibold text-right">Hours</th>
                  <th className="py-3 px-4 font-semibold text-right">Net Earnings</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-6 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-silver/10 text-sm">
                {summary.recentInvoices.map((inv) => {
                  const nextStatus: InvoiceStatus | null =
                    inv.status === 'Draft' ? 'Sent' : inv.status === 'Sent' ? 'Paid' : null;
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => onOpenInvoice(inv.id)}
                      className="theme-table-row cursor-pointer"
                    >
                      <td className="py-3.5 px-6 font-num text-xs font-semibold text-ivory">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3.5 px-4 text-ivory">{inv.agencyNameSnapshot}</td>
                      <td className="py-3.5 px-4 text-silver">
                        {formatBillingPeriod(inv.billingYear, inv.billingMonth)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-num text-silver">
                        {formatHours(inv.totalHours)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-num font-semibold text-gold-light">
                        {formatCad(inv.netEarningsCents)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td
                        className="py-3.5 px-6 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {nextStatus && (
                            <button
                              type="button"
                              onClick={() => onQuickStatus(inv, nextStatus)}
                              className="btn-ghost text-gold-light hover:bg-gold/10"
                              title={`Mark as ${nextStatus}`}
                            >
                              Mark {nextStatus}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onExportPdf(inv.id)}
                            className="btn-ghost"
                            title="Export PDF"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
