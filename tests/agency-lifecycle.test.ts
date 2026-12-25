import { describe, expect, it } from 'vitest';
import {
  countAgencyInvoices,
  getAgencyDeleteBlockerMessage,
  getNextActiveAgencyAfterRemoval,
  getSelectableAgenciesForInvoice,
} from '../src/shared/agencyLifecycle';

describe('agencyLifecycle', () => {
  it('blocks deleting an Agency when Draft or finalized Invoices exist and allows deletion when zero exist', () => {
    expect(
      getAgencyDeleteBlockerMessage('Unused Clinic', { draftCount: 0, finalizedCount: 0 }),
    ).toBeNull();

    const draftOnly = getAgencyDeleteBlockerMessage('Draft Clinic', {
      draftCount: 2,
      finalizedCount: 0,
    });
    expect(draftOnly).toMatch(/2 Draft invoices/i);
    expect(draftOnly).toMatch(/Archive Agency/i);
    expect(draftOnly).toMatch(/delete its Draft invoices first/i);

    const finalized = getAgencyDeleteBlockerMessage('Billed Clinic', {
      draftCount: 1,
      finalizedCount: 3,
    });
    expect(finalized).toMatch(/4 existing invoices/i);
    expect(finalized).toMatch(/Archive Agency/i);
    expect(finalized).not.toMatch(/delete its Draft/i);
  });

  it('counts Draft vs. finalized Invoices for a target Agency', () => {
    const counts = countAgencyInvoices(
      [
        { agencyId: 1, status: 'Draft' },
        { agencyId: 1, status: 'Sent' },
        { agencyId: 1, status: 'Paid' },
        { agencyId: 2, status: 'Draft' },
      ],
      1,
    );
    expect(counts).toEqual({ draftCount: 1, finalizedCount: 2 });
  });

  it('shifts selection cleanly to the next active Agency or null when none remain', () => {
    const a1 = { id: 1, isArchived: false };
    const a2 = { id: 2, isArchived: false };
    const a3 = { id: 3, isArchived: false };

    // Removing middle selects next
    expect(getNextActiveAgencyAfterRemoval([a1, a2, a3], 2)).toEqual(a3);
    // Removing last selects previous
    expect(getNextActiveAgencyAfterRemoval([a1, a2, a3], 3)).toEqual(a2);
    // Removing an archived agency not in active list selects first active
    expect(getNextActiveAgencyAfterRemoval([a1, a2], 99)).toEqual(a1);
    // Removing the only active agency yields null (new-agency state)
    expect(getNextActiveAgencyAfterRemoval([a1], 1)).toBeNull();
    expect(getNextActiveAgencyAfterRemoval([], 99)).toBeNull();
  });

  it('omits archived Agencies for a New Invoice while keeping an existing Invoice archived Agency selectable', () => {
    const agencies = [
      { id: 1, isArchived: false },
      { id: 2, isArchived: true },
      { id: 3, isArchived: false },
      { id: 4, isArchived: true },
    ];

    expect(getSelectableAgenciesForInvoice(agencies, null).map((a) => a.id)).toEqual([1, 3]);
    expect(getSelectableAgenciesForInvoice(agencies, 2).map((a) => a.id)).toEqual([1, 2, 3]);
    expect(getSelectableAgenciesForInvoice(agencies, 3).map((a) => a.id)).toEqual([1, 3]);
  });
});
