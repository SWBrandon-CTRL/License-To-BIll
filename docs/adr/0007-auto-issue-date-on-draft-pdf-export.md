---
status: accepted
---

# Automatic Issue Date Stamping on Draft Invoice PDF Export

Previously, **Issue Date** was manually editable on `Draft` **Invoices** and initialized to the draft's creation date, so a draft started earlier in the month could be exported days later with a stale `ISSUE DATE` and stale stamped **Practitioner** signature date. Going forward, **Issue Date** is read-only in the Invoice Editor: exporting a `Draft` **Invoice** PDF stamps today's local calendar date onto both the PDF header (`ISSUE DATE`) and the **Practitioner**'s signature `Date` line (when an electronic signature is embedded), persists that date onto the `Draft` **Invoice** once the file is written (and triggers the automatic local **Backup Snapshot** if the date changed), while `Preview PDF` on a `Draft` renders today's local date without writing to SQLite. Locked (`Sent` / `Paid`) **Invoices** remain completely immutable on re-export or preview unless explicitly reopened as `Draft`, and status transitions (`Mark Sent` / `Mark Paid`) leave **Issue Date** untouched so marking an **Invoice** `Sent` after exporting never drifts from the exported PDF.

## Considered Options

- **Auto-stamp local export day on `Draft` PDF export, persisted to SQLite (chosen)**: Guarantees exported `Draft` PDFs, the Invoices ledger, **Monthly Summary** PDFs, and Annual CSV ledgers always match the day the PDF was exported, while preserving historical immutability on `Sent`/`Paid` **Invoices** (consistent with ADR-0005 and ADR-0006) and keeping `Mark Sent` non-destructive.
- **Stamp export day on the PDF only without updating SQLite**: Avoids mutating the database during `pdf:export`, but causes the exported PDF to disagree with the Invoices ledger, **Monthly Summary**, and Annual CSV.
- **Auto-stamp on every PDF export including `Sent`/`Paid`**: Simpler rule, rejected because re-exporting a historical `Paid` **Invoice** for records or tax review would retroactively alter its **Issue Date** and signature date.
- **Keep manual `Issue Date` override in the editor**: Allows backdating, but reintroduces the recurring stale-date footgun and hidden override state ("did the practitioner intentionally choose this date, or forget to update a draft?").
