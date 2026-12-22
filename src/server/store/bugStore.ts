import {
  createSeedBugs,
  type BugItem,
  type BugStatus,
  type CreateBugInput,
} from '../../shared/gatekeeper.js';

export class BugStore {
  private bugs: BugItem[] = [];
  private nextNum = 104;

  constructor() {
    this.reset();
  }

  public list(): BugItem[] {
    return this.bugs.map((b) => ({ ...b }));
  }

  public getById(id: string): BugItem | undefined {
    const found = this.bugs.find((b) => b.id === id);
    return found ? { ...found } : undefined;
  }

  public create(input: CreateBugInput): BugItem {
    const id = `BUG-${this.nextNum}`;
    this.nextNum += 1;
    const item: BugItem = {
      id,
      title: input.title,
      component: input.component,
      severity: input.severity,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.bugs.unshift(item);
    return { ...item };
  }

  public updateStatus(id: string, status: BugStatus): BugItem | undefined {
    const found = this.bugs.find((b) => b.id === id);
    if (!found) return undefined;
    found.status = status;
    return { ...found };
  }

  public remove(id: string): boolean {
    const idx = this.bugs.findIndex((b) => b.id === id);
    if (idx === -1) return false;
    this.bugs.splice(idx, 1);
    return true;
  }

  public reset(): BugItem[] {
    this.bugs = createSeedBugs();
    this.nextNum = 104;
    return this.list();
  }
}
