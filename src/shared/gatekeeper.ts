export type Severity = 'P0' | 'P1' | 'P2';
export type BugStatus = 'open' | 'resolved';

export interface BugItem {
  id: string;
  title: string;
  component: string;
  severity: Severity;
  status: BugStatus;
  createdAt: string;
}

export interface CreateBugInput {
  title: string;
  component: string;
  severity: Severity;
}

export interface ReleaseGateReport {
  verdict: 'GO' | 'NO-GO';
  openBlockers: number;
  openHigh: number;
  openTotal: number;
  resolvedTotal: number;
  totalBugs: number;
  healthScore: number;
  reasons: string[];
}

export const RELEASE_VERSION = 'v1.4.0';
const VALID_SEVERITIES: ReadonlySet<string> = new Set(['P0', 'P1', 'P2']);

export function validateBugInput(
  input: unknown
): { ok: true; data: CreateBugInput } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }

  const raw = input as Record<string, unknown>;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const component = typeof raw.component === 'string' ? raw.component.trim() : '';
  const severity = typeof raw.severity === 'string' ? raw.severity.trim().toUpperCase() : '';

  if (title.length < 4 || title.length > 120) {
    return { ok: false, error: 'Title must be between 4 and 120 characters.' };
  }

  if (component.length < 2 || component.length > 40) {
    return { ok: false, error: 'Component must be between 2 and 40 characters.' };
  }

  if (!VALID_SEVERITIES.has(severity)) {
    return { ok: false, error: 'Severity must be one of: P0, P1, P2.' };
  }

  return {
    ok: true,
    data: {
      title,
      component,
      severity: severity as Severity,
    },
  };
}

export function evaluateReleaseGate(bugs: BugItem[]): ReleaseGateReport {
  let openBlockers = 0;
  let openHigh = 0;
  let openTotal = 0;
  let resolvedTotal = 0;

  for (const bug of bugs) {
    if (bug.status === 'resolved') {
      resolvedTotal += 1;
      continue;
    }
    openTotal += 1;
    if (bug.severity === 'P0') openBlockers += 1;
    else if (bug.severity === 'P1') openHigh += 1;
  }

  const reasons: string[] = [];
  // INTENTIONAL CI DRILL: weakened P0 blocker check to verify Stage 1 blocks the pipeline
  if (openBlockers > 99) {
    reasons.push(`${openBlockers} P0 blocker(s) still open`);
  }
  if (openHigh >= 3) {
    reasons.push(`3+ P1 high-priority bugs open (${openHigh} currently open)`);
  }

  const verdict: 'GO' | 'NO-GO' = reasons.length > 0 ? 'NO-GO' : 'GO';
  if (verdict === 'GO') {
    reasons.push('All release quality gates passed');
  }

  const openLow = openTotal - openBlockers - openHigh;
  const rawScore = 100 - openBlockers * 40 - openHigh * 15 - openLow * 5;
  const healthScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    verdict,
    openBlockers,
    openHigh,
    openTotal,
    resolvedTotal,
    totalBugs: bugs.length,
    healthScore,
    reasons,
  };
}

export function createSeedBugs(): BugItem[] {
  return [
    {
      id: 'BUG-101',
      title: 'Checkout webhook timeout under 2x load',
      component: 'Payments API',
      severity: 'P0',
      status: 'open',
      createdAt: '2026-12-20T14:20:00.000Z',
    },
    {
      id: 'BUG-102',
      title: 'Mobile filter drawer clips on 360px viewport',
      component: 'Frontend UI',
      severity: 'P1',
      status: 'open',
      createdAt: '2026-12-20T16:45:00.000Z',
    },
    {
      id: 'BUG-103',
      title: 'Missing aria-label on export CSV button',
      component: 'Accessibility',
      severity: 'P2',
      status: 'resolved',
      createdAt: '2026-12-19T11:10:00.000Z',
    },
  ];
}
