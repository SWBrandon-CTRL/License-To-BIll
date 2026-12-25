# License to Bill v2.1.0 — Live PDF Preview, Email Workflow, Annual Tax Exports, Tax Set-Aside, Immutable Practitioner Snapshots & Interactive Charting

## Problem Statement

While License to Bill v2.0.0 delivers a polished local-first monthly invoicing workflow, everyday clinical billing and year-end accounting still involve avoidable friction and blind spots for private-practice **Practitioners**:

- **No in-app PDF verification before saving**: To check line-item wrapping, notes layout, or signature alignment, a **Practitioner** must export a PDF to disk and open an external viewer, cluttering the Downloads folder with throwaway revisions.
- **Manual email assembly after exporting**: Even though each **Agency** already stores a billing email address, sending an exported **Invoice** requires manually opening an email client, looking up the recipient, typing a consistent subject line and cover message, and hunting down the exported file to attach it.
- **No accountant-ready annual exports**: At tax time (such as preparing a Canadian T2125 Statement of Business or Professional Activities), there is no way to export a full year's ledger to CSV for Excel/Google Sheets or generate a clean one-page annual earnings summary PDF broken down by **Agency** and month.
- **No visibility into personal tax & CPP reserves**: Because independent contractor payouts have no employer source deductions, the Dashboard shows pre-tax **Net Earnings** without helping **Practitioners** estimate how much to set aside per **Agency** versus what remains as **Estimated Take-Home**.
- **Limited ledger navigation over multi-year history**: As years of **Invoices** accumulate, finding a specific **Invoice** by number, invoice note, or line-item service note—or sorting by columns or filtering to a single month—is not supported.
- **Historical PDFs mutate when profile details change**: Because exported **Invoice** PDFs read the live **Practitioner** profile at export time, moving offices, updating credentials or **OCSWSSW Number**, or changing an electronic signature retroactively alters re-exported `Sent` or `Paid` **Invoices**.
- **Inconsistent invoice numbering**: Generated invoice numbers omit zero-padding (producing `LTB-2026-12-1`) even though Settings advertises 3-digit zero-padded numbers (`LTB-YYYY-MM-NNN`), and there is no way to customize the prefix or override a draft's invoice number.
- **Static monthly earnings chart**: The Dashboard bar chart displays only total monthly **Net Earnings** with no click-through to that month's **Invoices**, no toggle for billable hours or effective hourly rate, no visual split between paid and pending balances, no monthly goal reference line, and no year-over-year comparison.

## Solution

Release License to Bill v2.1.0—a backwards-compatible upgrade for Windows and Chromebook/Linux—delivering eight cohesive workflow, reporting, immutability, and analytics upgrades while preserving the local-first SQLite architecture and zero-native-addon packaging invariants:

1. **Live In-App PDF Preview**: Render the real programmatic PDF output inside a full-height in-app modal via a Blob URL—supporting live unsaved edits in the **Invoice** editor (without mutating the database) with an in-modal **Export PDF** button, plus quick preview access directly from the Invoices ledger.
2. **One-Click "Email Invoice" (`mailto:`)**: Add an **Email Invoice** action to both the post-export toast and the **Invoice** editor's Last Exported PDF panel that opens the OS mail client pre-filled with recipient, standardized subject (`Invoice <Number> - <Practitioner Name> - <Billing Period>`), and a polite body, while simultaneously revealing the exported PDF in Explorer/Files for instant attachment.
3. **Annual CSV & One-Page Annual Earnings Summary PDF**: Add Dashboard export actions for the selected year (respecting the active **Agency** filter and excluding `Draft` **Invoices**) to save an accountant-friendly CSV ledger (one row per **Invoice**) and a clean one-page US Letter Annual Earnings Summary PDF with a KPI strip, **Breakdown by Agency**, and **Monthly Breakdown**, automatically excluding any all-zero/empty column (such as Tax Collected when HST-exempt, or Hours when all flat-fee).
4. **Estimated Tax / CPP Set-Aside Panel**: Allow an optional **Tax Set-Aside** percentage to be configured per **Agency** in the Agencies tab, and display a live **Estimated Tax Reserve vs. Estimated Take-Home** panel on the Dashboard (Current Month and selected-year YTD, calculated strictly on **Net Earnings** excluding sales tax) whenever at least one **Agency** in view has a rate above 0%.
5. **Ledger Search, Month Filter & Column Sorting**: Upgrade the Invoices ledger with a live multi-field search box (Invoice No., **Agency**, invoice notes, **Rate Tier** names, and service notes), a **Month** filter dropdown, and clickable sortable column headers defaulting to **Billing Period** descending.
6. **Immutable Practitioner Snapshots on Locked Invoices**: Keep `Draft` **Invoices** reading the live **Practitioner** profile and signature, freeze a complete **Practitioner** snapshot onto the **Invoice** record upon locking (`Sent` or `Paid`), and backfill existing locked **Invoices** once on database upgrade so historical PDFs never drift.
7. **Zero-Padded Invoice Numbering, Custom Prefix & Draft Overrides**: Align newly generated invoice numbers to 3-digit zero-padding (`PREFIX-YYYY-MM-NNN`) without altering existing saved numbers, add a configurable **Invoice Prefix** in Settings (default `LTB`), and allow unique manual invoice number overrides on `Draft` **Invoices**.
8. **Interactive Monthly Chart & Metric Toggles**: Make every month bar clickable to jump straight to that month's filtered **Invoices**, add metric toggles (**Net Earnings**, **Billable Hours**, **Effective Hourly Rate**), show **Paid vs. Pending** stacked segments with full status detail on hover, add an inline optional **Monthly Target Line** (income and/or hours goals persisted in SQLite), and overlay subtle **Year-over-Year (YoY)** ghost bars from the prior year when prior-year data exists.

## User Stories

### Live In-App PDF Preview

1. As a **Practitioner** editing a `Draft` **Invoice**, I want a **Preview PDF** button in the **Invoice** editor that renders the actual generated PDF inside an in-app modal before saving to disk, so that I can verify text wrapping, notes, totals, and signature placement without creating stray files.
2. As a **Practitioner** drafting a brand-new or modified **Invoice**, I want **Preview PDF** to reflect my live unsaved form edits without forcing a database save first, so that I can inspect changes freely and discard them if needed.
3. As a **Practitioner** previewing a brand-new unsaved **Invoice**, I want the preview header to show a clearly labeled preview number (such as `LTB-2026-12-001 (Preview)`), so that I know the number is tentative until saved.
4. As a **Practitioner** attempting to preview an incomplete **Invoice** with zero billable hours or quantities, I want the editor to display the same clear validation message instead of opening an empty or broken preview, so that I immediately understand what is missing.
5. As a **Practitioner** inspecting an **Invoice** inside the PDF preview modal, I want an **Export PDF** button right inside the modal header, so that once everything looks right I can save (if `Draft`) and export the PDF in one click without closing and clicking again.
6. As a **Practitioner** browsing the Invoices ledger, I want a quick **Preview** button on each saved **Invoice** row, so that I can visually inspect past or current **Invoices** without opening the full editor or writing a new PDF to disk.
7. As a **Practitioner** closing the PDF preview modal (via button, backdrop click, or `Escape` key), I want the temporary in-memory Blob URL to be cleanly revoked, so that previewing many **Invoices** never leaks memory.

### One-Click "Email Invoice" (`mailto:`)

8. As a **Practitioner** who just exported an **Invoice** PDF, I want an **Email Invoice** button directly inside the export success toast, so that I can launch my email client immediately while the file is fresh.
9. As a **Practitioner** viewing an **Invoice** that has already been exported, I want an **Email Invoice** button inside the **Invoice** editor's Last Exported PDF panel, so that I can compose or resend the invoice email anytime later.
10. As a **Practitioner** clicking **Email Invoice**, I want my operating system's default mail client to open pre-filled with the **Agency**'s billing email address, a standardized subject line (`Invoice <InvoiceNumber> - <Practitioner Name> - <Billing Period>`), and a polite body referencing the invoice number, **Billing Period**, **Invoice Total**, and attachment note, so that I only need to drag in the PDF and hit Send.
11. As a **Practitioner** clicking **Email Invoice**, I want the app to simultaneously reveal the exported PDF file highlighted in Windows Explorer or the Linux file manager, so that attaching the exact PDF takes one second.
12. As a **Practitioner** emailing a locked (`Sent` or `Paid`) **Invoice**, I want the subject line and email sign-off to use the **Invoice**'s snapshotted **Practitioner** name rather than any later profile edit, so that resent emails match the PDF header.
13. As a **Practitioner** emailing an **Invoice** for an **Agency** that has no billing email address saved, I want **Email Invoice** to still open my mail client with a blank `To:` field and the pre-filled subject and body, so that I can simply type the recipient manually.
14. As a **Practitioner** clicking **Email Invoice** on a `Draft` **Invoice**, I want the **Invoice** status to remain `Draft` until I explicitly click **Mark Sent**, so that cancelling an email draft in my mail client never accidentally locks the **Invoice**.
15. As a **Practitioner** clicking **Email Invoice** when the previously exported PDF file has been moved or deleted from disk, I want my mail client to still open normally while receiving a gentle notice that the PDF file was not found at its last exported path, so that I can re-export if needed.

### Annual CSV & One-Page Annual Earnings Summary PDF

16. As a **Practitioner** preparing year-end taxes or a T2125 statement, I want **Export CSV** and **Annual Summary PDF** buttons on the Dashboard header for the selected year, so that I can generate accountant-ready reports in one click.
17. As a **Practitioner** filtering the Dashboard to a single **Agency**, I want **Export CSV** and **Annual Summary PDF** to scope their output to that selected **Agency** (or include all **Agencies** when set to "All Agencies"), so that I can produce either a full-practice or single-agency annual report.
18. As a **Practitioner** generating annual reports, I want `Draft` **Invoices** to be excluded automatically (including only `Sent` and `Paid` **Invoices**), so that unissued work-in-progress drafts never distort my tax figures.
19. As a **Practitioner** exporting a year with zero `Sent` or `Paid` **Invoices** in the current filter, I want a clear non-destructive notification explaining there are no finalized **Invoices** to export for that period, so that I do not end up with a blank file.
20. As a **Practitioner** exporting the annual CSV, I want a standard Save As dialog defaulting to my configured PDF Export Folder (or Downloads) with a descriptive filename (such as `LicenseToBill_Ledger_2026.csv`), so that I can save it directly into my tax folder.
21. As a **Practitioner** opening the exported CSV in Excel or Google Sheets, I want one cleanly escaped row per **Invoice** containing Invoice No., **Agency**, **Billing Period**, Issue Date, Status, Billable Hours, **Gross Billed**, **Net Earnings**, Tax Collected, **Invoice Total**, and Notes—plus a summary total row or clean numeric currency formatting—so that my accountant can filter and sum immediately.
22. As a **Practitioner** who operates HST-exempt (or bills exclusively flat-fee tiers), I want any all-zero or empty optional column (such as Tax Collected when `$0` across the year, or Billable Hours when `0` across the year, or Notes when empty) to be automatically excluded from both the CSV and the Annual Earnings Summary PDF, so that reports contain zero cluttered empty columns.
23. As a **Practitioner** exporting the Annual Earnings Summary PDF, I want a Save As dialog defaulting to my configured PDF Export Folder with a descriptive filename (such as `LicenseToBill_Annual_Summary_2026.pdf`) and a crisp, ink-friendly Formal Stationery white-paper layout that fits cleanly on **one US Letter page**.
24. As a **Practitioner** reviewing the one-page Annual Earnings Summary PDF, I want a header with my **Practitioner** details, the reporting year (and **Agency** scope if filtered), a top KPI summary strip (Invoices Issued, Total Hours if > 0, **Gross Billed**, **Net Earnings**, Tax Collected if > 0, and Collected vs. Pending Sent), a **Breakdown by Agency** table (omitted when filtered to a single **Agency**), and a **Monthly Breakdown** table listing active months plus an Annual Total row, so that my entire year is readable at a glance.
25. As a **Practitioner** after exporting either the CSV or the Annual Earnings Summary PDF, I want a toast confirmation with **Open File** and **Show in Folder** actions, so that I can immediately inspect or share the exported file.

### Estimated Tax / CPP Set-Aside Panel

26. As a **Practitioner** configuring an **Agency** in the Agencies tab, I want an optional **Estimated Tax / CPP Set-Aside (%)** field (blank or `0%` = disabled, accepting values `0`–`100`), so that I can choose a tailored reserve percentage per **Agency**.
27. As a **Practitioner** who leaves the **Tax Set-Aside** blank or `0%` on all **Agencies** in the current Dashboard view, I want the Dashboard **Tax Set-Aside** panel to stay completely hidden, so that the Dashboard remains uncluttered if I do not use this feature.
28. As a **Practitioner** with at least one **Agency** in view configured with a **Tax Set-Aside** rate above `0%`, I want a clean **Estimated Tax / CPP Set-Aside** panel on the Dashboard displaying **Estimated Tax Reserve** vs. **Estimated Take-Home** for both the **Current Month** and the **selected-year YTD**, so that I know exactly how much to transfer to my tax savings account.
29. As a **Practitioner** viewing "All Agencies" on the Dashboard when different **Agencies** have different **Tax Set-Aside** rates (for example, 25% on Agency A, 30% on Agency B, and 0% on Agency C), I want each **Invoice**'s reserve to be calculated using its **Agency**'s configured rate and summed accurately, so that multi-agency totals remain exact.
30. As a **Practitioner** who collects HST/GST for a taxable **Agency**, I want the **Tax Set-Aside** calculation to apply strictly to **Net Earnings** (never to collected sales tax), so that sales tax remittance and personal income tax/CPP reserves are never double-counted.
31. As a **Practitioner** reconciling Dashboard figures, I want `Estimated Tax Reserve + Estimated Take-Home` for both Current Month and YTD to equal the exact **Current Month Net** and **YTD Net Earnings** displayed in the KPI cards above, so that the numbers are immediately trustworthy.
32. As a **Practitioner** adjusting an **Agency**'s **Tax Set-Aside** percentage mid-year when my expected tax bracket changes, I want the Dashboard panel to recalculate live across the year without modifying historical **Invoice** records, so that it serves as a flexible planning estimate.

### Ledger Search, Month Filter & Column Sorting

33. As a **Practitioner** viewing the Invoices ledger, I want a search box that filters **Invoices** live as I type across Invoice Number, **Agency** name, invoice notes, **Rate Tier** names, and **Invoice Line Item** service notes, so that I can locate any historical billing record in seconds.
34. As a **Practitioner**, I want a **Month** dropdown filter alongside the existing **Agency**, **Year**, and **Status** filters in the Invoices ledger (plus a quick **Clear Filters** action when any filter or search is active), so that I can isolate any single **Billing Period** cleanly.
35. As a **Practitioner** reviewing multi-year history in the Invoices ledger, I want clickable column headers for **Invoice No.**, **Agency**, **Billing Period**, **Issue Date**, **Hours**, **Gross**, **Net Earnings**, and **Status** with a clear sort-direction indicator, defaulting to **Billing Period** descending, so that I can sort by largest months, specific agencies, or status.
36. As a **Practitioner** filtering or searching the Invoices ledger, I want the summary strip (`Showing N`, total Hours, total **Net Earnings**) to update live for the matching rows, so that filtered totals are always visible.

### Snapshot Practitioner Details on Locked Invoices

37. As a **Practitioner** editing my profile or electronic signature in Settings, I want existing `Draft` **Invoices** to automatically reflect my updated live **Practitioner** details when previewed or exported, so that I do not have to manually re-save open drafts after fixing a typo or phone number.
38. As a **Practitioner** marking a `Draft` **Invoice** as `Sent` or `Paid`, I want a complete snapshot of my current **Practitioner** details—full name, credentials, **OCSWSSW Number**, address, phone, email, and electronic signature image—to be frozen onto that **Invoice** record, so that future moves, credential additions, or signature updates never alter past locked **Invoices**.
39. As a **Practitioner** re-exporting or previewing a historical `Paid` or `Sent` **Invoice** years later after changing my office address or signature, I want the PDF header, author metadata, and signature stamp to render the exact snapshotted **Practitioner** details from when the **Invoice** was locked, so that my billing archive is truly immutable.
40. As a **Practitioner** explicitly reopening a locked **Invoice** back to `Draft`, I want the editor to display a clear note that re-locking it will capture my current live **Practitioner** profile, so that intentional re-issues behave predictably.
41. As an existing v2.0.0 **Practitioner** upgrading to v2.1.0, I want all existing `Sent` and `Paid` **Invoices** in my local SQLite database to be automatically backfilled once during migration with my current **Practitioner** profile and signature, so that my existing history is immediately protected against future profile edits.
42. As a **Practitioner** exporting or restoring a JSON **Backup Snapshot**, I want **Practitioner** snapshots on locked **Invoices** (along with new **Agency** and Settings fields) to round-trip faithfully, while older v2.0.0/v1.2.0 backups continue to restore cleanly with automatic backfill for any locked **Invoices**.

### Invoice Number Padding, Custom Prefix & Overrides

43. As a **Practitioner** creating new **Invoices**, I want auto-generated invoice numbers to use 3-digit zero-padding (`LTB-2026-12-001`, `LTB-2026-12-002`) matching the format advertised in Settings, so that invoice numbers and exported PDF filenames sort cleanly.
44. As an existing **Practitioner** upgrading with unpadded historical invoice numbers (such as `LTB-2026-12-1`), I want existing invoice numbers to remain completely untouched while subsequent **Invoices** in the same **Billing Period** increment accurately (`LTB-2026-12-002`), so that already-sent invoice references never change.
45. As a **Practitioner**, I want a configurable **Invoice Number Prefix** field in Settings (defaulting to `LTB`, sanitized to clean uppercase filename-safe characters), so that I can personalize my numbering scheme (for example, using my initials).
46. As a **Practitioner** editing a `Draft` **Invoice**, I want an editable **Invoice Number** field in the **Invoice** editor allowing me to override the auto-generated number when needed (for instance, matching an **Agency**'s numbering sequence), while preventing duplicate invoice numbers with a clear error message.
47. As a **Practitioner** viewing a locked (`Sent` or `Paid`) **Invoice**, I want the **Invoice Number** field to be locked read-only alongside the other invoice metadata, so that issued numbers cannot be altered accidentally.

### Clickable Monthly Chart & Metric Toggles

48. As a **Practitioner** looking at the Dashboard monthly chart, I want clicking any month bar to navigate straight to the Invoices ledger pre-filtered to that **Year**, **Month**, and the Dashboard's active **Agency** filter, so that I can inspect the underlying **Invoices** for any month in one click.
49. As a **Practitioner**, I want segmented metric toggle buttons on the monthly chart to switch cleanly between **Net Earnings ($)**, **Billable Hours (hrs)**, and **Effective Hourly Rate ($/hr = Net ÷ Hours)**, so that I can analyze revenue, workload, and hourly yield without leaving the Dashboard.
50. As a **Practitioner** viewing **Net Earnings** or **Billable Hours** on the monthly chart, I want each bar to visually stack **Paid** vs. **Pending (`Sent` + `Draft`)** segments so the full bar height equals the month's total while immediately showing how much has been collected, with the hover readout breaking down Paid, Sent, and Draft individually.
51. As a **Practitioner** viewing **Effective Hourly Rate**, I want each month to compute total monthly **Net Earnings** divided by total monthly **Billable Hours** as a single unstacked bar (displaying blank/`—` if a month has zero hourly units), so that my true average hourly rate is easy to track month over month.
52. As a **Practitioner**, I want a compact **Monthly Target** control directly on the Dashboard chart card allowing me to optionally configure a global **Monthly Net Earnings Target ($)** and/or **Monthly Billable Hours Target (hrs)** persisted in SQLite, displayed as a crisp dashed horizontal reference line (with label) on the matching chart view whenever set above zero.
53. As a **Practitioner** with billing history in the prior year (`selectedYear - 1`), I want subtle **Year-over-Year (YoY)** ghost bars rendered behind/beside each month bar—enabled by default with a one-click **YoY** toggle button, adapting to the active metric, and showing the prior-year comparison in the hover bar—so that I can spot seasonal trends at a glance.
54. As a **Practitioner** with no **Invoices** in the prior year, I want the **YoY** toggle and ghost bars to hide automatically, so that the chart stays clean for first-year users.
55. As a **Practitioner** using any of the three visual themes (**Tuxedo**, **Dossier**, **DB5 Silver Birch**), I want the stacked Paid/Pending bars, YoY ghost bars, dashed target line, chart toggles, PDF preview modal, and Tax Set-Aside panel to maintain crisp contrast and cohesive styling across all themes.

### Release & Distribution

56. As a **Practitioner** on Windows or Chromebook/Linux, I want downloadable v2.1.0 installers (Windows `.exe` setup installer plus Linux `amd64` and `arm64` `.deb` packages), so that I can upgrade smoothly while keeping my existing local database intact.

## Implementation Decisions

### Database Schema, Migrations & Backup Compatibility
- **Practitioner table additions** (applied via idempotent `ALTER TABLE` column-existence checks on database open):
  - `invoice_prefix` (`TEXT NOT NULL DEFAULT 'LTB'`) — sanitized uppercase prefix used when generating new invoice numbers.
  - `monthly_net_target_cents` (`INTEGER`, nullable) — optional global monthly **Net Earnings** goal for the Dashboard chart target line.
  - `monthly_hours_target` (`REAL`, nullable) — optional global monthly billable hours goal for the Dashboard chart target line.
- **Agency table addition** (additive `ALTER TABLE` migration):
  - `tax_set_aside_percent` (`REAL`, nullable, range `0`–`100`; `null` or `0` disables set-aside for that **Agency**).
- **Invoice table additions for immutable Practitioner snapshots** (additive `ALTER TABLE` migration, documented in ADR 0005):
  - `practitioner_name_snapshot` (`TEXT`, nullable)
  - `practitioner_credentials_snapshot` (`TEXT`, nullable)
  - `practitioner_ocswssw_snapshot` (`TEXT`, nullable)
  - `practitioner_address_snapshot` (`TEXT`, nullable)
  - `practitioner_phone_snapshot` (`TEXT`, nullable)
  - `practitioner_email_snapshot` (`TEXT`, nullable)
  - `practitioner_signature_snapshot` (`TEXT`, nullable — base64 PNG/JPEG data URL)
  - `practitioner_snapshot_locked` (`INTEGER NOT NULL DEFAULT 0`) — explicit flag distinguishing locked snapshots from `Draft` **Invoices** so even a blank **Practitioner** name at lock time is faithfully preserved rather than misread as "no snapshot".
- **One-time migration backfill**: Immediately after adding the `practitioner_snapshot_locked` column during migration, backfill all existing rows where `status IN ('Sent', 'Paid') AND practitioner_snapshot_locked = 0` using the current `practitioner` row so every pre-existing locked **Invoice** becomes immutable upon upgrading to v2.1.0.
- **Lifecycle semantics for Practitioner snapshots**:
  - While an **Invoice** is `Draft`, `practitioner_snapshot_locked` stays `0` (null snapshot columns); PDF preview, PDF export, and email generation read the live **Practitioner** profile.
  - On status transition `Draft` → `Sent` or `Draft` → `Paid` (or `Sent` → `Paid` if somehow unlocked), freeze the current live **Practitioner** profile and signature into the snapshot columns and set `practitioner_snapshot_locked = 1`.
  - When a locked **Invoice** is explicitly reopened back to `Draft`, clear `practitioner_snapshot_locked = 0` and clear the snapshot columns so live **Practitioner** updates apply while in `Draft` and are captured fresh upon re-locking.
- **Backup Snapshot compatibility**: Maintain full backward compatibility with `schemaVersion: 1` backups (accepting `schemaVersion` `1` or `2` on restore, exporting `schemaVersion: 2`). When restoring a legacy v1 backup that lacks the new fields, default `invoicePrefix` to `'LTB'`, targets and `taxSetAsidePercent` to `null`, and automatically backfill locked (`Sent`/`Paid`) **Invoices** with the restored **Practitioner** profile so restored archives are immediately protected.

### Invoice Numbering, Custom Prefix & Manual Overrides
- **Formatting & sanitization**: Update the shared invoice number formatter to accept an optional prefix (default `'LTB'`) and zero-pad the sequence to 3 digits (`PREFIX-YYYY-MM-NNN`, e.g., `LTB-2026-12-001`; sequences ≥ 1000 expand naturally without truncation). Sanitize prefixes by uppercasing and stripping characters outside `A-Z`, `0-9`, and `-` (falling back to `'LTB'` if empty, capped at 12 characters).
- **Sequence lookup**: When generating the next number for `(prefix, year, month)`, scan existing invoice numbers starting with `${prefix}-${year}-${mm}-`, parse the numeric tail (handling both legacy unpadded `1` and padded `001` seamlessly), and increment `maxSeq + 1`.
- **Manual override on Drafts**: Extend invoice save inputs with an optional `invoiceNumber` string. On `Draft` creation or update: if a non-empty manual number is provided, trim and validate uniqueness against other **Invoices** (returning a clear user-facing error on collision rather than a raw SQLite constraint error). If left blank on a new **Invoice**, auto-generate using the configured prefix. If the **Billing Period** changes on an existing `Draft`, only auto-regenerate when the user has not explicitly supplied a custom number. Expose a helper/IPC preview of the next auto-generated invoice number so the editor and live PDF preview can display it accurately.

### Live In-App PDF Preview & Content Security Policy
- **CSP update**: Extend the renderer Content Security Policy to allow `blob:` in `frame-src` and `object-src` (keeping strict offline `'self'` rules for scripts and network).
- **Preview IPC endpoints**:
  - Add a main-process IPC handler to render PDF bytes (`Uint8Array`) for an existing saved **Invoice** by ID without writing to disk or updating `lastExportedPath` (respecting the **Practitioner** snapshot when locked, live profile when `Draft`).
  - Add a main-process IPC handler to render PDF bytes from an **unsaved Draft preview payload** (live form agency, billing period, issue date, payment terms, notes, signature toggle, optional manual/preview invoice number, and active line items) merged with the live **Practitioner** profile and selected **Agency** snapshot/tax/signatories—without writing to SQLite or disk.
- **Reusable Preview Modal component**: Create a modal overlay component that converts returned `Uint8Array` bytes into a `Blob` (`application/pdf`), creates an Object URL for an embedded `<iframe>`, revokes the Object URL on unmount/close, supports `Escape`/backdrop close, and exposes an **Export PDF** button (which saves first if previewing an unsaved `Draft` from the editor, then triggers the standard export flow).

### One-Click "Email Invoice" (`mailto:`) Workflow
- **Pure `mailto:` builder**: Add a shared pure helper that builds the `mailto:` URI from the **Invoice** (using snapshotted **Practitioner** name when locked, live **Practitioner** name when `Draft`, falling back to `'Practitioner'` if blank), recipient (`agencyEmailSnapshot`), subject (`Invoice ${invoiceNumber} - ${practitionerName} - ${billingPeriod}`), and polite multi-line body (greeting, invoice number, **Billing Period**, **Invoice Total** in CAD, note that the PDF is attached, and sign-off). Properly URL-encode query parameters (`encodeURIComponent`, avoiding `+` spaces that break some desktop mail clients).
- **Main-process shell launch**: Expose an IPC method that opens the `mailto:` URI via Electron's `shell.openExternal` (strictly validating the `mailto:` protocol before invoking the OS shell) and reveals `lastExportedPath` via `shell.showItemInFolder` when the file exists on disk (returning a structured result indicating whether the exported file was found so the UI can show a gentle reminder if the file was moved/deleted).
- **UI integration**: Add the **Email Invoice** action to both the post-export toast (carrying the exported invoice context alongside `Open PDF` and `Show in Folder`) and the **Invoice** editor's Last Exported PDF panel. Keep invoice status transitions completely manual.

### Annual CSV & One-Page Annual Earnings Summary PDF
- **Shared Annual Report data builder**: Create a shared reporting module that filters **Invoices** to a selected year, optional `agencyId`, and finalized statuses (`status !== 'Draft'`, i.e., `Sent` and `Paid`), computes KPI totals (invoice count, paid vs. sent net, total hours, **Gross Billed**, **Net Earnings**, tax collected, **Invoice Total**), aggregates **Breakdown by Agency** rows (sorted by **Net Earnings** descending) and **Active Monthly Breakdown** rows (Jan–Dec months with ≥ 1 invoice), and computes column-visibility flags (`hasHours`, `hasTax`, `hasNotes`) so any column whose values are all zero/empty across the dataset is cleanly omitted.
- **CSV exporter**: Generate RFC-4180 compliant CSV (UTF-8 with Excel-friendly BOM optional or clean UTF-8, proper quote escaping for commas/quotes/newlines) with one row per **Invoice** sorted chronologically, dynamically omitting empty optional columns (Hours if all 0, Tax Collected if all 0, Notes if all blank) and appending an Annual Totals summary row.
- **One-Page Annual Earnings Summary PDF (`pdf-lib`)**: Following ADR 0002, generate the one-page US Letter Formal Stationery white-paper PDF programmatically with `pdf-lib` using the same brushed-gold/charcoal typography and visual grammar as individual **Invoice** PDFs:
  - Header with **Practitioner** identity, `"ANNUAL EARNINGS SUMMARY"`, reporting year, optional **Agency** filter label, and generation date (`"Excludes Draft invoices"` note).
  - Compact 4-card KPI strip (adapting to omit Hours or Tax when zero).
  - **Table 1 — Breakdown by Agency** (omitted when filtered to a single **Agency**), dynamically sizing column widths to fill the content area cleanly as optional columns are included or excluded.
  - **Table 2 — Monthly Breakdown** (active months + Annual Total row), similarly adapting column widths dynamically and scaling row height slightly if there are many agencies so the entire report is guaranteed to fit cleanly on **one single US Letter page**.
- **IPC & Save As flow**: Add IPC handlers for Annual CSV Export and Annual Summary PDF Export that open Electron's Save As dialog defaulting to the configured PDF Export Folder (or OS Downloads) with `LicenseToBill_Ledger_${year}.csv` and `LicenseToBill_Annual_Summary_${year}.pdf` (appending the agency slug when filtered to a single **Agency**), write the file, and return `{ filePath, fileName }` for toast confirmation with **Open** and **Show in Folder**.

### Estimated Tax / CPP Set-Aside Panel
- **Agency editor integration**: Add an optional **Estimated Tax / CPP Set-Aside (%)** numeric input on each **Agency** card/form in the Agencies view (placeholder `"Optional, e.g. 25–30"`), persisted on the `agencies` table and visible as a subtle metadata badge on the Agency list card when configured.
- **Dashboard calculation**: Extend `DashboardSummary` to compute and return a `taxSetAside` summary object containing `hasConfiguredRate`, `currentMonthReserveCents`, `currentMonthTakeHomeCents`, `ytdReserveCents`, `ytdTakeHomeCents`, and `effectiveRatePercent` (weighted effective rate across the filtered YTD **Net Earnings**, or the selected **Agency**'s rate when filtered). Compute per-**Invoice** as `Math.round((invoice.netEarningsCents * agencyRate) / 100)` across the exact same **Invoice** set used for `currentMonthNetCents` and `ytdNetCents` (strictly on **Net Earnings**, never on `taxCents`), with `takeHomeCents = netCents - reserveCents` so `Reserve + Take-Home === Net Earnings` to the exact cent.
- **Dashboard panel UI**: Render a clean, theme-aware **Estimated Tax / CPP Set-Aside** panel directly beneath the KPI strip whenever `hasConfiguredRate` is `true`, showing Current Month and YTD side-by-side (**Estimated Tax Reserve** vs. **Estimated Take-Home**, plus a subtle visual split bar and effective rate badge), and automatically hide the panel when no **Agency** in view has a rate > 0%.

### Ledger Search, Month Filter & Column Sorting
- **Pure ledger query module**: Add a shared pure helper encapsulating multi-field case-insensitive search (matching `invoiceNumber`, `agencyNameSnapshot`, `notes`, and every line item's `rateTierName` and `serviceNote`), filtering (`agencyId`, `year`, `month`, `status`), and typed column sorting (`invoiceNumber`, `agency`, `billingPeriod`, `issueDate`, `hours`, `gross`, `net`, `status`, ascending/descending, defaulting to `billingPeriod` descending with tie-break by `id` descending).
- **Invoices view & cross-tab navigation**: Accept an optional initial/incoming filter handoff from the parent App state (so clicking a month bar on the Dashboard switches to the Invoices tab and sets `year`, `month`, and `agency` filters immediately). Add the search input, **Month** selector, **Clear Filters** button, clickable sortable column headers with arrow icons, and a quick **Preview** action button per row.

### Clickable Monthly Chart, Metric Toggles, Stacked Segments, Target Line & YoY Ghost Bars
- **Dashboard summary payload expansion**:
  - Extend each `MonthlyEarningsPoint` with status-split totals: `paidNetCents`, `sentNetCents`, `draftNetCents`, `paidHours`, `sentHours`, `draftHours` (where `pendingNetCents = sentNetCents + draftNetCents` and `pendingHours = sentHours + draftHours`).
  - Include `priorYearSeries: MonthlyEarningsPoint[]` (12 months for `year - 1` under the same `agencyId` filter) and `hasPriorYearData: boolean`.
  - Include the persisted global monthly targets (`monthlyNetTargetCents`, `monthlyHoursTarget`) or read them from the **Practitioner** record.
- **Chart UI upgrades**:
  - **Metric toggle pill group**: `Net Earnings` | `Billable Hours` | `Effective Rate` (`Net ÷ Hours`; displays empty bar/`—` when hours = 0).
  - **Stacked Paid vs. Pending bars**: In `Net Earnings` and `Billable Hours` modes, render the `Paid` portion in the bottom solid gold/accent gradient and the `Pending` (`Sent` + `Draft`) portion stacked seamlessly on top in a distinct translucent/muted-striped accent fill, with a clean legend and a rich hover readout breaking out Paid, Sent, and Draft individually. In `Effective Rate` mode, render a single unstacked bar.
  - **YoY ghost bars**: When `hasPriorYearData` is `true`, render a **YoY** toggle button (on by default) and draw subtle muted ghost bars behind/offset beside each current-year bar matching the active metric, scaling the Y-axis ceiling cleanly to accommodate current bars, ghost bars, and the active target line. Include prior-year value and % delta in the hover readout.
  - **Inline Monthly Target Line**: Add a compact **Targets** button/popover on the chart card header to edit and save global Monthly Net Earnings Target (`$`) and Monthly Billable Hours Target (`hrs`) via a dedicated IPC call (or Practitioner update). Draw a crisp dashed horizontal line across the plot area with an aligned pill label on the right when a target is set for the active metric (`Net Earnings` or `Billable Hours`).
  - **Click-to-filter**: Clicking any month column invokes an `onSelectMonth(year, month)` callback that switches to the Invoices tab pre-filtered to that year, month, and active Dashboard **Agency**.
  - **Theme tokens**: Add semantic CSS theme variables across **Tuxedo**, **Dossier**, and **DB5 Silver Birch** for the Pending stacked segment, YoY ghost bar, and Target reference line so all three themes stay sharp and readable.

### Documentation & Release Packaging
- **Domain documentation**: Keep `GLOSSARY.md` updated with **Tax Set-Aside**, **Estimated Take-Home**, and sharpened **Agency**, **Net Earnings**, and **Invoice** definitions; record ADR 0005 for inline **Practitioner** snapshots frozen on **Invoice** lock.
- **Versioning & installers**: Bump version to `2.1.0` and package all supported targets (`package:all`: Windows NSIS `.exe` + Linux `amd64` and `arm64` `.deb` installers) while preserving zero native addons and Windows `.exe` icon embedding (ADRs 0003 and 0004).

## Testing Decisions

A good test in this repository verifies **external, observable behavior at high-level module boundaries** (persisted SQLite state, returned summary aggregations, parsed PDF structure/text/page count, serialized CSV rows, and pure domain outputs) rather than private helper internals, raw SQL strings, or DOM implementation details.

### Modules & Seams to Test
1. **Database & Dashboard Aggregation Seam (`LicenseToBillDatabase`)**
   - *Prior art*: Existing database lifecycle, migration, dashboard summary, and cross-OS backup Vitest suites.
   - *Behavior verified*:
     - Additive migration of a pre-v2.1.0 SQLite database preserves all data, adds the new columns with safe defaults (`'LTB'` prefix, null targets, null `taxSetAsidePercent`), and backfills existing `Sent`/`Paid` **Invoices** with the current **Practitioner** snapshot while leaving `Draft` **Invoices** live.
     - Locking a `Draft` (`Draft` → `Sent` or `Paid`) freezes the **Practitioner** snapshot; subsequent profile/signature edits leave locked **Invoices** untouched while updating `Draft` **Invoices**; reopening a locked **Invoice** to `Draft` and re-locking refreshes the snapshot.
     - New invoice numbers zero-pad to 3 digits using the configured prefix; legacy unpadded numbers remain untouched and increment cleanly (`LTB-2026-12-1` → `LTB-2026-12-002`); manual Draft invoice number overrides persist and reject duplicates cleanly.
     - `taxSetAsidePercent` persists per **Agency**; `getDashboardSummary` accurately computes Paid/Sent/Draft monthly splits, prior-year YoY series (`hasPriorYearData`), and per-**Agency** Tax Set-Aside Reserve & Estimated Take-Home strictly on **Net Earnings** (excluding HST/GST) with exact reconciliation (`Reserve + Take-Home === Net Earnings`).
     - Global monthly targets persist and round-trip; Backup Snapshots export v2 cleanly and restore both legacy v1 and v2 backups accurately (including cross-OS path safety and locked-invoice backfill on v1 restore).
2. **PDF Generation Seam (`generateInvoicePdfBytes` & Annual Earnings Summary PDF generator)**
   - *Prior art*: Existing `pdf-lib` byte-parsing, page-count, metadata, and content-stream inspection Vitest suite.
   - *Behavior verified*:
     - Locked **Invoices** render their frozen **Practitioner** snapshot (name, credentials, **OCSWSSW Number**, address, signature) even when a different live **Practitioner** profile is passed, whereas `Draft` **Invoices** and live unsaved preview inputs render live **Practitioner** details.
     - Annual Earnings Summary PDF always renders cleanly onto **1 single US Letter page**, excludes `Draft` **Invoices**, omits the Tax Collected column when `$0` across the year, omits the Hours column when all flat-fee, includes Tax/Hours columns when non-zero, and omits the Breakdown by Agency table when filtered to a single **Agency**.
3. **Shared Pure Domain Logic Seam (billing, ledger query, `mailto:`, and CSV export)**
   - *Prior art*: Existing pure billing calculation and formatting Vitest suite.
   - *Behavior verified*:
     - 3-digit padded invoice number formatting and custom prefix sanitization.
     - `mailto:` URI builder produces properly URL-encoded recipient (or blank `To:`), standardized subject (`Invoice <No.> - <Practitioner Name> - <Billing Period>`), and polite body using snapshotted **Practitioner** name when locked.
     - Ledger search matches Invoice No., **Agency**, notes, **Rate Tier** names, and service notes case-insensitively; month filter and all sortable columns sort deterministically.
     - Annual CSV serializer excludes `Draft` **Invoices**, outputs one row per **Invoice** with proper RFC-4180 escaping, dynamically excludes all-zero/empty columns (Tax Collected, Hours, Notes), and calculates accurate totals.
4. **Build, Typecheck & Packaging Verification**
   - Run full TypeScript typechecks (`npm run typecheck`), full Vitest suite (`npm test`), and build + verify all v2.1.0 installers (`package:all`: Windows `.exe` + Linux `amd64`/`arm64` `.deb` packages).

## Out of Scope

- Direct SMTP / OAuth email sending from inside the app or automatic programmatic file attachment via OS mail APIs (`mailto:` plus OS folder reveal preserves local-first privacy and zero-credential simplicity per ADR 0001).
- Per-**Agency** monthly target lines (Monthly Target Lines are global income and hours goals across the Dashboard chart).
- Custom editable email body templates in Settings (a clean fixed polite template is used).
- Tax-bracket / CPP marginal rate calculators or automated CRA T2125 form filing (the **Tax Set-Aside** panel is strictly a user-configured percentage planning estimate).
- Automated Playwright/Spectron E2E or jsdom React component test harnesses.
- Changing currency (CAD), hybrid AcroForm signature mechanics, or adding new visual themes beyond **Tuxedo**, **Dossier**, and **DB5 Silver Birch**.

## Further Notes

- **Zero native addons**: All v2.1.0 features—including Blob-URL PDF preview, `mailto:` shell integration, RFC-4180 CSV export, and one-page `pdf-lib` Annual Earnings Summary PDF generation—introduce zero native dependencies, preserving cross-platform `package:all` builds directly from Windows (ADRs 0003 and 0004).
- **Backward-compatible upgrade from v2.0.0**: Existing v2.0.0 SQLite databases and v1 JSON **Backup Snapshots** upgrade seamlessly on launch or restore, preserving all historical invoice numbers while immediately locking historical `Sent`/`Paid` **Invoices** with a one-time **Practitioner** snapshot backfill.
