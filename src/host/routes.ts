import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SessionStore } from './session-store.ts';

export const ROUTE_PREFIX = '/dsh-abap-diff';
const MAX_BODY_BYTES = 1024 * 1024;

export type AdmissionGate = (req: IncomingMessage) => number | undefined;

export interface AbapDiffHttpHandlerOptions {
  admitRequest?: AdmissionGate;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-cache, no-store',
  });
  res.end(body);
}

export function createAbapDiffHttpHandler(
  store: SessionStore,
  options: AbapDiffHttpHandlerOptions = {},
) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      // Fail closed unless the host admission gate explicitly admits the request.
      let rejection: number | undefined;
      if (typeof options.admitRequest !== 'function') {
        rejection = 403;
      } else {
        try {
          rejection = options.admitRequest(req);
        } catch {
          rejection = 403;
        }
      }
      if (typeof rejection === 'number') {
        const message =
          rejection === 401
            ? 'DSH login required'
            : rejection === 503
              ? 'DSH connection service unavailable'
              : 'Forbidden';
        sendJson(res, rejection, { error: message });
        return;
      }

      const method = (req.method ?? 'GET').toUpperCase();
      const url = new URL(req.url ?? '/', 'http://localhost');
      const pathPart = url.pathname.startsWith(ROUTE_PREFIX)
        ? url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+/, '')
        : url.pathname.replace(/^\/+/, '');

      if (method === 'GET' && (pathPart === '' || pathPart === 'state')) {
        const state = await store.getStateSummary();
        sendJson(res, 200, state);
        return;
      }

      if (method === 'GET' && pathPart === 'sessions') {
        const sessions = await store.listSessions();
        sendJson(res, 200, { sessions });
        return;
      }

      if (method === 'GET' && pathPart === 'settings') {
        await store.init();
        sendJson(res, 200, { settings: store.getSettings() });
        return;
      }

      if (method === 'POST' && pathPart === 'settings') {
        const raw = await readBody(req);
        let body: Record<string, unknown> = {};
        if (raw.trim()) {
          try {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              sendJson(res, 400, { error: 'Settings body must be a JSON object' });
              return;
            }
            body = parsed as Record<string, unknown>;
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const patch: { autoStart?: boolean; maxSessions?: number } = {};
        if (body.autoStart !== undefined) {
          if (typeof body.autoStart !== 'boolean') {
            sendJson(res, 400, { error: 'autoStart must be a boolean' });
            return;
          }
          patch.autoStart = body.autoStart;
        }
        if (body.maxSessions !== undefined) {
          if (
            typeof body.maxSessions !== 'number' ||
            !Number.isFinite(body.maxSessions) ||
            body.maxSessions < 0
          ) {
            sendJson(res, 400, { error: 'maxSessions must be a non-negative number' });
            return;
          }
          patch.maxSessions = body.maxSessions;
        }
        const settings = await store.updateSettings(patch);
        sendJson(res, 200, { settings });
        return;
      }

      if (method === 'POST' && pathPart === 'sessions/start') {
        const raw = await readBody(req);
        let title: string | undefined;
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw) as { title?: unknown };
            if (typeof body?.title === 'string') title = body.title;
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const session = await store.startSession(title);
        sendJson(res, 200, { session });
        return;
      }

      if (method === 'POST' && pathPart === 'sessions/stop') {
        const session = await store.stopSession();
        sendJson(res, 200, { session });
        return;
      }

      if (method === 'POST' && pathPart === 'sessions/purge-empty') {
        const result = await store.purgeEmptySessions();
        sendJson(res, 200, result);
        return;
      }

      const diffMatch = /^sessions\/([^/]+)\/diff$/.exec(pathPart);
      if (method === 'GET' && diffMatch) {
        const id = decodeURIComponent(diffMatch[1]);
        const filePath = url.searchParams.get('file') ?? '';
        const turn = url.searchParams.get('turn') ?? 'all';
        const dshSession = url.searchParams.get('dshSession') || undefined;
        if (!filePath) {
          sendJson(res, 400, { error: 'Missing required query parameter: file' });
          return;
        }
        const diff = await store.getDiffDetail(id, filePath, turn, dshSession);
        if (!diff) {
          sendJson(res, 404, { error: 'Diff not found for session/file' });
          return;
        }
        sendJson(res, 200, { diff });
        return;
      }

      const sessionMatch = /^sessions\/([^/]+)$/.exec(pathPart);
      if (sessionMatch) {
        const id = decodeURIComponent(sessionMatch[1]);
        if (method === 'GET') {
          const session = await store.getSession(id);
          if (!session) {
            sendJson(res, 404, { error: 'Session not found' });
            return;
          }
          sendJson(res, 200, { session });
          return;
        }
        if (method === 'DELETE') {
          const deleted = await store.deleteSession(id);
          if (!deleted) {
            sendJson(res, 404, { error: 'Session not found' });
            return;
          }
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      sendJson(res, 404, { error: `Unknown route: ${method} ${url.pathname}` });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  };
}
