import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { BugStore } from '../../src/server/store/bugStore.js';
import type { BugItem, ReleaseGateReport } from '../../src/shared/gatekeeper.js';

let server: http.Server;
let baseUrl: string;

beforeAll(async () => {
  server = createApp(new BugStore());
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(async () => {
  await fetch(`${baseUrl}/api/reset`, { method: 'POST' });
});

describe('QA Release Tracker REST API', () => {
  it('GET /api/health returns 200 ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; version: string };
    expect(body.status).toBe('ok');
    expect(body.version).toBe('1.4.0');
  });

  it('GET /api/release-gate returns initial NO-GO with 3 seeded bugs', async () => {
    const res = await fetch(`${baseUrl}/api/release-gate`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { gate: ReleaseGateReport; bugs: BugItem[] };
    expect(body.gate.verdict).toBe('NO-GO');
    expect(body.gate.openBlockers).toBe(1);
    expect(body.bugs).toHaveLength(3);
  });

  it('POST /api/bugs creates a bug on valid input and rejects invalid payloads', async () => {
    const badRes = await fetch(`${baseUrl}/api/bugs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'ab', component: 'API', severity: 'P0' }),
    });
    expect(badRes.status).toBe(400);

    const malformedRes = await fetch(`${baseUrl}/api/bugs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    expect(malformedRes.status).toBe(400);

    const okRes = await fetch(`${baseUrl}/api/bugs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'API timeout on refund endpoint',
        component: 'Payments API',
        severity: 'P0',
      }),
    });
    expect(okRes.status).toBe(201);
    const body = (await okRes.json()) as { bug: BugItem; gate: ReleaseGateReport };
    expect(body.bug.id).toBe('BUG-104');
    expect(body.gate.openBlockers).toBe(2);
  });

  it('PATCH /api/bugs/:id flips verdict to GO and validates status / existence', async () => {
    const badStatus = await fetch(`${baseUrl}/api/bugs/BUG-101`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'archived' }),
    });
    expect(badStatus.status).toBe(400);

    const missing = await fetch(`${baseUrl}/api/bugs/BUG-999`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'resolved' }),
    });
    expect(missing.status).toBe(404);

    const res = await fetch(`${baseUrl}/api/bugs/BUG-101`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'resolved' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { bug: BugItem; gate: ReleaseGateReport };
    expect(body.bug.status).toBe('resolved');
    expect(body.gate.verdict).toBe('GO');
  });

  it('DELETE /api/bugs/:id removes the bug and returns 404 on repeat delete', async () => {
    const first = await fetch(`${baseUrl}/api/bugs/BUG-102`, { method: 'DELETE' });
    expect(first.status).toBe(200);
    const body = (await first.json()) as { deletedId: string };
    expect(body.deletedId).toBe('BUG-102');

    const second = await fetch(`${baseUrl}/api/bugs/BUG-102`, { method: 'DELETE' });
    expect(second.status).toBe(404);
  });
});
