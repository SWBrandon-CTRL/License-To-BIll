---
status: accepted
---

# Inline Practitioner Snapshots Frozen on Invoice Lock

Previously, exported **Invoice** PDFs read the **Practitioner**'s live profile and saved signature at export time, meaning a future move, credential update, or signature change would retroactively alter re-exported historical `Paid` or `Sent` **Invoices**. Unlike **Agency** details (which snapshot on every draft save), we keep **Practitioner** details live while an **Invoice** is in `Draft` so profile corrections in Settings automatically flow into unissued drafts, and freeze a full inline **Practitioner** snapshot (name, credentials, **OCSWSSW Number**, address, phone, email, and electronic signature image) onto the **Invoice** record the moment it transitions to `Sent` or `Paid`—backfilling existing locked **Invoices** once on schema migration and refreshing on re-lock if explicitly reopened as `Draft`.

## Considered Options

- **Inline snapshot columns on `invoices` (chosen)**: Self-contained per-**Invoice** immutability that round-trips cleanly through JSON **Backup Snapshots** with zero join indirection or orphaned version cleanup, at a modest storage cost per locked **Invoice** for the base64 signature PNG.
- **Versioned `practitioner_snapshots` table**: Deduplicates repeated signature images across **Invoices** but adds schema, foreign-key, and backup-restore complexity unnecessary for a single-Practitioner local ledger (typically tens to low hundreds of monthly **Invoices**).
- **Always-live reads**: Simplest storage, rejected because it breaks historical PDF immutability whenever a **Practitioner** changes office address, credentials, or signature.
