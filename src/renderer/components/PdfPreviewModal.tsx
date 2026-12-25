import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, Eye, FileDown, Loader2, X } from 'lucide-react';

export interface PdfPreviewModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  badgeText?: string;
  pdfBytes: Uint8Array | null;
  loading?: boolean;
  error?: string | null;
  exporting?: boolean;
  exportLabel?: string;
  onExport?: () => Promise<void> | void;
  onClose: () => void;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  isOpen,
  title,
  subtitle,
  badgeText,
  pdfBytes,
  loading = false,
  error = null,
  exporting = false,
  exportLabel = 'Export PDF',
  onExport,
  onClose,
}) => {
  const titleId = useId();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !pdfBytes) {
      setBlobUrl(null);
      return;
    }

    const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
    const nextUrl = URL.createObjectURL(blob);
    setBlobUrl(nextUrl);

    return () => {
      URL.revokeObjectURL(nextUrl);
    };
  }, [isOpen, pdfBytes]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 sm:p-6"
    >
      <div className="tuxedo-card relative w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-gold via-gold-light to-transparent" />

        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-silver/15 bg-obsidian-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gold/15 border border-gold/35 text-gold-text flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2
                  id={titleId}
                  className="text-sm font-semibold font-num text-ivory truncate"
                >
                  {title}
                </h2>
                {badgeText && (
                  <span className="inline-flex items-center rounded-full border border-gold/35 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-gold-light shrink-0">
                    {badgeText}
                  </span>
                )}
              </div>
              {subtitle && (
                <p className="text-xs text-silver-muted truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onExport && (
              <button
                type="button"
                onClick={() => void onExport()}
                disabled={loading || exporting || Boolean(error) || !pdfBytes}
                className="btn-gold text-xs py-2"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                {exporting ? 'Exporting…' : exportLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="btn-silver px-2.5 py-2"
              aria-label="Close preview"
              title="Close preview (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PDF Viewer Body */}
        <div className="flex-1 min-h-0 bg-obsidian-recessed relative flex items-center justify-center">
          {loading ? (
            <div className="flex flex-col items-center gap-2.5 text-silver-muted">
              <Loader2 className="w-6 h-6 text-gold-text animate-spin" />
              <p className="text-xs uppercase tracking-[0.16em]">Rendering PDF Preview…</p>
            </div>
          ) : error ? (
            <div className="max-w-md mx-6 rounded-xl theme-banner-danger px-5 py-4 flex items-start gap-3 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Unable to render PDF preview</p>
                <p className="mt-1 opacity-90">{error}</p>
              </div>
            </div>
          ) : blobUrl ? (
            <iframe
              src={blobUrl}
              title={`PDF Preview — ${title}`}
              className="w-full h-full border-0 bg-white"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};
