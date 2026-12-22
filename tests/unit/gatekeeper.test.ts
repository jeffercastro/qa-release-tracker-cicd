import { describe, expect, it } from 'vitest';
import {
  createSeedBugs,
  evaluateReleaseGate,
  validateBugInput,
  type BugItem,
} from '../../src/shared/gatekeeper.js';
import { BugStore } from '../../src/server/store/bugStore.js';

describe('evaluateReleaseGate', () => {
  it('returns GO and 100 healthScore when there are no open bugs', () => {
    const bugs: BugItem[] = [
      {
        id: 'BUG-1',
        title: 'Already fixed issue',
        component: 'Auth',
        severity: 'P0',
        status: 'resolved',
        createdAt: '2026-12-20T00:00:00.000Z',
      },
    ];
    const report = evaluateReleaseGate(bugs);
    expect(report.verdict).toBe('GO');
    expect(report.healthScore).toBe(100);
    expect(report.openBlockers).toBe(0);
    expect(report.resolvedTotal).toBe(1);
    expect(report.reasons).toEqual(['All release quality gates passed']);
  });

  it('returns NO-GO when any P0 bug is open', () => {
    const bugs = createSeedBugs();
    const report = evaluateReleaseGate(bugs);
    expect(report.verdict).toBe('NO-GO');
    expect(report.openBlockers).toBe(1);
    expect(report.openHigh).toBe(1);
    expect(report.healthScore).toBe(45);
    expect(report.reasons[0]).toContain('P0 blocker');
  });

  it('returns NO-GO when 3 or more P1 bugs are open', () => {
    const bugs: BugItem[] = [1, 2, 3].map((n) => ({
      id: `BUG-20${n}`,
      title: `High priority defect #${n}`,
      component: 'API',
      severity: 'P1',
      status: 'open',
      createdAt: '2026-12-20T00:00:00.000Z',
    }));
    const report = evaluateReleaseGate(bugs);
    expect(report.verdict).toBe('NO-GO');
    expect(report.openHigh).toBe(3);
    expect(report.reasons.some((r) => r.includes('3+ P1'))).toBe(true);
    expect(report.healthScore).toBe(55);
  });

  it('returns GO when P0 is resolved and fewer than 3 P1 bugs are open', () => {
    const bugs = createSeedBugs().map((b) =>
      b.id === 'BUG-101' ? { ...b, status: 'resolved' as const } : b
    );
    const report = evaluateReleaseGate(bugs);
    expect(report.verdict).toBe('GO');
    expect(report.openBlockers).toBe(0);
    expect(report.openHigh).toBe(1);
    expect(report.healthScore).toBe(85);
  });
});

describe('validateBugInput', () => {
  it('accepts valid input and trims whitespace', () => {
    const res = validateBugInput({
      title: '  Retry loop on checkout  ',
      component: '  Payments API ',
      severity: 'p0',
    });
    expect(res).toEqual({
      ok: true,
      data: {
        title: 'Retry loop on checkout',
        component: 'Payments API',
        severity: 'P0',
      },
    });
  });

  it('rejects non-objects and invalid fields', () => {
    expect(validateBugInput(null).ok).toBe(false);
    expect(validateBugInput([]).ok).toBe(false);
    expect(validateBugInput({ title: 'ab', component: 'API', severity: 'P0' }).ok).toBe(false);
    expect(
      validateBugInput({ title: 'x'.repeat(121), component: 'API', severity: 'P0' }).ok
    ).toBe(false);
    expect(validateBugInput({ title: 'Valid bug', component: 'A', severity: 'P0' }).ok).toBe(false);
    expect(
      validateBugInput({ title: 'Valid bug', component: 'API', severity: 'P9' }).ok
    ).toBe(false);
  });
});

describe('BugStore', () => {
  it('supports CRUD lifecycle and reset', () => {
    const store = new BugStore();
    expect(store.list()).toHaveLength(3);

    const created = store.create({
      title: 'Webhook signature mismatch',
      component: 'Payments API',
      severity: 'P1',
    });
    expect(created.id).toBe('BUG-104');
    expect(store.getById('BUG-104')?.title).toBe('Webhook signature mismatch');
    expect(store.getById('BUG-999')).toBeUndefined();

    const updated = store.updateStatus('BUG-104', 'resolved');
    expect(updated?.status).toBe('resolved');
    expect(store.updateStatus('BUG-999', 'open')).toBeUndefined();

    expect(store.remove('BUG-104')).toBe(true);
    expect(store.remove('BUG-104')).toBe(false);

    store.reset();
    expect(store.list()).toHaveLength(3);
  });
});
