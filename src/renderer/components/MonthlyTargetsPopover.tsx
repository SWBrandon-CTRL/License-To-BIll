import React, { useEffect, useRef, useState } from 'react';
import { Check, Target, X } from 'lucide-react';
import { centsToDollars, dollarsToCents } from '../../shared/billing';
import type { MonthlyTargetsInput } from '../../shared/types';

interface MonthlyTargetsPopoverProps {
  idPrefix: string;
  monthlyNetTargetCents: number | null;
  monthlyHoursTarget: number | null;
  onSaveTargets: (targets: MonthlyTargetsInput) => Promise<void>;
}

export const MonthlyTargetsPopover: React.FC<MonthlyTargetsPopoverProps> = ({
  idPrefix,
  monthlyNetTargetCents,
  monthlyHoursTarget,
  onSaveTargets,
}) => {
  const [open, setOpen] = useState(false);
  const [netTargetStr, setNetTargetStr] = useState('');
  const [hoursTargetStr, setHoursTargetStr] = useState('');
  const [saving, setSaving] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const hasAnyTarget =
    (monthlyNetTargetCents !== null && monthlyNetTargetCents > 0) ||
    (monthlyHoursTarget !== null && monthlyHoursTarget > 0);

  useEffect(() => {
    if (!open) {
      setNetTargetStr(
        monthlyNetTargetCents && monthlyNetTargetCents > 0
          ? String(centsToDollars(monthlyNetTargetCents))
          : '',
      );
      setHoursTargetStr(
        monthlyHoursTarget && monthlyHoursTarget > 0 ? String(monthlyHoursTarget) : '',
      );
    }
  }, [monthlyNetTargetCents, monthlyHoursTarget, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedNet = netTargetStr.trim() ? Number.parseFloat(netTargetStr.trim()) : null;
    const parsedHours = hoursTargetStr.trim() ? Number.parseFloat(hoursTargetStr.trim()) : null;
    const nextNetCents =
      parsedNet !== null && Number.isFinite(parsedNet) && parsedNet > 0
        ? dollarsToCents(parsedNet)
        : null;
    const nextHours =
      parsedHours !== null && Number.isFinite(parsedHours) && parsedHours > 0 ? parsedHours : null;

    setSaving(true);
    try {
      await onSaveTargets({
        monthlyNetTargetCents: nextNetCents,
        monthlyHoursTarget: nextHours,
      });
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await onSaveTargets({
        monthlyNetTargetCents: null,
        monthlyHoursTarget: null,
      });
      setNetTargetStr('');
      setHoursTargetStr('');
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
          open || hasAnyTarget
            ? 'border-positive/50 bg-positive/10 text-positive'
            : 'border-silver/20 bg-obsidian-recessed text-silver hover:text-ivory'
        }`}
        title="Configure global monthly targets"
      >
        <Target className="w-3.5 h-3.5" />
        Targets
        {hasAnyTarget && <span className="w-1.5 h-1.5 rounded-full bg-positive shrink-0" />}
      </button>

      {open && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="absolute right-0 mt-2 z-30 w-72 rounded-xl border border-silver/25 bg-obsidian-surface p-4 shadow-tuxedo space-y-3"
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-ivory">Monthly Targets</div>
              <p className="text-[11px] text-silver-muted">
                Global goal lines shown on Net &amp; Hours charts
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-silver-muted hover:text-ivory p-0.5"
              aria-label="Close targets popover"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <label htmlFor={`${idPrefix}-net-target`} className="tuxedo-label">
              Monthly Net Earnings Target (CAD)
            </label>
            <input
              id={`${idPrefix}-net-target`}
              type="number"
              min="0"
              step="any"
              placeholder="e.g. 6000"
              value={netTargetStr}
              onChange={(e) => setNetTargetStr(e.target.value)}
              className="tuxedo-input font-num py-1.5 text-xs no-spinner"
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-hours-target`} className="tuxedo-label">
              Monthly Billable Hours Target (hrs)
            </label>
            <input
              id={`${idPrefix}-hours-target`}
              type="number"
              min="0"
              step="any"
              placeholder="e.g. 80"
              value={hoursTargetStr}
              onChange={(e) => setHoursTargetStr(e.target.value)}
              className="tuxedo-input font-num py-1.5 text-xs no-spinner"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={saving || !hasAnyTarget}
              onClick={() => void handleClear()}
              className="btn-ghost text-silver-muted hover:text-danger px-2 py-1 text-[11px]"
            >
              Clear
            </button>
            <button type="submit" disabled={saving} className="btn-gold px-3 py-1.5 text-xs">
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Saving…' : 'Save Targets'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
