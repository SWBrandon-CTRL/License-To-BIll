import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Building2,
  ChevronDown,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  countAgencyInvoices,
  getAgencyDeleteBlockerMessage,
  getNextActiveAgencyAfterRemoval,
} from '../../shared/agencyLifecycle';
import { centsToDollars, dollarsToCents, formatCad, formatSplit } from '../../shared/billing';
import { stepDollarRateInput, stepPercentInput } from '../../shared/numericStepper';
import type {
  Agency,
  AgencySaveInput,
  AutoBackupStatus,
  BillingType,
  Invoice,
  RateTierInput,
  SignatoryInput,
} from '../../shared/types';
import { NumberStepperInput } from '../components/NumberStepperInput';
import { formatIpcError } from '../utils/formatIpcError';

interface AgenciesViewProps {
  agencies: Agency[];
  invoices?: Invoice[];
  initialAgencyId?: number | null;
  onAgenciesChanged: () => Promise<AutoBackupStatus | void>;
  onNotify: (message: string, variant?: 'default' | 'warning') => void;
}

interface TierFormRow {
  key: string;
  id?: number;
  name: string;
  billingType: BillingType;
  grossDollarsStr: string;
  splitOverrideStr: string;
  isArchived: boolean;
}

interface SignatoryFormRow {
  key: string;
  id?: number;
  label: string;
  title: string;
}

function parsePercentField(raw: string, label: string): { value: number } | { error: string } {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    return { error: `${label} must be between 0 and 100.` };
  }
  return { value: parsed };
}

function createEmptyAgencyDraft() {
  return {
    id: undefined as number | undefined,
    name: '',
    address: '',
    email: '',
    notes: '',
    defaultPayoutSplitStr: '50',
    taxEnabled: false,
    taxLabel: 'HST',
    taxRatePercentStr: '13',
    taxNumber: '',
    taxSetAsidePercentStr: '',
    rateTiers: [
      {
        key: 'new-t-1',
        name: '$160/hr Standard Rate',
        billingType: 'hourly' as BillingType,
        grossDollarsStr: '160.00',
        splitOverrideStr: '',
        isArchived: false,
      },
    ] as TierFormRow[],
    signatories: [
      { key: 'new-s-1', label: 'Authorized Signature 1', title: '' },
      { key: 'new-s-2', label: 'Authorized Signature 2', title: '' },
    ] as SignatoryFormRow[],
  };
}

function agencyToDraft(ag: Agency) {
  return {
    id: ag.id as number | undefined,
    name: ag.name,
    address: ag.address,
    email: ag.email,
    notes: ag.notes,
    defaultPayoutSplitStr: String(ag.defaultPayoutSplit),
    taxEnabled: ag.taxEnabled,
    taxLabel: ag.taxLabel,
    taxRatePercentStr: String(ag.taxRatePercent),
    taxNumber: ag.taxNumber,
    taxSetAsidePercentStr:
      ag.taxSetAsidePercent !== null && ag.taxSetAsidePercent > 0
        ? String(ag.taxSetAsidePercent)
        : '',
    rateTiers: ag.rateTiers.map((t) => ({
      key: `tier-${t.id}`,
      id: t.id,
      name: t.name,
      billingType: t.billingType,
      grossDollarsStr: centsToDollars(t.grossRateCents).toFixed(2),
      splitOverrideStr: t.payoutSplitOverride === null ? '' : String(t.payoutSplitOverride),
      isArchived: t.isArchived,
    })),
    signatories: ag.signatories.map((s) => ({
      key: `sig-${s.id}`,
      id: s.id,
      label: s.label,
      title: s.title,
    })),
  };
}

export const AgenciesView: React.FC<AgenciesViewProps> = ({
  agencies,
  invoices = [],
  initialAgencyId,
  onAgenciesChanged,
  onNotify,
}) => {
  const activeAgencies = useMemo(() => agencies.filter((a) => !a.isArchived), [agencies]);
  const archivedAgencies = useMemo(() => agencies.filter((a) => a.isArchived), [agencies]);

  const initialAgency =
    (initialAgencyId ? agencies.find((a) => a.id === initialAgencyId) : null) ??
    activeAgencies[0] ??
    null;
  const [selectedId, setSelectedId] = useState<number | 'new'>(initialAgency?.id ?? 'new');
  const [draft, setDraft] = useState(() =>
    initialAgency ? agencyToDraft(initialAgency) : createEmptyAgencyDraft(),
  );
  const [showArchived, setShowArchived] = useState<boolean>(() =>
    Boolean(initialAgency?.isArchived),
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newAgencyFocusTick, setNewAgencyFocusTick] = useState(0);

  const previousSelectedIdRef = useRef<number | null>(initialAgency?.id ?? null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const selectAgencyDraft = (ag: Agency | null, options?: { clearError?: boolean }) => {
    if (ag) {
      previousSelectedIdRef.current = ag.id;
      setSelectedId(ag.id);
      setDraft(agencyToDraft(ag));
      if (ag.isArchived) {
        setShowArchived(true);
      }
    } else {
      previousSelectedIdRef.current = null;
      setSelectedId('new');
      setDraft(createEmptyAgencyDraft());
    }
    if (options?.clearError) {
      setError(null);
    }
  };

  useEffect(() => {
    if (!initialAgencyId) return;
    const target = agencies.find((a) => a.id === initialAgencyId);
    if (target) {
      selectAgencyDraft(target, { clearError: true });
    }
  }, [initialAgencyId]);

  useEffect(() => {
    if (selectedId === 'new') return;
    const found = agencies.find((a) => a.id === selectedId);
    if (found) {
      setDraft(agencyToDraft(found));
    } else {
      selectAgencyDraft(activeAgencies[0] ?? null);
    }
  }, [agencies, activeAgencies, selectedId]);

  useEffect(() => {
    if (newAgencyFocusTick === 0 || selectedId !== 'new') return;
    const frameId = window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      nameInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [newAgencyFocusTick, selectedId]);

  useEffect(() => {
    if (!error) return;
    errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [error]);

  const selectAgency = (ag: Agency) => {
    selectAgencyDraft(ag, { clearError: true });
  };

  const startNewAgency = () => {
    if (selectedId !== 'new') {
      previousSelectedIdRef.current = selectedId;
    }
    setSelectedId('new');
    setDraft(createEmptyAgencyDraft());
    setError(null);
    setNewAgencyFocusTick((tick) => tick + 1);
  };

  const cancelNewAgency = () => {
    setError(null);
    const prevId = previousSelectedIdRef.current;
    const fallback =
      (prevId !== null ? agencies.find((a) => a.id === prevId) : null) ??
      activeAgencies[0] ??
      null;
    if (fallback) {
      selectAgency(fallback);
    } else {
      setDraft(createEmptyAgencyDraft());
    }
  };

  const isCreatingNew = selectedId === 'new';
  const canCancelNewAgency =
    activeAgencies.length > 0 ||
    (previousSelectedIdRef.current !== null &&
      agencies.some((a) => a.id === previousSelectedIdRef.current));
  const selectedAgencyObj =
    selectedId === 'new' ? null : agencies.find((a) => a.id === selectedId) ?? null;

  const parsedDefaultSplitPreview = Number.parseFloat(draft.defaultPayoutSplitStr);
  const defaultSplitNum = Number.isFinite(parsedDefaultSplitPreview)
    ? parsedDefaultSplitPreview
    : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!draft.name.trim()) {
      setError('Agency name is required.');
      nameInputRef.current?.focus();
      return;
    }

    const defaultSplitResult = parsePercentField(
      draft.defaultPayoutSplitStr,
      'Default Payout Split (%)',
    );
    if ('error' in defaultSplitResult) {
      setError(defaultSplitResult.error);
      return;
    }

    let parsedTaxRate = 13;
    if (draft.taxEnabled) {
      const taxRateResult = parsePercentField(draft.taxRatePercentStr, 'Tax Rate (%)');
      if ('error' in taxRateResult) {
        setError(taxRateResult.error);
        return;
      }
      parsedTaxRate = taxRateResult.value;
    }

    const rateTiers: RateTierInput[] = [];
    for (const tier of draft.rateTiers) {
      const trimmedTierName = tier.name.trim();
      if (!trimmedTierName) continue;

      const parsedClientRate = Number.parseFloat(tier.grossDollarsStr);
      if (!Number.isFinite(parsedClientRate) || parsedClientRate < 0) {
        setError(`Client Rate ($) for "${trimmedTierName}" must be 0 or greater.`);
        return;
      }

      let payoutSplitOverride: number | null = null;
      if (tier.splitOverrideStr.trim() !== '') {
        const overrideResult = parsePercentField(
          tier.splitOverrideStr,
          `Split Override (%) for "${trimmedTierName}"`,
        );
        if ('error' in overrideResult) {
          setError(overrideResult.error);
          return;
        }
        payoutSplitOverride = overrideResult.value;
      }

      rateTiers.push({
        id: tier.id,
        name: trimmedTierName,
        billingType: tier.billingType,
        grossRateCents: dollarsToCents(parsedClientRate),
        payoutSplitOverride,
        isArchived: tier.isArchived,
      });
    }

    const signatories: SignatoryInput[] = draft.signatories.map((s) => ({
      id: s.id,
      label: s.label.trim(),
      title: s.title.trim(),
    }));

    const trimmedSetAside = draft.taxSetAsidePercentStr.trim();
    let taxSetAsidePercent: number | null = null;
    if (trimmedSetAside !== '') {
      const setAsideResult = parsePercentField(
        trimmedSetAside,
        'Estimated Tax / CPP Set-Aside (%)',
      );
      if ('error' in setAsideResult) {
        setError(setAsideResult.error);
        return;
      }
      taxSetAsidePercent = setAsideResult.value > 0 ? setAsideResult.value : null;
    }

    const payload: AgencySaveInput = {
      id: draft.id,
      name: draft.name.trim(),
      address: draft.address,
      email: draft.email,
      notes: draft.notes,
      defaultPayoutSplit: defaultSplitResult.value,
      taxEnabled: draft.taxEnabled,
      taxLabel: draft.taxLabel,
      taxRatePercent: parsedTaxRate,
      taxNumber: draft.taxNumber,
      taxSetAsidePercent,
      rateTiers,
      signatories,
    };

    const wasCreating = isCreatingNew;
    setSaving(true);
    try {
      const saved = await window.licenseToBill.saveAgency(payload);
      const draftInvoices = wasCreating
        ? []
        : await window.licenseToBill.listInvoices({ agencyId: saved.id, status: 'Draft' });
      const backupStatus = await onAgenciesChanged();
      selectAgencyDraft(saved);
      if (wasCreating) {
        onNotify(`Created agency "${saved.name}".`);
      } else if (draftInvoices.length > 0) {
        const draftLabel =
          draftInvoices.length === 1
            ? '1 Draft invoice'
            : `${draftInvoices.length} Draft invoices`;
        if (backupStatus?.lastError) {
          onNotify(
            `Saved agency "${saved.name}". Updated ${draftLabel}; Sent/Paid invoices remain untouched. Automatic backup could not write — check Settings.`,
            'warning',
          );
        } else {
          onNotify(
            `Saved agency "${saved.name}". Updated ${draftLabel}; Sent/Paid invoices remain untouched.`,
          );
        }
      } else {
        onNotify(`Saved agency "${saved.name}". Sent/Paid invoices remain untouched.`);
      }
    } catch (err) {
      setError(formatIpcError(err, 'Failed to save agency.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!selectedAgencyObj || saving || deleting) return;
    setError(null);
    const wasArchived = selectedAgencyObj.isArchived;
    const agencyName = selectedAgencyObj.name;
    const nextActive = !wasArchived
      ? getNextActiveAgencyAfterRemoval(activeAgencies, selectedAgencyObj.id)
      : null;

    try {
      await window.licenseToBill.setAgencyArchived(selectedAgencyObj.id, !wasArchived);
      if (!wasArchived) {
        selectAgencyDraft(nextActive);
      } else if (archivedAgencies.length <= 1) {
        setShowArchived(false);
      }
      await onAgenciesChanged();
      onNotify(
        wasArchived
          ? `Restored "${agencyName}".`
          : `Archived "${agencyName}". Historical invoices remain intact.`,
      );
    } catch (err) {
      setError(
        formatIpcError(err, wasArchived ? 'Failed to restore agency.' : 'Failed to archive agency.'),
      );
    }
  };

  const handleDeleteAgency = async () => {
    if (!selectedAgencyObj || saving || deleting) return;
    setError(null);

    const counts = countAgencyInvoices(invoices, selectedAgencyObj.id);
    const blocker = getAgencyDeleteBlockerMessage(selectedAgencyObj.name, counts);
    if (blocker) {
      setError(blocker);
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete "${selectedAgencyObj.name}" along with its Rate Tiers and Signatories? This cannot be undone.`,
    );
    if (!confirmed) return;

    const deletedName = selectedAgencyObj.name;
    const wasArchived = selectedAgencyObj.isArchived;
    const nextActive = getNextActiveAgencyAfterRemoval(activeAgencies, selectedAgencyObj.id);

    setDeleting(true);
    try {
      await window.licenseToBill.deleteAgency(selectedAgencyObj.id);
      selectAgencyDraft(nextActive);
      if (wasArchived && archivedAgencies.length <= 1) {
        setShowArchived(false);
      }
      await onAgenciesChanged();
      onNotify(`Deleted agency "${deletedName}".`);
    } catch (err) {
      setError(formatIpcError(err, 'Failed to delete agency.'));
    } finally {
      setDeleting(false);
    }
  };

  const renderAgencyCard = (ag: Agency) => {
    const isSelected = selectedId === ag.id;
    return (
      <button
        key={ag.id}
        type="button"
        onClick={() => selectAgency(ag)}
        className={`w-full text-left rounded-xl border p-4 transition ${
          isSelected
            ? 'bg-obsidian-elevated border-gold/60 shadow-goldGlow'
            : 'bg-obsidian-surface border-[var(--card-border)] hover:border-silver/50'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Building2
              className={`w-4 h-4 shrink-0 ${isSelected ? 'text-gold-text' : 'text-silver'}`}
            />
            <span className="font-semibold text-sm text-ivory truncate">{ag.name}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {ag.taxSetAsidePercent !== null && ag.taxSetAsidePercent > 0 && (
              <span
                className="text-[10px] font-num font-medium px-2 py-0.5 rounded bg-gold/15 border border-gold/30 text-gold-text"
                title="Estimated Tax / CPP Set-Aside"
              >
                Set-Aside {formatSplit(ag.taxSetAsidePercent)}
              </span>
            )}
            {ag.isArchived && (
              <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-silver/15 text-silver">
                Archived
              </span>
            )}
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between text-xs text-silver-muted">
          <span>
            Split:{' '}
            <strong className="font-num text-gold-light">
              {formatSplit(ag.defaultPayoutSplit)}
            </strong>
          </span>
          <span className="font-num">
            {ag.rateTiers.filter((t) => !t.isArchived).length} tiers &bull; {ag.signatories.length}{' '}
            signers
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-text">
            Practice Contracts
          </p>
          <h1 className="text-2xl font-semibold text-ivory tracking-tight mt-0.5">
            Agencies, Splits &amp; Rate Tiers
          </h1>
        </div>

        <button type="button" onClick={startNewAgency} className="btn-gold">
          <Plus className="w-4 h-4" />
          Add Agency
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Agency List */}
        <div className="lg:col-span-4 space-y-2.5">
          {activeAgencies.map((ag) => renderAgencyCard(ag))}

          {activeAgencies.length === 0 && !isCreatingNew && (
            <div className="rounded-xl border border-dashed border-silver/25 bg-obsidian-surface/60 px-4 py-3 text-xs text-silver-muted">
              No active Agencies. Click <strong className="text-ivory">Add Agency</strong> or
              restore an archived Agency below.
            </div>
          )}

          {isCreatingNew && (
            <button
              type="button"
              onClick={() => setNewAgencyFocusTick((tick) => tick + 1)}
              className="w-full text-left rounded-xl border border-dashed border-gold/70 bg-obsidian-elevated p-4 shadow-goldGlow transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 shrink-0 text-gold-text" />
                  <span className="font-semibold text-sm text-gold-light truncate">
                    {draft.name.trim() || 'New Agency (Unsaved)'}
                  </span>
                </div>
                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-gold/15 border border-gold/35 text-gold-text shrink-0">
                  Draft
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-silver-muted">
                {draft.name.trim()
                  ? 'New Agency (Unsaved) — click Create Agency to save'
                  : 'Enter details in the form and click Create Agency'}
              </p>
            </button>
          )}

          {archivedAgencies.length > 0 && (
            <div className="pt-2 border-t border-silver/15">
              <button
                type="button"
                aria-expanded={showArchived}
                onClick={() => setShowArchived((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium text-silver hover:text-ivory hover:bg-obsidian-surface transition"
              >
                <span className="flex items-center gap-2">
                  <Archive className="w-3.5 h-3.5 text-silver-muted" />
                  <span>Archived Agencies ({archivedAgencies.length})</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-silver-muted transition-transform ${
                    showArchived ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showArchived && (
                <div className="mt-2 space-y-2.5">
                  {archivedAgencies.map((ag) => renderAgencyCard(ag))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Agency Editor Form */}
        <form ref={formRef} onSubmit={handleSave} noValidate className="lg:col-span-8 space-y-6">
          {isCreatingNew && (
            <div className="rounded-xl border border-gold/50 bg-obsidian-elevated px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-goldGlow">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-gold-text shrink-0" />
                  <h2 className="text-sm font-semibold text-ivory">New Agency</h2>
                  <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-gold/15 border border-gold/35 text-gold-text">
                    Unsaved Draft
                  </span>
                </div>
                <p className="text-xs text-silver-muted mt-1">
                  Enter the Agency&apos;s name, Payout Split, Rate Tiers, and optional Signatories,
                  then click <strong className="text-ivory">Create Agency</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canCancelNewAgency && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={cancelNewAgency}
                    className="btn-silver text-xs py-2"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
                <button type="submit" disabled={saving} className="btn-gold text-xs py-2">
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Creating Agency…' : 'Create Agency'}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              ref={errorBannerRef}
              role="alert"
              className="rounded-xl theme-banner-danger px-4 py-3 text-xs flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Core Details + Payout Split */}
          <div className="tuxedo-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver">
                Agency Details &amp; Payout Split
              </h2>
              {selectedAgencyObj && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => void handleToggleArchive()}
                    className="btn-ghost text-xs"
                  >
                    {selectedAgencyObj.isArchived ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore Agency
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5" />
                        Archive Agency
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => void handleDeleteAgency()}
                    className="btn-ghost text-xs text-danger hover:text-danger"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deleting ? 'Deleting…' : 'Delete Agency'}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label htmlFor="agency-name-input" className="tuxedo-label">
                  Agency Name
                </label>
                <input
                  id="agency-name-input"
                  ref={nameInputRef}
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g., Maple Grove Counselling"
                  className="tuxedo-input"
                />
              </div>

              <div>
                <label htmlFor="agency-default-payout-split" className="tuxedo-label">
                  Default Payout Split (%)
                </label>
                <NumberStepperInput
                  id="agency-default-payout-split"
                  min="0"
                  max="100"
                  value={draft.defaultPayoutSplitStr}
                  onChange={(val) => setDraft((d) => ({ ...d, defaultPayoutSplitStr: val }))}
                  onStep={(dir) =>
                    setDraft((d) => ({
                      ...d,
                      defaultPayoutSplitStr: stepPercentInput(d.defaultPayoutSplitStr, dir),
                    }))
                  }
                  inputClassName="font-num text-gold-light font-semibold"
                  upTitle="Increase by 1%"
                  downTitle="Decrease by 1%"
                  upAriaLabel="Increase Default Payout Split"
                  downAriaLabel="Decrease Default Payout Split"
                />
                <p className="text-[11px] text-silver-muted mt-1">
                  Your share (e.g., 50 = 50/50). Applies to Draft and future invoices; Sent/Paid
                  invoices remain untouched.
                </p>
              </div>

              <div className="md:col-span-2">
                <label className="tuxedo-label">Agency Address (Optional)</label>
                <input
                  type="text"
                  value={draft.address}
                  onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))}
                  placeholder="Appears under Bill To on PDF if filled"
                  className="tuxedo-input"
                />
              </div>

              <div>
                <label className="tuxedo-label">Billing Email (Optional)</label>
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                  placeholder="billing@agency.ca"
                  className="tuxedo-input"
                />
              </div>
            </div>

            {/* Optional Tax / HST */}
            <div className="pt-4 border-t border-silver/15 space-y-3">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={draft.taxEnabled}
                  onChange={(e) => setDraft((d) => ({ ...d, taxEnabled: e.target.checked }))}
                  className="h-4 w-4 rounded border-silver/30 bg-obsidian-recessed accent-gold"
                />
                <span className="text-xs font-medium text-ivory">
                  Charge Tax (HST / GST) on invoices for this Agency
                </span>
                <span className="text-[11px] text-silver-muted">
                  (Unchecked = HST Exempt, standard for counselling)
                </span>
              </label>

              {draft.taxEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-6">
                  <div>
                    <label className="tuxedo-label">Tax Label</label>
                    <input
                      type="text"
                      value={draft.taxLabel}
                      onChange={(e) => setDraft((d) => ({ ...d, taxLabel: e.target.value }))}
                      placeholder="HST"
                      className="tuxedo-input text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="agency-tax-rate" className="tuxedo-label">
                      Tax Rate (%)
                    </label>
                    <NumberStepperInput
                      id="agency-tax-rate"
                      min="0"
                      max="100"
                      value={draft.taxRatePercentStr}
                      onChange={(val) => setDraft((d) => ({ ...d, taxRatePercentStr: val }))}
                      onStep={(dir) =>
                        setDraft((d) => ({
                          ...d,
                          taxRatePercentStr: stepPercentInput(d.taxRatePercentStr, dir),
                        }))
                      }
                      inputClassName="font-num text-xs"
                      upTitle="Increase by 1%"
                      downTitle="Decrease by 1%"
                      upAriaLabel="Increase Tax Rate"
                      downAriaLabel="Decrease Tax Rate"
                    />
                  </div>
                  <div>
                    <label className="tuxedo-label">Tax Reg. No. (Optional)</label>
                    <input
                      type="text"
                      value={draft.taxNumber}
                      onChange={(e) => setDraft((d) => ({ ...d, taxNumber: e.target.value }))}
                      placeholder="123456789 RT0001"
                      className="tuxedo-input font-num text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Optional Estimated Tax / CPP Set-Aside */}
            <div className="pt-4 border-t border-silver/15">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <div>
                  <label htmlFor="agency-tax-set-aside" className="tuxedo-label">
                    Estimated Tax / CPP Set-Aside (%)
                  </label>
                  <NumberStepperInput
                    id="agency-tax-set-aside"
                    min="0"
                    max="100"
                    value={draft.taxSetAsidePercentStr}
                    onChange={(val) => setDraft((d) => ({ ...d, taxSetAsidePercentStr: val }))}
                    onStep={(dir) =>
                      setDraft((d) => ({
                        ...d,
                        taxSetAsidePercentStr: stepPercentInput(d.taxSetAsidePercentStr, dir),
                      }))
                    }
                    placeholder="Optional, e.g. 25–30"
                    inputClassName="font-num"
                    upTitle="Increase by 1%"
                    downTitle="Decrease by 1%"
                    upAriaLabel="Increase Estimated Tax / CPP Set-Aside"
                    downAriaLabel="Decrease Estimated Tax / CPP Set-Aside"
                  />
                </div>
                <div className="md:col-span-2 md:pt-5">
                  <p className="text-xs text-silver-muted leading-relaxed">
                    Optional personal income tax &amp; CPP reserve calculated live on{' '}
                    <span className="text-ivory font-medium">Net Earnings</span> (never on
                    collected HST/GST). Leave blank or set to <span className="font-num">0</span>{' '}
                    to disable. Updating this rate recalculates Dashboard projections without
                    altering historical Invoices.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Rate Tiers */}
          <div className="tuxedo-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver">
                  Rate Tiers (Anonymized Services)
                </h2>
                <p className="text-xs text-silver-muted mt-0.5">
                  Leave Split Override blank to inherit the Agency&apos;s{' '}
                  <span className="font-num text-gold-light">{formatSplit(defaultSplitNum)}</span>{' '}
                  split.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    rateTiers: [
                      ...d.rateTiers,
                      {
                        key: `new-t-${Date.now()}`,
                        name: '',
                        billingType: 'hourly',
                        grossDollarsStr: '160.00',
                        splitOverrideStr: '',
                        isArchived: false,
                      },
                    ],
                  }))
                }
                className="btn-silver text-xs py-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Rate Tier
              </button>
            </div>

            <div className="space-y-2.5">
              {draft.rateTiers.map((tier) => {
                const grossCents = dollarsToCents(Number.parseFloat(tier.grossDollarsStr) || 0);
                const effSplit =
                  tier.splitOverrideStr.trim() === ''
                    ? defaultSplitNum
                    : Number.parseFloat(tier.splitOverrideStr) || 0;
                const netRateCents = Math.round((grossCents * effSplit) / 100);

                return (
                  <div
                    key={tier.key}
                    className={`rounded-lg border p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center ${
                      tier.isArchived
                        ? 'border-silver/10 bg-obsidian-recessed/50 opacity-60'
                        : 'border-silver/15 bg-obsidian-recessed'
                    }`}
                  >
                    <div className="md:col-span-4">
                      <label className="text-[10px] uppercase tracking-wider text-silver-muted block mb-1">
                        Tier Name
                      </label>
                      <input
                        type="text"
                        value={tier.name}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            rateTiers: d.rateTiers.map((t) =>
                              t.key === tier.key ? { ...t, name: e.target.value } : t,
                            ),
                          }))
                        }
                        placeholder="e.g., $160/hr Standard Rate"
                        className="tuxedo-input py-1.5 text-xs"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[10px] uppercase tracking-wider text-silver-muted block mb-1">
                        Billing
                      </label>
                      <select
                        value={tier.billingType}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            rateTiers: d.rateTiers.map((t) =>
                              t.key === tier.key
                                ? { ...t, billingType: e.target.value as BillingType }
                                : t,
                            ),
                          }))
                        }
                        className="tuxedo-input py-1.5 px-2 text-xs"
                      >
                        <option value="hourly">Hourly</option>
                        <option value="flat">Flat-Fee</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[10px] uppercase tracking-wider text-silver-muted block mb-1">
                        Client Rate ($)
                      </label>
                      <NumberStepperInput
                        min="0"
                        value={tier.grossDollarsStr}
                        onChange={(val) =>
                          setDraft((d) => ({
                            ...d,
                            rateTiers: d.rateTiers.map((t) =>
                              t.key === tier.key ? { ...t, grossDollarsStr: val } : t,
                            ),
                          }))
                        }
                        onStep={(dir) =>
                          setDraft((d) => ({
                            ...d,
                            rateTiers: d.rateTiers.map((t) =>
                              t.key === tier.key
                                ? {
                                    ...t,
                                    grossDollarsStr: stepDollarRateInput(t.grossDollarsStr, dir),
                                  }
                                : t,
                            ),
                          }))
                        }
                        inputClassName="py-1.5 px-2 text-right font-num text-xs"
                        upTitle="Increase by $5.00"
                        downTitle="Decrease by $5.00"
                        upAriaLabel="Increase Client Rate"
                        downAriaLabel="Decrease Client Rate"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[10px] uppercase tracking-wider text-silver-muted block mb-1">
                        Split Override %
                      </label>
                      <NumberStepperInput
                        min="0"
                        max="100"
                        value={tier.splitOverrideStr}
                        onChange={(val) =>
                          setDraft((d) => ({
                            ...d,
                            rateTiers: d.rateTiers.map((t) =>
                              t.key === tier.key ? { ...t, splitOverrideStr: val } : t,
                            ),
                          }))
                        }
                        onStep={(dir) =>
                          setDraft((d) => {
                            const parsedDefault = Number.parseFloat(d.defaultPayoutSplitStr);
                            const emptyBase = Number.isFinite(parsedDefault) ? parsedDefault : 0;
                            return {
                              ...d,
                              rateTiers: d.rateTiers.map((t) =>
                                t.key === tier.key
                                  ? {
                                      ...t,
                                      splitOverrideStr: stepPercentInput(t.splitOverrideStr, dir, {
                                        emptyBase,
                                      }),
                                    }
                                  : t,
                              ),
                            };
                          })
                        }
                        placeholder={`${defaultSplitNum}%`}
                        inputClassName="py-1.5 px-2 text-right font-num text-xs"
                        upTitle="Increase by 1%"
                        downTitle="Decrease by 1%"
                        upAriaLabel="Increase Split Override"
                        downAriaLabel="Decrease Split Override"
                      />
                    </div>

                    <div className="md:col-span-2 flex items-end justify-between md:justify-end gap-2 pt-3 md:pt-4">
                      <span className="font-num text-xs font-semibold text-gold-light">
                        = {formatCad(netRateCents)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            rateTiers: d.rateTiers.map((t) =>
                              t.key === tier.key ? { ...t, isArchived: !t.isArchived } : t,
                            ),
                          }))
                        }
                        className="text-silver-muted hover:text-ivory p-1"
                        title={tier.isArchived ? 'Restore Rate Tier' : 'Archive Rate Tier'}
                      >
                        {tier.isArchived ? (
                          <RotateCcw className="w-3.5 h-3.5 text-gold-text" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Boss Signatories */}
          <div className="tuxedo-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-silver flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-gold-text" />
                  Boss / Agency Signatories
                </h2>
                <p className="text-xs text-silver-muted mt-0.5">
                  Each signatory gets a hybrid printable + electronically fillable signature and
                  date block on the PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    signatories: [
                      ...d.signatories,
                      {
                        key: `new-s-${Date.now()}`,
                        label: `Authorized Signature ${d.signatories.length + 1}`,
                        title: '',
                      },
                    ],
                  }))
                }
                className="btn-silver text-xs py-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Signatory
              </button>
            </div>

            <div className="space-y-2.5">
              {draft.signatories.map((sig, idx) => (
                <div
                  key={sig.key}
                  className="rounded-lg border border-silver/15 bg-obsidian-recessed p-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                >
                  <div className="sm:col-span-6">
                    <label className="text-[10px] uppercase tracking-wider text-silver-muted block mb-1">
                      Signatory #{idx + 1} Name / Label
                    </label>
                    <input
                      type="text"
                      value={sig.label}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          signatories: d.signatories.map((s) =>
                            s.key === sig.key ? { ...s, label: e.target.value } : s,
                          ),
                        }))
                      }
                      placeholder={`Authorized Signature ${idx + 1}`}
                      className="tuxedo-input py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="text-[10px] uppercase tracking-wider text-silver-muted block mb-1">
                      Role / Title (Optional)
                    </label>
                    <input
                      type="text"
                      value={sig.title}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          signatories: d.signatories.map((s) =>
                            s.key === sig.key ? { ...s, title: e.target.value } : s,
                          ),
                        }))
                      }
                      placeholder="e.g., Clinical Director"
                      className="tuxedo-input py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end pt-4">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          signatories: d.signatories.filter((s) => s.key !== sig.key),
                        }))
                      }
                      className="text-silver-muted hover:text-danger p-1"
                      title="Remove Signatory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {isCreatingNew && canCancelNewAgency && (
              <button
                type="button"
                disabled={saving}
                onClick={cancelNewAgency}
                className="btn-silver"
              >
                <X className="w-4 h-4" />
                Cancel
              </button>
            )}
            <button type="submit" disabled={saving || deleting} className="btn-gold">
              <Save className="w-4 h-4" />
              {isCreatingNew
                ? saving
                  ? 'Creating Agency…'
                  : 'Create Agency'
                : saving
                  ? 'Saving Agency…'
                  : 'Save Agency Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
