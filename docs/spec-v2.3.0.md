# License to Bill v2.3.0 — Agency Lifecycle Controls, Live Draft Sync, Preset Rate Tier Selection, Darker Light/Mid-Tone Themes, Streamlined Numeric Steppers & Monthly Summary PDF

## Problem Statement

As **License to Bill** is used regularly across multiple **Agencies** and **Billing Periods**, several friction points slow down day-to-day billing and reporting:

- **Accidental or unused Agencies cannot be permanently removed, and archived Agencies clutter the main list**: Today, the **Agencies** screen only offers **Archive Agency**, leaving mistyped or test **Agencies** stuck in the list forever alongside active contracts. Even intentionally archived **Agencies** stay mixed into the main **Agencies** list and appear in the **New Invoice** picker, adding visual clutter.
- **Text contrast in Dossier and DB5 Silver Birch feels too washed out**: On the warm parchment surfaces of **Dossier** and the metallic mid-tone surfaces of **DB5 Silver Birch**, secondary labels, muted captions, table headers, placeholders, and gold accents lack enough visual weight, making text harder to scan comfortably compared to **Tuxedo**.
- **The “Email Invoice” button adds unnecessary clutter for now**: While keeping an **Agency**’s **Billing Email** on file remains useful for reference and invoice records, the **Email Invoice** action in the **Invoice** editor and export toast is not needed right now and clutters post-export workflows.
- **Inconsistent numeric spinners in Agency settings**: While the **Invoice** editor’s *Monthly Hours & Services by Rate Tier* table places clean, theme-styled external up/down stepper buttons outside numeric inputs, **Agency** settings (**Default Payout Split (%)**, **Estimated Tax / CPP Set-Aside (%)**, **Tax Rate (%)**, and **Rate Tier** **Client Rate ($)** and **Split Override %**) still rely on cramped native browser spinners inside the text boxes.
- **Adding a row in Monthly Hours & Services requires retyping preset Rate Tiers**: Clicking **+ Add Row** on a `Draft` **Invoice** inserts a blank free-text row, forcing the **Practitioner** to manually retype a preset **Rate Tier**’s name, billing type, **Client Rate**, and **Payout Split** instead of picking directly from the **Agency**’s configured **Rate Tiers**.
- **Agency setting changes do not propagate to existing Draft Invoices**: Fixing an **Agency**’s name, address, **Signatories**, tax rules, **Default Payout Split**, or **Rate Tier** rates/overrides leaves previously saved `Draft` **Invoices** displaying and exporting stale values.
- **No downloadable Monthly Summary PDF**: While the app exports individual **Invoice** PDFs and an **Annual Earnings Summary** PDF, there is no single downloadable **Monthly Summary** PDF that compiles all finalized **Invoices** for a **Billing Period** alongside an aggregated breakdown of earnings per **Rate Tier**.

## Solution

Deliver **License to Bill v2.3.0**—a backwards-compatible upgrade preserving the local-first SQLite database, immutable `Sent`/`Paid` **Invoice** snapshots, and zero-native-addon cross-platform build—introducing seven coordinated improvements:

1. **Delete Agency & Collapsible Archived Agencies**: Add a **Delete Agency** button beside **Archive Agency** / **Restore Agency** that requires confirmation and permanently deletes an **Agency** (along with its **Rate Tiers** and **Signatories**) only when it has zero **Invoices**—blocking deletion with clear guidance to use **Archive Agency** (or remove Drafts first) when any **Invoices** exist. Keep the main **Agencies** list focused on active **Agencies** by placing archived **Agencies** inside a collapsed **“Archived Agencies (N)”** toggle at the bottom of the list, and exclude archived **Agencies** from the **New Invoice** picker while preserving them in historical Dashboard/Invoices filters and existing **Invoices**.
2. **Darker, Higher-Definition Text for Dossier & DB5 Silver Birch**: Deepen all light-surface text tokens app-wide for both **Dossier** and **DB5 Silver Birch**—primary ink, secondary labels, muted descriptions, placeholders, table headers, status badges, and gold text accents—while preserving **DB5 Silver Birch**’s crisp light-on-dark gunmetal sidebar, and update Settings theme preview swatches to reflect the sharper contrast.
3. **Remove “Email Invoice” UI (Retain Billing Email)**: Keep **Billing Email** on **Agency** records and **Invoice** snapshots, while eliminating the **Email Invoice** button from the **Invoice** editor and the post-export toast notification.
4. **Consistent External Up/Down Steppers in Agency Settings**: Replace native inside-box numeric spinners across **Agency** settings—**Default Payout Split (%)**, **Estimated Tax / CPP Set-Aside (%)**, **Tax Rate (%)** (when enabled), and per-tier **Client Rate ($)** and **Split Override %**—with the same stacked external chevron stepper control used in *Monthly Hours & Services*, stepping by **1%** (0–100) for percentages and **$5.00** (≥ $0) for **Client Rate** while preserving full decimal keyboard entry.
5. **Preset Rate Tier Dropdown in Monthly Hours & Services**: Provide a preset **Rate Tier** dropdown (listing the selected **Agency**’s active **Rate Tiers** plus a **“Custom / One-off…”** option that reveals a free-text input) on editable `Draft` rows under *Rate Tier & Service Note*. Choosing a preset automatically fills the **Rate Tier** name, **Hourly/Flat** billing type, **Client Rate**, and effective **Payout Split**, and links the **Invoice Line Item** to that **Rate Tier**.
6. **Live Agency Synchronization for Draft Invoices**: Automatically propagate saved **Agency** setting changes—name, address, **Billing Email**, **Signatories**, tax configuration, **Default Payout Split**, and linked **Rate Tier** updates—into all existing `Draft` **Invoices** for that **Agency** and recalculate their totals, while leaving custom/unlinked rows, archived **Rate Tier** rows on existing Drafts, newly reopened Drafts (until edited or **Agency** settings are re-saved), and all locked (`Sent`/`Paid`) **Invoices** untouched (recorded in ADR 0006).
7. **Downloadable Monthly Summary PDF**: Add a Formal Stationery **Monthly Summary** PDF export for any **Billing Period** (scoped to `All Agencies` or a single **Agency**, including finalized `Sent` and `Paid` **Invoices** only and excluding `Draft`s) containing a pure-invoicing KPI strip, an **Invoices Included** table, and a **Breakdown by Rate Tier** table that aggregates matching rates/splits while keeping differing rates/splits distinct so every row reconciles cleanly, flowing across multiple pages if needed. Expose this export from both the **Dashboard** header (via a compact Month picker popover) and the **Invoices** ledger toolbar.

## User Stories

### Delete Agency & Hide Archived Agencies

1. As a **Practitioner**, I want a **Delete Agency** button beside **Archive Agency** (and **Restore Agency**) in the **Agencies** editor, so that I can permanently remove an **Agency** I created by mistake or never billed.
2. As a **Practitioner** clicking **Delete Agency** on an **Agency** with zero **Invoices**, I want a confirmation prompt before deletion, so that I cannot erase a configured **Agency** and its **Rate Tiers** by accident.
3. As a **Practitioner** confirming deletion of an unused **Agency**, I want the **Agency**, its **Rate Tiers**, and its **Signatories** removed permanently from SQLite and the UI to select the next available active **Agency** (or an empty new-agency state if none remain), so that my workspace stays clean immediately.
4. As a **Practitioner** attempting to delete an **Agency** that has one or more existing **Invoices** (`Draft`, `Sent`, or `Paid`), I want deletion blocked with a clear, plain-language explanation advising me to use **Archive Agency** instead (or delete its `Draft` **Invoices** first if it only has drafts), so that historical billing records are never corrupted or orphaned.
5. As a **Practitioner** browsing the **Agencies** view, I want the main **Agency** list to display only **active Agencies**, so that archived contracts do not clutter my active roster.
6. As a **Practitioner** who has one or more archived **Agencies**, I want a collapsed **“Archived Agencies (N)”** toggle at the bottom of the **Agency** list that expands on click, so that I can inspect archived **Agencies**, restore one back to active status, or permanently delete an unused archived **Agency**.
7. As a **Practitioner** archiving the currently selected **Agency**, I want it to move out of the active list into the archived section cleanly and shift focus gracefully without leaving a broken selection, so that archiving feels predictable.
8. As a **Practitioner** starting a **New Invoice**, I want archived **Agencies** omitted from the **Agency** dropdown, so that I cannot accidentally bill a retired contract.
9. As a **Practitioner** opening an existing historical **Invoice** belonging to an archived **Agency**—or filtering the Dashboard, Monthly Chart, or **Invoices** ledger for historical reporting—I want archived **Agencies** to remain selectable in those historical filters and displayed accurately on existing **Invoices**, so that past records remain fully accessible.

### Darker Text for Dossier & DB5 Silver Birch

10. As a **Practitioner** using the **Dossier** (Light Mode) theme, I want headings, body copy, form labels, secondary descriptions, table headers, placeholders, status badges, and gold accent text rendered noticeably darker across the entire app, so that every word is crisp and effortless to read on warm parchment surfaces.
11. As a **Practitioner** using the **DB5 Silver Birch** (Mid-Tone) theme, I want headings, body copy, form labels, secondary captions, table headers, placeholders, status badges, and gold accent text rendered significantly darker on its metallic silver and pewter cards, so that text stands out with clear definition against the mid-tone background.
12. As a **Practitioner** using **DB5 Silver Birch**, I want the dark gunmetal sidebar to keep its crisp light-on-dark typography unchanged, so that sidebar readability remains strong while main-canvas text becomes sharper.
13. As a **Practitioner** switching themes under **Appearance & Visual Theme** in Settings, I want the **Dossier** and **DB5 Silver Birch** preview cards and color swatches to reflect the darkened text tokens, so that the previews accurately represent the live workspace.
14. As a **Practitioner** using the **Tuxedo** (Dark Mode) theme, I want **Tuxedo**’s existing styling to remain unchanged, so that dark-mode contrast and aesthetics are unaffected.

### Keep Billing Email, Remove “Email Invoice” Option

15. As a **Practitioner** managing an **Agency**, I want the **Billing Email (Optional)** input to remain available in **Agency** settings and continue saving to the **Agency** and snapshotting onto **Invoices**, so that I never lose my agency billing contact records.
16. As a **Practitioner** viewing the **Invoice** editor after exporting a PDF, I want the **Email Invoice** button removed from the *Last Exported PDF* section (keeping **Open PDF** and **Show in Folder**), so that the panel stays clean and focused on actions I use.
17. As a **Practitioner** seeing the post-export toast notification after exporting an **Invoice** PDF, I want the **Email Invoice** link removed from the toast (keeping **Open PDF** and **Show in Folder**), so that the notification is uncluttered.

### External Up/Down Steppers in Agency Settings

18. As a **Practitioner** editing **Default Payout Split (%)** in **Agency** settings, I want stacked external up/down chevron buttons placed outside the input box (matching the *Monthly Hours & Services* table style, with native inside-box spinners hidden) that step by **1%** within `0–100`, while still letting me type any decimal value such as `52.5`.
19. As a **Practitioner** editing **Estimated Tax / CPP Set-Aside (%)** in **Agency** settings, I want the same external up/down chevron buttons stepping by **1%** within `0–100` (with empty/blank starting cleanly from `0` when stepped up and full decimal typing supported), so that percentage adjustments feel consistent across the entire app.
20. As a **Practitioner** who enables HST/GST tax on an **Agency**, I want **Tax Rate (%)** to use the same external up/down chevron buttons stepping by **1%** within `0–100` (while supporting decimals like `13` or `14.975`), so that every percentage input in **Agency** settings shares one cohesive interaction pattern.
21. As a **Practitioner** editing a **Rate Tier**’s **Client Rate ($)** in **Agency** settings, I want the same external up/down chevron buttons stepping by **$5.00** (clamped at `$0.00` minimum, formatted cleanly to two decimals on step, with arbitrary decimal typing preserved), matching the **Client Rate** stepper in the **Invoice** editor.
22. As a **Practitioner** editing a **Rate Tier**’s **Split Override %** in **Agency** settings, I want the same external up/down chevron buttons stepping by **1%** within `0–100` (inheriting the **Agency**’s **Default Payout Split** as the starting point when blank, and allowing the user to clear the field to revert to inheritance), so that per-tier split adjustments are quick and consistent.
23. As a **Practitioner** using the keyboard in any of those five **Agency** numeric fields, I want `ArrowUp` and `ArrowDown` to apply the exact same step increments and clamping as clicking the external chevron buttons, so that keyboard and mouse interactions match.

### Preset Rate Tier Dropdown When Adding/Editing Invoice Rows

24. As a **Practitioner** clicking **+ Add Row** under *Monthly Hours & Services by Rate Tier* on a `Draft` **Invoice**, I want a dropdown inside the *Rate Tier & Service Note* cell listing all active **Rate Tiers** configured for the selected **Agency**, plus a **“Custom / One-off…”** option, so that I can quickly select a preset rate without retyping it.
25. As a **Practitioner** choosing a preset **Rate Tier** from that dropdown, I want the row to automatically populate its **Rate Tier** name, **Hourly/Flat** billing type, **Client Rate**, and effective **Payout Split** (tier override or **Agency** default), and link the row to that **Rate Tier**, so that my rate and split calculations are immediately accurate.
26. As a **Practitioner** selecting **“Custom / One-off…”** in that dropdown, I want a free-text **Rate Tier** name input to appear right beneath/inside the cell with the row unlinked (`rateTierId = null`), so that I can still bill one-off ad-hoc services not in my preset list.
27. As a **Practitioner** editing any existing row on a `Draft` **Invoice**, I want that same preset **Rate Tier** dropdown available on every editable row (pre-selected to the row’s linked **Rate Tier**, or **“Custom / One-off…”** for unlinked rows), so that I can switch any row to a different preset **Rate Tier** or to custom without deleting and recreating the row.
28. As a **Practitioner** viewing a `Draft` **Invoice** that contains a row linked to a **Rate Tier** that was later archived, I want that row’s dropdown to still display the archived tier gracefully as the current selection (labeled as archived) without resetting or losing the row, so that existing Draft data stays intact.
29. As a **Practitioner** viewing a locked (`Sent` or `Paid`) **Invoice**, I want the **Rate Tier** name displayed read-only without interactive dropdown editing, preserving the locked snapshot.

### Live Agency Updates Reflected in Draft Invoices

30. As a **Practitioner** who updates an **Agency**’s name, address, or **Billing Email** in **Agency** settings, I want all existing `Draft` **Invoices** for that **Agency** to immediately reflect the updated **Agency** details (in the ledger, **Invoice** editor, PDF preview, and exported PDF), so that I never send a draft with outdated contact info.
31. As a **Practitioner** who adds, edits, reorders, or removes **Signatories** in **Agency** settings, I want all existing `Draft` **Invoices** for that **Agency** to reflect the updated **Signatories** immediately, so that draft PDFs always show the right signature blocks.
32. As a **Practitioner** who enables, disables, or edits HST/GST tax settings (`taxEnabled`, `taxLabel`, `taxRatePercent`, `taxNumber`) on an **Agency**, I want all existing `Draft` **Invoices** for that **Agency** to adopt the updated tax configuration and immediately recalculate their `taxCents` and **Invoice Total**, so that draft totals are never stale.
33. As a **Practitioner** who updates an **Agency**’s **Default Payout Split** or edits a **Rate Tier**’s name, billing type (`hourly`/`flat`), **Client Rate**, or **Payout Split** override, I want all **Invoice Line Items** on existing `Draft` **Invoices** linked to affected **Rate Tiers** to update automatically and recalculate line-item **Your Rate**, **Net Earnings**, total hours, tax, and **Invoice Total**, so that draft invoices always match my current contract settings.
34. As a **Practitioner** who has a custom/unlinked **Invoice Line Item** (`rateTierId = null`) on a `Draft` **Invoice**, I want saving **Agency** settings to leave that custom row’s name, billing type, **Client Rate**, and **Payout Split** untouched (while still recalculating invoice-level tax/totals if **Agency** tax changed), so that one-off adjustments are never clobbered.
35. As a **Practitioner** who archives a **Rate Tier** in **Agency** settings while a `Draft` **Invoice** already has hours logged on that tier, I want that Draft row and its entered hours preserved intact rather than deleted, so that work-in-progress hours are never lost silently.
36. As a **Practitioner** who has locked `Sent` or `Paid` **Invoices** for an **Agency**, I want saving **Agency** settings to leave every `Sent` and `Paid` **Invoice** 100% untouched, preserving immutable historical records.
37. As a **Practitioner** who clicks **Reopen as Draft** on a previously `Sent` or `Paid` **Invoice** (for example, to fix a minor hours typo or note), I want its existing **Agency** details and line-item rates preserved on reopen—syncing only if I subsequently save **Agency** settings or edit the Draft—so that reopening an old **Invoice** never silently overwrites historical rates.
38. As a **Practitioner** saving **Agency** settings when one or more `Draft` **Invoices** were updated, I want the confirmation toast to clearly note that existing `Draft` **Invoices** were updated while `Sent`/`Paid` **Invoices** remain untouched, so that the behavior is completely transparent.

### Downloadable Monthly Summary PDF

39. As a **Practitioner** on the **Dashboard**, I want a **Monthly Summary PDF** button alongside **Annual Summary PDF** that opens a compact **Month picker popover** (defaulting to the current month within the selected Year and respecting the active top-level **Agency** filter), so that I can download a **Monthly Summary** for any month without crowding the Dashboard header or implying that the KPI strip changes by month.
40. As a **Practitioner** on the **Invoices** ledger, I want a **Monthly Summary PDF** button in the ledger toolbar that exports the currently filtered Year, Month, and **Agency** scope (defaulting to the current calendar month and year if no Month/Year filter is active), so that I can export a summary right from the filtered monthly list.
41. As a **Practitioner** exporting a **Monthly Summary** PDF for a **Billing Period** that has no finalized (`Sent` or `Paid`) **Invoices** in the selected scope, I want a clear non-blocking warning toast explaining that no finalized **Invoices** exist for that period (and that `Draft` **Invoices** are excluded), matching the **Annual Summary PDF** experience.
42. As a **Practitioner** reviewing a downloaded **Monthly Summary** PDF, I want it styled in the same crisp **Formal Stationery** white-paper layout as **Invoice** and **Annual Summary** PDFs—showing my **Practitioner** header (with wrapped multi-line **Credentials** and optional **OCSWSSW Number**), the **Billing Period** (e.g., `December 2026`), the **Agency** scope (`All Agencies` or single **Agency** name), generated date, and a note that `Draft` **Invoices** are excluded.
43. As a **Practitioner** reading the top of the **Monthly Summary** PDF, I want a 4-card pure-invoicing **KPI strip** matching the **Annual Summary PDF** style (**Net Earnings (CAD)**, **Collected (Paid)** vs **Pending (Sent)**, **Billable Hours** when hourly work exists, and **Tax Collected** / **Invoices Included**—without the optional **Tax Set-Aside** projection), so that monthly and annual PDFs speak the exact same visual and financial language.
44. As a **Practitioner** reviewing the **Invoices Included** section of the **Monthly Summary** PDF, I want a table listing every finalized **Invoice** in that **Billing Period** (Invoice No., **Agency** when viewing All Agencies, Issue Date, Status, Hours when applicable, **Net Earnings**, Tax when applicable, and **Invoice Total** when tax applies) plus a **MONTHLY TOTAL** row, so that every bill issued that month is accounted for on one report.
45. As a **Practitioner** reviewing the **Breakdown by Rate Tier** section of the **Monthly Summary** PDF, I want a table aggregating all **Invoice Line Items** across the included **Invoices** by distinct rate configuration—showing **Agency** (when viewing All Agencies), **Rate Tier**, Billing Type (`Hourly`/`Flat`), Total Hrs / Qty, **Client Rate**, **Split / Your Rate**, and **Net Earnings** (with a total row reconciling exactly to **Net Earnings**)—so that I can see exactly how much I earned at each rate for the month.
46. As a **Practitioner** whose month includes two **Invoice Line Items** sharing a **Rate Tier** name but billed at different **Client Rates** or **Payout Splits**, I want them listed as separate rows in the **Breakdown by Rate Tier** table rather than merged or averaged, so that `Qty × Your Rate = Net Earnings` always reconciles cleanly.
47. As a **Practitioner** with a high-volume month whose **Invoices Included** and **Breakdown by Rate Tier** tables exceed one US Letter page, I want the **Monthly Summary** PDF to automatically flow onto additional pages with clean repeated table headers and `Page X of Y` footers, so that nothing is ever clipped or truncated.
48. As a **Practitioner** saving a **Monthly Summary** PDF, I want the save dialog to default to my configured PDF export folder with a clean filename (`LicenseToBill_Monthly_Summary_YYYY-MM.pdf` or `LicenseToBill_Monthly_Summary_YYYY-MM_Agency-Name.pdf`) and display a toast with **Open PDF** and **Show in Folder** actions, matching every other PDF export.

### Versioning & Release Gating

49. As a **Practitioner**, I want the application version bumped to **`2.3.0`** once all changes are verified, while holding off on generating the Windows `.exe` and Linux `amd64`/`arm64` `.deb` installers until I explicitly give the go-ahead.

## Implementation Decisions

### Domain Model & Documentation
- Update the project domain glossary to define **Monthly Summary** as a downloadable single-month PDF report of finalized (`Sent` and `Paid`) **Invoices** for a **Billing Period**, listing each **Invoice** alongside an aggregated **Rate Tier** breakdown.
- Record **ADR 0006** documenting the shift to live **Agency** synchronization for `Draft` **Invoices** (while custom/unlinked line items, archived **Rate Tier** line items' entered hours, newly reopened Drafts prior to edits/Agency saves, and all `Sent`/`Paid` **Invoices** remain untouched).

### Database & IPC Layer
- **Delete Agency (`deleteAgency`)**:
  - Add a database method and corresponding IPC channel / preload API method to permanently delete an **Agency** by ID.
  - Inside a transaction, verify the **Agency** exists and count referencing rows in `invoices` (`SELECT COUNT(*) FROM invoices WHERE agency_id = ?`). If the count is greater than zero, throw a clear, user-facing error explaining that the **Agency** has existing **Invoices** and instructing the user to **Archive Agency** instead (or delete its `Draft` **Invoices** first if only drafts exist).
  - When zero **Invoices** exist, delete the **Agency** row (cascading to `rate_tiers` and `signatories` via foreign keys), persist SQLite, and return cleanly.
  - Expose per-agency invoice counts (or check on delete) so the UI can provide helpful context and confirmation messaging while enforcing the invariant authoritatively in the database layer.
- **Live Draft Synchronization on `saveAgency`**:
  - Inside `saveAgency`'s existing SQLite transaction (when updating an existing **Agency**), after persisting the updated **Agency**, **Rate Tiers**, and **Signatories**, query all `Draft` **Invoices** (`status = 'Draft'`) belonging to that `agencyId`.
  - For each `Draft` **Invoice**:
    - Update `agency_name_snapshot`, `agency_address_snapshot`, `agency_email_snapshot`, `signatories_snapshot_json`, and tax snapshot fields (`tax_enabled`, `tax_label`, `tax_rate_percent`, `tax_number`) to match the saved **Agency**.
    - Load the Draft's `invoice_line_items`. For each line item whose `rate_tier_id` matches a saved **Rate Tier** of that **Agency**, sync `rate_tier_name`, `billing_type`, `gross_rate_cents`, and `payout_split_percent` (using `tier.payoutSplitOverride ?? agency.defaultPayoutSplit`), while leaving custom/unlinked line items (`rate_tier_id IS NULL`) and all `quantity` / `service_note` values untouched. If a referenced **Rate Tier** was archived in the save, retain the Draft line item and its hours (still syncing any edits made to that tier's name/rate/split).
    - Recompute every line item's `net_rate_cents`, `gross_billed_cents`, and `net_earnings_cents` plus invoice-level `total_hours`, `gross_billed_cents`, `net_earnings_cents`, `tax_cents`, and `invoice_total_cents` via the shared billing calculator, update the Draft **Invoice** and its line items, and stamp `updated_at`.
  - Also update `saveInvoice` and `renderDraftPreviewPdf` so saving or previewing a `Draft` **Invoice** continues respecting live **Agency** tax configuration when **Agency** settings have been saved (preserving the invariant that `updateInvoiceStatus(id, 'Draft')` on a reopened **Invoice** does not mutate existing Agency/line-item rates until subsequent edits or an **Agency** save).
  - Return metadata (or have the renderer refresh `invoices` and `dashboard` via `onAgenciesChanged` / `refreshAll`) and trigger automatic local backup if any `Draft` **Invoices** were mutated during `saveAgency`.
- **Monthly Summary Export IPC**:
  - Add a `reports:exportMonthlySummaryPdf` IPC handler and matching preload API method taking `(year, month, agencyId?)` and returning the same discriminated union (`{ status: 'exported', filePath, fileName, invoiceCount } | { status: 'empty' } | { status: 'canceled' }`) used by Annual exports.
  - Validate `month` (`1–12`), fetch matching **Invoices**, build the **Monthly Summary** data model, return `{ status: 'empty' }` when zero finalized (`Sent`/`Paid`) **Invoices** exist, otherwise prompt with a save dialog defaulting to the effective export folder and `LicenseToBill_Monthly_Summary_YYYY-MM[_Agency-Slug].pdf`, write the PDF bytes, register the exported path as a known allowed path for `shell:openPath` / `shell:showItemInFolder`, and return `{ status: 'exported', ... }`.

### Shared Domain Modules
- **Monthly Summary Report Builder** (new shared pure module alongside the annual report builder):
  - Filters **Invoices** to `billingYear === year && billingMonth === month && status !== 'Draft'` and optional `agencyId`.
  - Sorts included **Invoices** chronologically (`issueDate`, `invoiceNumber`, `id`).
  - Computes KPI totals (`invoiceCount`, `paidInvoiceCount`, `sentInvoiceCount`, `paidNetCents`, `sentNetCents`, `totalHours`, `netEarningsCents`, `taxCents`, `invoiceTotalCents`) and dynamic column flags (`hasHours`, `hasTax`).
  - Aggregates all **Invoice Line Items** across the included **Invoices** into a **Rate Tier Breakdown** grouped by `(agencyId, rateTierName, billingType, grossRateCents, payoutSplitPercent)`—summing `quantity`, `netEarningsCents`, and invoice appearances while preserving exact `netRateCents`, `grossRateCents`, `payoutSplitPercent`, `billingType`, and `agencyName` so `quantity × netRateCents` aligns cleanly and distinct rates/splits under the same tier name never collide.
  - Sorts Rate Tier breakdown rows by **Net Earnings** descending (then **Agency** name, then **Rate Tier** name).
  - Provides filename helper `buildMonthlySummaryPdfFileName(year, month, agencyName?)`.
- **Numeric Stepper & Preset Rate Tier Row Helpers** (shared pure helpers):
  - Extract a small reusable numeric stepping helper supporting percentage fields (`step = 1`, `min = 0`, `max = 100`) and dollar rate fields (`step = 5`, `min = 0`, fixed 2 decimals on step) so **Agency** settings and **Invoice** editor share identical stepping/clamping behavior.
  - Extract a pure preset-tier selection mapping helper that converts a selected **Rate Tier** + **Agency** default split into row fields (`rateTierId`, `rateTierName`, `billingType`, `grossRateDollarsStr`, `payoutSplitStr`) or transitions a row into custom mode (`rateTierId: null`).
- **Theme Swatches & Contrast Tokens**:
  - Update **Dossier** and **DB5 Silver Birch** color tokens in the theme stylesheet and theme metadata swatches so all text on light/mid-tone surfaces has substantially stronger visual contrast:
    - **Dossier**: darken primary ink (`--color-ivory`), secondary ink (`--color-ivory-muted`), label/silver ink (`--color-silver`), muted captions (`--color-silver-muted`), sidebar text/muted tokens, status badge text, and antique gold text (`--color-gold-light`, `--color-gold-text`) while keeping parchment/white surface warmth intact.
    - **DB5 Silver Birch**: darken primary ink (`--color-ivory` near deep charcoal), secondary ink (`--color-ivory-muted`), silver label ink (`--color-silver`), muted ink (`--color-silver-muted`), status badge text, and brushed gold text (`--color-gold-light`, `--color-gold-text`) against the `#C5CDD5` / `#9DA6B0` metallic surfaces, while keeping the gunmetal `#4B535E` sidebar's light text (`--sidebar-text`, `--sidebar-nav-text`, `--sidebar-text-muted`) unchanged.
    - Also strengthen input placeholder contrast (`placeholder-silver-muted`) so placeholders remain legible without looking like filled values.

### PDF Generation Module
- **Monthly Summary PDF Generator** (new main-process PDF module reusing shared Formal Stationery PDF helpers):
  - Renders US Letter pages using the exact **Formal Stationery** palette, top gold rule, fountain pen nib emblem, two-line wrapped **Practitioner** header (matching v2.2.0), and monospace numeric columns.
  - **Header**: Practitioner identity on the left; `MONTHLY EARNINGS SUMMARY` title, `BILLING PERIOD` (`Month YYYY`), `AGENCY SCOPE`, `GENERATED` date, and `Excludes Draft invoices (Sent & Paid only)` note on the right.
  - **KPI Strip**: 4 pure-invoicing cards reusing the exact four `(hasHours, hasTax)` layouts from the **Annual Summary PDF** (no **Tax Set-Aside**).
  - **Table 1 — Invoices Included**: Lists every finalized **Invoice** with dynamic columns (`INVOICE NO.`, optional `AGENCY` when `All Agencies`, `ISSUE DATE`, `STATUS`, optional `HOURS`, `NET EARNINGS`, optional `TAX`, optional `TOTAL`) plus a gold-accented `MONTHLY TOTAL` row.
  - **Table 2 — Breakdown by Rate Tier**: Lists each distinct rate bucket with columns (optional `AGENCY` when `All Agencies`, `RATE TIER`, `TYPE`, `QTY / HRS`, `CLIENT RATE`, `SPLIT`, `YOUR RATE`, `NET EARNINGS`) plus a `RATE BREAKDOWN TOTAL` row matching total **Net Earnings**.
  - **Multi-Page Pagination**: Tracks remaining vertical space above the footer and cleanly opens continuation pages with repeated table headers when rows overflow page 1; stamps `Page X of Y` across all pages after layout completes.

### Renderer UI Updates
- **Agencies View**:
  - Split the left sidebar list into active **Agencies** at the top and a collapsed **“Archived Agencies (N)”** toggle button/section at the bottom (only rendered when `archivedAgencies.length > 0`). Clicking the toggle expands/collapses the archived list; selecting an archived **Agency** keeps the section expanded so it stays visible.
  - Place a **Delete Agency** button beside **Archive Agency** / **Restore Agency** in the editor header for any saved **Agency**. Clicking it prompts confirmation and invokes `deleteAgency`; if blocked due to existing **Invoices**, displays the error cleanly in the editor error banner (and scrolls to it) without closing the form.
  - Create a reusable small `NumberStepperInput` UI component (stacked external `ChevronUp`/`ChevronDown` buttons outside the input box, `no-spinner`, `ArrowUp`/`ArrowDown` key handling) and use it for **Default Payout Split (%)**, **Estimated Tax / CPP Set-Aside (%)**, **Tax Rate (%)**, per-tier **Client Rate ($)**, and per-tier **Split Override %** (as well as reusing or matching the exact styling of the **Invoice** editor's steppers).
  - When saving an existing **Agency**, refresh all app state (including **Invoices** and Dashboard) and display a toast reflecting that existing `Draft` **Invoices** were synced while `Sent`/`Paid` **Invoices** remain untouched.
- **Invoice Editor View**:
  - Filter the **Agency** `<select>` on a **New Invoice** to active **Agencies** only; when viewing/editing an existing **Invoice** whose **Agency** is archived, include that **Invoice**'s **Agency** in the dropdown so it renders accurately.
  - Under *Monthly Hours & Services by Rate Tier*, render a preset **Rate Tier** `<select>` inside the *Rate Tier & Service Note* cell on every editable `Draft` row with options for each active **Rate Tier** of the selected **Agency** (plus an archived option if the row currently references an archived tier) and a **“Custom / One-off…”** option. Selecting a preset auto-fills name, billing type, **Client Rate**, and **Payout Split** and sets `rateTierId`; selecting **“Custom / One-off…”** clears `rateTierId` and displays the free-text **Rate Tier** name input. Clicking **+ Add Row** appends a new row starting with the dropdown ready to pick a preset (or Custom).
  - Remove the **Email Invoice** button and unused email props/imports from the **Invoice** editor's *Last Exported PDF* panel.
- **App Shell, Dashboard & Invoices Ledger**:
  - Remove the **Email Invoice** action link from the export toast in the app shell (keeping **Open PDF** and **Show in Folder**).
  - Add a **Monthly Summary PDF** button with a compact **Month picker popover** (12 months for the selected Year, pre-selecting the current month, respecting the active top-level **Agency** filter, and showing an inline Download button) in the **Dashboard** header next to **Annual Summary PDF**.
  - Add a **Monthly Summary PDF** button in the **Invoices** ledger toolbar that exports the active `(filter.year ?? currentYear, filter.month ?? currentMonth, filter.agencyId)` scope directly.
  - Handle `exported`, `empty`, and `canceled` responses consistently with toast notifications (**Open PDF** / **Show in Folder** on success; clear warning toast on empty).

### Versioning & Release Gating
- Bump the package version to `2.3.0`.
- Do **not** run installer packaging (`package:win`, `package:linux`, or `package:all`) until the user explicitly gives the go-ahead.

## Testing Decisions

A good test in this repository tests **external, observable behavior at high-level module boundaries** (persisted SQLite state, aggregated report structures, parsed `pdf-lib` PDF bytes/page counts/text, and pure domain/theme contracts) rather than internal helpers, raw SQL syntax, or brittle DOM details.

### Seams & Modules to Test

1. **Database Seam (`LicenseToBillDatabase`)**
   - *Prior art*: Existing database lifecycle, snapshot, and release-integration Vitest suites.
   - *Behavior verified*:
     - Permanently deleting an **Agency** with zero **Invoices** succeeds and removes the **Agency**, its **Rate Tiers**, and its **Signatories**.
     - Attempting to delete an **Agency** that has any `Draft`, `Sent`, or `Paid` **Invoice** throws a clear error and leaves the **Agency** and all **Invoices** untouched; deleting all `Draft` **Invoices** first then allows deleting that **Agency**.
     - Updating an **Agency**’s name, address, **Billing Email**, **Signatories**, tax settings, **Default Payout Split**, and **Rate Tiers** automatically updates and recalculates all existing `Draft` **Invoices** and linked **Invoice Line Items** (`rateTierId !== null`) for that **Agency**.
     - Custom/unlinked **Invoice Line Items** (`rateTierId === null`) on `Draft` **Invoices** keep their custom name, billing type, **Client Rate**, and **Payout Split** when **Agency** settings are saved.
     - Archiving a **Rate Tier** in **Agency** settings preserves existing `Draft` **Invoice Line Items** and their entered hours.
     - Locked (`Sent` and `Paid`) **Invoices** remain 100% immutable when **Agency** settings are saved.
     - Reopening a `Sent`/`Paid` **Invoice** as `Draft` preserves its historical **Agency** details and line-item rates until subsequent edits or an **Agency** save.
     - `listAgencies(false)` vs. `listAgencies(true)` cleanly separates active vs. archived **Agencies**.

2. **Monthly Summary Report & PDF Seam (Monthly Summary builder + Monthly Summary PDF generator)**
   - *Prior art*: Existing annual report and `pdf-lib` PDF generation Vitest suites.
   - *Behavior verified*:
     - Excludes `Draft` **Invoices** and includes only `Sent` and `Paid` **Invoices** for the target `(year, month)` and optional `agencyId`.
     - Returns empty state when no finalized **Invoices** match the period/scope.
     - Aggregates identical `(agency, rateTierName, billingType, clientRate, payoutSplit)` line items accurately across multiple **Invoices**, while keeping line items with differing **Client Rates** or **Payout Splits** as separate rows so `Qty × Your Rate = Net Earnings` always reconciles to the penny.
     - Generates valid `pdf-lib` PDF documents across all four `(hasHours, hasTax)` combinations and both `All Agencies` and single-**Agency** scopes—containing pure invoicing KPIs (no Tax Set-Aside), every finalized **Invoice**, the complete **Breakdown by Rate Tier**, wrapped multi-line **Practitioner** credentials, and clean multi-page overflow with `Page X of Y` footers when rows exceed one page.
     - Generates clean filenames for both `All Agencies` and single-**Agency** scopes.

3. **Shared Pure Domain & Theme Seam (billing/stepper/row helpers & theme metadata)**
   - *Prior art*: Existing billing and theme Vitest suites.
   - *Behavior verified*:
     - Numeric stepper helper steps percentages by `1%` clamped to `0–100` and **Client Rate** by `$5.00` clamped to `≥ $0`, handling blank/empty inputs and decimal values cleanly.
     - Preset **Rate Tier** row selector maps active **Rate Tiers** to linked row fields (`rateTierId`, `rateTierName`, `billingType`, `grossRateDollarsStr`, effective `payoutSplitStr`) and maps **Custom / One-off** to an unlinked editable row (`rateTierId: null`).
     - Theme metadata swatches for **Dossier** and **DB5 Silver Birch** reflect darkened high-contrast text colors while preserving **DB5 Silver Birch**’s light-on-dark sidebar contrast.

4. **Typecheck & Full Suite Verification**
   - Run full TypeScript typechecks (`npm run typecheck`) and the full Vitest suite (`npm test`), verifying zero regressions across all existing suites (removing or updating obsolete **Email Invoice** UI references cleanly).

## Out of Scope

- Removing **Billing Email** from **Agencies**, SQLite storage, **Backup Snapshots**, or **Invoice** snapshots (it stays intact so email workflows can be revisited later if desired).
- Permanently deleting an **Agency** that still has `Draft`, `Sent`, or `Paid` **Invoices** via cascade or detaching foreign keys.
- Including `Draft` **Invoices** or optional **Tax Set-Aside** estimates in the **Monthly Summary** PDF.
- Changing **Tuxedo** (Dark Mode) theme colors or **DB5 Silver Birch**’s dark sidebar light-text styling.
- Building and publishing the `v2.3.0` Windows `.exe` and Linux `.deb` installers before explicit user sign-off.
- Adding Playwright/Spectron E2E or jsdom React component test harnesses.

## Further Notes

- **Glossary & ADR aligned**: [GLOSSARY.md](../GLOSSARY.md) now includes **Monthly Summary**, and [ADR 0006](./adr/0006-agency-sync-on-draft-invoices.md) captures the **Draft** **Invoice** **Agency** synchronization trade-off alongside [ADR 0005](./adr/0005-practitioner-snapshot-on-invoice-lock.md).
- **Email Invoice dormancy**: Because the user asked to eliminate the **Email Invoice** option *"for now"*, removing the UI entry points (and keeping **Billing Email** on **Agencies** intact) leaves the door open if direct emailing is ever re-introduced in a future release.
- **Zero native addons preserved**: All v2.3.0 changes remain pure TypeScript, React, `sql.js`, and `pdf-lib`, keeping cross-platform Windows and Linux packaging working out of the box when the user gives the go-ahead to build `v2.3.0`.
