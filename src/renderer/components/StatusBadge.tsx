import React from 'react';
import type { InvoiceStatus } from '../../shared/types';

interface StatusBadgeProps {
  status: InvoiceStatus;
}

const STYLES: Record<InvoiceStatus, string> = {
  Draft: 'theme-status-draft',
  Sent: 'theme-status-sent',
  Paid: 'theme-status-paid',
};

const DOTS: Record<InvoiceStatus, string> = {
  Draft: 'theme-status-draft-dot',
  Sent: 'theme-status-sent-dot',
  Paid: 'theme-status-paid-dot',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${STYLES[status]}`}
  >
    <span className={`h-1.5 w-1.5 rounded-full ${DOTS[status]}`} />
    {status}
  </span>
);
