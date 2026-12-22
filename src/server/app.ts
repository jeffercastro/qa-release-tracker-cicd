import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {
  RELEASE_VERSION,
  evaluateReleaseGate,
  validateBugInput,
  type BugStatus,
} from '../shared/gatekeeper.js';
import { BugStore } from './store/bugStore.js';

const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(
  req: http.IncomingMessage
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        aborted = true;
        resolve({ ok: false, error: 'Request body exceeds 64KB limit.' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({ ok: false, error: 'Empty JSON body.' });
        return;
      }
      try {
        resolve({ ok: true, data: JSON.parse(raw) });
      } catch {
        resolve({ ok: false, error: 'Malformed JSON body.' });
      }
    });

    req.on('error', () => {
      if (!aborted) {
        resolve({ ok: false, error: 'Failed to read request body.' });
      }
    });
  });
}

function serveStaticFile(staticDir: string, pathname: string, res: http.ServerResponse): void {
  const resolvedRoot = path.resolve(staticDir);
  const safePath = pathname === '/' ? '/index.html' : pathname;
  let filePath = path.resolve(resolvedRoot, `.${safePath}`);

  if (!filePath.startsWith(resolvedRoot)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(resolvedRoot, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Frontend bundle not found. Run npm run build.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
}

export function createApp(store = new BugStore(), staticDir?: string): http.Server {
  return http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'qa-release-tracker',
        version: '1.4.0',
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/release-gate') {
      const bugs = store.list();
      sendJson(res, 200, {
        release: RELEASE_VERSION,
        gate: evaluateReleaseGate(bugs),
        bugs,
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/reset') {
      const bugs = store.reset();
      sendJson(res, 200, {
        release: RELEASE_VERSION,
        gate: evaluateReleaseGate(bugs),
        bugs,
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/bugs') {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, { error: parsed.error });
        return;
      }
      const validation = validateBugInput(parsed.data);
      if (!validation.ok) {
        sendJson(res, 400, { error: validation.error });
        return;
      }
      const bug = store.create(validation.data);
      const bugs = store.list();
      sendJson(res, 201, {
        bug,
        gate: evaluateReleaseGate(bugs),
      });
      return;
    }

    const bugMatch = pathname.match(/^\/api\/bugs\/([^/]+)$/);
    if (bugMatch && method === 'PATCH') {
      const id = decodeURIComponent(bugMatch[1]);
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, { error: parsed.error });
        return;
      }
      const rawStatus =
        parsed.data && typeof parsed.data === 'object'
          ? (parsed.data as Record<string, unknown>).status
          : undefined;

      if (rawStatus !== 'open' && rawStatus !== 'resolved') {
        sendJson(res, 400, { error: 'Status must be "open" or "resolved".' });
        return;
      }

      const updated = store.updateStatus(id, rawStatus as BugStatus);
      if (!updated) {
        sendJson(res, 404, { error: `Bug ${id} not found.` });
        return;
      }

      sendJson(res, 200, {
        bug: updated,
        gate: evaluateReleaseGate(store.list()),
      });
      return;
    }

    if (bugMatch && method === 'DELETE') {
      const id = decodeURIComponent(bugMatch[1]);
      const deleted = store.remove(id);
      if (!deleted) {
        sendJson(res, 404, { error: `Bug ${id} not found.` });
        return;
      }
      sendJson(res, 200, {
        deletedId: id,
        gate: evaluateReleaseGate(store.list()),
      });
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'API route not found.' });
      return;
    }

    if (staticDir) {
      serveStaticFile(staticDir, pathname, res);
      return;
    }

    sendJson(res, 404, { error: 'Not found.' });
  });
}
