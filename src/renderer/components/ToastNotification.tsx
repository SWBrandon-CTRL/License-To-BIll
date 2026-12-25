import React from 'react';
import { AlertTriangle, CheckCircle2, FolderOpen, X } from 'lucide-react';

export interface ToastState {
  message: string;
  filePath?: string;
  variant?: 'default' | 'warning';
  openLabel?: string;
}

interface ToastNotificationProps {
  toast: ToastState;
  onOpenPath: (filePath: string) => void;
  onShowItemInFolder: (filePath: string) => void;
  onDismiss: () => void;
}

export const ToastNotification: React.FC<ToastNotificationProps> = ({
  toast,
  onOpenPath,
  onShowItemInFolder,
  onDismiss,
}) => {
  return (
    <div
      className={`fixed bottom-6 right-6 z-50 max-w-md rounded-xl px-4 py-3.5 flex items-start gap-3 ${
        toast.variant === 'warning' ? 'theme-toast-warning' : 'theme-toast'
      }`}
    >
      {toast.variant === 'warning' ? (
        <AlertTriangle className="w-4 h-4 theme-banner-warning-icon shrink-0 mt-0.5" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-gold-text shrink-0 mt-0.5" />
      )}
      <div className="flex-1 min-w-0">
        <p
          className={`text-xs font-medium break-words ${
            toast.variant === 'warning' ? '' : 'text-ivory'
          }`}
        >
          {toast.message}
        </p>
        {toast.filePath && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              onClick={() => onOpenPath(toast.filePath!)}
              className="text-[11px] font-semibold text-gold-light hover:underline"
            >
              {toast.openLabel ?? 'Open PDF'}
            </button>
            <span className="text-silver-muted">&bull;</span>
            <button
              type="button"
              onClick={() => onShowItemInFolder(toast.filePath!)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-silver hover:text-ivory"
            >
              <FolderOpen className="w-3 h-3" />
              Show in Folder
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="text-silver-muted hover:text-ivory"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
