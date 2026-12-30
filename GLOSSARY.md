# License to Bill

Private-practice invoicing and monthly earnings tracking for anonymized counselling work across one or more agencies.

## Language

**Practitioner**:
The clinician issuing **Invoices**, owning profile contact details, optional credentials, an optional **OCSWSSW Number**, and a saved electronic signature.
_Avoid_: User, therapist, clinician

**OCSWSSW Number**:
The **Practitioner**'s optional Ontario College of Social Workers and Social Service Workers registration number, printed in the **Invoice** header when provided.
_Avoid_: License number, college ID

**Agency**:
An organization or practice that receives monthly **Invoices** and defines its own default **Payout Split**, **Rate Tiers**, tax rules, optional **Tax Set-Aside** rate, and **Signatories**.
_Avoid_: Workplace, employer, clinic

**Signatory**:
An optional designated approver configured on an **Agency** (zero or more slots) whose name, optional title, and hybrid printable/fillable signature block appear on exported **Invoices** when present.
_Avoid_: Boss, approver, reviewer

**Payout Split**:
The percentage share of a **Rate Tier**'s **Client Rate** earned by the **Practitioner** for an **Agency** (for example, 50% in a 50/50 split).
_Avoid_: Ratio, commission, cut

**Rate Tier**:
An anonymized billing category under an **Agency**—billed either by decimal hours (such as $160/hr or $120/hr) or by flat-fee quantity—with a **Client Rate** and an optional override to the **Agency**'s default **Payout Split**.
_Avoid_: Client, fee

**Client Rate**:
The per-hour or flat-fee rate charged by an **Agency** for a **Rate Tier**, used together with the **Payout Split** to derive the **Practitioner**'s rate.
_Avoid_: Gross rate, gross billed, gross fee

**Billing Period**:
The calendar month and year covered by an **Invoice** (for example, December 2026).
_Avoid_: Pay period, date range

**Issue Date**:
The local calendar date printed on an **Invoice**—and stamped on the **Practitioner**'s signature `Date` line when an electronic signature is embedded—automatically updated to the export day whenever a `Draft` **Invoice** PDF is exported and frozen once marked `Sent` or `Paid`.
_Avoid_: Invoice date, export date, signed date

**Net Earnings**:
The **Practitioner**'s pre-tax earnings calculated from **Client Rate**, quantity, and **Payout Split** (displayed as **Contractor Net Earnings** on **Invoice** summaries and exported PDFs).
_Avoid_: Income, payout, take-home, gross billed

**Tax Set-Aside**:
An optional percentage configured per **Agency** representing the share of **Net Earnings** reserved by the **Practitioner** for personal income tax and CPP.
_Avoid_: Withholding, source deduction, HST

**Estimated Take-Home**:
Projected after-reserve contractor earnings equal to **Net Earnings** minus the **Tax Set-Aside** reserve.
_Avoid_: Net earnings, profit, gross income

**Invoice Total**:
The final amount due on an **Invoice**, equal to **Net Earnings** plus any optional tax enabled for that **Agency** (identical to **Net Earnings** when HST-exempt).
_Avoid_: Grand total, payout total

**Invoice Line Item**:
A monthly summary row on an **Invoice** recording total decimal hours (or flat-fee count) for a single **Rate Tier**, preserving a snapshot of its **Client Rate**, **Payout Split**, and calculated **Net Earnings**.
_Avoid_: Session, time entry, client row

**Invoice**:
A monthly billing document issued to an **Agency** for a **Billing Period**, composed of **Invoice Line Items**, locked against accidental edits—with **Agency** and **Practitioner** details snapshotted—once marked `Sent` or `Paid` (unless explicitly reopened as `Draft`).
_Avoid_: Bill, statement

**Monthly Summary**:
A downloadable single-month PDF report of finalized (`Sent` and `Paid`) **Invoices** for a **Billing Period**, listing each **Invoice** alongside an aggregated **Rate Tier** breakdown.
_Avoid_: Monthly bill sheet, monthly statement

**Backup Snapshot**:
A self-contained JSON export of the local SQLite database—capturing the **Practitioner** profile, **Agencies**, **Rate Tiers**, **Signatories**, and **Invoices**—created manually or automatically on **Invoice** saves, status changes, and `Draft` PDF exports that update the **Issue Date**.
_Avoid_: Cloud sync, dump, archive
