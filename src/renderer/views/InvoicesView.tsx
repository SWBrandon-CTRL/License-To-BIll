import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarRange,
  Eye,
  FileDown,
  FileText,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatBillingPeriod,
  formatCad,
  formatHours,
  MONTH_NAMES,
} from '../../shared/billing';
import {
  applyLedgerFilterPreset,
  DEFAULT_LEDGER_FILTER,
  DEFAULT_LEDGER_SORT,
  hasActiveLedgerFilters,
  queryLedgerInvoices,
  toggleLedgerSort,
  type LedgerFilterPreset,
  type LedgerFilterState,
  type LedgerSortKey,
  type LedgerSortState,
} from '../../shared/ledgerQuery';
import type { Agency, Invoice, InvoiceStatus, ReportExportKind } from '../../shared/types';
import { StatusBadge } from '../components/StatusBadge';

interface InvoicesViewProps {
  invoices: Invoice[];
  agencies: Agency[];
  filterPreset?: LedgerFilterPreset | null;
  onClearFilterPreset?: () => void;
  exportingReport?: ReportExportKind | null;
  onExportMonthlySummaryPdf: (year: number, month: number, agencyId: number | null) => void;
  onNewInvoice: () => void;
  onOpenInvoice: (invoiceId: number) => void;
  onQuickStatus: (invoice: Invoice, nextStatus: InvoiceStatus) => void;
  onPreviewPdf: (invoice: Invoice) => void;
  onExportPdf: (invoiceId: number) => void;
  onDeleteDraft: (invoice: Invoice) => void;
}

interface SortableColumn {
  key: LedgerSortKey;
  label: string;
  align?: 'left' | 'right';
  paddingClass: string;
}

const SORTABLE_COLUMNS: readonly SortableColumn[] = [
  { key: 'invoiceNumber', label: 'Invoice No.', align: 'left', paddingClass: 'px-6' },
  { key: 'agency', label: 'Agency', align: 'left', paddingClass: 'px-4' },
  { key: 'billingPeriod', label: 'Billing Period', align: 'left', paddingClass: 'px-4' },
  { key: 'issueDate', label: 'Issue Date', align: 'left', paddingClass: 'px-4' },
  { key: 'hours', label: 'Hours', align: 'right', paddingClass: 'px-4' },
  { key: 'net', label: 'Net Earnings', align: 'right', paddingClass: 'px-4' },
  { key: 'status', label: 'Status', align: 'left', paddingClass: 'px-4' },
];

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  invoices,
  agencies,
  filterPreset = null,
  onClearFilterPreset,
  exportingReport = null,
  onExportMonthlySummaryPdf,
  onNewInvoice,
  onOpenInvoice,
  onQuickStatus,
  onPreviewPdf,
  onExportPdf,
  onDeleteDraft,
}) => {
  const [filter, setFilter] = useState<LedgerFilterState>(() =>
    filterPreset ? applyLedgerFilterPreset(filterPreset) : DEFAULT_LEDGER_FILTER,
  );
  const [sort, setSort] = useState<LedgerSortState>(DEFAULT_LEDGER_SORT);
  const lastAppliedPresetTokenRef = useRef<number | null>(filterPreset?.token ?? null);

  useEffect(() => {
    if (!filterPreset) return;
    if (lastAppliedPresetTokenRef.current === filterPreset.token) return;
    lastAppliedPresetTokenRef.current = filterPreset.token;
    setFilter(applyLedgerFilterPreset(filterPreset));
  }, [filterPreset]);

  const updateFilter = (updater: (prev: LedgerFilterState) => LedgerFilterState) => {
    setFilter(updater);
    if (filterPreset) {
      onClearFilterPreset?.();
    }
  };

  const handleClearFilters = () => {
    setFilter(DEFAULT_LEDGER_FILTER);
    onClearFilterPreset?.();
  };

  const years = useMemo(() => {
    const set = new Set<number>();
    invoices.forEach((inv) => set.add(inv.billingYear));
    if (filter.year !== null) {
      set.add(filter.year);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [invoices, filter.year]);

  const { invoices: filtered, totals: filteredTotals } = useMemo(
    () => queryLedgerInvoices(invoices, filter, sort),
    [invoices, filter, sort],
  );

  const filtersActive = hasActiveLedgerFilters(filter);
  const now = new Date();
  const monthlyExportYear = filter.year ?? now.getFullYear();
  const monthlyExportMonth = filter.month ?? now.getMonth() + 1;
  const monthlyExportAgency =
    filter.agencyId !== null ? agencies.find((ag) => ag.id === filter.agencyId) ?? null : null;
  const monthlyExportScopeText = `${formatBillingPeriod(monthlyExportYear, monthlyExportMonth)} (${
    monthlyExportAgency?.name ?? 'All Agencies'
  })`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-text">
            Billing Ledger
          </p>
          <h1 className="text-2xl font-semibold text-ivory tracking-tight mt-0.5">Invoices</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={exportingReport !== null}
            onClick={() =>
              onExportMonthlySummaryPdf(monthlyExportYear, monthlyExportMonth, filter.agencyId)
            }
            className="btn-silver py-2 px-3 text-xs"
            title={`Export ${monthlyExportScopeText} Monthly Summary PDF (excludes Drafts)`}
          >
            <CalendarRange className="w-3.5 h-3.5 text-silver" />
            {exportingReport === 'monthly-pdf' ? 'Exporting…' : 'Monthly Summary PDF'}
          </button>
          <button type="button" onClick={onNewInvoice} className="btn-gold">
            <Plus className="w-4 h-4" />
            New Invoice
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="tuxedo-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-silver-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filter.searchQuery}
              onChange={(e) =>
                updateFilter((prev) => ({ ...prev, searchQuery: e.target.value }))
              }
              placeholder="Search invoice #, agency, notes, rate tiers, or service notes…"
              aria-label="Search invoices"
              className="tuxedo-input pl-8 pr-8 text-xs"
            />
            {filter.searchQuery && (
              <button
                type="button"
                onClick={() => updateFilter((prev) => ({ ...prev, searchQuery: '' }))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-silver-muted hover:text-ivory transition"
                aria-label="Clear search"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={filter.agencyId ?? ''}
            onChange={(e) =>
              updateFilter((prev) => ({
                ...prev,
                agencyId: e.target.value ? Number(e.target.value) : null,
              }))
            }
            aria-label="Filter by Agency"
            className="tuxedo-input w-auto min-w-[180px] text-xs"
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
            value={filter.year ?? ''}
            onChange={(e) =>
              updateFilter((prev) => ({
                ...prev,
                year: e.target.value ? Number(e.target.value) : null,
              }))
            }
            aria-label="Filter by Year"
            className="tuxedo-input w-auto font-num text-xs"
          >
            <option value="">All Years</option>
            {years.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          <select
            value={filter.month ?? ''}
            onChange={(e) =>
              updateFilter((prev) => ({
                ...prev,
                month: e.target.value ? Number(e.target.value) : null,
              }))
            }
            aria-label="Filter by Month"
            className="tuxedo-input w-auto text-xs"
          >
            <option value="">All Months</option>
            {MONTH_NAMES.map((monthName, idx) => (
              <option key={monthName} value={idx + 1}>
                {monthName}
              </option>
            ))}
          </select>

          <select
            value={filter.status ?? ''}
            onChange={(e) =>
              updateFilter((prev) => ({
                ...prev,
                status: e.target.value ? (e.target.value as InvoiceStatus) : null,
              }))
            }
            aria-label="Filter by Status"
            className="tuxedo-input w-auto text-xs"
          >
            <option value="">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Sent">Sent</option>
            <option value="Paid">Paid</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-silver/10">
          <div className="flex items-center gap-5 text-xs text-silver-muted">
            <span>
              Showing <strong className="font-num text-ivory">{filteredTotals.count}</strong>
            </span>
            <span>
              Hours:{' '}
              <strong className="font-num text-ivory">
                {formatHours(filteredTotals.totalHours)}
              </strong>
            </span>
            <span>
              Net:{' '}
              <strong className="font-num text-gold-light">
                {formatCad(filteredTotals.netEarningsCents)}
              </strong>
            </span>
          </div>

          {filtersActive && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="btn-ghost text-xs text-gold-light hover:bg-gold/10"
            >
              <X className="w-3.5 h-3.5" />
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="tuxedo-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <FileText className="w-8 h-8 text-silver/40 mx-auto mb-3" />
            <p className="text-sm font-medium text-ivory">No matching invoices</p>
            <p className="text-xs text-silver-muted mt-1 mb-4">
              {invoices.length === 0
                ? 'Start by creating your first monthly invoice.'
                : 'Try adjusting your search or filters above.'}
            </p>
            {invoices.length === 0 ? (
              <button type="button" onClick={onNewInvoice} className="btn-gold">
                <Plus className="w-4 h-4" />
                New Invoice
              </button>
            ) : (
              filtersActive && (
                <button type="button" onClick={handleClearFilters} className="btn-silver text-xs">
                  <X className="w-3.5 h-3.5" />
                  Clear Filters
                </button>
              )
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="theme-table-head text-[11px] uppercase tracking-[0.12em] text-silver-muted">
                  {SORTABLE_COLUMNS.map((col) => {
                    const isActive = sort.key === col.key;
                    const isRight = col.align === 'right';
                    return (
                      <th
                        key={col.key}
                        aria-sort={
                          isActive
                            ? sort.direction === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                        }
                        className={`py-3 ${col.paddingClass} font-semibold ${
                          isRight ? 'text-right' : 'text-left'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSort((prev) => toggleLedgerSort(prev, col.key))}
                          className={`group inline-flex items-center gap-1.5 uppercase tracking-[0.12em] font-semibold transition focus:outline-none ${
                            isRight ? 'ml-auto flex-row-reverse' : ''
                          } ${isActive ? 'text-gold-light' : 'text-silver-muted hover:text-ivory'}`}
                        >
                          <span>{col.label}</span>
                          {isActive ? (
                            sort.direction === 'asc' ? (
                              <ArrowUp className="w-3.5 h-3.5 text-gold-light shrink-0" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5 text-gold-light shrink-0" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-35 group-hover:opacity-80 shrink-0" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                  <th className="py-3 px-6 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-silver/10 text-sm">
                {filtered.map((inv) => {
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
                      <td className="py-3.5 px-4 font-num text-xs text-silver-muted">
                        {inv.issueDate}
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
                            >
                              Mark {nextStatus}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onPreviewPdf(inv)}
                            className="btn-ghost"
                            title="Preview PDF"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportPdf(inv.id)}
                            className="btn-ghost"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          {inv.status === 'Draft' && (
                            <button
                              type="button"
                              onClick={() => onDeleteDraft(inv)}
                              className="btn-ghost text-danger hover:text-danger-hover"
                              title="Delete Draft"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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
