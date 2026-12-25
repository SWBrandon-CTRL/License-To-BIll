import {
  PDFDocument,
  PDFPage,
  StandardFonts,
  type PDFFont,
  type PDFForm,
} from 'pdf-lib';
import {
  formatBillingPeriod,
  formatCad,
  formatHours,
  formatSplit,
} from '../../shared/billing';
import { resolveEffectivePractitioner } from '../../shared/practitionerSnapshot';
import type { Invoice, Practitioner } from '../../shared/types';
import { parseSignatureImageDataUrl } from '../security';
import {
  COLOR_BORDER,
  COLOR_GOLD,
  COLOR_HEADER_BG,
  COLOR_INK,
  COLOR_MUTED,
  COLOR_PANEL_BG,
  COLOR_ROW_ALT,
  COLOR_SLATE,
  COLOR_WHITE,
  CONTENT_WIDTH,
  MARGIN_X,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  drawFountainPenNibEmblem,
  drawRightAligned,
  drawWrappedLines,
  sanitizePdfText,
  wrapText,
} from './pdfHelpers';

const MARGIN_TOP = 44;
const MARGIN_BOTTOM = 44;

function addHybridLineField(
  form: PDFForm,
  page: PDFPage,
  fieldName: string,
  x: number,
  y: number,
  width: number,
  height: number,
  font: PDFFont,
  fontSize: number,
): void {
  const field = form.createTextField(fieldName);
  field.addToPage(page, {
    x,
    y,
    width,
    height,
    textColor: COLOR_INK,
    borderWidth: 0,
  });
  field.setFontSize(fontSize);
  field.updateAppearances(font);
}

export async function generateInvoicePdfBytes(
  invoice: Invoice,
  practitioner: Practitioner,
): Promise<Uint8Array> {
  const effectivePractitioner = resolveEffectivePractitioner(invoice, practitioner);
  const displayName = effectivePractitioner.fullName.trim() || 'Practitioner';
  const trimmedCredentials = effectivePractitioner.credentials.trim();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Invoice ${invoice.invoiceNumber} - ${invoice.agencyNameSnapshot}`);
  pdfDoc.setAuthor(sanitizePdfText(displayName));
  pdfDoc.setSubject(
    sanitizePdfText(`Monthly Practice Invoice (${formatBillingPeriod(invoice.billingYear, invoice.billingMonth)})`),
  );
  pdfDoc.setCreator('License to Bill');
  pdfDoc.setProducer('License to Bill');

  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const fontMonoBold = await pdfDoc.embedFont(StandardFonts.CourierBold);

  const form = pdfDoc.getForm();
  const pages: PDFPage[] = [];

  const createPage = (): PDFPage => {
    const p = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(p);
    // Crisp top brushed-gold accent bar
    p.drawRectangle({
      x: MARGIN_X,
      y: PAGE_HEIGHT - MARGIN_TOP,
      width: CONTENT_WIDTH,
      height: 2.5,
      color: COLOR_GOLD,
    });
    return p;
  };

  let page = createPage();
  let y = PAGE_HEIGHT - MARGIN_TOP - 22;

  // --- HEADER: Practitioner (Left) & Invoice Title/Metadata (Right) ---
  const leftStartY = y;

  const headerNameLines = wrapText(displayName, fontSansBold, 15, 260);
  y = drawWrappedLines(page, headerNameLines, {
    x: MARGIN_X,
    y,
    size: 15,
    lineHeight: 17,
    font: fontSansBold,
    color: COLOR_INK,
  });

  if (trimmedCredentials) {
    const headerCredentialLines = wrapText(trimmedCredentials, fontSans, 9.8, 260);
    y = drawWrappedLines(page, headerCredentialLines, {
      x: MARGIN_X,
      y,
      size: 9.8,
      lineHeight: 13,
      font: fontSans,
      color: COLOR_SLATE,
    });
  }

  if (effectivePractitioner.ocswsswNumber?.trim()) {
    page.drawText(sanitizePdfText(`OCSWSSW #: ${effectivePractitioner.ocswsswNumber.trim()}`), {
      x: MARGIN_X,
      y,
      size: 9.2,
      font: fontSans,
      color: COLOR_SLATE,
    });
    y -= 12.5;
  }

  const addressLines = wrapText(effectivePractitioner.address, fontSans, 9.2, 260);
  for (const line of addressLines) {
    page.drawText(line, { x: MARGIN_X, y, size: 9.2, font: fontSans, color: COLOR_SLATE });
    y -= 12.5;
  }
  if (effectivePractitioner.phone) {
    page.drawText(sanitizePdfText(effectivePractitioner.phone), {
      x: MARGIN_X,
      y,
      size: 9.2,
      font: fontMono,
      color: COLOR_SLATE,
    });
    y -= 12.5;
  }
  if (effectivePractitioner.email) {
    page.drawText(sanitizePdfText(effectivePractitioner.email), {
      x: MARGIN_X,
      y,
      size: 9.2,
      font: fontSans,
      color: COLOR_SLATE,
    });
    y -= 12.5;
  }

  // Right side: emblem + INVOICE title + key metadata
  const rightEdge = PAGE_WIDTH - MARGIN_X;
  drawFountainPenNibEmblem(page, rightEdge - 108, leftStartY + 13);
  drawRightAligned(page, 'INVOICE', rightEdge, leftStartY - 3, fontSansBold, 21, COLOR_INK);

  let metaY = leftStartY - 24;
  const metaRows: Array<[string, string]> = [
    ['INVOICE NO.', invoice.invoiceNumber],
    ['BILLING PERIOD', formatBillingPeriod(invoice.billingYear, invoice.billingMonth)],
    ['ISSUE DATE', invoice.issueDate],
  ];
  if (invoice.paymentTerms) {
    metaRows.push(['TERMS', invoice.paymentTerms]);
  }
  const maxMetaValueWidth = metaRows.reduce(
    (max, [, val]) => Math.max(max, fontMonoBold.widthOfTextAtSize(sanitizePdfText(val), 8.8)),
    0,
  );
  const metaLabelRightX = rightEdge - Math.max(118, Math.ceil(maxMetaValueWidth) + 10);
  for (const [label, val] of metaRows) {
    drawRightAligned(page, label, metaLabelRightX, metaY, fontSansBold, 7.2, COLOR_MUTED);
    drawRightAligned(page, val, rightEdge, metaY, fontMonoBold, 8.8, COLOR_INK);
    metaY -= 13;
  }

  y = Math.min(y, metaY) - 12;

  // --- BILL TO & AMOUNT DUE BAND ---
  const agencyAddressLines = wrapText(invoice.agencyAddressSnapshot, fontSans, 8.8, 280);
  const bandHeight = Math.max(66, 36 + agencyAddressLines.length * 12 + (invoice.agencyEmailSnapshot ? 12 : 0));

  page.drawRectangle({
    x: MARGIN_X,
    y: y - bandHeight,
    width: CONTENT_WIDTH,
    height: bandHeight,
    color: COLOR_PANEL_BG,
    borderColor: COLOR_BORDER,
    borderWidth: 0.75,
  });

  // Left vertical gold accent inside Bill To box
  page.drawRectangle({
    x: MARGIN_X,
    y: y - bandHeight,
    width: 3,
    height: bandHeight,
    color: COLOR_GOLD,
  });

  let billY = y - 16;
  page.drawText('BILL TO', {
    x: MARGIN_X + 14,
    y: billY,
    size: 7.2,
    font: fontSansBold,
    color: COLOR_MUTED,
  });
  billY -= 15;
  page.drawText(sanitizePdfText(invoice.agencyNameSnapshot), {
    x: MARGIN_X + 14,
    y: billY,
    size: 12,
    font: fontSansBold,
    color: COLOR_INK,
  });
  billY -= 13;
  for (const line of agencyAddressLines) {
    page.drawText(line, { x: MARGIN_X + 14, y: billY, size: 8.8, font: fontSans, color: COLOR_SLATE });
    billY -= 12;
  }
  if (invoice.agencyEmailSnapshot) {
    page.drawText(sanitizePdfText(invoice.agencyEmailSnapshot), {
      x: MARGIN_X + 14,
      y: billY,
      size: 8.8,
      font: fontSans,
      color: COLOR_SLATE,
    });
  }

  // Right side of Bill To band: Amount Due highlight
  const amountLabelY = invoice.taxEnabled ? y - 18 : y - 22;
  const amountValueY = invoice.taxEnabled ? y - 39 : y - 44;
  drawRightAligned(page, 'AMOUNT DUE (CAD)', rightEdge - 14, amountLabelY, fontSansBold, 7.2, COLOR_MUTED);
  drawRightAligned(
    page,
    formatCad(invoice.invoiceTotalCents),
    rightEdge - 14,
    amountValueY,
    fontMonoBold,
    18,
    COLOR_INK,
  );
  if (invoice.taxEnabled) {
    const taxBadge = `Includes ${invoice.taxLabel} (${invoice.taxRatePercent}%)${invoice.taxNumber ? ` • #${invoice.taxNumber}` : ''}`;
    drawRightAligned(page, taxBadge, rightEdge - 14, y - 54, fontSans, 7.5, COLOR_MUTED);
  }

  y -= bandHeight + 22;

  // --- SERVICE BREAKDOWN TABLE ---
  const colServiceX = MARGIN_X + 8;
  const colQtyRight = MARGIN_X + 256;
  const colGrossRight = MARGIN_X + 328;
  const colSplitRight = MARGIN_X + 374;
  const colNetRight = MARGIN_X + 442;
  const colTotalRight = PAGE_WIDTH - MARGIN_X - 8;

  const drawTableHeader = (targetPage: PDFPage, startY: number): number => {
    const headerH = 24;
    targetPage.drawRectangle({
      x: MARGIN_X,
      y: startY - headerH,
      width: CONTENT_WIDTH,
      height: headerH,
      color: COLOR_HEADER_BG,
    });
    const textY = startY - 15.5;
    targetPage.drawText('SERVICE / RATE TIER', {
      x: colServiceX,
      y: textY,
      size: 7.5,
      font: fontSansBold,
      color: COLOR_WHITE,
    });
    drawRightAligned(targetPage, 'HRS / QTY', colQtyRight, textY, fontSansBold, 7.5, COLOR_WHITE);
    drawRightAligned(targetPage, 'CLIENT RATE', colGrossRight, textY, fontSansBold, 7.5, COLOR_WHITE);
    drawRightAligned(targetPage, 'SPLIT', colSplitRight, textY, fontSansBold, 7.5, COLOR_WHITE);
    drawRightAligned(targetPage, 'YOUR RATE', colNetRight, textY, fontSansBold, 7.5, COLOR_WHITE);
    drawRightAligned(targetPage, 'AMOUNT', colTotalRight, textY, fontSansBold, 7.5, COLOR_WHITE);
    return startY - headerH;
  };

  y = drawTableHeader(page, y);

  invoice.lineItems.forEach((item, index) => {
    const noteLines = item.serviceNote ? wrapText(item.serviceNote, fontSans, 8, 180) : [];
    const rowH = Math.max(26, 22 + noteLines.length * 10.5);

    if (y - rowH < MARGIN_BOTTOM + 70) {
      page = createPage();
      y = PAGE_HEIGHT - MARGIN_TOP - 22;
      y = drawTableHeader(page, y);
    }

    if (index % 2 === 1) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: COLOR_ROW_ALT,
      });
    }

    const baselineY = y - 16;
    page.drawText(sanitizePdfText(item.rateTierName), {
      x: colServiceX,
      y: baselineY,
      size: 9.3,
      font: fontSansBold,
      color: COLOR_INK,
    });

    if (noteLines.length > 0) {
      let noteY = baselineY - 11.5;
      for (const nLine of noteLines) {
        page.drawText(nLine, {
          x: colServiceX,
          y: noteY,
          size: 8,
          font: fontSans,
          color: COLOR_MUTED,
        });
        noteY -= 10.5;
      }
    }

    const qtyLabel = item.billingType === 'hourly' ? `${formatHours(item.quantity)} h` : `${item.quantity} ea`;
    const unitSuffix = item.billingType === 'hourly' ? '/hr' : '';

    drawRightAligned(page, qtyLabel, colQtyRight, baselineY, fontMono, 8.8, COLOR_INK);
    drawRightAligned(
      page,
      `${formatCad(item.grossRateCents)}${unitSuffix}`,
      colGrossRight,
      baselineY,
      fontMono,
      8.5,
      COLOR_SLATE,
    );
    drawRightAligned(
      page,
      formatSplit(item.payoutSplitPercent),
      colSplitRight,
      baselineY,
      fontMono,
      8.5,
      COLOR_SLATE,
    );
    drawRightAligned(
      page,
      `${formatCad(item.netRateCents)}${unitSuffix}`,
      colNetRight,
      baselineY,
      fontMono,
      8.5,
      COLOR_INK,
    );
    drawRightAligned(
      page,
      formatCad(item.netEarningsCents),
      colTotalRight,
      baselineY,
      fontMonoBold,
      9.1,
      COLOR_INK,
    );

    y -= rowH;
    page.drawLine({
      start: { x: MARGIN_X, y },
      end: { x: PAGE_WIDTH - MARGIN_X, y },
      thickness: 0.5,
      color: COLOR_BORDER,
    });
  });

  y -= 18;

  // --- TOTALS + OPTIONAL NOTES ---
  const noteLines = invoice.notes ? wrapText(invoice.notes, fontSans, 8.5, 235) : [];
  const totalsBlockHeight = invoice.taxEnabled ? 92 : 76;
  const privacyNoticeHeight = 28;
  const leftBlockHeight =
    noteLines.length > 0
      ? 24 + noteLines.length * 11.5 + privacyNoticeHeight
      : privacyNoticeHeight;
  const neededForTotals = Math.max(totalsBlockHeight, leftBlockHeight);

  if (y - neededForTotals < MARGIN_BOTTOM + 40) {
    page = createPage();
    y = PAGE_HEIGHT - MARGIN_TOP - 22;
  }

  const summaryStartY = y;

  // Left: Notes (if any) + persistent confidentiality notice
  let leftY = summaryStartY - 4;
  if (noteLines.length > 0) {
    page.drawText('NOTES', {
      x: MARGIN_X,
      y: leftY,
      size: 7.4,
      font: fontSansBold,
      color: COLOR_MUTED,
    });
    leftY -= 13;
    for (const line of noteLines) {
      page.drawText(line, { x: MARGIN_X, y: leftY, size: 8.5, font: fontSans, color: COLOR_SLATE });
      leftY -= 11.5;
    }
    leftY -= 6;
  }

  page.drawText('CLIENT PRIVACY NOTICE', {
    x: MARGIN_X,
    y: leftY,
    size: 7.4,
    font: fontSansBold,
    color: COLOR_MUTED,
  });
  page.drawText('All services are anonymized by rate tier; no client names are disclosed.', {
    x: MARGIN_X,
    y: leftY - 13,
    size: 8.2,
    font: fontSans,
    color: COLOR_MUTED,
  });

  // Right: Totals breakdown
  const totalsLeftX = PAGE_WIDTH - MARGIN_X - 230;
  let tY = summaryStartY - 4;

  const drawSummaryRow = (label: string, value: string, bold = false, accentColor = COLOR_INK): void => {
    page.drawText(sanitizePdfText(label), {
      x: totalsLeftX,
      y: tY,
      size: bold ? 9.5 : 8.6,
      font: bold ? fontSansBold : fontSans,
      color: bold ? COLOR_INK : COLOR_SLATE,
    });
    drawRightAligned(
      page,
      value,
      PAGE_WIDTH - MARGIN_X,
      tY,
      bold ? fontMonoBold : fontMono,
      bold ? 10.8 : 9,
      accentColor,
    );
    tY -= bold ? 18 : 15.5;
  };

  drawSummaryRow('Total Billable Hours', `${formatHours(invoice.totalHours)} hrs`);
  drawSummaryRow('Contractor Net Earnings', formatCad(invoice.netEarningsCents));

  if (invoice.taxEnabled) {
    drawSummaryRow(
      `${invoice.taxLabel} (${invoice.taxRatePercent}%)`,
      formatCad(invoice.taxCents),
    );
  }

  tY += 4;
  page.drawLine({
    start: { x: totalsLeftX, y: tY },
    end: { x: PAGE_WIDTH - MARGIN_X, y: tY },
    thickness: 1.2,
    color: COLOR_GOLD,
  });
  tY -= 15;
  drawSummaryRow('TOTAL AMOUNT DUE (CAD)', formatCad(invoice.invoiceTotalCents), true, COLOR_INK);

  y = Math.min(tY, summaryStartY - neededForTotals) - 18;

  // --- AUTHORIZATION & HYBRID SIGNATURES ---
  const pracSigWidth = 250;
  const sigNameLines = wrapText(displayName, fontSansBold, 8.4, pracSigWidth);
  const sigCredLines = trimmedCredentials
    ? wrapText(trimmedCredentials, fontSans, 7.6, pracSigWidth)
    : [];
  const sigCaptionHeight = sigNameLines.length * 10.5 + sigCredLines.length * 9.5 + 10;
  const extraSigCaptionHeight = Math.max(0, sigCaptionHeight - 24);

  const signatories = invoice.signatoriesSnapshot;
  const signatoryRows = Math.ceil(signatories.length / 2);
  const sigSectionHeight = 96 + extraSigCaptionHeight + signatoryRows * 76;

  if (y - sigSectionHeight < MARGIN_BOTTOM + 12) {
    page = createPage();
    y = PAGE_HEIGHT - MARGIN_TOP - 28;
  } else {
    // Anchor toward bottom above the footer (moves Practitioner block closer to bottom when no Signatories are configured)
    const idealTop = MARGIN_BOTTOM + 14 + sigSectionHeight;
    if (y > idealTop) {
      y = idealTop;
    }
  }

  // Section header
  page.drawText('AUTHORIZATION & SIGNATURES', {
    x: MARGIN_X,
    y,
    size: 8.2,
    font: fontSansBold,
    color: COLOR_INK,
  });
  y -= 7;
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 0.9,
    color: COLOR_GOLD,
  });
  y -= 56;

  // Row 1: Practitioner Signature
  const pracDateX = MARGIN_X + pracSigWidth + 24;
  const pracDateWidth = 120;

  let embeddedPractitionerSig = false;
  if (invoice.includePractitionerSignature && effectivePractitioner.signatureDataUrl) {
    const parsed = parseSignatureImageDataUrl(effectivePractitioner.signatureDataUrl);
    if (parsed) {
      try {
        const img =
          parsed.mime === 'png'
            ? await pdfDoc.embedPng(parsed.bytes)
            : await pdfDoc.embedJpg(parsed.bytes);
        const maxW = pracSigWidth - 16;
        const maxH = 44;
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        page.drawImage(img, {
          x: MARGIN_X + 6,
          y: y + 4,
          width: drawW,
          height: drawH,
        });
        embeddedPractitionerSig = true;
      } catch {
        embeddedPractitionerSig = false;
      }
    }
  }

  if (embeddedPractitionerSig) {
    page.drawText(sanitizePdfText(invoice.issueDate), {
      x: pracDateX + 4,
      y: y + 6,
      size: 9.5,
      font: fontMono,
      color: COLOR_INK,
    });
  } else {
    addHybridLineField(
      form,
      page,
      'practitioner_signature',
      MARGIN_X,
      y + 2,
      pracSigWidth,
      24,
      fontSans,
      11,
    );
    addHybridLineField(
      form,
      page,
      'practitioner_date',
      pracDateX,
      y + 2,
      pracDateWidth,
      24,
      fontMono,
      9.5,
    );
  }

  // Print-ready crisp signature & date lines
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: MARGIN_X + pracSigWidth, y },
    thickness: 0.85,
    color: COLOR_INK,
  });
  page.drawLine({
    start: { x: pracDateX, y },
    end: { x: pracDateX + pracDateWidth, y },
    thickness: 0.85,
    color: COLOR_INK,
  });

  let sigCapY = drawWrappedLines(page, sigNameLines, {
    x: MARGIN_X,
    y: y - 12,
    size: 8.4,
    lineHeight: 10.5,
    font: fontSansBold,
    color: COLOR_INK,
  });
  sigCapY = drawWrappedLines(page, sigCredLines, {
    x: MARGIN_X,
    y: sigCapY,
    size: 7.6,
    lineHeight: 9.5,
    font: fontSans,
    color: COLOR_SLATE,
  });
  page.drawText('Practitioner Signature', {
    x: MARGIN_X,
    y: sigCapY,
    size: 7.4,
    font: fontSans,
    color: COLOR_MUTED,
  });
  page.drawText('Date', {
    x: pracDateX,
    y: y - 12,
    size: 7.4,
    font: fontSans,
    color: COLOR_MUTED,
  });

  y -= 76 + extraSigCaptionHeight;

  // Row 2+: Agency Boss Signatories (2 columns per row)
  const colGap = 28;
  const colWidth = (CONTENT_WIDTH - colGap) / 2; // 244 pt
  const sigLineW = 164;
  const dateGap = 10;
  const dateLineW = colWidth - sigLineW - dateGap; // 70 pt

  for (let i = 0; i < signatories.length; i += 1) {
    const colIndex = i % 2;
    if (i > 0 && colIndex === 0) {
      y -= 76;
    }

    const baseX = MARGIN_X + colIndex * (colWidth + colGap);
    const dateX = baseX + sigLineW + dateGap;
    const signatory = signatories[i];

    // Transparent interactive AcroForm fields overlaid cleanly over printable lines
    addHybridLineField(
      form,
      page,
      `agency_signatory_${i + 1}_signature`,
      baseX,
      y + 2,
      sigLineW,
      24,
      fontSans,
      10.5,
    );
    addHybridLineField(
      form,
      page,
      `agency_signatory_${i + 1}_date`,
      dateX,
      y + 2,
      dateLineW,
      24,
      fontMono,
      9,
    );

    // Printable lines for hand-signing
    page.drawLine({
      start: { x: baseX, y },
      end: { x: baseX + sigLineW, y },
      thickness: 0.85,
      color: COLOR_INK,
    });
    page.drawLine({
      start: { x: dateX, y },
      end: { x: dateX + dateLineW, y },
      thickness: 0.85,
      color: COLOR_INK,
    });

    page.drawText(sanitizePdfText(signatory.label || `Authorized Signature ${i + 1}`), {
      x: baseX,
      y: y - 12,
      size: 8.4,
      font: fontSansBold,
      color: COLOR_INK,
    });
    if (signatory.title) {
      page.drawText(sanitizePdfText(signatory.title), {
        x: baseX,
        y: y - 22,
        size: 7.4,
        font: fontSans,
        color: COLOR_MUTED,
      });
    } else {
      page.drawText(sanitizePdfText(invoice.agencyNameSnapshot), {
        x: baseX,
        y: y - 22,
        size: 7.4,
        font: fontSans,
        color: COLOR_MUTED,
      });
    }

    page.drawText('Date', {
      x: dateX,
      y: y - 12,
      size: 7.4,
      font: fontSans,
      color: COLOR_MUTED,
    });
  }

  // --- FOOTERS ON ALL PAGES ---
  pages.forEach((p, idx) => {
    const footerY = MARGIN_BOTTOM - 14;
    p.drawLine({
      start: { x: MARGIN_X, y: footerY + 12 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: footerY + 12 },
      thickness: 0.5,
      color: COLOR_BORDER,
    });
    p.drawText(sanitizePdfText(invoice.invoiceNumber), {
      x: MARGIN_X,
      y: footerY,
      size: 7.3,
      font: fontMono,
      color: COLOR_MUTED,
    });
    drawRightAligned(
      p,
      `Page ${idx + 1} of ${pages.length}`,
      PAGE_WIDTH - MARGIN_X,
      footerY,
      fontMono,
      7.3,
      COLOR_MUTED,
    );
  });

  return pdfDoc.save();
}
