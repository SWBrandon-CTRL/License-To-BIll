import zlib from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { LicenseToBillDatabase } from '../src/main/db/database';
import { generateMonthlySummaryPdfBytes } from '../src/main/pdf/generateMonthlySummaryPdf';
import {
  buildMonthlyReportData,
  buildMonthlySummaryPdfFileName,
} from '../src/shared/monthlyReport';
import type { Invoice, InvoiceLineItem, Practitioner } from '../src/shared/types';

function extractPdfContentText(pdfDoc: PDFDocument): string {
  const decoded: string[] = [];
  for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      const filter = obj.dict.get(PDFName.of('Filter'));
      const raw = obj.getContents();
      try {
        const buf =
          filter && filter.toString().includes('FlateDecode') ? zlib.inflateSync(raw) : raw;
        const streamStr = Buffer.from(buf).toString('latin1');
        const hexMatches = streamStr.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g);
        for (const m of hexMatches) {
          decoded.push(Buffer.from(m[1], 'hex').toString('latin1'));
        }
      } catch {
        // Ignore binary streams
      }
    }
  }
  return decoded.join('\n');
}

function makePractitioner(overrides: Partial<Practitioner> = {}): Practitioner {
  return {
    id: 1,
    fullName: overrides.fullName ?? 'Jordan Taylor',
    credentials: overrides.credentials ?? 'MSW, RSW',
    ocswsswNumber: overrides.ocswsswNumber ?? '812345',
    address: overrides.address ?? '123 Practice Lane, London, ON',
    phone: overrides.phone ?? '555-0199',
    email: overrides.email ?? 'jordan@practice.example',
    signatureDataUrl: null,
    signatureMethod: null,
    pdfExportFolder: null,
    autoBackupFolder: null,
    lastBackupAt: null,
    theme: 'tuxedo',
    monthlyNetTargetCents: overrides.monthlyNetTargetCents ?? null,
    monthlyHoursTarget: overrides.monthlyHoursTarget ?? null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeLineItem(
  overrides: Partial<InvoiceLineItem> & { id: number; invoiceId: number },
): InvoiceLineItem {
  const grossRateCents = overrides.grossRateCents ?? 16000;
  const payoutSplitPercent = overrides.payoutSplitPercent ?? 50;
  const quantity = overrides.quantity ?? 10;
  const netRateCents =
    overrides.netRateCents ?? Math.round((grossRateCents * payoutSplitPercent) / 100);
  const grossBilledCents = overrides.grossBilledCents ?? Math.round(grossRateCents * quantity);
  const netEarningsCents =
    overrides.netEarningsCents ?? Math.round((grossBilledCents * payoutSplitPercent) / 100);

  return {
    id: overrides.id,
    invoiceId: overrides.invoiceId,
    rateTierId: overrides.rateTierId ?? 1,
    rateTierName: overrides.rateTierName ?? 'Standard Counselling',
    serviceNote: overrides.serviceNote ?? '',
    billingType: overrides.billingType ?? 'hourly',
    quantity,
    grossRateCents,
    payoutSplitPercent,
    netRateCents,
    grossBilledCents,
    netEarningsCents,
    sortOrder: overrides.sortOrder ?? 0,
  };
}

function makeInvoice(overrides: Partial<Invoice> & { id: number }): Invoice {
  const lineItems = overrides.lineItems ?? [];
  const computedNet =
    lineItems.length > 0
      ? lineItems.reduce((sum, li) => sum + li.netEarningsCents, 0)
      : (overrides.netEarningsCents ?? 80000);
  const computedHours =
    lineItems.length > 0
      ? lineItems.reduce((sum, li) => sum + (li.billingType === 'hourly' ? li.quantity : 0), 0)
      : (overrides.totalHours ?? 10);
  const net = overrides.netEarningsCents ?? computedNet;
  const tax = overrides.taxCents ?? 0;

  return {
    id: overrides.id,
    invoiceNumber: overrides.invoiceNumber ?? `2026-12-${String(overrides.id).padStart(3, '0')}`,
    agencyId: overrides.agencyId ?? 1,
    agencyNameSnapshot: overrides.agencyNameSnapshot ?? 'Maple Grove Counselling',
    agencyAddressSnapshot: overrides.agencyAddressSnapshot ?? '100 Main St',
    agencyEmailSnapshot: overrides.agencyEmailSnapshot ?? 'billing@maplegrove.example',
    billingYear: overrides.billingYear ?? 2026,
    billingMonth: overrides.billingMonth ?? 12,
    issueDate: overrides.issueDate ?? '2026-12-31',
    paymentTerms: overrides.paymentTerms ?? 'Net 15',
    notes: overrides.notes ?? '',
    status: overrides.status ?? 'Paid',
    includePractitionerSignature: overrides.includePractitionerSignature ?? true,
    taxEnabled: overrides.taxEnabled ?? tax > 0,
    taxLabel: overrides.taxLabel ?? 'HST',
    taxRatePercent: overrides.taxRatePercent ?? (tax > 0 ? 13 : 0),
    taxNumber: overrides.taxNumber ?? '',
    totalHours: overrides.totalHours ?? computedHours,
    grossBilledCents: overrides.grossBilledCents ?? net * 2,
    netEarningsCents: net,
    taxCents: tax,
    invoiceTotalCents: overrides.invoiceTotalCents ?? net + tax,
    signatoriesSnapshot: overrides.signatoriesSnapshot ?? [],
    practitionerSnapshotLocked: overrides.practitionerSnapshotLocked ?? false,
    practitionerNameSnapshot: overrides.practitionerNameSnapshot ?? null,
    practitionerCredentialsSnapshot: overrides.practitionerCredentialsSnapshot ?? null,
    practitionerOcswsswSnapshot: overrides.practitionerOcswsswSnapshot ?? null,
    practitionerAddressSnapshot: overrides.practitionerAddressSnapshot ?? null,
    practitionerPhoneSnapshot: overrides.practitionerPhoneSnapshot ?? null,
    practitionerEmailSnapshot: overrides.practitionerEmailSnapshot ?? null,
    practitionerSignatureSnapshot: overrides.practitionerSignatureSnapshot ?? null,
    lineItems,
    lastExportedPath: overrides.lastExportedPath ?? null,
    createdAt: overrides.createdAt ?? '2026-12-31T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-31T00:00:00.000Z',
  };
}

describe('monthly report filenames', () => {
  it('builds zero-padded Monthly Summary PDF filenames with and without an agency slug', () => {
    expect(buildMonthlySummaryPdfFileName(2026, 3)).toBe(
      'LicenseToBill_Monthly_Summary_2026-03.pdf',
    );
    expect(buildMonthlySummaryPdfFileName(2026, 12, null)).toBe(
      'LicenseToBill_Monthly_Summary_2026-12.pdf',
    );
    expect(buildMonthlySummaryPdfFileName(2026, 12, '   ')).toBe(
      'LicenseToBill_Monthly_Summary_2026-12.pdf',
    );
    expect(buildMonthlySummaryPdfFileName(2026, 4, 'Maple Grove Counselling & Co.')).toBe(
      'LicenseToBill_Monthly_Summary_2026-04_Maple-Grove-Counselling-Co.pdf',
    );
  });
});

describe('buildMonthlyReportData', () => {
  it('filters to the target Billing Period and optional Agency, excludes Drafts, sorts chronologically, and aggregates distinct rate-tier buckets', () => {
    const invoices: Invoice[] = [
      // Wrong month — excluded
      makeInvoice({
        id: 1,
        invoiceNumber: '2026-11-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2026,
        billingMonth: 11,
        issueDate: '2026-11-30',
        status: 'Paid',
        lineItems: [makeLineItem({ id: 101, invoiceId: 1, quantity: 10 })],
      }),
      // Wrong year — excluded
      makeInvoice({
        id: 2,
        invoiceNumber: '2025-12-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2025,
        billingMonth: 12,
        issueDate: '2025-12-31',
        status: 'Paid',
        lineItems: [makeLineItem({ id: 102, invoiceId: 2, quantity: 10 })],
      }),
      // Draft in target month — MUST be excluded
      makeInvoice({
        id: 3,
        invoiceNumber: '2026-12-003',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        status: 'Draft',
        taxCents: 9999,
        lineItems: [
          makeLineItem({
            id: 103,
            invoiceId: 3,
            rateTierName: 'Draft Tier',
            quantity: 50,
            grossRateCents: 20000,
            payoutSplitPercent: 50,
          }),
        ],
      }),
      // Included #2 chronologically (later issueDate) — Agency 2, Paid, with tax
      makeInvoice({
        id: 4,
        invoiceNumber: '2026-12-002',
        agencyId: 2,
        agencyNameSnapshot: 'North Star Wellness',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        status: 'Paid',
        taxEnabled: true,
        taxRatePercent: 13,
        taxCents: 13000,
        lineItems: [
          makeLineItem({
            id: 104,
            invoiceId: 4,
            rateTierName: 'Individual Session',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50, // $80/hr -> $800.00
          }),
          makeLineItem({
            id: 105,
            invoiceId: 4,
            rateTierName: 'Intake Assessment',
            billingType: 'flat',
            quantity: 2,
            grossRateCents: 20000,
            payoutSplitPercent: 50, // $100 ea -> $200.00
          }),
        ],
      }),
      // Included #1 chronologically (earlier issueDate) — Agency 1, Sent, no tax
      makeInvoice({
        id: 5,
        invoiceNumber: '2026-12-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-15',
        status: 'Sent',
        taxCents: 0,
        lineItems: [
          makeLineItem({
            id: 106,
            invoiceId: 5,
            rateTierName: 'Individual Session',
            billingType: 'hourly',
            quantity: 4.5,
            grossRateCents: 16000,
            payoutSplitPercent: 50, // $80/hr -> $360.00
          }),
        ],
      }),
      // Included #3 chronologically — Agency 1, Paid, SAME tier name & rate/split (should merge) + DIFFERENT split (must NOT merge)
      makeInvoice({
        id: 6,
        invoiceNumber: '2026-12-004',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        status: 'Paid',
        taxCents: 0,
        lineItems: [
          makeLineItem({
            id: 107,
            invoiceId: 6,
            rateTierName: 'Individual Session',
            billingType: 'hourly',
            quantity: 5.5,
            grossRateCents: 16000,
            payoutSplitPercent: 50, // merges with id 106 -> 10.00h @ $80/hr = $800.00
          }),
          makeLineItem({
            id: 108,
            invoiceId: 6,
            rateTierName: 'Individual Session',
            billingType: 'hourly',
            quantity: 3,
            grossRateCents: 16000,
            payoutSplitPercent: 60, // distinct split -> $96/hr = $288.00
          }),
          makeLineItem({
            id: 109,
            invoiceId: 6,
            rateTierName: 'Individual Session',
            billingType: 'hourly',
            quantity: 2,
            grossRateCents: 18000,
            payoutSplitPercent: 50, // distinct client rate -> $90/hr = $180.00
          }),
        ],
      }),
    ];

    const report = buildMonthlyReportData(invoices, { year: 2026, month: 12 });

    expect(report.year).toBe(2026);
    expect(report.month).toBe(12);
    expect(report.periodLabel).toBe('December 2026');
    expect(report.isSingleAgencyFilter).toBe(false);
    expect(report.agencyScopeName).toBeNull();

    // Chronological order: 2026-12-15 (#5), 2026-12-31 2026-12-002 (#4), 2026-12-31 2026-12-004 (#6)
    expect(report.invoices.map((i) => i.id)).toEqual([5, 4, 6]);

    // Totals:
    // #5: 4.5h, $360 net, Sent
    // #4: 10h, $1,000 net, $130 tax, $1,130 total, Paid
    // #6: 10.5h (5.5+3+2), $908 net (440+288+180), Paid
    expect(report.totals).toEqual({
      invoiceCount: 3,
      paidInvoiceCount: 2,
      sentInvoiceCount: 1,
      paidNetCents: 190800,
      sentNetCents: 36000,
      totalHours: 25,
      netEarningsCents: 226800,
      taxCents: 13000,
      invoiceTotalCents: 239800,
    });
    expect(report.columns).toEqual({ hasHours: true, hasTax: true });

    // Rate Tier breakdown: 5 distinct buckets, sorted by netEarningsCents DESC, agencyName ASC, rateTierName ASC
    expect(report.rateTierBreakdown).toEqual([
      {
        agencyId: 1,
        agencyName: 'Maple Grove',
        rateTierName: 'Individual Session',
        billingType: 'hourly',
        totalQuantity: 10,
        clientRateCents: 16000,
        payoutSplitPercent: 50,
        netRateCents: 8000,
        netEarningsCents: 80000,
        invoiceCount: 2,
      },
      {
        agencyId: 2,
        agencyName: 'North Star Wellness',
        rateTierName: 'Individual Session',
        billingType: 'hourly',
        totalQuantity: 10,
        clientRateCents: 16000,
        payoutSplitPercent: 50,
        netRateCents: 8000,
        netEarningsCents: 80000,
        invoiceCount: 1,
      },
      {
        agencyId: 1,
        agencyName: 'Maple Grove',
        rateTierName: 'Individual Session',
        billingType: 'hourly',
        totalQuantity: 3,
        clientRateCents: 16000,
        payoutSplitPercent: 60,
        netRateCents: 9600,
        netEarningsCents: 28800,
        invoiceCount: 1,
      },
      {
        agencyId: 2,
        agencyName: 'North Star Wellness',
        rateTierName: 'Intake Assessment',
        billingType: 'flat',
        totalQuantity: 2,
        clientRateCents: 20000,
        payoutSplitPercent: 50,
        netRateCents: 10000,
        netEarningsCents: 20000,
        invoiceCount: 1,
      },
      {
        agencyId: 1,
        agencyName: 'Maple Grove',
        rateTierName: 'Individual Session',
        billingType: 'hourly',
        totalQuantity: 2,
        clientRateCents: 18000,
        payoutSplitPercent: 50,
        netRateCents: 9000,
        netEarningsCents: 18000,
        invoiceCount: 1,
      },
    ]);

    // Every bucket reconciles Qty x Your Rate = Net Earnings and sums cleanly to report total
    for (const bucket of report.rateTierBreakdown) {
      expect(Math.round(bucket.totalQuantity * bucket.netRateCents)).toBe(bucket.netEarningsCents);
    }
    const breakdownSum = report.rateTierBreakdown.reduce((s, r) => s + r.netEarningsCents, 0);
    expect(breakdownSum).toBe(report.totals.netEarningsCents);

    // Single-agency scope excludes Agency 2 and drops hasTax
    const singleAgency = buildMonthlyReportData(invoices, {
      year: 2026,
      month: 12,
      agencyId: 1,
      agencyName: 'Maple Grove',
    });
    expect(singleAgency.isSingleAgencyFilter).toBe(true);
    expect(singleAgency.agencyScopeName).toBe('Maple Grove');
    expect(singleAgency.invoices.map((i) => i.id)).toEqual([5, 6]);
    expect(singleAgency.columns).toEqual({ hasHours: true, hasTax: false });
    expect(singleAgency.totals.netEarningsCents).toBe(126800);
    expect(singleAgency.rateTierBreakdown).toHaveLength(3);
  });

  it('returns an empty report when only Draft invoices exist for the selected Billing Period', () => {
    const draftOnly = [
      makeInvoice({
        id: 10,
        billingYear: 2026,
        billingMonth: 5,
        status: 'Draft',
        lineItems: [makeLineItem({ id: 201, invoiceId: 10, quantity: 8 })],
      }),
    ];

    const report = buildMonthlyReportData(draftOnly, { year: 2026, month: 5 });
    expect(report.periodLabel).toBe('May 2026');
    expect(report.invoices).toHaveLength(0);
    expect(report.rateTierBreakdown).toHaveLength(0);
    expect(report.totals.invoiceCount).toBe(0);
    expect(report.columns).toEqual({ hasHours: false, hasTax: false });
  });
});

describe('generateMonthlySummaryPdfBytes', () => {
  it('renders Formal Stationery Monthly Summary PDF with wrapped Practitioner header, KPIs, Invoices Included, and Breakdown by Rate Tier while excluding Drafts', async () => {
    const invoices: Invoice[] = [
      makeInvoice({
        id: 1,
        invoiceNumber: '2026-12-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove Counselling',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-15',
        status: 'Paid',
        taxEnabled: true,
        taxRatePercent: 13,
        taxCents: 10400,
        lineItems: [
          makeLineItem({
            id: 11,
            invoiceId: 1,
            rateTierName: 'Individual Session',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          }),
        ],
      }),
      makeInvoice({
        id: 2,
        invoiceNumber: '2026-12-002',
        agencyId: 2,
        agencyNameSnapshot: 'North Star Wellness',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        status: 'Sent',
        taxCents: 0,
        lineItems: [
          makeLineItem({
            id: 12,
            invoiceId: 2,
            rateTierName: 'Individual Session',
            billingType: 'hourly',
            quantity: 5,
            grossRateCents: 18000,
            payoutSplitPercent: 60,
          }),
          makeLineItem({
            id: 13,
            invoiceId: 2,
            rateTierName: 'Intake Assessment',
            billingType: 'flat',
            quantity: 1,
            grossRateCents: 20000,
            payoutSplitPercent: 50,
          }),
        ],
      }),
      // Draft must be excluded
      makeInvoice({
        id: 3,
        invoiceNumber: '2026-12-003',
        agencyId: 3,
        agencyNameSnapshot: 'Draft Only Agency',
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-31',
        status: 'Draft',
        lineItems: [
          makeLineItem({
            id: 14,
            invoiceId: 3,
            rateTierName: 'Excluded Draft Tier',
            quantity: 40,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          }),
        ],
      }),
    ];

    const report = buildMonthlyReportData(invoices, { year: 2026, month: 12 });
    const bytes = await generateMonthlySummaryPdfBytes(report, makePractitioner(), {
      generatedDate: '2026-12-31',
    });

    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const page = doc.getPage(0);
    expect(page.getWidth()).toBe(612);
    expect(page.getHeight()).toBe(792);
    expect(doc.getAuthor()).toBe('Jordan Taylor');

    const text = extractPdfContentText(doc);
    const lines = text.split('\n');
    expect(lines).toContain('Jordan Taylor');
    expect(lines).toContain('MSW, RSW');
    expect(text).not.toContain('Jordan Taylor, MSW, RSW');
    expect(text).toContain('OCSWSSW #: 812345');
    expect(text).toContain('MONTHLY EARNINGS SUMMARY');
    expect(text).toContain('December 2026');
    expect(text).toContain('All Agencies');
    expect(text).toContain('2026-12-31');
    expect(text).toContain('Excludes Draft invoices');

    // Pure-invoicing KPI strip (no Tax Set-Aside, no Gross Billed)
    expect(text).toContain('NET EARNINGS (CAD)');
    expect(text).toContain('COLLECTED (PAID)');
    expect(text).toContain('BILLABLE HOURS');
    expect(text).toContain('TAX COLLECTED');
    expect(text).toContain('$1,440.00'); // $800 + $540 + $100
    expect(text).toContain('$104.00'); // Tax
    expect(text).toContain('1 Paid, 1 Sent');
    expect(text).not.toContain('Tax Set-Aside');
    expect(text).not.toContain('Estimated Take-Home');
    expect(text).not.toContain('GROSS BILLED');

    // Both tables present with dynamic Agency column and totals
    expect(text).toContain('INVOICES INCLUDED');
    expect(text).toContain('AGENCY');
    expect(text).toContain('2026-12-001');
    expect(text).toContain('2026-12-002');
    expect(text).toContain('Maple Grove Counselling');
    expect(text).toContain('North Star Wellness');
    expect(text).toContain('MONTHLY TOTAL');
    expect(text).toContain('BREAKDOWN BY RATE TIER');
    expect(text).toContain('Individual Session');
    expect(text).toContain('Intake Assessment');
    expect(text).toContain('$160.00/hr');
    expect(text).toContain('$180.00/hr');
    expect(text).toContain('50%');
    expect(text).toContain('60%');
    expect(text).toContain('$80.00/hr');
    expect(text).toContain('$108.00/hr');
    expect(text).toContain('RATE BREAKDOWN TOTAL');
    expect(text).toContain('Page 1 of 1');

    // Draft excluded completely
    expect(text).not.toContain('Draft Only Agency');
    expect(text).not.toContain('Excluded Draft Tier');
    expect(text).not.toContain('2026-12-003');
  });

  it('supports all four (hasHours, hasTax) KPI and table layouts accurately', async () => {
    // 1. hasHours=true, hasTax=false
    const hourlyNoTax = buildMonthlyReportData(
      [
        makeInvoice({
          id: 1,
          invoiceNumber: '2026-04-001',
          billingYear: 2026,
          billingMonth: 4,
          status: 'Paid',
          taxCents: 0,
          lineItems: [
            makeLineItem({
              id: 21,
              invoiceId: 1,
              billingType: 'hourly',
              quantity: 10,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            }),
          ],
        }),
      ],
      { year: 2026, month: 4 },
    );
    const hourlyNoTaxDoc = await PDFDocument.load(
      await generateMonthlySummaryPdfBytes(hourlyNoTax, makePractitioner()),
    );
    const hourlyNoTaxText = extractPdfContentText(hourlyNoTaxDoc);
    expect(hourlyNoTaxText).toContain('BILLABLE HOURS');
    expect(hourlyNoTaxText).toContain('Avg Net/Hr: $80.00');
    expect(hourlyNoTaxText).toContain('INVOICES INCLUDED');
    expect(hourlyNoTaxText).toContain('Pre-Tax Contractor Share');
    expect(hourlyNoTaxText).not.toContain('TAX COLLECTED');

    // 2. hasHours=false, hasTax=true
    const flatWithTax = buildMonthlyReportData(
      [
        makeInvoice({
          id: 2,
          invoiceNumber: '2026-05-001',
          billingYear: 2026,
          billingMonth: 5,
          status: 'Paid',
          taxEnabled: true,
          taxRatePercent: 13,
          taxCents: 13000,
          lineItems: [
            makeLineItem({
              id: 22,
              invoiceId: 2,
              rateTierName: 'Monthly Retainer',
              billingType: 'flat',
              quantity: 1,
              grossRateCents: 200000,
              payoutSplitPercent: 50,
            }),
          ],
        }),
      ],
      { year: 2026, month: 5 },
    );
    const flatWithTaxDoc = await PDFDocument.load(
      await generateMonthlySummaryPdfBytes(flatWithTax, makePractitioner()),
    );
    const flatWithTaxText = extractPdfContentText(flatWithTaxDoc);
    expect(flatWithTaxText).toContain('TAX COLLECTED');
    expect(flatWithTaxText).toContain('$130.00');
    expect(flatWithTaxText).toContain('$1,130.00');
    expect(flatWithTaxText).not.toContain('BILLABLE HOURS');

    // 3. hasHours=false, hasTax=false
    const flatNoTax = buildMonthlyReportData(
      [
        makeInvoice({
          id: 3,
          invoiceNumber: '2026-06-001',
          billingYear: 2026,
          billingMonth: 6,
          status: 'Sent',
          taxCents: 0,
          lineItems: [
            makeLineItem({
              id: 23,
              invoiceId: 3,
              rateTierName: 'Report Writing',
              billingType: 'flat',
              quantity: 2,
              grossRateCents: 30000,
              payoutSplitPercent: 50,
            }),
          ],
        }),
      ],
      { year: 2026, month: 6 },
    );
    const flatNoTaxDoc = await PDFDocument.load(
      await generateMonthlySummaryPdfBytes(flatNoTax, makePractitioner()),
    );
    const flatNoTaxText = extractPdfContentText(flatNoTaxDoc);
    expect(flatNoTaxText).toContain('COLLECTED (PAID)');
    expect(flatNoTaxText).toContain('PENDING (SENT)');
    expect(flatNoTaxText).toContain('$300.00');
    expect(flatNoTaxText).not.toContain('BILLABLE HOURS');
    expect(flatNoTaxText).not.toContain('TAX COLLECTED');
  });

  it('omits AGENCY columns for single-Agency scope and wraps long multi-line Practitioner credentials without truncation', async () => {
    const invoices = [
      makeInvoice({
        id: 1,
        invoiceNumber: '2026-07-001',
        agencyId: 7,
        agencyNameSnapshot: 'Harbour View Therapy',
        billingYear: 2026,
        billingMonth: 7,
        status: 'Paid',
        lineItems: [
          makeLineItem({
            id: 31,
            invoiceId: 1,
            rateTierName: 'Couples Session',
            billingType: 'hourly',
            quantity: 8,
            grossRateCents: 18000,
            payoutSplitPercent: 55,
          }),
        ],
      }),
    ];

    const report = buildMonthlyReportData(invoices, {
      year: 2026,
      month: 7,
      agencyId: 7,
      agencyName: 'Harbour View Therapy',
    });

    const longCredPrac = makePractitioner({
      fullName: 'Dr. Alexandria Montgomery-Whitaker',
      credentials: 'MSW, RSW, RP, Certified Trauma Therapist, Clinical Supervisor',
    });

    const bytes = await generateMonthlySummaryPdfBytes(report, longCredPrac);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);

    const text = extractPdfContentText(doc);
    const lines = text.split('\n');
    const joined = text.replace(/\s+/g, ' ');
    expect(joined).toContain('Dr. Alexandria Montgomery-Whitaker');
    expect(joined).toContain('MSW, RSW, RP, Certified Trauma Therapist, Clinical Supervisor');
    expect(text).not.toContain('Certified Trauma...');
    expect(text).toContain('Harbour View Therapy');
    // AGENCY column header should NOT appear in single-agency tables (only AGENCY SCOPE metadata)
    expect(lines.includes('AGENCY')).toBe(false);
  });

  it('omits blank credentials cleanly and falls back neutrally to Practitioner when name is blank', async () => {
    const invoices = [
      makeInvoice({
        id: 1,
        invoiceNumber: '2026-03-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove Counselling',
        billingYear: 2026,
        billingMonth: 3,
        status: 'Paid',
        lineItems: [makeLineItem({ id: 41, invoiceId: 1, quantity: 4 })],
      }),
    ];
    const report = buildMonthlyReportData(invoices, { year: 2026, month: 3 });

    const noCredsPrac = makePractitioner({
      fullName: 'Jordan Taylor',
      credentials: '',
      ocswsswNumber: '812345',
    });
    const noCredsDoc = await PDFDocument.load(
      await generateMonthlySummaryPdfBytes(report, noCredsPrac),
    );
    const noCredsLines = extractPdfContentText(noCredsDoc).split('\n');
    expect(noCredsLines[0]).toBe('Jordan Taylor');
    expect(noCredsLines[1]).toBe('OCSWSSW #: 812345');

    const blankPrac = makePractitioner({
      fullName: '',
      credentials: '',
      ocswsswNumber: '',
      address: '',
      phone: '',
      email: '',
    });
    const blankDoc = await PDFDocument.load(
      await generateMonthlySummaryPdfBytes(report, blankPrac),
    );
    expect(blankDoc.getAuthor()).toBe('Practitioner');
    expect(extractPdfContentText(blankDoc)).toContain('Practitioner');
  });

  it('flows cleanly onto continuation pages with repeated table headers and Page X of Y footers for high-volume months', async () => {
    const invoices: Invoice[] = [];
    let lineId = 1;
    for (let i = 1; i <= 28; i += 1) {
      const agencyId = (i % 4) + 1;
      invoices.push(
        makeInvoice({
          id: i,
          invoiceNumber: `2026-10-${String(i).padStart(3, '0')}`,
          agencyId,
          agencyNameSnapshot: `Clinical Partner ${agencyId}`,
          billingYear: 2026,
          billingMonth: 10,
          issueDate: `2026-10-${String(Math.min(28, i)).padStart(2, '0')}`,
          status: i % 2 === 0 ? 'Paid' : 'Sent',
          taxEnabled: true,
          taxRatePercent: 13,
          taxCents: 1040,
          lineItems: [
            makeLineItem({
              id: lineId++,
              invoiceId: i,
              rateTierName: `Session Tier ${i}`,
              billingType: 'hourly',
              quantity: 1,
              grossRateCents: 16000,
              payoutSplitPercent: 50,
            }),
          ],
        }),
      );
    }

    const report = buildMonthlyReportData(invoices, { year: 2026, month: 10 });
    const bytes = await generateMonthlySummaryPdfBytes(report, makePractitioner());
    const doc = await PDFDocument.load(bytes);

    const pageCount = doc.getPageCount();
    expect(pageCount).toBeGreaterThan(1);

    const text = extractPdfContentText(doc);
    // Repeated table headers appear multiple times across continuation pages
    const invoiceHeaderOccurrences = text.split('\n').filter((l) => l === 'INVOICE NO.').length;
    const rateHeaderOccurrences = text.split('\n').filter((l) => l === 'RATE TIER').length;
    expect(invoiceHeaderOccurrences + rateHeaderOccurrences).toBeGreaterThanOrEqual(pageCount);

    // Every page has Page X of Y footer
    for (let p = 1; p <= pageCount; p += 1) {
      expect(text).toContain(`Page ${p} of ${pageCount}`);
    }
    // First and last records + totals all present without clipping
    expect(text).toContain('2026-10-001');
    expect(text).toContain('2026-10-028');
    expect(text).toContain('MONTHLY TOTAL');
    expect(text).toContain('Session Tier 1');
    expect(text).toContain('Session Tier 28');
    expect(text).toContain('RATE BREAKDOWN TOTAL');
  });

  it('integrates end-to-end with LicenseToBillDatabase across Sent, Paid, and excluded Draft invoices', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const prac = db.updatePractitioner({
        ...db.getPractitioner(),
        fullName: 'Jordan Taylor',
        credentials: 'MSW, RSW',
        ocswsswNumber: '812345',
      });
      const agency = db.saveAgency({
        name: 'Cedar Creek Counselling',
        address: '42 River Rd',
        email: 'billing@cedarcreek.example',
        notes: '',
        defaultPayoutSplit: 60,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: '$150/hr Session',
            billingType: 'hourly',
            grossRateCents: 15000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });

      const invPaid = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 8,
        issueDate: '2026-08-15',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 6,
            grossRateCents: 15000,
            payoutSplitPercent: 60,
          },
        ],
      });
      db.updateInvoiceStatus(invPaid.id, 'Paid');

      const invSent = db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 8,
        issueDate: '2026-08-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 4,
            grossRateCents: 15000,
            payoutSplitPercent: 60,
          },
        ],
      });
      db.updateInvoiceStatus(invSent.id, 'Sent');

      // Draft in same month — must be excluded
      db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 8,
        issueDate: '2026-08-31',
        paymentTerms: 'Net 15',
        notes: 'Unfinalized draft',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: 'Draft Tier',
            serviceNote: '',
            billingType: 'hourly',
            quantity: 20,
            grossRateCents: 15000,
            payoutSplitPercent: 60,
          },
        ],
      });

      const dbInvoices = db.listInvoices({ year: 2026 });
      const report = buildMonthlyReportData(dbInvoices, { year: 2026, month: 8 });

      expect(report.totals.invoiceCount).toBe(2);
      expect(report.totals.totalHours).toBe(10);
      expect(report.totals.netEarningsCents).toBe(90000);
      expect(report.rateTierBreakdown).toHaveLength(1);
      expect(report.rateTierBreakdown[0].totalQuantity).toBe(10);
      expect(report.rateTierBreakdown[0].netEarningsCents).toBe(90000);

      const bytes = await generateMonthlySummaryPdfBytes(report, prac);
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      const text = extractPdfContentText(doc);
      expect(text).toContain('August 2026');
      expect(text).toContain('Cedar Creek Counselling');
      expect(text).toContain('$900.00');
      expect(text).not.toContain('Draft Tier');
    } finally {
      db.close();
    }
  });
});
