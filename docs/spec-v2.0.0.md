# License to Bill v2.0.0 — Public Blank-Start Release, Themes, Cursive Signatures, Auto-Backups & Polish

## Problem Statement

License to Bill currently ships pre-seeded with the original author's personal contact information, agency data, and packaging metadata, making it unsuitable to distribute as a clean public desktop application for other private-practice **Practitioners**. In addition, several everyday usability and polish gaps stand out:

- On Windows, the packaged executable and desktop shortcut display the generic Electron icon rather than the in-app fountain-pen nib logo.
- Typed electronic signatures rely on operating-system fonts that vary wildly across Windows and Chromebook/Linux and often fall back to plain non-cursive text.
- Exported **Invoice** PDFs default to a nested subfolder inside Documents rather than the operating system's standard Downloads folder, with no quick way to reset back to the default after changing it.
- The desktop window forgets its size, position, and maximized state every time the application is closed and reopened.
- Backups are purely manual, with no automatic rotating **Backup Snapshot** workflow for OneDrive/Google Drive folders and no visibility into how long it has been since the last backup.
- The interface is locked to a single dark visual theme, leaving **Practitioners** who work in bright offices or prefer a softer mid-tone metallic palette without visual options.

## Solution

Release License to Bill v2.0.0 as a clean, distributable, local-first desktop edition for Windows and Chromebook/Linux that starts blank for new **Practitioners**, removes all personal data and hardcoded clinic references across the application, exported PDFs, packaging metadata, documentation, and tests, and upgrades daily usability across five areas:

1. **Matching Desktop & Executable Branding**: Embed the fountain-pen nib logo directly into the packaged Windows executable so the desktop shortcut, Start Menu entry, taskbar icon, and installer all display the exact in-app logo.
2. **Guided Blank-Start Onboarding**: Start fresh installations with an empty **Practitioner** profile and zero **Agencies**, paired with clear setup guidance on the Dashboard, sidebar, and **Invoice** editor—while preserving existing local databases untouched on upgrade.
3. **Offline Cursive Signature Studio**: Provide three calligraphic cursive typed signature styles—**Classic Cursive (Formal Script)**, **Casual Handwriting (Monoline)**, and **Bold Brush Script**—backed by locally bundled open-source fonts so signatures look authentic and identical offline on every platform and on stamped PDFs.
4. **Downloads Default, Window Memory & Automatic Rotating Backups**: Default exported **Invoice** PDFs to the operating system's Downloads folder (with a one-click reset), persist window bounds and maximized state safely across launches, and add an optional automatic **Backup Snapshot** folder (keeping the 10 most recent rotating snapshots on **Invoice** saves and status changes) alongside a persistent `"Last backed up …"` indicator and 14-day reminder.
5. **Three Curated Visual Themes**: Add instant-apply visual themes in Settings—**Dossier (Light Mode)**, **DB5 Silver Birch (Mid-Tone)**, and **Tuxedo (Dark Mode)**—affecting only the on-screen interface while keeping exported **Invoice** PDFs in crisp Formal Stationery white-paper styling.

## User Stories

### Desktop Branding & Distribution

1. As a **Practitioner** on Windows, I want the desktop shortcut, Start Menu shortcut, taskbar icon, and executable file to display the exact same fountain-pen nib logo shown inside the application, so that the app looks polished and recognizable alongside my other desktop tools.
2. As a **Practitioner** on Windows or Chromebook/Linux, I want downloadable v2.0.0 installers (Windows installer plus Linux `amd64` and `arm64` `.deb` packages), so that I can install the updated release cleanly on any of my devices.
3. As a **Practitioner** inspecting installer properties, PDF document properties, or package metadata, I want zero personal information belonging to the original author to appear anywhere, so that the software is genuinely neutral and ready for general distribution.

### Blank Start & Personal Info Removal

4. As a new **Practitioner** launching the app for the first time, I want my profile fields in Settings to start completely blank and my **Agencies** list to start empty, so that I never accidentally issue an **Invoice** containing someone else's name, contact details, or clinic.
5. As a new **Practitioner** on a blank start, I want the Dashboard empty state to show a clear two-step setup checklist guiding me to (1) complete my **Practitioner** profile in Settings and (2) add my first **Agency** and **Rate Tiers** in Agencies, so that I immediately know how to get started.
6. As a new **Practitioner** who has not entered my name yet, I want the sidebar footer card to show a clickable `"Complete your profile"` prompt instead of empty blank lines, so that I can jump directly to Settings in one click.
7. As a new **Practitioner** with zero **Agencies** configured, I want attempting to create a new **Invoice** to clearly prompt me to add an **Agency** first (with a direct button to Agencies) rather than showing a broken empty dropdown, so that I cannot hit confusing save errors.
8. As a **Practitioner** who has added an **Agency** but has not yet filled in my **Practitioner** name, I want to still be allowed to export a draft or finalized **Invoice** PDF while seeing a non-blocking notice banner in the **Invoice** editor linking to Settings, so that I am reminded to complete my header details without being hard-blocked.
9. As a **Practitioner** exporting an **Invoice** PDF with an empty profile name, I want the PDF header, signature label, and PDF document Author metadata to fall back neutrally to `"Practitioner"`, so that no hardcoded personal name ever leaks into a downloaded PDF.
10. As a **Practitioner** typing a signature or creating a new **Agency**, I want form placeholders and preview text to use neutral generic examples (such as `"Your Signature"` and generic agency names), so that no third-party personal or clinic names appear anywhere in the interface.
11. As an existing **Practitioner** upgrading from v1.2.0 to v2.0.0, I want my existing local SQLite database—including my **Practitioner** profile, **OCSWSSW Number**, saved signature, **Agencies**, **Rate Tiers**, **Signatories**, and historical **Invoices**—to migrate seamlessly without losing any data, so that upgrading is safe and effortless.

### Cursive Signature Styles

12. As a **Practitioner** setting up my electronic signature in Settings, I want to choose from three distinct cursive styles under the Type tab—**Classic Cursive (Formal Script)**, **Casual Handwriting (Monoline)**, and **Bold Brush Script**—so that my typed signature looks like an authentic handwritten signature.
13. As a **Practitioner** previewing typed cursive styles, I want live preview cards displaying my typed name in each of the three cursive fonts before applying it, so that I can compare them side by side and pick the style that best fits my practice.
14. As a **Practitioner** working completely offline on Windows or a Chromebook/Linux device, I want all three cursive signature fonts to be bundled locally inside the application, so that signatures render crisply and identically on every operating system without requiring internet access or OS-specific fonts.
15. As a **Practitioner** who prefers drawing or uploading an existing signature image, I want the Draw and Upload Image tabs in the signature studio to continue working seamlessly alongside the upgraded cursive Type styles, so that I keep full flexibility over how I sign **Invoices**.
16. As a **Practitioner** exporting an **Invoice** PDF with a saved cursive typed signature, I want the crisp transparent high-resolution PNG of my chosen cursive style stamped cleanly onto the **Practitioner** signature line, so that the PDF looks formal and publication-ready.

### Default Downloadable / Export Folder

17. As a **Practitioner** who has not configured a custom PDF export folder, I want exported **Invoice** PDFs to save automatically to my computer's standard Downloads folder, so that I can find downloaded **Invoices** immediately in the place I expect.
18. As a **Practitioner**, I want to pick any custom default PDF export folder on my computer from Settings, so that one-click PDF exports land directly in my preferred accounting or cloud-synced directory.
19. As a **Practitioner** who previously selected a custom PDF export folder, I want a one-click **"Reset to Downloads"** button in Settings, so that I can revert to the operating system's Downloads folder anytime.
20. As a **Practitioner** exporting or restoring a manual JSON **Backup Snapshot**, I want the file dialog to default to my configured automatic backup folder if one is set, or otherwise to my Downloads folder, so that manual backups stay organized alongside my other downloaded files.
21. As a **Practitioner** restoring a **Backup Snapshot** created on a different operating system (e.g., Windows to Chromebook/Linux or vice versa), I want incompatible foreign-OS folder paths to be safely ignored and fall back to the current machine's configured folder or Downloads default, so that cross-device transfers never break exports or backups.

### Window Size & Position Persistence

22. As a **Practitioner**, I want the application to remember my window's width, height, and screen position across launches, so that I do not have to resize and reposition the window every time I open it.
23. As a **Practitioner** who runs the app maximized, I want the maximized state to be remembered across launches while preserving my last non-maximized bounds if I later unmaximize, so that window behavior feels native.
24. As a **Practitioner** who switches between an external monitor and a laptop screen, I want saved window bounds that fall outside currently connected displays to be automatically clamped or reset onto an active visible display, so that the window never opens off-screen.
25. As a **Practitioner** using a light or mid-tone theme, I want the initial window launch background color to match my saved theme before content finishes loading, so that there is no jarring dark flash on startup.

### Automatic Local Backup Snapshots & Reminder

26. As a **Practitioner**, I want to pick an optional **Automatic Backup Folder** in Settings (such as a local OneDrive or Google Drive folder), so that my billing database is quietly backed up locally without requiring cloud accounts or internet connectivity inside the app.
27. As a **Practitioner** with an automatic backup folder configured, I want the app to quietly write a timestamped JSON **Backup Snapshot** whenever I save an **Invoice** or change an **Invoice** status (`Draft`, `Sent`, or `Paid`), so that my latest billing state is always captured automatically.
28. As a **Practitioner** with automatic backups enabled, I want the app to retain the **10 most recent** automatic **Backup Snapshots** and prune older ones automatically, so that my backup folder stays tidy without growing indefinitely.
29. As a **Practitioner** pointing automatic backups at a shared folder (such as a general OneDrive or Google Drive directory), I want rotation pruning to delete **only** files matching License to Bill's dedicated automatic snapshot naming pattern, so that my manual backups and unrelated personal files are never touched.
30. As a **Practitioner** whose configured automatic backup folder is temporarily unavailable (e.g., unplugged external drive or moved folder), I want **Invoice** saves and status updates to still succeed normally while surfacing a quiet, non-blocking warning in Settings (and a subtle notification), so that a backup failure never blocks my billing work.
31. As a **Practitioner** wanting to stop automatic snapshots, I want a clear way in Settings to disable/clear the automatic backup folder without deleting existing snapshot files, so that I remain in full control of my filesystem.
32. As a **Practitioner**, I want to see a **"Last backed up …"** status indicator in Settings (showing relative age such as `"Today"`, `"X days ago"`, or `"Never backed up"`), updated whenever either an automatic **Backup Snapshot** or a manual JSON export completes, so that I always know how current my backups are.
33. As a **Practitioner** with at least one **Invoice** recorded, I want a gentle overdue backup reminder highlighted in Settings—plus a subtle amber indicator dot on the **Settings** sidebar navigation item—when no backup has been created in **14 or more days** (or never), so that I am nudged to protect my records without cluttering the Dashboard.
34. As a brand-new **Practitioner** with zero **Invoices** recorded yet, I want the sidebar amber reminder dot to stay hidden, so that I am not nagged to back up an empty ledger.
35. As an existing **Practitioner** who exported a v1.2.0 JSON **Backup Snapshot**, I want to restore that v1.2.0 backup cleanly into v2.0.0 without schema errors, with new fields defaulting gracefully, so that historical backups remain permanently usable.

### Visual Themes

36. As a **Practitioner**, I want to choose between three visual themes in Settings—**Dossier (Light Mode)**, **DB5 Silver Birch (Mid-Tone)**, and **Tuxedo (Dark Mode)**—presented as visual preview swatch cards that apply immediately when clicked, so that I can tailor the workspace to my lighting and visual comfort.
37. As a **Practitioner** selecting **Dossier (Light Mode)**, I want a warm archival-paper aesthetic featuring a warm alabaster parchment canvas (`#F5F3EE`), deeper soft parchment sidebar (`#ECE8DF`) with a subtle right border, crisp white cards (`#FFFFFF`) with warm hairline borders (`#DDD7CB`) and minimal elevation, deep ink charcoal primary text (`#1A1D21`), warm graphite secondary text (`#6B6860`), antique brass/brushed gold primary accent (`#9A7B32`) with high-contrast button text, British Racing Green positive/paid status (`#1E6B52`), and crisp sans-serif headers paired with monospace financial figures.
38. As a **Practitioner** selecting **DB5 Silver Birch (Mid-Tone)**, I want a low-glare precision-engineered metallic theme featuring a medium cool metallic silver-grey canvas (`#9DA6B0`), deeper gunmetal slate sidebar (`#4B535E`) with crisp silver-white navigation text (`#E8EDF2`), brushed aluminum/light pewter cards (`#C5CDD5`) with clean 1px steel borders (`#858F9A`), deep charcoal ink primary text (`#181D23`), cool slate grey secondary text (`#4A535E`), champagne gold accent (`#C4A459`) with a subtle metallic sheen/gradient on chart bars, muted tactical emerald positive/paid status (`#1E6B52`), and crisp monospace numerals.
39. As a **Practitioner** selecting **Tuxedo (Dark Mode)**—or starting on a fresh installation—I want the existing obsidian, ivory, brushed gold, and silver visual style to remain intact as the default theme, so that returning **Practitioners** experience zero visual regression.
40. As a **Practitioner** switching between any of the three themes, I want all views—Dashboard (including KPI cards, monthly bar chart gradients, hover tooltips, and tables), Invoices ledger, **Invoice** editor, Agencies manager, Settings, Signature Studio, status badges, scrollbars, and toasts—to maintain crisp readability and high contrast, so that no dark-only or light-only visual artifacts remain.
41. As a **Practitioner** using any UI theme, I want exported **Invoice** PDFs to remain in Formal Stationery white-paper styling with charcoal ink and subtle gold accents, so that printed and emailed **Invoices** always look clean and ink-friendly regardless of my screen theme.
42. As a **Practitioner**, I want my chosen theme persisted in the local database (and included in **Backup Snapshots**), so that my visual preference survives restarts and transfers cleanly across devices.

## Implementation Decisions

### Packaging, Branding & Zero Personal Info
- **Windows executable icon embedding**: Retain `signAndEditExecutable` disabled in the Windows packaging configuration to avoid `winCodeSign` symlink extraction failures on Windows workstations without Developer Mode. Introduce a pure-JavaScript `afterPack` packaging hook using `resedit` to patch the generated multi-resolution `.ico` directly into the packaged Windows executable before installer assembly. This ensures the `.exe`, desktop shortcut, Start Menu shortcut, and taskbar all render the fountain-pen nib logo while respecting the zero-native-addon packaging constraint established in ADR 0003. Record this decision in ADR 0004.
- **Complete personal info scrubbing**: Remove all personal details (name, address, phone, email) and clinic references across runtime code, PDF author/header fallbacks, UI placeholders, package author/maintainer metadata, OS application identifier, Linux `.deb` build defaults, tests, README, and `GLOSSARY.md`. Replace packaging author/maintainer with neutral `"License to Bill"` branding and migrate the OS application identifier to a generic ID (`app.licensetobill`), while preserving the Electron `userData` directory name (`license-to-bill`) so existing local SQLite databases continue loading automatically on upgrade.
- **Release version & artifacts**: Bump the package version to `2.0.0` and package all supported targets—Windows NSIS installer (`x64`) plus Linux/Chromebook `.deb` installers (`amd64` and `arm64`)—consistent with ADR 0001 and ADR 0003.

### Database Schema, Migration & Blank Start
- **Blank-start seed**: On first launch when no **Practitioner** record exists, insert a single blank **Practitioner** row (empty strings for name, credentials, **OCSWSSW Number**, address, phone, email; null signature, export folder, auto-backup folder, and last-backup timestamp; default theme `'tuxedo'`) and seed zero **Agencies**, zero **Rate Tiers**, zero **Signatories**, and zero **Invoices**.
- **Additive schema migration**: Extend the `practitioner` table with three new columns via safe `ALTER TABLE` column-existence checks on database open so existing v1.1.0 and v1.2.0 databases upgrade automatically with zero data loss:
  - `theme` (`TEXT NOT NULL DEFAULT 'tuxedo'`, constrained to `'tuxedo' | 'dossier' | 'silver-birch'`)
  - `auto_backup_folder` (`TEXT`, nullable)
  - `last_backup_at` (`TEXT`, nullable ISO timestamp)
- **Backup Snapshot compatibility**: Keep the **Backup Snapshot** payload at `schemaVersion: 1` and treat `theme`, `autoBackupFolder`, and `lastBackupAt` as optional additive fields on the `practitioner` object. Older v1.2.0 backups restore cleanly with safe defaults (`'tuxedo'`, preserved/null `autoBackupFolder`, `null` `lastBackupAt`). Cross-OS path compatibility checks apply to both `pdfExportFolder` and `autoBackupFolder` on restore (preserving the current device's folder when the incoming path belongs to a different OS).
- **Blank-start UX states**:
  - Dashboard displays a two-step setup card linking to Settings and Agencies when there are zero **Invoices** and either the profile name is blank or zero **Agencies** exist.
  - Sidebar footer displays a clickable `"Complete your profile"` call-to-action linking to Settings whenever `practitioner.fullName` is empty.
  - **Invoice** editor shows an explicit `"Add an Agency first"` state with a direct button to Agencies when zero **Agencies** exist, and displays a non-blocking banner linking to Settings if `practitioner.fullName` is empty while still allowing PDF export (which falls back neutrally to `"Practitioner"` in both rendered text and PDF Author metadata).

### Cursive Signature Studio
- **Bundled offline fonts**: Bundle three locally served open-source `.woff2` cursive fonts (loaded via `@font-face` within the existing strict offline Content Security Policy `font-src 'self' data:`):
  - **Classic Cursive (Formal Script)** — formal calligraphic script (e.g., *Great Vibes*)
  - **Casual Handwriting (Monoline)** — relaxed monoline handwriting (e.g., *Caveat*)
  - **Bold Brush Script** — expressive bold brush cursive (e.g., *Yellowtail* or *Pacifico*)
- **Canvas rendering & font readiness**: Replace the three legacy system-font presets with these three cursive styles. Ensure the target web font is loaded (`document.fonts.load`) before drawing onto the offscreen high-resolution transparent PNG canvas so the exported PNG stamped into PDFs always renders in the exact selected cursive font rather than a fallback. Replace legacy hardcoded default text/placeholders with neutral `"Your Signature"` fallbacks and sync the initial text cleanly with the **Practitioner**'s saved name when present.

### Default Export Folder & IPC Contracts
- **OS Downloads default**: Change the main-process default PDF export folder helper from `Documents/License to Bill/Invoices` to Electron's `app.getPath('downloads')`.
- **Reset to Downloads**: Add a **"Reset to Downloads"** control in Settings whenever a custom `pdfExportFolder` is configured, persisting `null` so the app reverts to the OS Downloads fallback.
- **Manual backup dialog defaults**: Default manual JSON **Backup Snapshot** save and restore file dialogs to the configured valid `autoBackupFolder` if present, otherwise OS Downloads.

### Window Bounds Persistence
- **Per-machine state module**: Introduce a dedicated main-process window-state persistence module reading/writing a JSON file inside `app.getPath('userData')` (strictly per-machine, excluded from **Backup Snapshots**).
- **Lifecycle & safety**: Persist `{ x, y, width, height, isMaximized }` on debounced move/resize events and on window close, storing the last non-maximized bounds whenever maximized. On launch, validate saved coordinates against `screen.getAllDisplays()` work areas and clamp/center onto the primary display if the previously used monitor is disconnected or out of bounds. Set the initial `BrowserWindow` `backgroundColor` directly from the persisted SQLite `theme` (`#0F1114` for Tuxedo, `#F5F3EE` for Dossier, `#9DA6B0` for DB5 Silver Birch) before showing the window.

### Automatic Local Backup Snapshots & Reminder
- **Dedicated backup snapshot service**: Introduce a cohesive main-process backup snapshot manager that serializes the database's full `BackupPayload` and writes timestamped JSON files named `LicenseToBill_AutoBackup_YYYY-MM-DD_HH-mm-ss.json` into the configured `autoBackupFolder`.
- **Triggers & non-blocking behavior**: Trigger automatic snapshots after `invoices:save` and `invoices:updateStatus` (covering `Draft`, `Sent`, and `Paid`). Wrap snapshot writes in safe error handling so filesystem or offline-drive failures never fail or roll back the **Invoice** write; instead, expose the latest auto-backup warning status to the renderer so Settings displays a clear warning and a subtle toast informs the **Practitioner**.
- **Strict rotation**: After writing a snapshot, scan the target directory exclusively for filenames matching the exact `LicenseToBill_AutoBackup_` timestamp pattern, sort newest-first, and remove only excess auto-snapshots beyond the **10 most recent**. Manual exports (`LicenseToBill_Backup_*.json`) and any unrelated files in the directory are never modified or deleted.
- **Last-backed-up tracking & reminder**: Persist `lastBackupAt` in SQLite on every successful automatic snapshot and every successful manual JSON backup export. Expose IPC methods for choosing/clearing the automatic backup folder and reading auto-backup status/errors. Compute the overdue state via a shared helper: overdue when `invoiceCount > 0` and either `lastBackupAt` is null or ≥ 14 days old. Display the `"Last backed up …"` status card in Settings and a subtle amber dot on the Settings navigation item when overdue.

### Visual Theme Architecture
- **CSS custom property theme tokens**: Refactor the stylesheet and Tailwind theme colors from hardcoded dark hex values into semantic CSS variables switched via a `data-theme` attribute on the root document element (`tuxedo`, `dossier`, `silver-birch`), keeping **Tuxedo** visually identical to the existing dark design while accurately implementing every specified color token, surface contrast, border weight, scrollbar style, and button ink contrast for **Dossier** and **DB5 Silver Birch** (including DB5's darker gunmetal `#4B535E` sidebar with `#E8EDF2` nav text distinct from its `#9DA6B0` canvas and `#C5CDD5` cards).
- **Theme-aware components**: Update the monthly bar chart SVG gradients/gridlines/tooltips (including DB5 Silver Birch's champagne-gold metallic sheen), status badges (`#1E6B52` British Racing Green / tactical emerald for `Paid` in Dossier and DB5 Silver Birch), table hover rows, inputs, and toast notifications to consume theme tokens cleanly. Keep the PDF generator completely independent of the active UI theme so exported PDFs remain Formal Stationery white-paper.
- **Instant-apply Settings selector**: Add an **Appearance / Visual Theme** section in Settings with three interactive swatch preview cards (**Dossier**, **DB5 Silver Birch**, **Tuxedo**). Clicking a card updates `data-theme` immediately and persists the selection to SQLite without requiring a separate Save click.

### Domain Documentation
- Update `GLOSSARY.md` to remove the hardcoded clinic example from **Agency** and add **Backup Snapshot**.
- Add ADR 0004 documenting the pure-JS `resedit` Windows `.exe` icon embedding approach.

## Testing Decisions

A good test in this project verifies **external, observable behavior at high-level module boundaries** (inputs, persisted outputs, parsed PDF content/metadata, filesystem artifacts, and returned state) without asserting on private helpers, SQL implementation strings, or CSS class internals.

### Modules & Seams to Test
1. **Database & Cross-OS Backup Restore (`LicenseToBillDatabase` & OS path utilities)**
   - *Prior art*: Existing database lifecycle, migration, and cross-OS backup restore Vitest suites.
   - *Behavior verified*: Fresh databases initialize with blank **Practitioner** fields, default `'tuxedo'` theme, null backup metadata, and zero **Agencies**/**Invoices**; legacy v1.1.0/v1.2.0 SQLite files migrate cleanly without losing existing data; theme, `autoBackupFolder`, and `lastBackupAt` persist and round-trip through **Backup Snapshots**; restoring older v1.2.0 backups succeeds with safe defaults; foreign-OS paths for both PDF export and automatic backup folders safely fall back on cross-OS restore.
2. **PDF Generation (`generateInvoicePdfBytes`)**
   - *Prior art*: Existing PDF byte-parsing and AcroForm/content-stream inspection Vitest suite.
   - *Behavior verified*: Exporting an **Invoice** when **Practitioner** profile fields are blank produces a valid PDF with `"Practitioner"` fallback in both page content and PDF Author metadata and zero personal info leakage; existing hybrid signature, **OCSWSSW Number**, and tax behaviors remain intact.
3. **Automatic Backup Snapshot Manager & Overdue Reminder Logic**
   - *Prior art*: Existing filesystem temp-directory tests in the database migration and `.deb` packager suites.
   - *Behavior verified*: Writing snapshots creates valid restorable JSON files with the dedicated auto-backup prefix; writing more than 10 snapshots prunes only the oldest auto-snapshots while leaving manual backups and unrelated files untouched; unreachable/invalid folders return a non-blocking failure result instead of throwing; overdue reminder logic triggers at 14+ days (or never) only when at least one **Invoice** exists.
4. **Window Bounds Persistence**
   - *Prior art*: Pure-module temp-file Vitest tests.
   - *Behavior verified*: Window bounds and maximized flag persist and reload cleanly; off-screen or disconnected-display coordinates clamp/fallback onto an active display work area; initial window background colors resolve accurately for `'tuxedo'`, `'dossier'`, and `'silver-birch'`.
5. **Packaging & Metadata Verification**
   - *Prior art*: Existing `.deb` archive structure and control-file Vitest suite.
   - *Behavior verified*: Neutral maintainer metadata contains zero personal info; the Windows `afterPack` icon-embedding routine cleanly writes multi-resolution icon resources into a PE executable target.
6. **Typecheck & Electron Visual Verification**
   - Run full TypeScript typechecks across renderer and main configs, full Vitest test suite, and build/smoke-check the packaged v2.0.0 Windows and Linux installers—visually confirming all three themes, the three bundled cursive signature fonts, blank-start flows, and the Windows executable/shortcut icon.

## Out of Scope

- Cloud backend, user accounts, or direct OAuth integrations with OneDrive/Google Drive APIs (automatic backups intentionally rely on local OS-synced folders per ADR 0001).
- Custom user-authored color pickers or additional themes beyond **Dossier**, **DB5 Silver Birch**, and **Tuxedo**.
- Changing exported **Invoice** PDF layouts or adding dark/colored PDF themes (exported PDFs stay Formal Stationery white-paper).
- Automated end-to-end Playwright/Spectron UI tests or adding a jsdom React testing harness.
- Changing billing math, currency (CAD), **Invoice** locking semantics, or hybrid AcroForm signature field mechanics.
- Windows code-signing with a paid Authenticode certificate.

## Further Notes

- **Zero native addons**: All new functionality—including pure-JS `resedit` PE patching and bundled `.woff2` fonts—preserves the zero-native-addon invariant required by ADR 0003 so `package:all` continues building Windows `.exe` and Linux `amd64`/`arm64` `.deb` installers directly from Windows.
- **Upgrade note for existing v1.2.0 Windows users**: Because the OS `appId` is changing from a personal identifier to `app.licensetobill`, anyone currently running v1.2.0 on Windows should uninstall v1.2.0 before (or after) installing v2.0.0; their existing local database in `userData/license-to-bill` will be automatically detected, migrated, and preserved.
