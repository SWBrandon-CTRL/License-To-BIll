---
status: accepted
---

# Live Agency Synchronization for Draft Invoices

Previously, **Agency** details and tax settings were snapshotted onto `Draft` **Invoices** on creation or save, so updating an **Agency**'s name, address, **Signatories**, tax rules, **Default Payout Split**, or **Rate Tiers** left existing `Draft` **Invoices** stale. Going forward, saving **Agency** settings automatically propagates updated **Agency** metadata, **Signatories**, tax configuration, **Default Payout Split**, and linked **Rate Tier** changes (name, billing type, **Client Rate**, and effective **Payout Split**) into all existing `Draft` **Invoices** for that **Agency** and recalculates their totals, while leaving custom/unlinked **Invoice Line Items**, archived **Rate Tier** line items' entered hours, and all locked (`Sent` / `Paid`) **Invoices** untouched.

## Considered Options

- **Propagate on Agency save to Drafts only (chosen)**: Keeps unissued `Draft` **Invoices** accurate the moment an **Agency** rate, split, signatory, or tax rule is corrected, without mutating historical `Sent`/`Paid` records or silently overwriting historical rates the instant a locked **Invoice** is reopened as `Draft`.
- **Snapshot-at-creation with manual "Refresh from Agency" button**: Avoids automatic edits to `Draft` **Invoices**, but creates a recurring footgun where practitioners fix an **Agency** split or rate and unknowingly export a stale `Draft` PDF.
- **Sync immediately upon reopening a locked Invoice**: Risks clobbering historical rates when a practitioner only reopens an old **Invoice** to fix a minor note or hours typo.
