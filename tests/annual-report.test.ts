import zlib from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { LicenseToBillDatabase } from '../src/main/db/database';
import { generateAnnualSummaryPdfBytes } from '../src/main/pdf/generateAnnualSummaryPdf';
import {
  buildAnnualCsvFileName,
  buildAnnualReportData,
  buildAnnualSummaryPdfFileName,
  serializeAnnualCsv,
} from '../src/shared/annualReport';
import type { Invoice, Practitioner } from '../src/shared/types';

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

function makeInvoice(overrides: Partial<Invoice> & { id: number }): Invoice {
  const net = overrides.netEarningsCents ?? 80000;
  const tax = overrides.taxCents ?? 0;
  return {
    id: overrides.id,
    invoiceNumber: overrides.invoiceNumber ?? `LTB-2026-01-${String(overrides.id).padStart(3, '0')}`,
    agencyId: overrides.agencyId ?? 1,
    agencyNameSnapshot: overrides.agencyNameSnapshot ?? 'Maple Grove Counselling',
    agencyAddressSnapshot: overrides.agencyAddressSnapshot ?? '100 Main St',
    agencyEmailSnapshot: overrides.agencyEmailSnapshot ?? 'billing@maplegrove.example',
    billingYear: overrides.billingYear ?? 2026,
    billingMonth: overrides.billingMonth ?? 1,
    issueDate: overrides.issueDate ?? '2026-01-31',
    paymentTerms: overrides.paymentTerms ?? 'Net 15',
    notes: overrides.notes ?? '',
    status: overrides.status ?? 'Paid',
    includePractitionerSignature: overrides.includePractitionerSignature ?? true,
    taxEnabled: overrides.taxEnabled ?? tax > 0,
    taxLabel: overrides.taxLabel ?? 'HST',
    taxRatePercent: overrides.taxRatePercent ?? (tax > 0 ? 13 : 0),
    taxNumber: overrides.taxNumber ?? '',
    totalHours: overrides.totalHours ?? 10,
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
    lineItems: overrides.lineItems ?? [],
    lastExportedPath: overrides.lastExportedPath ?? null,
    createdAt: overrides.createdAt ?? '2026-01-31T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-01-31T00:00:00.000Z',
  };
}

describe('annual report filenames', () => {
  it('builds clean CSV and PDF filenames with and without an agency filter slug', () => {
    expect(buildAnnualCsvFileName(2026)).toBe('LicenseToBill_Ledger_2026.csv');
    expect(buildAnnualCsvFileName(2026, null)).toBe('LicenseToBill_Ledger_2026.csv');
    expect(buildAnnualCsvFileName(2026, 'Maple Grove Counselling & Co.')).toBe(
      'LicenseToBill_Ledger_2026_Maple-Grove-Counselling-Co.csv',
    );

    expect(buildAnnualSummaryPdfFileName(2026)).toBe('LicenseToBill_Annual_Summary_2026.pdf');
    expect(buildAnnualSummaryPdfFileName(2026, '   ')).toBe(
      'LicenseToBill_Annual_Summary_2026.pdf',
    );
    expect(buildAnnualSummaryPdfFileName(2026, 'North Star Wellness')).toBe(
      'LicenseToBill_Annual_Summary_2026_North-Star-Wellness.pdf',
    );
  });
});

describe('buildAnnualReportData', () => {
  it('filters by year and optional agency, excludes Draft invoices, sorts chronologically, and aggregates breakdowns', () => {
    const invoices: Invoice[] = [
      // Prior year - should be excluded
      makeInvoice({
        id: 1,
        invoiceNumber: 'LTB-2025-12-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2025,
        billingMonth: 12,
        issueDate: '2025-12-31',
        status: 'Paid',
        totalHours: 10,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
      }),
      // 2026 Draft - MUST be excluded
      makeInvoice({
        id: 2,
        invoiceNumber: 'LTB-2026-03-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2026,
        billingMonth: 3,
        issueDate: '2026-03-31',
        status: 'Draft',
        totalHours: 99,
        grossBilledCents: 999900,
        netEarningsCents: 499950,
        taxCents: 65000,
        notes: 'Draft should not affect visibility flags',
      }),
      // 2026 May Paid - Agency 2 (intentionally out of order)
      makeInvoice({
        id: 3,
        invoiceNumber: 'LTB-2026-05-001',
        agencyId: 2,
        agencyNameSnapshot: 'North Star Wellness',
        billingYear: 2026,
        billingMonth: 5,
        issueDate: '2026-05-31',
        status: 'Paid',
        totalHours: 12.5,
        grossBilledCents: 200000,
        netEarningsCents: 120000,
        taxCents: 15600,
        notes: 'Spring billing',
      }),
      // 2026 Feb Sent - Agency 1
      makeInvoice({
        id: 4,
        invoiceNumber: 'LTB-2026-02-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove',
        billingYear: 2026,
        billingMonth: 2,
        issueDate: '2026-02-28',
        status: 'Sent',
        totalHours: 8,
        grossBilledCents: 128000,
        netEarningsCents: 64000,
        taxCents: 0,
      }),
      // 2026 Feb Paid - Agency 2
      makeInvoice({
        id: 5,
        invoiceNumber: 'LTB-2026-02-002',
        agencyId: 2,
        agencyNameSnapshot: 'North Star Wellness',
        billingYear: 2026,
        billingMonth: 2,
        issueDate: '2026-02-28',
        status: 'Paid',
        totalHours: 5.5,
        grossBilledCents: 88000,
        netEarningsCents: 52800,
        taxCents: 6864,
      }),
    ];

    const report = buildAnnualReportData(invoices, { year: 2026 });

    expect(report.year).toBe(2026);
    expect(report.isSingleAgencyFilter).toBe(false);
    expect(report.agencyScopeName).toBeNull();

    // Chronological order: Feb #4, Feb #5, May #3 (Draft #2 and 2025 #1 excluded)
    expect(report.invoices.map((i) => i.id)).toEqual([4, 5, 3]);

    expect(report.totals).toEqual({
      invoiceCount: 3,
      paidInvoiceCount: 2,
      sentInvoiceCount: 1,
      paidNetCents: 172800,
      sentNetCents: 64000,
      totalHours: 26,
      netEarningsCents: 236800,
      taxCents: 22464,
      invoiceTotalCents: 259264,
    });
    expect('grossBilledCents' in report.totals).toBe(false);

    expect(report.columns).toEqual({
      hasHours: true,
      hasTax: true,
      hasNotes: true,
    });

    // Breakdown by Agency sorted by netEarningsCents descending (North Star 172800 > Maple Grove 64000)
    expect(report.agencyBreakdown).toEqual([
      {
        agencyId: 2,
        agencyName: 'North Star Wellness',
        invoiceCount: 2,
        totalHours: 18,
        netEarningsCents: 172800,
        taxCents: 22464,
        invoiceTotalCents: 195264,
        paidNetCents: 172800,
        sentNetCents: 0,
      },
      {
        agencyId: 1,
        agencyName: 'Maple Grove',
        invoiceCount: 1,
        totalHours: 8,
        netEarningsCents: 64000,
        taxCents: 0,
        invoiceTotalCents: 64000,
        paidNetCents: 0,
        sentNetCents: 64000,
      },
    ]);

    // Active months only (Feb and May)
    expect(report.monthlyBreakdown).toEqual([
      {
        month: 2,
        label: 'February',
        invoiceCount: 2,
        totalHours: 13.5,
        netEarningsCents: 116800,
        taxCents: 6864,
        invoiceTotalCents: 123664,
        paidNetCents: 52800,
        sentNetCents: 64000,
      },
      {
        month: 5,
        label: 'May',
        invoiceCount: 1,
        totalHours: 12.5,
        netEarningsCents: 120000,
        taxCents: 15600,
        invoiceTotalCents: 135600,
        paidNetCents: 120000,
        sentNetCents: 0,
      },
    ]);

    // Single-agency filter scopes invoices and updates column flags (Agency 1 has no tax & no notes)
    const singleAgencyReport = buildAnnualReportData(invoices, {
      year: 2026,
      agencyId: 1,
      agencyName: 'Maple Grove',
    });
    expect(singleAgencyReport.isSingleAgencyFilter).toBe(true);
    expect(singleAgencyReport.agencyScopeName).toBe('Maple Grove');
    expect(singleAgencyReport.invoices.map((i) => i.id)).toEqual([4]);
    expect(singleAgencyReport.columns).toEqual({
      hasHours: true,
      hasTax: false,
      hasNotes: false,
    });
  });
});

describe('serializeAnnualCsv', () => {
  it('outputs RFC-4180 escaped CSV rows sorted chronologically with all active columns and an Annual Totals row', () => {
    const invoices: Invoice[] = [
      makeInvoice({
        id: 2,
        invoiceNumber: 'LTB-2026-06-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple, Grove & "Sons"',
        billingYear: 2026,
        billingMonth: 6,
        issueDate: '2026-06-30',
        status: 'Sent',
        totalHours: 4.25,
        grossBilledCents: 68000,
        netEarningsCents: 34000,
        taxCents: 4420,
        notes: 'Line one "quoted"\nLine two, detail',
      }),
      makeInvoice({
        id: 1,
        invoiceNumber: 'LTB-2026-01-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple, Grove & "Sons"',
        billingYear: 2026,
        billingMonth: 1,
        issueDate: '2026-01-31',
        status: 'Paid',
        totalHours: 10,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
        taxCents: 10400,
        notes: '',
      }),
      // Draft must be ignored
      makeInvoice({
        id: 3,
        invoiceNumber: 'LTB-2026-07-001',
        agencyId: 1,
        billingYear: 2026,
        billingMonth: 7,
        status: 'Draft',
        totalHours: 50,
        grossBilledCents: 500000,
        netEarningsCents: 250000,
      }),
    ];

    const report = buildAnnualReportData(invoices, { year: 2026 });
    const csv = serializeAnnualCsv(report);

    expect(csv).toBe(
      [
        'Invoice No.,Agency,Billing Period,Issue Date,Status,Billable Hours,Net Earnings,Tax Collected,Invoice Total,Notes',
        'LTB-2026-01-001,"Maple, Grove & ""Sons""",January 2026,2026-01-31,Paid,10.00,800.00,104.00,904.00,',
        'LTB-2026-06-001,"Maple, Grove & ""Sons""",June 2026,2026-06-30,Sent,4.25,340.00,44.20,384.20,"Line one ""quoted""\nLine two, detail"',
        'ANNUAL TOTAL,2 Invoices,2026,,,14.25,1140.00,148.20,1288.20,',
      ].join('\r\n'),
    );
    expect(csv).not.toContain('Gross Billed');
  });

  it('dynamically omits Billable Hours, Tax Collected, and Notes columns when all zero or empty', () => {
    const flatFeeHstExemptInvoices: Invoice[] = [
      makeInvoice({
        id: 1,
        invoiceNumber: 'LTB-2026-04-001',
        agencyId: 1,
        agencyNameSnapshot: 'Summit Clinic',
        billingYear: 2026,
        billingMonth: 4,
        issueDate: '2026-04-30',
        status: 'Paid',
        totalHours: 0,
        grossBilledCents: 150000,
        netEarningsCents: 90000,
        taxCents: 0,
        notes: '   ',
      }),
    ];

    const report = buildAnnualReportData(flatFeeHstExemptInvoices, { year: 2026 });
    const csv = serializeAnnualCsv(report);

    expect(csv).toBe(
      [
        'Invoice No.,Agency,Billing Period,Issue Date,Status,Net Earnings,Invoice Total',
        'LTB-2026-04-001,Summit Clinic,April 2026,2026-04-30,Paid,900.00,900.00',
        'ANNUAL TOTAL,1 Invoice,2026,,,900.00,900.00',
      ].join('\r\n'),
    );
    expect(csv).not.toContain('Gross Billed');
    expect(csv).not.toContain('Billable Hours');
    expect(csv).not.toContain('Tax Collected');
    expect(csv).not.toContain('Notes');
  });

  it('excludes Gross Billed and aligns columns across every (hasHours, hasTax, hasNotes) combination', () => {
    const combos: Array<{ hasHours: boolean; hasTax: boolean; hasNotes: boolean }> = [
      { hasHours: true, hasTax: false, hasNotes: false },
      { hasHours: true, hasTax: false, hasNotes: true },
      { hasHours: true, hasTax: true, hasNotes: false },
      { hasHours: false, hasTax: true, hasNotes: false },
      { hasHours: false, hasTax: true, hasNotes: true },
      { hasHours: false, hasTax: false, hasNotes: true },
    ];

    for (const combo of combos) {
      const inv = makeInvoice({
        id: 1,
        invoiceNumber: '2026-05-001',
        agencyId: 1,
        agencyNameSnapshot: 'River Clinic',
        billingYear: 2026,
        billingMonth: 5,
        issueDate: '2026-05-31',
        status: 'Paid',
        totalHours: combo.hasHours ? 8 : 0,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
        taxCents: combo.hasTax ? 10400 : 0,
        notes: combo.hasNotes ? 'Retainer note' : '',
      });

      const report = buildAnnualReportData([inv], { year: 2026 });
      expect(report.columns).toEqual(combo);
      const csv = serializeAnnualCsv(report);
      const [headerLine, rowLine, totalLine] = csv.split('\r\n');

      expect(csv).not.toContain('Gross Billed');
      expect(csv).not.toContain('1600.00');
      expect(headerLine.includes('Billable Hours')).toBe(combo.hasHours);
      expect(headerLine.includes('Tax Collected')).toBe(combo.hasTax);
      expect(headerLine.includes('Notes')).toBe(combo.hasNotes);

      const expectedColCount =
        7 + (combo.hasHours ? 1 : 0) + (combo.hasTax ? 1 : 0) + (combo.hasNotes ? 1 : 0);
      expect(headerLine.split(',').length).toBe(expectedColCount);
      expect(rowLine.split(',').length).toBe(expectedColCount);
      expect(totalLine.split(',').length).toBe(expectedColCount);
      expect(rowLine).toContain('800.00');
      expect(totalLine).toContain(combo.hasTax ? '904.00' : '800.00');
    }
  });
});

describe('generateAnnualSummaryPdfBytes', () => {
  it('renders a single US Letter page with practitioner header, KPIs, Agency breakdown, and Monthly breakdown while excluding Drafts', async () => {
    const invoices: Invoice[] = [
      makeInvoice({
        id: 1,
        invoiceNumber: 'LTB-2026-01-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove Counselling',
        billingYear: 2026,
        billingMonth: 1,
        issueDate: '2026-01-31',
        status: 'Paid',
        totalHours: 10,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
        taxCents: 10400,
      }),
      makeInvoice({
        id: 2,
        invoiceNumber: 'LTB-2026-04-001',
        agencyId: 2,
        agencyNameSnapshot: 'North Star Wellness',
        billingYear: 2026,
        billingMonth: 4,
        issueDate: '2026-04-30',
        status: 'Sent',
        totalHours: 5.5,
        grossBilledCents: 110000,
        netEarningsCents: 66000,
        taxCents: 0,
      }),
      makeInvoice({
        id: 3,
        invoiceNumber: 'LTB-2026-09-001',
        agencyId: 3,
        agencyNameSnapshot: 'Draft Only Agency',
        billingYear: 2026,
        billingMonth: 9,
        issueDate: '2026-09-30',
        status: 'Draft',
        totalHours: 40,
        grossBilledCents: 640000,
        netEarningsCents: 320000,
      }),
    ];

    const report = buildAnnualReportData(invoices, { year: 2026 });
    const bytes = await generateAnnualSummaryPdfBytes(report, makePractitioner(), {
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
    expect(text).toContain('ANNUAL EARNINGS SUMMARY');
    expect(text).toContain('2026');
    expect(text).toContain('All Agencies');
    expect(text).toContain('Excludes Draft invoices');
    expect(text).toContain('BREAKDOWN BY AGENCY');
    expect(text).toContain('MONTHLY BREAKDOWN');
    expect(text).toContain('Maple Grove Counselling');
    expect(text).toContain('North Star Wellness');
    expect(text).toContain('January');
    expect(text).toContain('April');
    expect(text).toContain('ANNUAL TOTAL');
    expect(text).toContain('HOURS');
    expect(text).toContain('TAX COLLECTED');
    expect(text).toContain('1 Paid, 1 Sent');
    expect(text).toContain('$1,460.00'); // Total Net Earnings
    expect(text).toContain('$104.00'); // Total Tax Collected
    expect(text).not.toContain('GROSS BILLED');
    expect(text).not.toContain('Gross Billed');
    expect(text).not.toContain('Draft Only Agency');
    expect(text).not.toContain('September');
  });

  it('omits Tax Collected, Hours, and Gross Billed when zero and displays PENDING (SENT) KPI card for flat-fee HST-exempt reports', async () => {
    const invoices: Invoice[] = [
      makeInvoice({
        id: 1,
        agencyId: 1,
        agencyNameSnapshot: 'Flat Fee Clinic',
        billingYear: 2026,
        billingMonth: 3,
        status: 'Paid',
        totalHours: 0,
        grossBilledCents: 200000,
        netEarningsCents: 120000,
        taxCents: 0,
      }),
      makeInvoice({
        id: 2,
        agencyId: 2,
        agencyNameSnapshot: 'Retainer Practice',
        billingYear: 2026,
        billingMonth: 6,
        status: 'Sent',
        totalHours: 0,
        grossBilledCents: 100000,
        netEarningsCents: 60000,
        taxCents: 0,
      }),
    ];

    const report = buildAnnualReportData(invoices, { year: 2026 });
    const bytes = await generateAnnualSummaryPdfBytes(report, makePractitioner());
    const doc = await PDFDocument.load(bytes);

    expect(doc.getPageCount()).toBe(1);
    const text = extractPdfContentText(doc);
    expect(text).not.toContain('TAX COLLECTED');
    expect(text).not.toContain('Tax Collected');
    expect(text).not.toContain('BILLABLE HOURS');
    expect(text).not.toContain('HOURS');
    expect(text).not.toContain('GROSS BILLED');
    expect(text).not.toContain('Gross Billed');
    expect(text).not.toContain('$3,000.00');
    expect(text).toContain('Pre-Tax Contractor Share');
    expect(text).toContain('COLLECTED (PAID)');
    expect(text).toContain('PENDING (SENT)');
    expect(text).toContain('INVOICES ISSUED');
    expect(text).toContain('$1,800.00');
    expect(text).toContain('$1,200.00');
    expect(text).toContain('$600.00');
  });

  it('retains Avg Net/Hr on hourly HST-exempt reports and renders flat-fee taxable reports cleanly without Gross Billed', async () => {
    const hourlyNoTax = [
      makeInvoice({
        id: 1,
        agencyId: 1,
        agencyNameSnapshot: 'Cedar Clinic',
        billingYear: 2026,
        billingMonth: 2,
        status: 'Paid',
        totalHours: 10,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
        taxCents: 0,
      }),
    ];
    const hourlyReport = buildAnnualReportData(hourlyNoTax, { year: 2026 });
    const hourlyDoc = await PDFDocument.load(
      await generateAnnualSummaryPdfBytes(hourlyReport, makePractitioner()),
    );
    expect(hourlyDoc.getPageCount()).toBe(1);
    const hourlyText = extractPdfContentText(hourlyDoc);
    expect(hourlyText).toContain('Avg Net/Hr: $80.00');
    expect(hourlyText).toContain('Pre-Tax Contractor Share');
    expect(hourlyText).not.toContain('GROSS BILLED');
    expect(hourlyText).not.toContain('Gross Billed');

    const flatWithTax = [
      makeInvoice({
        id: 2,
        agencyId: 1,
        agencyNameSnapshot: 'Taxable Retainer',
        billingYear: 2026,
        billingMonth: 5,
        status: 'Paid',
        totalHours: 0,
        grossBilledCents: 200000,
        netEarningsCents: 100000,
        taxCents: 13000,
      }),
    ];
    const flatTaxReport = buildAnnualReportData(flatWithTax, { year: 2026 });
    const flatTaxDoc = await PDFDocument.load(
      await generateAnnualSummaryPdfBytes(flatTaxReport, makePractitioner()),
    );
    expect(flatTaxDoc.getPageCount()).toBe(1);
    const flatTaxText = extractPdfContentText(flatTaxDoc);
    expect(flatTaxText).toContain('TAX COLLECTED');
    expect(flatTaxText).toContain('INVOICES ISSUED');
    expect(flatTaxText).toContain('Pre-Tax Contractor Share');
    expect(flatTaxText).not.toContain('GROSS BILLED');
    expect(flatTaxText).not.toContain('Gross Billed');
  });

  it('wraps long Practitioner names and multi-credential strings across separate lines without ellipsis truncation and still fits 1 US Letter page with 18 agencies', async () => {
    const invoices: Invoice[] = [];
    let id = 1;
    for (let month = 1; month <= 12; month += 1) {
      for (let agencyIdx = 1; agencyIdx <= 2; agencyIdx += 1) {
        const agencyId = ((month - 1) * 2 + agencyIdx - 1) % 18 + 1;
        invoices.push(
          makeInvoice({
            id: id++,
            invoiceNumber: `2026-${String(month).padStart(2, '0')}-${String(agencyIdx).padStart(3, '0')}`,
            agencyId,
            agencyNameSnapshot: `Clinical Partner Agency ${agencyId}`,
            billingYear: 2026,
            billingMonth: month,
            issueDate: `2026-${String(month).padStart(2, '0')}-28`,
            status: month % 2 === 0 ? 'Paid' : 'Sent',
            totalHours: 6.5,
            grossBilledCents: 104000,
            netEarningsCents: 52000,
            taxCents: 6760,
          }),
        );
      }
    }

    const longCredPrac = makePractitioner({
      fullName: 'Dr. Alexandria Montgomery-Whitaker',
      credentials: 'MSW, RSW, RP, Certified Trauma Therapist, Clinical Supervisor',
    });

    const report = buildAnnualReportData(invoices, { year: 2026 });
    const bytes = await generateAnnualSummaryPdfBytes(report, longCredPrac);
    const doc = await PDFDocument.load(bytes);

    expect(doc.getPageCount()).toBe(1);
    const text = extractPdfContentText(doc);
    // Rejoin wrapped lines with spaces to confirm zero truncation
    const joined = text.replace(/\s+/g, ' ');
    expect(joined).toContain('Dr. Alexandria Montgomery-Whitaker');
    expect(joined).toContain('MSW, RSW, RP, Certified Trauma Therapist, Clinical Supervisor');
    expect(text).not.toContain('Certified Trauma...');
    expect(text).not.toContain('Whitaker...');
    expect(text).toContain('December');
    expect(text).toContain('ANNUAL TOTAL');
  });

  it('omits the credentials line cleanly on Annual Summary PDF when credentials are blank with populated name and OCSWSSW details', async () => {
    const invoices: Invoice[] = [
      makeInvoice({
        id: 1,
        invoiceNumber: '2026-03-001',
        agencyId: 1,
        agencyNameSnapshot: 'Maple Grove Counselling',
        billingYear: 2026,
        billingMonth: 3,
        status: 'Paid',
        totalHours: 10,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
        taxCents: 0,
      }),
    ];

    const noCredsPrac = makePractitioner({
      fullName: 'Jordan Taylor',
      credentials: '',
      ocswsswNumber: '812345',
      address: '123 Practice Lane, London, ON',
    });

    const report = buildAnnualReportData(invoices, { year: 2026 });
    const bytes = await generateAnnualSummaryPdfBytes(report, noCredsPrac);
    const doc = await PDFDocument.load(bytes);

    expect(doc.getPageCount()).toBe(1);
    const lines = extractPdfContentText(doc).split('\n');
    expect(lines[0]).toBe('Jordan Taylor');
    expect(lines[1]).toBe('OCSWSSW #: 812345');
    expect(lines.join('\n')).not.toContain('Jordan Taylor,');
  });

  it('omits Breakdown by Agency table when filtered to a single Agency and falls back neutrally when Practitioner name is blank', async () => {
    const invoices: Invoice[] = [
      makeInvoice({
        id: 1,
        agencyId: 7,
        agencyNameSnapshot: 'Harbour View Therapy',
        billingYear: 2026,
        billingMonth: 2,
        status: 'Paid',
        totalHours: 12,
        grossBilledCents: 192000,
        netEarningsCents: 96000,
        taxCents: 0,
      }),
    ];

    const report = buildAnnualReportData(invoices, {
      year: 2026,
      agencyId: 7,
      agencyName: 'Harbour View Therapy',
    });
    const blankPractitioner = makePractitioner({
      fullName: '',
      credentials: '',
      ocswsswNumber: '',
      address: '',
      phone: '',
      email: '',
    });

    const bytes = await generateAnnualSummaryPdfBytes(report, blankPractitioner);
    const doc = await PDFDocument.load(bytes);

    expect(doc.getPageCount()).toBe(1);
    expect(doc.getAuthor()).toBe('Practitioner');

    const text = extractPdfContentText(doc);
    expect(text).toContain('Practitioner');
    expect(text).toContain('Harbour View Therapy');
    expect(text).not.toContain('BREAKDOWN BY AGENCY');
    expect(text).toContain('MONTHLY BREAKDOWN');
    expect(text).toContain('February');
    expect(text).not.toContain('TAX COLLECTED');
  });

  it('guarantees single-page US Letter fit even with many agencies and all 12 active months', async () => {
    const invoices: Invoice[] = [];
    let id = 1;
    // 18 distinct agencies across all 12 months
    for (let month = 1; month <= 12; month += 1) {
      for (let agencyIdx = 1; agencyIdx <= 2; agencyIdx += 1) {
        const agencyId = ((month - 1) * 2 + agencyIdx - 1) % 18 + 1;
        invoices.push(
          makeInvoice({
            id: id++,
            invoiceNumber: `LTB-2026-${String(month).padStart(2, '0')}-${String(agencyIdx).padStart(3, '0')}`,
            agencyId,
            agencyNameSnapshot: `Clinical Partner Agency ${agencyId}`,
            billingYear: 2026,
            billingMonth: month,
            issueDate: `2026-${String(month).padStart(2, '0')}-28`,
            status: month % 2 === 0 ? 'Paid' : 'Sent',
            totalHours: 6.5,
            grossBilledCents: 104000,
            netEarningsCents: 52000,
            taxCents: 6760,
          }),
        );
      }
    }

    const report = buildAnnualReportData(invoices, { year: 2026 });
    expect(report.agencyBreakdown.length).toBe(18);
    expect(report.monthlyBreakdown.length).toBe(12);

    const bytes = await generateAnnualSummaryPdfBytes(report, makePractitioner());
    const doc = await PDFDocument.load(bytes);

    expect(doc.getPageCount()).toBe(1);
    const text = extractPdfContentText(doc);
    expect(text).toContain('December');
    expect(text).toContain('ANNUAL TOTAL');
    expect(text).toContain('$12,480.00'); // 24 * $520.00
  });

  it('returns empty report totals when only Draft invoices exist in the selected year', () => {
    const draftOnly: Invoice[] = [
      makeInvoice({
        id: 1,
        billingYear: 2026,
        billingMonth: 5,
        status: 'Draft',
        totalHours: 10,
        grossBilledCents: 160000,
        netEarningsCents: 80000,
        taxCents: 10400,
        notes: 'Draft only',
      }),
    ];

    const report = buildAnnualReportData(draftOnly, { year: 2026 });
    expect(report.invoices).toHaveLength(0);
    expect(report.totals.invoiceCount).toBe(0);
    expect(report.agencyBreakdown).toHaveLength(0);
    expect(report.monthlyBreakdown).toHaveLength(0);
    expect(report.columns).toEqual({ hasHours: false, hasTax: false, hasNotes: false });
  });

  it('integrates cleanly with LicenseToBillDatabase invoices across Sent, Paid, and excluded Draft rows', async () => {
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
        billingMonth: 1,
        issueDate: '2026-01-31',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 10,
            grossRateCents: 15000,
            payoutSplitPercent: 60,
          },
        ],
      });
      db.updateInvoiceStatus(invPaid.id, 'Paid');

      // Leave a Draft in February — must be excluded from both exports
      db.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 2,
        issueDate: '2026-02-28',
        paymentTerms: 'Net 15',
        notes: 'Draft note',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 20,
            grossRateCents: 15000,
            payoutSplitPercent: 60,
          },
        ],
      });

      const dbInvoices = db.listInvoices({ year: 2026 });
      const report = buildAnnualReportData(dbInvoices, { year: 2026 });

      expect(report.totals.invoiceCount).toBe(1);
      expect(report.totals.netEarningsCents).toBe(90000);
      expect(report.columns).toEqual({ hasHours: true, hasTax: false, hasNotes: false });

      const csv = serializeAnnualCsv(report);
      expect(csv).toContain('Billable Hours');
      expect(csv).not.toContain('Tax Collected');
      expect(csv).not.toContain('Notes');
      expect(csv).toContain('900.00');
      expect(csv).not.toContain('Draft note');

      const pdfBytes = await generateAnnualSummaryPdfBytes(report, prac);
      const doc = await PDFDocument.load(pdfBytes);
      expect(doc.getPageCount()).toBe(1);
      const text = extractPdfContentText(doc);
      expect(text).toContain('Cedar Creek Counselling');
      expect(text).toContain('$900.00');
      expect(text).not.toContain('February');
      expect(text).not.toContain('TAX COLLECTED');
    } finally {
      db.close();
    }
  });
});
