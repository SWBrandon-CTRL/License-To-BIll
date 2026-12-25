import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  FileText,
  LayoutDashboard,
  Plus,
  Settings,
} from 'lucide-react';
import { getBackupReminderStatus } from '../shared/backupReminder';
import { formatBillingPeriod } from '../shared/billing';
import type { LedgerFilterPreset } from '../shared/ledgerQuery';
import type {
  Agency,
  AppInfo,
  AutoBackupStatus,
  DashboardChartSeries,
  DashboardSummary,
  Invoice,
  InvoiceStatus,
  MonthlyTargetsInput,
  Practitioner,
  ReportExportKind,
} from '../shared/types';
import { normalizeUiTheme } from '../shared/themes';
import { NibLogo } from './components/NibLogo';
import { PdfPreviewModal } from './components/PdfPreviewModal';
import { ToastNotification, type ToastState } from './components/ToastNotification';
import { usePdfPreview } from './hooks/usePdfPreview';
import { formatIpcError } from './utils/formatIpcError';
import { AgenciesView } from './views/AgenciesView';
import { DashboardView } from './views/DashboardView';
import { InvoiceEditorView } from './views/InvoiceEditorView';
import { InvoicesView } from './views/InvoicesView';
import { SettingsView } from './views/SettingsView';

type NavTab = 'dashboard' | 'invoices' | 'agencies' | 'settings';

export const App: React.FC = () => {
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [editingInvoice, setEditingInvoice] = useState<Invoice | 'new' | null>(null);

  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [practitioner, setPractitioner] = useState<Practitioner | null>(null);
  const [autoBackupStatus, setAutoBackupStatus] = useState<AutoBackupStatus | null>(null);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [chartSeries, setChartSeries] = useState<DashboardChartSeries | null>(null);

  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [selectedAgencyId, setSelectedAgencyId] = useState<number | null>(null);
  const [chartAgencyId, setChartAgencyId] = useState<number | null>(null);
  const selectedYearRef = useRef(selectedYear);
  const selectedAgencyIdRef = useRef(selectedAgencyId);
  const chartAgencyIdRef = useRef(chartAgencyId);
  selectedYearRef.current = selectedYear;
  selectedAgencyIdRef.current = selectedAgencyId;
  chartAgencyIdRef.current = chartAgencyId;
  const [focusedAgencyId, setFocusedAgencyId] = useState<number | null>(null);
  const [invoiceFilterPreset, setInvoiceFilterPreset] = useState<LedgerFilterPreset | null>(null);
  const filterPresetTokenRef = useRef(0);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [exportingReport, setExportingReport] = useState<ReportExportKind | null>(null);
  const [ledgerPreviewInvoiceId, setLedgerPreviewInvoiceId] = useState<number | null>(null);
  const {
    preview: ledgerPreview,
    openPreview: openLedgerPreview,
    closePreview: closeLedgerPreviewState,
    runExport: runLedgerPreviewExport,
  } = usePdfPreview();
  const [loading, setLoading] = useState(true);

  const handleOpenInvoices = useCallback((preset?: Omit<LedgerFilterPreset, 'token'>) => {
    if (preset) {
      filterPresetTokenRef.current += 1;
      setInvoiceFilterPreset({
        ...preset,
        token: filterPresetTokenRef.current,
      });
    } else {
      setInvoiceFilterPreset(null);
    }
    setEditingInvoice(null);
    setTab('invoices');
  }, []);

  const showToast = useCallback(
    (
      message: string,
      filePath?: string,
      variant: 'default' | 'warning' = 'default',
      openLabel?: string,
    ) => {
      setToast({ message, filePath, variant, openLabel });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const duration = toast.filePath ? 8000 : toast.variant === 'warning' ? 6500 : 4200;
    const timer = window.setTimeout(() => setToast(null), duration);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshAll = useCallback(
    async (
      year = selectedYearRef.current,
      agencyId = selectedAgencyIdRef.current,
      activeChartAgencyId = chartAgencyIdRef.current,
    ) => {
      const [info, prac, ags, invs, backupStatus] = await Promise.all([
        window.licenseToBill.getAppInfo(),
        window.licenseToBill.getPractitioner(),
        window.licenseToBill.listAgencies(true),
        window.licenseToBill.listInvoices(),
        window.licenseToBill.getAutoBackupStatus(),
      ]);
      const agencyIds = new Set(ags.map((ag) => ag.id));
      const effectiveAgencyId = agencyId !== null && agencyIds.has(agencyId) ? agencyId : null;
      const effectiveChartAgencyId =
        activeChartAgencyId !== null && agencyIds.has(activeChartAgencyId)
          ? activeChartAgencyId
          : null;

      if (effectiveAgencyId !== agencyId) {
        setSelectedAgencyId(effectiveAgencyId);
      }
      if (effectiveChartAgencyId !== activeChartAgencyId) {
        setChartAgencyId(effectiveChartAgencyId);
      }
      setFocusedAgencyId((prev) => (prev !== null && !agencyIds.has(prev) ? null : prev));

      const [dash, chart] = await Promise.all([
        window.licenseToBill.getDashboardSummary(year, effectiveAgencyId),
        window.licenseToBill.getDashboardChartSeries(year, effectiveChartAgencyId),
      ]);

      setAppInfo(info);
      setPractitioner(prac);
      setAgencies(ags);
      setInvoices(invs);
      setEditingInvoice((prev) => {
        if (!prev || prev === 'new') return prev;
        return invs.find((inv) => inv.id === prev.id) ?? prev;
      });
      setDashboard(dash);
      setChartSeries(chart);
      setAutoBackupStatus(backupStatus);
      return backupStatus;
    },
    [],
  );

  useEffect(() => {
    void refreshAll().finally(() => setLoading(false));
  }, [refreshAll]);

  useEffect(() => {
    if (!practitioner) return;
    document.documentElement.dataset.theme = normalizeUiTheme(practitioner.theme);
  }, [practitioner?.theme]);

  const handleYearChange = async (year: number) => {
    setSelectedYear(year);
    const [dash, chart] = await Promise.all([
      window.licenseToBill.getDashboardSummary(year, selectedAgencyId),
      window.licenseToBill.getDashboardChartSeries(year, chartAgencyId),
    ]);
    setDashboard(dash);
    setChartSeries(chart);
  };

  const handleAgencyFilterChange = async (agencyId: number | null) => {
    setSelectedAgencyId(agencyId);
    const dash = await window.licenseToBill.getDashboardSummary(selectedYear, agencyId);
    setDashboard(dash);
  };

  const handleChartAgencyFilterChange = async (agencyId: number | null) => {
    setChartAgencyId(agencyId);
    const chart = await window.licenseToBill.getDashboardChartSeries(selectedYear, agencyId);
    setChartSeries(chart);
  };

  const handleSaveMonthlyTargets = async (targets: MonthlyTargetsInput) => {
    const updated = await window.licenseToBill.updateMonthlyTargets(targets);
    setPractitioner(updated);
    const dash = await window.licenseToBill.getDashboardSummary(selectedYear, selectedAgencyId);
    setDashboard(dash);
    const hasTargets =
      (updated.monthlyNetTargetCents !== null && updated.monthlyNetTargetCents > 0) ||
      (updated.monthlyHoursTarget !== null && updated.monthlyHoursTarget > 0);
    showToast(hasTargets ? 'Monthly targets saved.' : 'Monthly targets cleared.');
  };

  const handleOpenNewInvoice = () => {
    setTab('invoices');
    setEditingInvoice('new');
  };

  const handleOpenInvoice = async (invoiceId: number) => {
    const fresh = await window.licenseToBill.getInvoice(invoiceId);
    if (fresh) {
      setTab('invoices');
      setEditingInvoice(fresh);
    }
  };

  const handleInvoiceSaved = async (saved: Invoice) => {
    setEditingInvoice(saved);
    const backupStatus = await refreshAll();
    if (backupStatus.lastError) {
      showToast(
        `Saved ${saved.invoiceNumber}. Automatic backup could not write — check Settings.`,
        undefined,
        'warning',
      );
    } else {
      showToast(`Saved ${saved.invoiceNumber}.`);
    }
  };

  const handleStatusChange = async (invoiceId: number, status: InvoiceStatus) => {
    try {
      const updated = await window.licenseToBill.updateInvoiceStatus(invoiceId, status);
      if (editingInvoice && editingInvoice !== 'new' && editingInvoice.id === invoiceId) {
        setEditingInvoice(updated);
      }
      const backupStatus = await refreshAll();
      if (backupStatus.lastError) {
        showToast(
          `${updated.invoiceNumber} marked as ${status}. Automatic backup could not write — check Settings.`,
          undefined,
          'warning',
        );
      } else {
        showToast(`${updated.invoiceNumber} marked as ${status}.`);
      }
    } catch (err) {
      showToast(formatIpcError(err, 'Failed to update invoice status.'), undefined, 'warning');
    }
  };

  const handleDeleteDraft = async (inv: Invoice) => {
    const confirmed = window.confirm(`Delete draft invoice ${inv.invoiceNumber}?`);
    if (!confirmed) return;
    try {
      await window.licenseToBill.deleteDraftInvoice(inv.id);
      if (editingInvoice && editingInvoice !== 'new' && editingInvoice.id === inv.id) {
        setEditingInvoice(null);
      }
      await refreshAll();
      showToast(`Deleted draft ${inv.invoiceNumber}.`);
    } catch (err) {
      showToast(formatIpcError(err, 'Failed to delete draft invoice.'), undefined, 'warning');
    }
  };

  const handleOpenPath = useCallback(
    async (filePath: string) => {
      try {
        await window.licenseToBill.openPath(filePath);
      } catch (err) {
        showToast(formatIpcError(err, 'Could not open file.'), undefined, 'warning');
      }
    },
    [showToast],
  );

  const handleShowItemInFolder = useCallback(
    async (filePath: string) => {
      try {
        await window.licenseToBill.showItemInFolder(filePath);
      } catch (err) {
        showToast(formatIpcError(err, 'Could not reveal file in folder.'), undefined, 'warning');
      }
    },
    [showToast],
  );

  const handleExportPdf = async (invoiceId: number, saveAs = false) => {
    try {
      const result = await window.licenseToBill.exportInvoicePdf(invoiceId, saveAs);
      if (result) {
        const fresh = await window.licenseToBill.getInvoice(invoiceId);
        if (fresh) {
          setEditingInvoice((prev) =>
            prev && prev !== 'new' && prev.id === invoiceId ? fresh : prev,
          );
        }
        const backupStatus = await refreshAll();
        if (backupStatus.lastError) {
          showToast(
            `Exported ${result.fileName}. Automatic backup could not write — check Settings.`,
            result.filePath,
            'warning',
            'Open PDF',
          );
        } else {
          showToast(`Exported ${result.fileName}`, result.filePath, 'default', 'Open PDF');
        }
      }
    } catch (err) {
      showToast(formatIpcError(err, 'PDF export failed.'), undefined, 'warning');
    }
  };

  const closeLedgerPreview = useCallback(() => {
    setLedgerPreviewInvoiceId(null);
    closeLedgerPreviewState();
  }, [closeLedgerPreviewState]);

  const handlePreviewLedgerInvoice = useCallback(
    async (invoice: Invoice) => {
      setLedgerPreviewInvoiceId(invoice.id);
      await openLedgerPreview(
        {
          title: invoice.invoiceNumber,
          subtitle: `${invoice.agencyNameSnapshot} • ${formatBillingPeriod(invoice.billingYear, invoice.billingMonth)}`,
          badgeText: invoice.status,
        },
        () => window.licenseToBill.previewSavedInvoicePdf(invoice.id),
      );
    },
    [openLedgerPreview],
  );

  const handleExportFromLedgerPreview = async () => {
    if (ledgerPreviewInvoiceId === null) return;
    const invoiceId = ledgerPreviewInvoiceId;
    await runLedgerPreviewExport(async () => {
      await handleExportPdf(invoiceId, false);
      closeLedgerPreview();
    });
  };

  const handleExportAnnualReport = async (format: 'csv' | 'pdf') => {
    if (exportingReport) return;
    setExportingReport(format);
    try {
      const result =
        format === 'csv'
          ? await window.licenseToBill.exportAnnualCsv(selectedYear, selectedAgencyId)
          : await window.licenseToBill.exportAnnualSummaryPdf(selectedYear, selectedAgencyId);

      if (result.status === 'empty') {
        const selectedAgency =
          selectedAgencyId !== null
            ? agencies.find((ag) => ag.id === selectedAgencyId) ?? null
            : null;
        const scopeText = selectedAgency
          ? `for ${selectedAgency.name} in ${selectedYear}`
          : `in ${selectedYear}`;
        showToast(
          `No finalized (Sent or Paid) invoices ${scopeText}. Draft invoices are excluded from annual exports.`,
          undefined,
          'warning',
        );
      } else if (result.status === 'exported') {
        showToast(
          `Exported ${result.fileName}`,
          result.filePath,
          'default',
          format === 'csv' ? 'Open File' : 'Open PDF',
        );
      }
    } catch (err) {
      showToast(formatIpcError(err, 'Annual export failed.'), undefined, 'warning');
    } finally {
      setExportingReport(null);
    }
  };

  const handleExportMonthlySummaryPdf = async (
    year: number,
    month: number,
    agencyId: number | null,
  ) => {
    if (exportingReport) return;
    setExportingReport('monthly-pdf');
    try {
      const result = await window.licenseToBill.exportMonthlySummaryPdf(year, month, agencyId);
      if (result.status === 'empty') {
        const selectedAgency =
          agencyId !== null ? agencies.find((ag) => ag.id === agencyId) ?? null : null;
        const periodLabel = formatBillingPeriod(year, month);
        const scopeText = selectedAgency
          ? `for ${selectedAgency.name} in ${periodLabel}`
          : `in ${periodLabel}`;
        showToast(
          `No finalized (Sent or Paid) invoices ${scopeText}. Draft invoices are excluded from monthly exports.`,
          undefined,
          'warning',
        );
      } else if (result.status === 'exported') {
        showToast(`Exported ${result.fileName}`, result.filePath, 'default', 'Open PDF');
      }
    } catch (err) {
      showToast(formatIpcError(err, 'Monthly Summary export failed.'), undefined, 'warning');
    } finally {
      setExportingReport(null);
    }
  };

  const backupReminder = practitioner
    ? getBackupReminderStatus(practitioner.lastBackupAt, invoices.length)
    : null;

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'invoices', label: 'Invoices', icon: FileText },
    { id: 'agencies', label: 'Agencies', icon: Building2 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  if (loading || !practitioner) {
    return (
      <div className="h-screen w-screen bg-obsidian flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <NibLogo className="w-12 h-12 animate-pulse" />
          <p className="text-xs uppercase tracking-[0.22em] text-silver-muted">
            Loading License to Bill…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-obsidian text-ivory">
      {/* Sidebar Rail */}
      <aside className="w-64 shrink-0 theme-sidebar flex flex-col justify-between">
        <div>
          {/* Brand Header */}
          <div className="px-5 py-6 border-b theme-sidebar-divider flex items-center gap-3">
            <NibLogo className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-[0.12em] uppercase text-sidebar-text truncate">
                License to Bill
              </div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-sidebar-accent mt-0.5">
                Private Practice
              </div>
            </div>
          </div>

          {/* Primary Action */}
          <div className="p-4">
            <button
              type="button"
              onClick={handleOpenNewInvoice}
              className="btn-gold w-full justify-center py-2.5"
            >
              <Plus className="w-4 h-4" />
              New Invoice
            </button>
          </div>

          {/* Navigation */}
          <nav className="px-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'invoices') {
                      handleOpenInvoices();
                    } else {
                      setTab(item.id);
                      setEditingInvoice(null);
                    }
                  }}
                  className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive ? 'theme-sidebar-nav-active' : 'theme-sidebar-nav-idle'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${isActive ? 'text-sidebar-accent' : 'text-sidebar-muted'}`}
                  />
                  <span>{item.label}</span>
                  {item.id === 'settings' && backupReminder?.isOverdue && (
                    <span
                      className="ml-auto w-2 h-2 rounded-full bg-amber-400 ring-2 ring-amber-400/25 shrink-0"
                      title="Backup overdue — open Settings to back up your data"
                      aria-label="Backup overdue"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Practitioner Footer Card */}
        <div className="p-4 border-t theme-sidebar-divider">
          <div className="rounded-lg theme-sidebar-card px-3.5 py-3">
            {practitioner.fullName.trim() ? (
              <>
                <div className="text-xs font-semibold text-sidebar-text truncate">
                  {practitioner.fullName}
                </div>
                {practitioner.email.trim() && (
                  <div className="text-[11px] text-sidebar-muted truncate mt-0.5">
                    {practitioner.email}
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTab('settings');
                  setEditingInvoice(null);
                }}
                className="w-full text-left group"
              >
                <div className="text-xs font-semibold text-sidebar-accent group-hover:underline">
                  Complete your profile →
                </div>
                <div className="text-[11px] text-sidebar-muted mt-0.5">
                  Add your name &amp; invoice header
                </div>
              </button>
            )}
            <div className="mt-2 pt-2 border-t theme-sidebar-divider flex items-center justify-between text-[10px] uppercase tracking-wider text-sidebar-muted">
              <span>CAD &bull; Local DB</span>
              <span className="font-num">v{appInfo?.version ?? __APP_VERSION__}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto px-8 py-7 relative">
        <div className="max-w-6xl mx-auto">
          {tab === 'dashboard' && (
            <DashboardView
              summary={dashboard}
              chartSeries={chartSeries}
              practitioner={practitioner}
              agencies={agencies}
              totalInvoiceCount={invoices.length}
              selectedYear={selectedYear}
              selectedAgencyId={selectedAgencyId}
              chartAgencyId={chartAgencyId}
              onChangeYear={(y) => void handleYearChange(y)}
              onChangeAgencyId={(id) => void handleAgencyFilterChange(id)}
              onChangeChartAgencyId={(id) => void handleChartAgencyFilterChange(id)}
              onNewInvoice={handleOpenNewInvoice}
              onOpenInvoice={(id) => void handleOpenInvoice(id)}
              onQuickStatus={(inv, next) => void handleStatusChange(inv.id, next)}
              onExportPdf={(id) => void handleExportPdf(id, false)}
              exportingReport={exportingReport}
              onExportAnnualCsv={() => void handleExportAnnualReport('csv')}
              onExportAnnualSummaryPdf={() => void handleExportAnnualReport('pdf')}
              onExportMonthlySummaryPdf={(yr, mo, agId) =>
                void handleExportMonthlySummaryPdf(yr, mo, agId)
              }
              onViewAllInvoices={() => handleOpenInvoices()}
              onSelectMonth={(year, month) =>
                handleOpenInvoices({ year, month, agencyId: chartAgencyId })
              }
              onSaveMonthlyTargets={handleSaveMonthlyTargets}
              onGoToSettings={() => {
                setTab('settings');
                setEditingInvoice(null);
              }}
              onGoToAgencies={() => {
                setTab('agencies');
                setEditingInvoice(null);
              }}
            />
          )}

          {tab === 'invoices' && editingInvoice === null && (
            <InvoicesView
              invoices={invoices}
              agencies={agencies}
              filterPreset={invoiceFilterPreset}
              onClearFilterPreset={() => setInvoiceFilterPreset(null)}
              exportingReport={exportingReport}
              onExportMonthlySummaryPdf={(yr, mo, agId) =>
                void handleExportMonthlySummaryPdf(yr, mo, agId)
              }
              onNewInvoice={handleOpenNewInvoice}
              onOpenInvoice={(id) => void handleOpenInvoice(id)}
              onQuickStatus={(inv, next) => void handleStatusChange(inv.id, next)}
              onPreviewPdf={(inv) => void handlePreviewLedgerInvoice(inv)}
              onExportPdf={(id) => void handleExportPdf(id, false)}
              onDeleteDraft={(inv) => void handleDeleteDraft(inv)}
            />
          )}

          {tab === 'invoices' && editingInvoice !== null && (
            <InvoiceEditorView
              invoice={editingInvoice === 'new' ? null : editingInvoice}
              agencies={agencies}
              practitioner={practitioner}
              onBack={() => setEditingInvoice(null)}
              onSaved={handleInvoiceSaved}
              onStatusChange={handleStatusChange}
              onExportPdf={handleExportPdf}
              onOpenPath={(filePath) => void handleOpenPath(filePath)}
              onShowItemInFolder={(filePath) => void handleShowItemInFolder(filePath)}
              onGoToSettings={() => {
                setEditingInvoice(null);
                setTab('settings');
              }}
              onGoToAgencies={() => {
                setEditingInvoice(null);
                setTab('agencies');
              }}
              onManageAgencyTiers={(agencyId) => {
                setFocusedAgencyId(agencyId);
                setEditingInvoice(null);
                setTab('agencies');
              }}
            />
          )}

          {tab === 'agencies' && (
            <AgenciesView
              agencies={agencies}
              invoices={invoices}
              initialAgencyId={focusedAgencyId}
              onAgenciesChanged={async () => refreshAll()}
              onNotify={(msg, variant) => showToast(msg, undefined, variant)}
            />
          )}

          {tab === 'settings' && (
            <SettingsView
              practitioner={practitioner}
              appInfo={appInfo}
              invoiceCount={invoices.length}
              autoBackupStatus={autoBackupStatus}
              onPractitionerUpdated={(updated) => {
                setPractitioner(updated);
                void window.licenseToBill
                  .getAutoBackupStatus()
                  .then((status) => setAutoBackupStatus(status));
              }}
              onDataRestored={async () => {
                await refreshAll();
              }}
              onNotify={(msg, variant) => showToast(msg, undefined, variant)}
            />
          )}
        </div>
      </main>

      {/* Ledger PDF Preview Modal */}
      <PdfPreviewModal
        isOpen={ledgerPreview.isOpen}
        title={ledgerPreview.title}
        subtitle={ledgerPreview.subtitle}
        badgeText={ledgerPreview.badgeText}
        pdfBytes={ledgerPreview.pdfBytes}
        loading={ledgerPreview.loading}
        error={ledgerPreview.error}
        exporting={ledgerPreview.exporting}
        exportLabel="Export PDF"
        onExport={handleExportFromLedgerPreview}
        onClose={closeLedgerPreview}
      />

      {/* Toast Notification */}
      {toast && (
        <ToastNotification
          toast={toast}
          onOpenPath={(filePath) => void handleOpenPath(filePath)}
          onShowItemInFolder={(filePath) => void handleShowItemInFolder(filePath)}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
};
