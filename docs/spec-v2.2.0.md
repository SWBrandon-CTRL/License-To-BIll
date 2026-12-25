# License to Bill v2.2.0 — Practitioner-Focused Earnings Reporting, Independent Chart Agency Filter, Reliable Multi-Agency Creation, Wrapped PDF Credentials & Prefix-Free Invoice Numbering

## Problem Statement

After using License to Bill v2.1.0 in daily practice, several clutter, layout, and usability issues get in the way of a clean **Practitioner**-focused billing workflow:

- **Gross agency totals distract from Practitioner earnings**: Pre-split gross totals ("Gross Billed") appear across the Dashboard KPI strip, the Monthly Chart hover readout, the Invoices ledger, the **Invoice** editor summary, the annual CSV ledger, and the Annual Earnings Summary PDF. Because the **Practitioner** only cares about what they actually earn—not what **Agencies** bill clients in total—these agency-side gross figures add visual noise and confusion across both daily views and year-end tax exports.
- **Unwanted "Effective Rate" tab on the Dashboard chart**: The Dashboard's Monthly Chart includes an **Effective Rate** toggle alongside **Net Earnings** and **Billable Hours** that clutters the chart controls without serving the **Practitioner**'s tracking needs.
- **No independent Agency filter on the Monthly Net Earnings Bar Graph**: Filtering the Dashboard by **Agency** currently requires changing the top-level page filter, which simultaneously scopes the KPI strip, **Tax Set-Aside** panel, recent **Invoices**, and annual exports. There is no way to keep practice-wide totals visible at the top of the Dashboard while slicing the Monthly Net Earnings Bar Graph by a single **Agency** or viewing all **Agencies** combined.
- **Adding a third or subsequent Agency appears stuck**: Once two **Agencies** are saved, clicking **Add Agency** displays a static `"Creating new agency…"` box in the **Agency** list that looks like a stalled loading state, pushes the editor form below the fold on narrower viewports, leaves the form heading and submit button labeled for editing existing settings, fails to scroll to or focus the **Agency** name input, and silently disappears whenever the **Practitioner** clicks into another **Agency** or tab. Strict numeric step constraints on split fields can also silently block submission when decimal percentages are entered.
- **Practitioner credentials are truncated on the Annual Earnings Summary PDF**: Because the Annual Earnings Summary PDF concatenates the **Practitioner**'s full name and credentials onto a single bold line with a narrow horizontal truncation limit, longer names or multi-credential designations are cut off with an ellipsis (`...`) next to the name. On **Invoice** PDFs, placing both on one unconstrained line risks colliding with the right-hand `INVOICE` header when credentials are long.
- **Unnecessary Invoice Number Prefix**: Configuring and prepending a text prefix (such as `LTB-`) on every auto-generated **Invoice** number adds meaningless visual noise in Settings, **Invoice** headers, the ledger, and exported filenames.

## Solution

Release License to Bill v2.2.0—a backwards-compatible upgrade for Windows and Chromebook/Linux—delivering six targeted clarity, reliability, and layout improvements while preserving the local-first SQLite architecture, immutable locked **Invoice** snapshots, and zero-native-addon cross-platform packaging:

1. **Practitioner-Only Earnings Surfaces (Remove "Gross Billed" Everywhere)**: Remove every **Gross Billed** column, KPI card, hover figure, and summary row from the Dashboard, Monthly Chart, Invoices ledger, **Invoice** editor summary, annual CSV ledger, and Annual Earnings Summary PDF—replacing removed KPI slots with **Practitioner**-focused figures (current-month `Collected (Paid)` on the Dashboard, contractor-focused sublabels and a `PENDING (SENT)` card in the flat-fee/HST-exempt Annual Earnings Summary PDF). Keep **Client Rate** and **Payout Split** intact on **Agencies**, **Invoice Line Items**, and exported **Invoice** PDFs so split calculations continue working transparently.
2. **Streamlined Dashboard Chart Metric Toggle**: Remove the **Effective Rate** tab and calculation mode from the Dashboard's Monthly Chart, leaving **Net Earnings** and **Billable Hours** as clean, focused chart views (while preserving the **Tax Set-Aside** panel's blended percentage display and the Annual Earnings Summary PDF's `Avg Net/Hr` sublabel).
3. **Independent Agency Filter Inside the Monthly Chart**: Add an `All Agencies` / single-**Agency** filter dropdown directly inside the Monthly Chart card header that operates completely independently of the top-right Dashboard **Agency** filter—updating the chart series, prior-year comparison bars, and month-bar click-through into the Invoices ledger without altering the KPI strip, **Tax Set-Aside** panel, recent **Invoices**, or annual export scope.
4. **Clear, Reliable Multi-Agency Creation Flow**: Replace the misleading `"Creating new agency…"` list item with a clear `New Agency (Unsaved)` draft indicator, auto-scroll to and focus the **Agency** name field when clicking **Add Agency**, display a distinct **New Agency** form banner with accessible top and bottom **Create Agency** / **Cancel** actions, relax overly restrictive numeric step attributes so decimal **Payout Splits** save cleanly, and surface validation or save errors visibly.
5. **Reorganized Two-Line Practitioner Credentials on PDFs**: Move **Practitioner** credentials onto their own dedicated, cleanly wrapped line directly beneath the **Practitioner**'s full name on both the Annual Earnings Summary PDF and exported **Invoice** PDFs so credentials are never truncated with `...` and never collide with right-hand document headers or overflow under signature lines.
6. **Prefix-Free Invoice Numbering (`YYYY-MM-NNN`)**: Remove the **Invoice Number Prefix** setting from Settings and stop prepending prefixes to newly auto-generated **Invoice** numbers—generating clean `YYYY-MM-NNN` numbers (for example, `2026-12-001`) that continue sequences seamlessly past legacy prefixed numbers in the same **Billing Period** (`LTB-2026-12-001` → `2026-12-002`), while leaving all existing saved **Invoice** numbers untouched and keeping manual `Draft` **Invoice** number overrides intact.

## User Stories

### Remove "Effective Rate" from Dashboard

1. As a **Practitioner** viewing the Dashboard's Monthly Chart, I want the chart metric toggle to show only **Net Earnings** and **Billable Hours** (with **Effective Rate** removed), so that the chart header stays clean and focused on the two metrics I actually track.
2. As a **Practitioner** hovering over any month on the Dashboard chart, I want to see **Net Earnings** or **Billable Hours** breakdowns without any **Effective Rate** mode or hover state, so that the chart remains simple and consistent.
3. As a **Practitioner** using the **Estimated Tax / CPP Set-Aside** panel on the Dashboard, I want the blended set-aside percentage readout to remain visible, so that removing the chart's **Effective Rate** tab does not remove my tax reserve rate visibility.
4. As a **Practitioner** exporting an HST-exempt Annual Earnings Summary PDF with billable hours, I want the `Avg Net/Hr` sublabel on the Billable Hours KPI card to remain intact, so that annual PDF reporting stays informative.

### Remove "Gross Billed" Everywhere

5. As a **Practitioner** viewing the Dashboard KPI strip, I want the current-month **Net Earnings** card to display current-month **Collected (Paid)** underneath instead of gross agency fees, so that both my current-month and YTD cards mirror each other and focus strictly on what I earn.
6. As a **Practitioner** hovering over a bar in the Dashboard Monthly Net Earnings chart, I want the hover readout to show Total **Net Earnings**, Paid, Sent, Draft, and Hours—with no Gross figure—so that agency-side client totals never clutter my earnings overview.
7. As a **Practitioner** browsing the Invoices ledger, I want the `Gross` column and `Gross` sort option removed completely, so that every dollar column in the ledger reflects my own **Net Earnings**.
8. As a **Practitioner** creating or reviewing an **Invoice** in the **Invoice** editor, I want the right-hand `Invoice Summary` card to show Total Billable Hours, **Contractor Net Earnings**, optional sales tax, and **Amount Due (CAD)**—with no `Gross Billed` row—so that the summary focuses solely on my payout.
9. As a **Practitioner** configuring an **Agency** or editing **Invoice Line Items**, I want **Client Rate** and **Payout Split** inputs to remain available and functional, so that my per-tier contractor rate continues to calculate automatically.
10. As a **Practitioner** exporting an individual **Invoice** PDF for an **Agency**, I want the service breakdown table to continue showing **Client Rate**, **Payout Split**, Your Rate, and Amount—while ensuring no `Gross Billed` total appears anywhere on the **Invoice** PDF—so that **Agencies** can still verify the split math while totals remain strictly contractor-focused.
11. As a **Practitioner** exporting the Annual CSV Ledger for my accountant, I want the `Gross Billed` column removed from both the header row, every **Invoice** row, and the `ANNUAL TOTAL` row, so that my tax spreadsheet contains only my own **Net Earnings**, optional tax collected, and **Invoice Total**.
12. As a **Practitioner** exporting the one-page Annual Earnings Summary PDF, I want the `GROSS BILLED` column removed from both the **Breakdown by Agency** table and the **Monthly Breakdown** table, so that every table focuses exclusively on **Practitioner** earnings and gives agency/month names generous breathing room.
13. As a **Practitioner** reviewing the top KPI cards on the Annual Earnings Summary PDF, I want `Gross Billed` removed from every KPI card value and sublabel—using contractor-focused sublabels (`Pre-Tax Contractor Share` or Paid/Sent invoice status breakdown) instead—so that no agency-side gross total ever appears on my annual summary.
14. As a **Practitioner** with exclusively flat-fee, HST-exempt **Invoices** exporting the Annual Earnings Summary PDF, I want the 4-card KPI strip to display `NET EARNINGS (CAD)`, `COLLECTED (PAID)`, `PENDING (SENT)`, and `INVOICES ISSUED` (replacing the old `GROSS BILLED` card), so that the summary layout remains balanced and strictly focused on my earnings.
15. As an existing v2.1.0 **Practitioner** upgrading to v2.2.0 or restoring an older JSON **Backup Snapshot**, I want my existing local SQLite database and backups to load seamlessly without errors even though legacy gross fields existed in prior versions, so that upgrading never risks my billing history.

### Independent Agency Filter in the Monthly Net Earnings Bar Graph

16. As a **Practitioner** viewing the Dashboard, I want an **Agency** dropdown (`All Agencies` plus every **Agency**, marking archived ones) directly inside the Monthly Chart card header, so that I can immediately isolate one **Agency**'s monthly trend or view all **Agencies** combined right where the chart lives.
17. As a **Practitioner** slicing the Monthly Chart to a single **Agency**, I want the top KPI strip, **Estimated Tax / CPP Set-Aside** panel, Recent Invoices table, and Annual CSV/PDF export buttons to remain controlled by the top-right Dashboard filter without changing, so that I can compare one **Agency**'s monthly chart against my practice-wide totals simultaneously.
18. As a **Practitioner** changing the top-right Dashboard **Agency** filter, I want the Monthly Chart's **Agency** dropdown to remain completely independent and keep whatever selection I chose on the chart, so that the two filters never unexpectedly overwrite each other.
19. As a **Practitioner** filtering the Monthly Chart to a specific **Agency** with prior-year history, I want the **Year-over-Year (YoY)** ghost bars and YoY toggle to reflect that chart-selected **Agency**'s prior-year data (and hide automatically if that **Agency** had no prior-year **Invoices**), so that year-over-year comparisons stay accurate for the selected **Agency**.
20. As a **Practitioner** switching the Dashboard's **Reporting Year** selector while the Monthly Chart is filtered to a single **Agency**, I want the chart to update to the newly selected year while preserving the chart's selected **Agency** filter, so that I can inspect that **Agency** across years smoothly.
21. As a **Practitioner** clicking any month bar in the Monthly Chart, I want the app to open the Invoices ledger pre-filtered to that year, that month, and the **chart's** currently selected **Agency** (or All Agencies when the chart is set to All Agencies), so that drill-down results always match the bar I clicked.
22. As a **Practitioner** using any of the three visual themes (**Tuxedo**, **Dossier**, **DB5 Silver Birch**), I want the Monthly Chart's **Agency** dropdown to match the surrounding chart controls cleanly without crowding or overflowing the card header.

### Fix Adding Third and Subsequent Agencies

23. As a **Practitioner** who already has two or more **Agencies** saved and clicks **Add Agency**, I want to add a third, fourth, or any number of additional **Agencies** smoothly and reliably, so that I can manage all of my practice contracts in one place.
24. As a **Practitioner** clicking **Add Agency**, I want the list indicator to read `New Agency (Unsaved)` (with an unmistakable draft appearance rather than `"Creating new agency…"`), so that it never looks like a frozen loading spinner.
25. As a **Practitioner** clicking **Add Agency** on any screen size—including narrower windows where the **Agency** list stacks above the form—I want the viewport to automatically scroll to the new-agency form and focus the **Agency Name** input, so that I immediately see where to type instead of seeing only the list cards.
26. As a **Practitioner** creating a new **Agency**, I want a clear **New Agency** banner/header on the form with both top and bottom **Create Agency** and **Cancel** buttons, so that I know I am creating a new record and can save or back out without hunting for a button at the bottom of a long page.
27. As a **Practitioner** clicking **Cancel** while drafting a new **Agency**, I want the unsaved draft to close cleanly and return selection to my previously selected (or first) saved **Agency**, so that cancelling feels intentional rather than buggy.
28. As a **Practitioner** entering a decimal **Payout Split** (such as `52.25%` or `66.67%`) or an invalid field when saving an **Agency**, I want strict step attributes not to silently block form submission and any validation or save error to appear clearly near my action controls, so that I always know why a save failed or succeeded.
29. As a **Practitioner** saving a brand-new 3rd **Agency**, I want it to persist to SQLite, appear immediately in the **Agency** list, become the active selected **Agency**, and immediately become available in the Dashboard filters, Monthly Chart filter, and **Invoice** editor.

### Reorganize Practitioner Credentials on PDFs

30. As a **Practitioner** with a long full name and/or multiple credentials (such as `MSW, RSW, RP, CCC`) exporting the Annual Earnings Summary PDF, I want my **Credentials** to appear on their own dedicated line directly beneath my full name—wrapped cleanly within the left header column and never truncated with `...`—so that my complete professional designation is always readable.
31. As a **Practitioner** exporting an individual **Invoice** PDF, I want the same clean two-line header layout (Full Name on line 1, **Credentials** wrapped on line 2 beneath it, followed by **OCSWSSW Number**, address, phone, and email), so that **Invoice** PDFs and Annual Earnings Summary PDFs share a cohesive stationery design and long credentials never collide with the `INVOICE` heading.
32. As a **Practitioner** with no credentials entered in Settings, I want both the Annual Earnings Summary PDF and **Invoice** PDFs to omit the credentials line cleanly with no awkward blank gap above my **OCSWSSW Number** or address.
33. As a **Practitioner** with a long name or long credentials on an **Invoice** PDF, I want the name and credentials label underneath the **Practitioner Signature** line to wrap or fit cleanly within the signature column width without overflowing into the Date column.
34. As a **Practitioner** exporting the Annual Earnings Summary PDF with wrapped multi-line credentials and many **Agencies**, I want the vertical layout budget to account for the header height automatically so the entire report still fits strictly on **one single US Letter page**.

### Remove Invoice Number Prefix

35. As a **Practitioner** opening Settings, I want the **Invoice Number Prefix** input section completely removed and the exported filename hint updated to reflect the prefix-free format (`YYYY-MM-NNN_Agency-Name.pdf`), so that Settings only contains controls that serve a real purpose.
36. As a **Practitioner** creating a new `Draft` **Invoice**, I want the auto-generated **Invoice** number to follow the clean prefix-free format `YYYY-MM-NNN` (for example, `2026-12-001`, `2026-12-002`), so that invoice numbers and exported PDF filenames stay concise and sort chronologically.
37. As an existing **Practitioner** upgrading from v2.1.0 with saved prefixed **Invoices** (such as `LTB-2026-12-001` or `JT-2026-12-001`), I want all existing saved **Invoice** numbers to remain completely untouched, so that historical records and already-sent **Invoices** never change.
38. As a **Practitioner** creating a new **Invoice** in a **Billing Period** that already contains a legacy prefixed **Invoice** (such as `LTB-2026-12-001`), I want the auto-numberer to detect the highest existing sequence for that month across both legacy prefixed and prefix-free numbers and assign the next number (`2026-12-002`), so that two **Invoices** in the same month never share the same sequence tail.
39. As a **Practitioner** editing a `Draft` **Invoice** whose **Billing Period** I change before sending, I want an auto-generated **Invoice** number (whether prefix-free or legacy prefixed) to regenerate automatically for the new **Billing Period** using `YYYY-MM-NNN`, while any manual custom **Invoice** number override remains preserved.
40. As a **Practitioner** drafting an **Invoice** for an **Agency** that requires a custom reference number, I want the editable **Invoice Number** field on `Draft` **Invoices** (with duplicate-number protection and read-only locking once `Sent` or `Paid`) to keep working normally.
41. As a **Practitioner** restoring an older v1 or v2 JSON **Backup Snapshot** that contains a legacy `invoicePrefix` field, I want the restore to succeed silently without errors by ignoring the obsolete prefix field, so that cross-version and cross-device backup restores remain 100% reliable.

### Release & Distribution

42. As a **Practitioner** on Windows or Chromebook/Linux, I want downloadable **v2.2.0** installers (Windows NSIS `.exe` setup installer plus Linux `amd64` and `arm64` `.deb` packages), so that I can install the updated release cleanly while preserving my existing local database and **Invoices**.

## Implementation Decisions

### Domain Model & Terminology Alignment
- Remove **Gross Billed** from the domain glossary and establish **Client Rate** as the canonical term for the per-hour or flat-fee rate charged for a **Rate Tier** before applying the **Payout Split**, with **Payout Split**, **Net Earnings**, and **Invoice Line Item** referencing **Client Rate** rather than **Gross Billed**.
- Keep **Client Rate** and **Payout Split** active on **Agencies**, **Invoice** editor line-item rows, and exported **Invoice** PDF line-item tables so **Practitioners** can enter agency client rates and splits and show split transparency on client-facing **Invoices**, while stripping **Gross Billed** totals/columns from every UI surface, CSV export, and PDF report.

### Database, Schema Compatibility & Backup Snapshots
- **Non-destructive column retention**: Retain the existing `gross_billed_cents` columns (on `invoices` and `invoice_line_items`) and `invoice_prefix` column (on `practitioner`) silently in SQLite rather than running destructive table rebuilds. Existing v2.1.0 databases upgrade seamlessly in place with zero data loss, and legacy v1/v2 JSON **Backup Snapshots** restore cleanly without breaking on older keys (ignoring `invoicePrefix` during restore and stop exposing `invoicePrefix` in UI configuration).
- **Dashboard Summary & Independent Chart Series**:
  - Extend the Dashboard summary payload to include `currentMonthPaidNetCents` (the sum of **Net Earnings** for `Paid` **Invoices** in the current calendar month under the active top-level Dashboard **Agency** filter) so Dashboard KPI Card 1 displays current-month `Collected (Paid)` symmetrically with the YTD card.
  - Stop returning or consuming Dashboard gross fields in the UI (`currentMonthGrossCents`, `ytdGrossCents`, and `MonthlyEarningsPoint.grossBilledCents`).
  - Expose an IPC-backed Dashboard chart series query (or reuse the Dashboard summary query parameterized by `(year, chartAgencyId)` / dedicated `dashboard:chartSeries` IPC endpoint returning `monthlySeries`, `priorYearSeries`, and `hasPriorYearData` for any `(year, agencyId)`) so the Monthly Chart can independently filter by `All Agencies` or any single **Agency** without mutating the top-level Dashboard summary. A dedicated lightweight chart-series query keeps top-level KPIs, **Tax Set-Aside**, Recent Invoices, and Annual Exports strictly coupled to the top-right Dashboard filter while allowing instant independent chart filtering.

### Prefix-Free Invoice Numbering (`YYYY-MM-NNN`)
- Remove prefix configuration constants and UI controls from Settings and update the shared **Invoice** number formatter to emit `${year}-${mm}-${seq}` with 3-digit zero-padding (expanding naturally past 999, e.g., `2026-12-001`).
- Update the database's next-number generator for `(billingYear, billingMonth)` to scan existing **Invoice** numbers matching either prefix-free `${year}-${mm}-<digits>` or legacy prefixed `<prefix>-${year}-${mm}-<digits>` (excluding the current `Draft` ID when editing), extract the maximum numeric sequence across both formats, and return `${year}-${mm}-${maxSeq + 1}`.
- Update the **Invoice** editor's auto-generated number detector to recognize both new prefix-free numbers (`YYYY-MM-NNN`) and legacy prefixed numbers (`<PREFIX>-YYYY-MM-NNN`) so changing the **Billing Period** on a legacy `Draft` smoothly transitions to a prefix-free number unless the **Practitioner** typed a custom override.
- Update PDF filename examples in Settings to `YYYY-MM-NNN_Agency-Name.pdf` (actual PDF filenames already derive from `invoice.invoiceNumber`, so existing prefixed **Invoices** retain their filenames and new prefix-free **Invoices** produce `2026-12-001_Agency-Name.pdf`).

### Dashboard, Monthly Chart & Invoices Ledger UI Updates
- **Dashboard KPI Strip**: Replace the `Gross Billed` sub-row on KPI Card 1 (`<Month> Net`) with `Collected (Paid)` showing `currentMonthPaidNetCents` styled identically to the YTD card's `Collected (Paid)` sub-row.
- **Monthly Chart Component & Shared Chart Metrics**:
  - Narrow `ChartMetricMode` from `'net' | 'hours' | 'rate'` to `'net' | 'hours'` and remove effective hourly rate metric helpers, descriptor entries, legend branches, and hover branches.
  - Remove the `Gross:` figure from the `Net Earnings` hover readout bar.
  - Add an **Agency** `<select>` control (`All Agencies` + all **Agencies**, noting archived **Agencies**) directly inside the Monthly Chart card header alongside the metric toggle, YoY toggle, and Monthly Targets control. Keep its selected state (`chartAgencyId`) completely independent of the top-right Dashboard `selectedAgencyId` filter; changing the Reporting Year refreshes both the Dashboard summary and the chart series for their respective **Agency** filters.
  - When a month bar is clicked, invoke the ledger navigation preset with `{ year: selectedYear, month, agencyId: chartAgencyId }` so the Invoices ledger opens filtered to the chart's active **Agency**.
- **Invoices Ledger & Shared Ledger Query**:
  - Remove `'gross'` from `LedgerSortKey`, remove the `Gross` column header and cell from the Invoices table, and remove `grossBilledCents` from `LedgerTotals`.
- **Invoice Editor**:
  - Remove the `Gross Billed` row from the right-hand `Invoice Summary` card while preserving `Client Rate`, `Your Rate`, and `Net Total` on the line-item table.

### Reliable Multi-Agency Creation Flow
- Refactor the **Agencies** view's new-agency draft experience:
  - Replace the static `"Creating new agency…"` list item with a clearly labeled `New Agency (Unsaved)` draft button/card (showing the live typed name if entered, e.g., `New Agency (Unsaved)`).
  - Add a ref to the editor form container and the **Agency Name** input so clicking **Add Agency** smoothly scrolls the form into view and focuses **Agency Name** (solving the narrow-viewport stacked-layout trap when 2+ **Agencies** exist).
  - Display a distinct **New Agency** header bar at the top of the editor form when creating a new **Agency**, containing primary **Create Agency** and secondary **Cancel** buttons, alongside matching **Create Agency** / **Cancel** buttons at the bottom of the form (while keeping **Save Agency Settings** for editing existing **Agencies**).
  - Relax HTML5 `step="0.5"` on **Payout Split** and split-override inputs to `step="any"` (with explicit JS range validation `0–100`) so decimal splits never trigger silent browser validation blocks, disable native browser validation bubbles or ensure all validation/save errors render in a clearly visible banner that scrolls into view on error.
  - Ensure saving a newly created **Agency** refreshes the full app state (Dashboard, Monthly Chart agency list, **Invoice** editor agency list) and transitions selection cleanly to the newly created **Agency**'s persisted ID.

### Annual CSV & PDF Layout Upgrades
- **Annual Report Data & CSV Serializer**:
  - Remove `Gross Billed` from the CSV header row, per-**Invoice** rows, and `ANNUAL TOTAL` row, as well as removing gross fields from the report totals and breakdown interfaces.
- **Annual Earnings Summary PDF**:
  - Remove the `GROSS BILLED` column from `buildSummaryTableColumns` across all four `(hasHours, hasTax)` layouts, redistributing the freed horizontal width cleanly to the Agency/Month label column and remaining numeric columns.
  - Update all four KPI card layouts in `buildKpiCards` to eliminate every `Gross Billed` reference:
    - `hasHours && hasTax`: Card 1 (`NET EARNINGS (CAD)`) sublabel becomes `X Paid, Y Sent`; Cards 2–4 remain `COLLECTED (PAID)`, `BILLABLE HOURS`, and `TAX COLLECTED`.
    - `hasHours && !hasTax`: Card 1 (`NET EARNINGS (CAD)`) sublabel becomes `Pre-Tax Contractor Share`; Cards 2–4 remain `COLLECTED (PAID)`, `BILLABLE HOURS` (keeping `Avg Net/Hr`), and `INVOICES ISSUED`.
    - `!hasHours && hasTax`: Card 1 (`NET EARNINGS (CAD)`) sublabel becomes `Pre-Tax Contractor Share`; Cards 2–4 remain `COLLECTED (PAID)`, `TAX COLLECTED`, and `INVOICES ISSUED`.
    - `!hasHours && !hasTax`: Replace the old `GROSS BILLED` card with `PENDING (SENT)` (`Pending Sent` net amount, sublabel `Y Sent Invoices` / `Awaiting Payment`) alongside `NET EARNINGS (CAD)` (`Pre-Tax Contractor Share`), `COLLECTED (PAID)` (`X Paid Invoices`), and `INVOICES ISSUED` (`X Paid, Y Sent`).
  - Reorganize the left header block: render the **Practitioner**'s full name on its own wrapped line(s) (within the left header column width, e.g., ~250pt so it never collides with `ANNUAL EARNINGS SUMMARY`), then render **Credentials** (when non-empty) on dedicated wrapped line(s) directly beneath the full name in a clean secondary typographic weight/size (never truncated with `...`), followed by **OCSWSSW Number**, address, and contact details. Feed the dynamic final `y` coordinate into the existing single-page vertical table fit budget so the document remains strictly 1 US Letter page even with multi-line credentials.
- **Individual Invoice PDF**:
  - Apply the exact same two-line header treatment: wrap the **Practitioner**'s full name within the left header column (~260pt so it never overlaps the nib emblem or `INVOICE` heading), then draw **Credentials** (when non-empty) on dedicated wrapped line(s) directly beneath the full name before **OCSWSSW Number**, address, phone, and email.
  - Under the **Practitioner Signature** line, wrap the name/credentials caption cleanly within the signature line width (250pt) so long designations never bleed into the adjacent Date column.
  - Keep `CLIENT RATE`, `SPLIT`, `YOUR RATE`, and `AMOUNT` in the line-item table and confirm zero `Gross Billed` text exists anywhere on the **Invoice** PDF.

### Versioning & Release Packaging
- Bump the application version to `2.2.0` and package all supported distribution artifacts (Windows NSIS `.exe` installer with embedded nib icon per ADR 0004, plus Linux `amd64` and `arm64` `.deb` packages per ADR 0003).

## Testing Decisions

A good test in this repository verifies **external, observable behavior at high-level module boundaries** (persisted SQLite state, aggregated summary payloads, parsed PDF structure/text/page counts, serialized CSV content, and pure domain helpers) rather than private helper internals, raw SQL strings, or DOM implementation details.

### Modules & Seams to Test
1. **Database & Dashboard Aggregation Seam (`LicenseToBillDatabase`)**
   - *Prior art*: Existing database lifecycle, migration, dashboard summary, and v2.1 integration Vitest suites.
   - *Behavior verified*:
     - Newly generated **Invoice** numbers use prefix-free `YYYY-MM-NNN` format (`2026-12-001`, `2026-12-002`); existing saved prefixed **Invoice** numbers remain untouched; same-month creation after a legacy prefixed **Invoice** (`LTB-2026-12-001` or `CUSTOM-2026-12-001`) increments smoothly to `2026-12-002`; manual `Draft` overrides validate uniqueness cleanly.
     - Legacy v1 and v2 JSON **Backup Snapshots** containing `invoicePrefix` and `grossBilledCents` restore cleanly without errors.
     - Creating and persisting 3+ **Agencies** (including decimal **Payout Splits** such as `52.25%`) succeeds reliably and returns all **Agencies** with intact **Rate Tiers** and **Signatories**.
     - Dashboard summary returns accurate `currentMonthPaidNetCents` matching `Paid` **Invoices** in the current month, and independent chart-series queries by `(year, chartAgencyId)` return accurate monthly Paid/Sent/Draft splits and prior-year YoY series for either `All Agencies` or any single **Agency**.
2. **PDF Generation Seam (`generateAnnualSummaryPdfBytes` & `generateInvoicePdfBytes`)**
   - *Prior art*: Existing `pdf-lib` byte-parsing, page-count, metadata, and content-stream text extraction Vitest suites.
   - *Behavior verified*:
     - Annual Earnings Summary PDF renders strictly on **1 US Letter page** across all four `(hasHours, hasTax)` combinations, contains zero occurrences of `GROSS BILLED` / `Gross Billed`, displays `PENDING (SENT)` in the flat-fee/HST-exempt layout, and retains `Avg Net/Hr` when hourly and HST-exempt.
     - Annual Earnings Summary PDF and **Invoice** PDFs both render a **Practitioner**'s full name and long multi-credential string (e.g., `MSW, RSW, RP, Certified Trauma Therapist`) completely across separate wrapped lines without `...` truncation, and omit the credentials line cleanly when blank.
     - Individual **Invoice** PDFs retain `CLIENT RATE`, `SPLIT`, `YOUR RATE`, and `AMOUNT` columns while containing no `Gross Billed` totals.
3. **Shared Pure Domain Logic Seam (billing, annual CSV, ledger query, chart metrics)**
   - *Prior art*: Existing pure billing, annual report, ledger query, and chart metrics Vitest suites.
   - *Behavior verified*:
     - Prefix-free `formatInvoiceNumber` (`YYYY-MM-NNN`) and draft **Invoice** number resolution (including transitioning legacy prefixed `Draft` numbers when changing **Billing Period**).
     - Annual CSV serializer excludes `Gross Billed` from headers, **Invoice** rows, and `ANNUAL TOTAL` across all `(hasHours, hasTax, hasNotes)` combinations while keeping **Net Earnings**, optional Tax/Hours/Notes, and **Invoice Total** exact.
     - Ledger query excludes `gross` sorting and totals while keeping multi-field search, month/agency/status filters, and all remaining column sorts accurate.
     - Chart metrics support only `net` and `hours` modes with accurate Paid/Pending stacking, Y-axis ceilings, and YoY delta percentages.
4. **Build, Typecheck & Packaging Verification**
   - Run full TypeScript typechecks (`npm run typecheck`), full Vitest suite (`npm test`), and full cross-platform packaging (`npm run package:all`) to produce and verify v2.2.0 Windows `.exe` and Linux `amd64`/`arm64` `.deb` installers.

## Out of Scope

- Removing **Client Rate** or **Payout Split** from **Agencies**, **Invoice Line Items**, or exported **Invoice** PDFs (those remain intact so split calculations and agency-facing invoice transparency continue working).
- Destructive SQLite table migrations to physically drop legacy `gross_billed_cents` or `invoice_prefix` columns (retaining them dormant preserves frictionless in-place upgrades and legacy backup compatibility).
- Removing the top-right Dashboard **Agency** filter (it continues scoping KPIs, **Tax Set-Aside**, Recent Invoices, and Annual Exports independently from the Monthly Chart's **Agency** filter).
- Per-**Agency** monthly target lines on the chart (Monthly Targets remain global **Practitioner** goals).
- Removing the **Estimated Tax / CPP Set-Aside** effective rate label on the Dashboard or the `Avg Net/Hr` sublabel on the Annual Earnings Summary PDF.
- Automated Playwright/Spectron E2E or jsdom React component test harnesses.

## Further Notes

- **Glossary updated**: The project domain glossary has been updated in lockstep to remove **Gross Billed**, introduce **Client Rate**, and align **Payout Split**, **Net Earnings**, and **Invoice Line Item** definitions.
- **Zero native addons preserved**: All v2.2.0 changes remain pure TypeScript, React, `sql.js`, and `pdf-lib`, preserving cross-platform Windows and Linux installer builds directly from Windows (ADRs 0001–0005).
- **Seamless upgrade from v2.1.0**: Existing users upgrading from v2.1.0 keep every historical **Invoice**, **Agency**, **Rate Tier**, **Signatory**, locked **Practitioner** snapshot, and existing prefixed **Invoice** number intact, while new **Invoices** immediately adopt prefix-free `YYYY-MM-NNN` numbering.
