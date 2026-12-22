import {
  createSeedBugs,
  evaluateReleaseGate,
  validateBugInput,
  type BugItem,
  type BugStatus,
  type ReleaseGateReport,
  type Severity,
} from '../shared/gatekeeper.js';

type FilterMode = 'all' | 'open' | 'resolved' | 'P0';

const STORAGE_KEY = 'qa-release-tracker-bugs-v1';

const modeBadge = document.getElementById('mode-badge') as HTMLElement;
const gateBanner = document.getElementById('gate-banner') as HTMLElement;
const gateVerdict = document.getElementById('gate-verdict') as HTMLElement;
const gateReasons = document.getElementById('gate-reasons') as HTMLUListElement;
const kpiP0 = document.getElementById('kpi-p0') as HTMLElement;
const kpiOpen = document.getElementById('kpi-open') as HTMLElement;
const kpiResolved = document.getElementById('kpi-resolved') as HTMLElement;
const kpiScore = document.getElementById('kpi-score') as HTMLElement;
const bugList = document.getElementById('bug-list') as HTMLElement;
const bugForm = document.getElementById('bug-form') as HTMLFormElement;
const inputTitle = document.getElementById('input-title') as HTMLInputElement;
const inputComponent = document.getElementById('input-component') as HTMLInputElement;
const inputSeverity = document.getElementById('input-severity') as HTMLSelectElement;
const formError = document.getElementById('form-error') as HTMLElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const filterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.filter-btn'));

let useStaticFallback = false;
let bugs: BugItem[] = [];
let gate: ReleaseGateReport = evaluateReleaseGate([]);
let activeFilter: FilterMode = 'all';

function setMode(staticMode: boolean): void {
  useStaticFallback = staticMode;
  if (staticMode) {
    modeBadge.textContent = 'STATIC DEMO';
    modeBadge.dataset.mode = 'static';
  } else {
    modeBadge.textContent = 'API LIVE';
    modeBadge.dataset.mode = 'api';
  }
}

function showFormError(msg: string | null): void {
  if (!msg) {
    formError.hidden = true;
    formError.textContent = '';
    return;
  }
  formError.textContent = msg;
  formError.hidden = false;
}

function loadLocalBugs(): BugItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BugItem[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage issues
  }
  const seed = createSeedBugs();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  return seed;
}

function saveLocalBugs(list: BugItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage issues
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Non-JSON response from server');
  }
  const data = await res.json();
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

async function loadState(): Promise<void> {
  try {
    const data = await fetchJson<{ bugs: BugItem[]; gate: ReleaseGateReport }>('/api/release-gate');
    bugs = data.bugs;
    gate = data.gate;
    setMode(false);
  } catch {
    bugs = loadLocalBugs();
    gate = evaluateReleaseGate(bugs);
    setMode(true);
  }
  render();
}

function render(): void {
  gateBanner.dataset.verdict = gate.verdict;
  gateVerdict.textContent =
    gate.verdict === 'GO' ? 'GO — READY TO SHIP' : 'NO-GO — BLOCKED';

  gateReasons.innerHTML = '';
  for (const reason of gate.reasons) {
    const li = document.createElement('li');
    li.textContent = reason;
    gateReasons.appendChild(li);
  }

  kpiP0.textContent = String(gate.openBlockers);
  kpiOpen.textContent = String(gate.openTotal);
  kpiResolved.textContent = String(gate.resolvedTotal);
  kpiScore.textContent = `${gate.healthScore}%`;

  const counts: Record<FilterMode, number> = {
    all: bugs.length,
    open: bugs.filter((b) => b.status === 'open').length,
    resolved: bugs.filter((b) => b.status === 'resolved').length,
    P0: bugs.filter((b) => b.severity === 'P0').length,
  };
  const labels: Record<FilterMode, string> = {
    all: `All (${counts.all})`,
    open: `Open (${counts.open})`,
    resolved: `Resolved (${counts.resolved})`,
    P0: `P0 Only (${counts.P0})`,
  };
  for (const btn of filterButtons) {
    const mode = (btn.dataset.filter as FilterMode) || 'all';
    btn.classList.toggle('active', mode === activeFilter);
    btn.textContent = labels[mode];
  }

  const filtered = bugs.filter((b) => {
    if (activeFilter === 'open') return b.status === 'open';
    if (activeFilter === 'resolved') return b.status === 'resolved';
    if (activeFilter === 'P0') return b.severity === 'P0';
    return true;
  });

  bugList.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No bugs match this filter.';
    bugList.appendChild(empty);
    return;
  }

  for (const bug of filtered) {
    const row = document.createElement('article');
    row.className = 'bug-row';
    row.dataset.status = bug.status;
    row.dataset.testid = `bug-row-${bug.id}`;

    const main = document.createElement('div');
    main.className = 'bug-main';

    const meta = document.createElement('div');
    meta.className = 'bug-meta';

    const idSpan = document.createElement('span');
    idSpan.className = 'bug-id';
    idSpan.textContent = bug.id;

    const sevSpan = document.createElement('span');
    sevSpan.className = `sev-pill sev-${bug.severity}`;
    sevSpan.textContent = bug.severity;

    const statusSpan = document.createElement('span');
    statusSpan.className = `status-pill status-${bug.status}`;
    statusSpan.textContent = bug.status;

    meta.append(idSpan, sevSpan, statusSpan);

    const titleEl = document.createElement('div');
    titleEl.className = 'bug-title';
    titleEl.textContent = bug.title;

    const compEl = document.createElement('div');
    compEl.className = 'bug-comp';
    compEl.textContent = bug.component;

    main.append(meta, titleEl, compEl);

    const actions = document.createElement('div');
    actions.className = 'bug-actions';

    const nextStatus: BugStatus = bug.status === 'open' ? 'resolved' : 'open';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = bug.status === 'open' ? 'btn btn-resolve' : 'btn btn-ghost';
    toggleBtn.dataset.testid = `toggle-${bug.id}`;
    toggleBtn.textContent = bug.status === 'open' ? 'Resolve' : 'Reopen';
    toggleBtn.addEventListener('click', () => {
      void handleToggle(bug.id, nextStatus);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger';
    delBtn.dataset.testid = `delete-${bug.id}`;
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => {
      void handleDelete(bug.id);
    });

    actions.append(toggleBtn, delBtn);
    row.append(main, actions);
    bugList.appendChild(row);
  }
}

async function handleToggle(id: string, status: BugStatus): Promise<void> {
  if (useStaticFallback) {
    bugs = bugs.map((b) => (b.id === id ? { ...b, status } : b));
    gate = evaluateReleaseGate(bugs);
    saveLocalBugs(bugs);
    render();
    return;
  }

  try {
    const data = await fetchJson<{ bug: BugItem; gate: ReleaseGateReport }>(
      `/api/bugs/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      }
    );
    bugs = bugs.map((b) => (b.id === id ? data.bug : b));
    gate = data.gate;
    render();
  } catch (err) {
    showFormError(err instanceof Error ? err.message : 'Failed to update bug.');
  }
}

async function handleDelete(id: string): Promise<void> {
  if (useStaticFallback) {
    bugs = bugs.filter((b) => b.id !== id);
    gate = evaluateReleaseGate(bugs);
    saveLocalBugs(bugs);
    render();
    return;
  }

  try {
    const data = await fetchJson<{ deletedId: string; gate: ReleaseGateReport }>(
      `/api/bugs/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    bugs = bugs.filter((b) => b.id !== data.deletedId);
    gate = data.gate;
    render();
  } catch (err) {
    showFormError(err instanceof Error ? err.message : 'Failed to delete bug.');
  }
}

bugForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showFormError(null);

  const payload = {
    title: inputTitle.value,
    component: inputComponent.value,
    severity: inputSeverity.value as Severity,
  };

  if (useStaticFallback) {
    const validation = validateBugInput(payload);
    if (!validation.ok) {
      showFormError(validation.error);
      return;
    }
    const maxNum = bugs.reduce((acc, b) => {
      const n = Number(b.id.replace('BUG-', ''));
      return Number.isFinite(n) && n > acc ? n : acc;
    }, 103);
    const created: BugItem = {
      id: `BUG-${maxNum + 1}`,
      title: validation.data.title,
      component: validation.data.component,
      severity: validation.data.severity,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    bugs = [created, ...bugs];
    gate = evaluateReleaseGate(bugs);
    saveLocalBugs(bugs);
    bugForm.reset();
    render();
    return;
  }

  try {
    const data = await fetchJson<{ bug: BugItem; gate: ReleaseGateReport }>('/api/bugs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    bugs = [data.bug, ...bugs];
    gate = data.gate;
    bugForm.reset();
    render();
  } catch (err) {
    showFormError(err instanceof Error ? err.message : 'Failed to create bug.');
  }
});

btnReset.addEventListener('click', async () => {
  showFormError(null);
  if (useStaticFallback) {
    bugs = createSeedBugs();
    gate = evaluateReleaseGate(bugs);
    saveLocalBugs(bugs);
    render();
    return;
  }

  try {
    const data = await fetchJson<{ bugs: BugItem[]; gate: ReleaseGateReport }>('/api/reset', {
      method: 'POST',
    });
    bugs = data.bugs;
    gate = data.gate;
    render();
  } catch (err) {
    showFormError(err instanceof Error ? err.message : 'Failed to reset demo.');
  }
});

for (const btn of filterButtons) {
  btn.addEventListener('click', () => {
    activeFilter = (btn.dataset.filter as FilterMode) || 'all';
    render();
  });
}

void loadState();
