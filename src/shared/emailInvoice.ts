import { formatBillingPeriod, formatCad } from './billing';
import {
  type LivePractitionerProfile,
  type PractitionerSnapshotSource,
  resolveEffectivePractitioner,
} from './practitionerSnapshot';
import type { Invoice } from './types';

export type EmailInvoiceSource = Pick<
  Invoice,
  | 'invoiceNumber'
  | 'agencyEmailSnapshot'
  | 'billingYear'
  | 'billingMonth'
  | 'invoiceTotalCents'
> &
  PractitionerSnapshotSource;

export interface InvoiceEmailDraft {
  to: string;
  subject: string;
  body: string;
  mailtoUri: string;
}

function encodeMailtoRecipient(recipient: string): string {
  if (!recipient) {
    return '';
  }
  return encodeURIComponent(recipient).replace(/%40/g, '@').replace(/%2B/gi, '+');
}

export function buildInvoiceEmailDraft(
  invoice: EmailInvoiceSource,
  livePractitioner: LivePractitionerProfile,
): InvoiceEmailDraft {
  const effectivePractitioner = resolveEffectivePractitioner(invoice, livePractitioner);
  const practitionerName = effectivePractitioner.fullName.trim() || 'Practitioner';
  const billingPeriod = formatBillingPeriod(invoice.billingYear, invoice.billingMonth);
  const formattedTotal = formatCad(invoice.invoiceTotalCents);
  const to = invoice.agencyEmailSnapshot.trim();

  const subject = `Invoice ${invoice.invoiceNumber} - ${practitionerName} - ${billingPeriod}`;
  const body = [
    'Hello,',
    '',
    `Please find attached Invoice ${invoice.invoiceNumber} for the ${billingPeriod} billing period (Invoice Total: ${formattedTotal} CAD).`,
    '',
    'Please let me know if you have any questions.',
    '',
    'Best regards,',
    practitionerName,
  ].join('\n');

  const encodedRecipient = encodeMailtoRecipient(to);
  const encodedSubject = encodeURIComponent(subject);
  const encodedBody = encodeURIComponent(body.replace(/\r?\n/g, '\r\n'));
  const mailtoUri = `mailto:${encodedRecipient}?subject=${encodedSubject}&body=${encodedBody}`;

  return {
    to,
    subject,
    body,
    mailtoUri,
  };
}

export function isSafeMailtoUri(uri: string): boolean {
  if (typeof uri !== 'string' || !uri.startsWith('mailto:')) {
    return false;
  }
  if (/[\u0000-\u001F\u007F]/.test(uri)) {
    return false;
  }
  try {
    const parsed = new URL(uri);
    return parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}
