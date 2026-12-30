import path from 'node:path';
import {
  buildPdfFileName,
  resolveEffectivePdfIssueDate,
} from '../../shared/billing';
import type { PdfExportResult } from '../../shared/types';
import type { LicenseToBillDatabase } from '../db/database';
import { generateInvoicePdfBytes } from './generateInvoicePdf';

export interface ExportInvoicePdfOptions {
  db: LicenseToBillDatabase;
  invoiceId: number;
  exportDir: string;
  resolveTargetPath: (defaultPath: string, fileName: string) => Promise<string | null> | string | null;
  writePdfFile: (targetPath: string, pdfBytes: Uint8Array) => void;
  onFileWritten?: (targetPath: string) => void;
  onIssueDateUpdated?: () => void;
  now?: Date;
}

export async function exportInvoicePdf(
  options: ExportInvoicePdfOptions,
): Promise<PdfExportResult | null> {
  const {
    db,
    invoiceId,
    exportDir,
    resolveTargetPath,
    writePdfFile,
    onFileWritten,
    onIssueDateUpdated,
    now,
  } = options;

  const invoice = db.getInvoice(invoiceId);
  if (!invoice) {
    throw new Error('Invoice not found.');
  }

  const practitioner = db.getPractitioner();
  const effectiveIssueDate = resolveEffectivePdfIssueDate(invoice, now);
  const invoiceForPdf =
    effectiveIssueDate === invoice.issueDate
      ? invoice
      : { ...invoice, issueDate: effectiveIssueDate };

  const pdfBytes = await generateInvoicePdfBytes(invoiceForPdf, practitioner);
  const fileName = buildPdfFileName(invoice.invoiceNumber, invoice.agencyNameSnapshot);
  const defaultPath = path.join(exportDir, fileName);

  const targetPath = await resolveTargetPath(defaultPath, fileName);
  if (!targetPath) {
    return null;
  }

  writePdfFile(targetPath, pdfBytes);
  onFileWritten?.(targetPath);

  const { issueDateChanged } = db.recordInvoicePdfExport(
    invoiceId,
    targetPath,
    invoice.status === 'Draft' ? effectiveIssueDate : undefined,
  );
  if (issueDateChanged) {
    onIssueDateUpdated?.();
  }

  return {
    filePath: targetPath,
    fileName: path.basename(targetPath),
  };
}
