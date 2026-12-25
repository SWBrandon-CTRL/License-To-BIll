# License to Bill

Private-practice invoicing and monthly earnings dashboard for anonymized counselling work.

## Key Features

- **Clean Blank-Start Onboarding**: Fresh installations start with an empty **Practitioner** profile and zero **Agencies**, paired with a guided two-step setup checklist on the Dashboard—while automatically preserving and migrating existing local databases on upgrade.
- **Three Curated Visual Themes**: Switch instantly in Settings between **Dossier (Light Mode)**, **DB5 Silver Birch (Mid-Tone)**, and **Tuxedo (Dark Mode)** with tabular monospace financial figures. Themes apply strictly to the on-screen workspace while exported **Invoice**, **Monthly Summary**, and annual summary PDFs stay in crisp Formal Stationery white-paper styling.
- **Offline Cursive Signature Studio**: Create your electronic signature completely offline using three locally bundled calligraphic cursive fonts (**Classic Cursive (Formal Script)**, **Casual Handwriting (Monoline)**, and **Bold Brush Script**), freehand drawing, or image upload—with a per-invoice option to leave blank for hand-signing.
- **Multi-Agency Lifecycle, Preset Rate Tiers & Live Draft Sync**: Configure one or more **Agencies** with their own default **Payout Split**, hourly or flat-fee **Rate Tiers**, optional tax rules, optional **Tax Set-Aside** rate, **Billing Email**, and editable **Signatories**. Keep your active roster focused with collapsible archived **Agencies** and safe deletion for unused **Agencies**, pick preset **Rate Tiers** directly on `Draft` rows, and automatically synchronize saved **Agency** updates into existing `Draft` **Invoices** while locked (`Sent` or `Paid`) **Invoices** stay immutable.
- **Prefix-Free Zero-Padded Invoice Numbering**: Auto-generated invoice numbers use clean, chronologically sortable 3-digit zero-padding (`YYYY-MM-NNN`, e.g., `2026-12-001`), seamlessly continuing sequences past legacy prefixed numbers without altering historical invoices, while `Draft` **Invoices** support unique manual invoice number overrides.
- **Live In-App PDF Preview & Formal Stationery Exports**: Preview live unsaved `Draft` edits or saved **Invoices** directly inside an in-app PDF modal before saving to disk, then export Formal Stationery hybrid PDFs (printable + electronically fillable signature/date blocks with two-line wrapped **Practitioner** credentials) to your OS Downloads folder or custom export folder with quick **Open PDF** and **Show in Folder** actions.
- **Practitioner-Focused Dashboard, Independent Chart Agency Filter & Ledger Search**: Track monthly **Net Earnings** and **Billable Hours** with stacked Paid/Pending bars, an independent chart-level **Agency** filter (`All Agencies` or single **Agency**), optional global monthly target lines, Year-over-Year (YoY) comparison ghost bars, and click-through filtering straight into the Invoices ledger—complete with live multi-field search, **Billing Period** month filter, and sortable columns. Configure per-**Agency** **Tax Set-Aside** percentages to view live **Estimated Tax Reserve** vs. **Estimated Take-Home** on the Dashboard.
- **Accountant-Ready Annual & Monthly Summary Exports**: Export finalized (`Sent` and `Paid`) **Invoices**—scoped to all **Agencies** or a single **Agency**—as an annual Practitioner-focused RFC-4180 CSV ledger, a one-page US Letter **Annual Earnings Summary** PDF (**Breakdown by Agency** and **Monthly Breakdown**), or a downloadable **Monthly Summary** PDF (**Invoices Included** and **Breakdown by Rate Tier** with automatic multi-page flow).
- **Local-First, Rotating Backups & Native Desktop Branding**: All data stays in a local SQLite database on Windows or Chromebook/Linux with zero cloud accounts, zero client names, and zero native addons. Configure an optional **Automatic Backup Folder** (such as a local OneDrive or Google Drive folder) to retain the 10 most recent rotating JSON **Backup Snapshots**, paired with a 14-day backup reminder, window-state memory, and embedded fountain-pen nib branding.

## Installing on Windows

1. Download `License-to-Bill-Setup-2.3.0.exe` from **GitHub Releases** (or build it locally into `release/`—see [Building from Source](#building-from-source)) and run it to install **License to Bill** with desktop and Start Menu shortcuts.
2. **Upgrading from v2.0.0, v2.1.0, or v2.2.0**: Run the v2.3.0 installer directly; your existing local SQLite database in `userData/license-to-bill` is upgraded seamlessly in place—preserving all historical **Agencies**, **Invoices**, locked **Practitioner** snapshots, and legacy prefixed invoice numbers while new **Invoices** adopt prefix-free `YYYY-MM-NNN` numbering.
3. **Upgrading from v1.2.0**: Versions 2.x use the Windows application ID `app.licensetobill`. Uninstall v1.2.0 before (or after) installing v2.3.0; your existing local SQLite database in `userData/license-to-bill` is detected, migrated, and preserved automatically.

> [!NOTE]
> The Windows installer is unsigned (`signAndEditExecutable: false` in `package.json`), so Windows SmartScreen may show an "Unknown publisher" warning unless the installer is code-signed.

## Installing on a Chromebook

1. Enable **Linux development environment** in ChromeOS Settings (*Settings → About ChromeOS → Developers → Linux development environment*).
2. Download the `.deb` installer for your Chromebook's CPU from **GitHub Releases** (or build it locally into `release/`—see [Building from Source](#building-from-source)): Intel/AMD Chromebooks use `license-to-bill_2.3.0_amd64.deb`; ARM/MediaTek/Snapdragon Chromebooks use `license-to-bill_2.3.0_arm64.deb`.
3. Double-click the `.deb` file in the Chromebook **Files** app and select **Install with Linux**.
4. Launch **License to Bill** from your Chromebook app launcher (*Linux apps*). To transfer billing data between Windows and your Chromebook, use **Settings → Export JSON Backup / Restore from Backup**.

> [!NOTE]
> Manual and automatic JSON **Backup Snapshots** are **unencrypted** plain-text files containing your **Practitioner** profile, saved signature, **Agencies**, and anonymized **Invoices** (no client names are ever stored). Keep exported backups and any configured **Automatic Backup Folder** in a trusted, access-controlled or encrypted location.

## Building from Source

**Prerequisites:** Node.js `22.12+` (`22.12+`, `24+`, or `26+`) and `npm`. Packaging commands write installers to `release/`, which is gitignored and not committed to the repository.

```powershell
# Install dependencies
npm install

# Run in development mode
npm run dev

# Run unit & integration tests (billing math, SQLite, PDFs, annual exports, email, ledger query, themes, backups, packaging)
npm test

# Type-check both renderer and Electron main process
npm run typecheck

# Build production bundles & cross-platform desktop icons
npm run build

# Build the Windows NSIS installer (.exe) in release/
npm run package:win

# Build Chromebook/Linux Debian installers (.deb for amd64 & arm64) in release/
npm run package:linux

# Build both Windows (.exe) and Chromebook/Linux (.deb) installers in release/
npm run package:all
```

## Documentation

- [GLOSSARY.md](./GLOSSARY.md) — Canonical domain vocabulary
- [docs/adr/](./docs/adr/) — Architecture Decision Records
