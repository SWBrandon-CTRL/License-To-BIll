import fs from 'node:fs';
import { buildInvoiceEmailDraft, isSafeMailtoUri } from '../shared/emailInvoice';
import { isAllowedExportedPdfPath } from '../shared/platformPath';
import type { EmailInvoiceResult, Invoice, Practitioner } from '../shared/types';

export interface EmailInvoiceShellOps {
  openExternal: (uri: string) => Promise<void>;
  showItemInFolder: (fullPath: string) => void;
}

function isExistingFile(filePath: string | null | undefined): filePath is string {
  if (!isAllowedExportedPdfPath(filePath)) {
    return false;
  }
  try {
    const stats = fs.lstatSync(filePath.trim());
    return !stats.isSymbolicLink() && stats.isFile();
  } catch {
    return false;
  }
}

export async function executeEmailInvoiceAction(
  invoice: Invoice,
  livePractitioner: Practitioner,
  shellOps: EmailInvoiceShellOps,
): Promise<EmailInvoiceResult> {
  const { mailtoUri } = buildInvoiceEmailDraft(invoice, livePractitioner);
  if (!isSafeMailtoUri(mailtoUri)) {
    throw new Error('Blocked unsafe email URI protocol.');
  }

  let fileRevealed = false;
  let fileMissing = false;

  if (isExistingFile(invoice.lastExportedPath)) {
    shellOps.showItemInFolder(invoice.lastExportedPath.trim());
    fileRevealed = true;
  } else {
    fileMissing = true;
  }

  let openedMailClient = false;
  try {
    await shellOps.openExternal(mailtoUri);
    openedMailClient = true;
  } catch {
    openedMailClient = false;
  }

  return {
    openedMailClient,
    fileRevealed,
    fileMissing,
  };
}
