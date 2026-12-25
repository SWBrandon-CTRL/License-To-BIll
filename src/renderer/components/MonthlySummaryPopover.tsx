import React, { useEffect, useRef, useState } from 'react';
import { CalendarRange, FileDown, X } from 'lucide-react';
import { formatBillingPeriod, MONTH_SHORT_NAMES } from '../../shared/billing';

interface MonthlySummaryPopoverProps {
  year: number;
  defaultMonth: number;
  agencyScopeLabel: string;
  disabled: boolean;
  isExporting: boolean;
  onExport: (year: number, month: number) => void;
}

export const MonthlySummaryPopover: React.FC<MonthlySummaryPopoverProps> = ({
  year,
  defaultMonth,
  agencyScopeLabel,
  disabled,
  isExporting,
  onExport,
}) => {
  const [open, setOpen] = useState(false);
  const [pickedMonth, setPickedMonth] = useState<number>(defaultMonth);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setPickedMonth(defaultMonth);
    }
  }, [defaultMonth, year, open]);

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

  const handleDownload = () => {
    setOpen(false);
    onExport(year, pickedMonth);
  };

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className="btn-silver py-2 px-3 text-xs"
        title={`Choose a month in ${year} to export a Monthly Summary PDF (${agencyScopeLabel}, excludes Drafts)`}
      >
        <CalendarRange className="w-3.5 h-3.5 text-silver" />
        {isExporting ? 'Exporting…' : 'Monthly Summary PDF'}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Export Monthly Summary PDF"
          className="absolute right-0 mt-2 z-30 w-72 rounded-xl border border-silver/25 bg-obsidian-surface p-4 shadow-tuxedo space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-ivory">Monthly Summary PDF</div>
              <p className="text-[11px] text-silver-muted mt-0.5">
                {year} &bull; {agencyScopeLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-silver-muted hover:text-ivory p-0.5"
              aria-label="Close monthly summary picker"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Select Billing Month">
            {MONTH_SHORT_NAMES.map((shortName, idx) => {
              const monthNum = idx + 1;
              const isSelected = pickedMonth === monthNum;
              return (
                <button
                  key={shortName}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setPickedMonth(monthNum)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                    isSelected
                      ? 'border-gold bg-gold/15 text-gold-light font-semibold'
                      : 'border-silver/20 bg-obsidian-recessed text-silver hover:text-ivory hover:border-silver/40'
                  }`}
                >
                  {shortName}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-silver/15">
            <div className="text-[11px] text-silver-muted truncate">
              <span className="text-ivory font-medium">{formatBillingPeriod(year, pickedMonth)}</span>
              <span className="block text-[10px]">Excludes Draft invoices</span>
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={handleDownload}
              className="btn-gold px-3 py-1.5 text-xs shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
