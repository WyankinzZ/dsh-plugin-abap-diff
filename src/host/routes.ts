import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DiffDetailResponse, ReconcileSummary, TrackingSession } from '../shared/types.ts';
import type { ReconcileOptions } from './sap-reconcile.ts';
import type { SessionStore } from './session-store.ts';

export const ROUTE_PREFIX = '/dsh-abap-diff';
const MAX_BODY_BYTES = 1024 * 1024;

export type AdmissionGate = (req: IncomingMessage) => number | undefined;

export interface AbapDiffHttpHandlerOptions {
  admitRequest?: AdmissionGate;
  reconcileSession?: (
    sessionId: string,
    options: ReconcileOptions,
  ) => Promise<{ summary: ReconcileSummary; session: TrackingSession } | null>;
  getLiveDriftDiff?: (sessionId: string, filePath: string) => Promise<DiffDetailResponse | null>;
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

      if (method === 'GET' && pathPart === 'events') {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        });

        let closed = false;
        let lastSentAt = 0;
        let throttleTimer: ReturnType<typeof setTimeout> | null = null;

        const pushNow = async () => {
          if (closed || res.destroyed || res.writableEnded) return;
          lastSentAt = Date.now();
          try {
            const summary = await store.getStateSummary();
            if (!closed && !res.destroyed && !res.writableEnded) {
              res.write(`event: update\ndata: ${JSON.stringify(summary)}\n\n`);
            }
          } catch {
            // ignore transient SSE push error
          }
        };

        const schedulePush = () => {
          if (closed || res.destroyed || res.writableEnded) return;
          const elapsed = Date.now() - lastSentAt;
          if (elapsed >= 120) {
            if (throttleTimer) {
              clearTimeout(throttleTimer);
              throttleTimer = null;
            }
            void pushNow();
            return;
          }
          if (!throttleTimer) {
            throttleTimer = setTimeout(() => {
              throttleTimer = null;
              void pushNow();
            }, 120 - elapsed);
            throttleTimer.unref?.();
          }
        };

        void pushNow();
        const unsubscribe = store.subscribe(schedulePush);
        const heartbeat = setInterval(() => {
          if (closed || res.destroyed || res.writableEnded) return;
          res.write(': ping\n\n');
        }, 25_000);
        heartbeat.unref?.();

        const cleanup = () => {
          closed = true;
          if (throttleTimer) {
            clearTimeout(throttleTimer);
            throttleTimer = null;
          }
          clearInterval(heartbeat);
          unsubscribe();
        };
        req.on('close', cleanup);
        res.on('close', cleanup);
        return;
      }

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

      if (method === 'GET' && pathPart === 'mcp-events') {
        const limitRaw = url.searchParams.get('limit');
        const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
        const events = await store.listMcpEvents({
          dshSessionId: url.searchParams.get('dshSession') || undefined,
          serverName: url.searchParams.get('server') || undefined,
          category: url.searchParams.get('category') || undefined,
          status: url.searchParams.get('status') || undefined,
          trackingSessionId: url.searchParams.get('trackingSession') || undefined,
          q: url.searchParams.get('q') || undefined,
          limit: Number.isFinite(limit) ? limit : undefined,
        });
        sendJson(res, 200, { events });
        return;
      }

      if (method === 'POST' && pathPart === 'mcp-events/clear') {
        const result = await store.clearMcpEvents();
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'storage') {
        const stats = await store.getStorageStats();
        sendJson(res, 200, { stats });
        return;
      }

      if (method === 'POST' && pathPart === 'storage/gc') {
        const result = await store.runRepoGc();
        sendJson(res, 200, result);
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
        const patch: {
          autoStart?: boolean;
          maxSessions?: number;
          monitorMcp?: boolean;
          maxMcpEvents?: number;
        } = {};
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
        if (body.monitorMcp !== undefined) {
          if (typeof body.monitorMcp !== 'boolean') {
            sendJson(res, 400, { error: 'monitorMcp must be a boolean' });
            return;
          }
          patch.monitorMcp = body.monitorMcp;
        }
        if (body.maxMcpEvents !== undefined) {
          if (
            typeof body.maxMcpEvents !== 'number' ||
            !Number.isFinite(body.maxMcpEvents) ||
            body.maxMcpEvents < 10
          ) {
            sendJson(res, 400, { error: 'maxMcpEvents must be a number >= 10' });
            return;
          }
          patch.maxMcpEvents = body.maxMcpEvents;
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

      const exportMatch = /^sessions\/([^/]+)\/export$/.exec(pathPart);
      if (method === 'GET' && exportMatch) {
        const id = decodeURIComponent(exportMatch[1]);
        const format = url.searchParams.get('format') === 'patch' ? 'patch' : 'markdown';
        const turn = url.searchParams.get('turn') ?? 'all';
        const dshSessionId = url.searchParams.get('dshSession') || undefined;
        const result = await store.buildSessionExport(id, format, { turn, dshSessionId });
        if (!result) {
          sendJson(res, 404, { error: 'Session not found' });
          return;
        }
        if (url.searchParams.get('download') === '1') {
          res.writeHead(200, {
            'content-type': result.contentType,
            'content-disposition': `attachment; filename="${result.filename}"`,
            'cache-control': 'no-cache, no-store',
          });
          res.end(result.content);
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      const reconcileMatch = /^sessions\/([^/]+)\/reconcile$/.exec(pathPart);
      if (method === 'POST' && reconcileMatch) {
        if (typeof options.reconcileSession !== 'function') {
          sendJson(res, 501, { error: 'SAP live reconcile is not configured' });
          return;
        }
        const id = decodeURIComponent(reconcileMatch[1]);
        const raw = await readBody(req);
        let opts: ReconcileOptions = {};
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw) as Record<string, unknown>;
            if (typeof body.checkInactive === 'boolean') opts.checkInactive = body.checkInactive;
            if (typeof body.checkDrift === 'boolean') opts.checkDrift = body.checkDrift;
            if (typeof body.filePath === 'string' && body.filePath.trim()) {
              opts.filePath = body.filePath.trim();
            }
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const result = await options.reconcileSession(id, opts);
        if (!result) {
          sendJson(res, 404, { error: 'Session not found' });
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      const liveDriftMatch = /^sessions\/([^/]+)\/live-drift$/.exec(pathPart);
      if (method === 'GET' && liveDriftMatch) {
        if (typeof options.getLiveDriftDiff !== 'function') {
          sendJson(res, 501, { error: 'SAP live drift is not configured' });
          return;
        }
        const id = decodeURIComponent(liveDriftMatch[1]);
        const filePath = url.searchParams.get('file') ?? '';
        if (!filePath) {
          sendJson(res, 400, { error: 'Missing required query parameter: file' });
          return;
        }
        const diff = await options.getLiveDriftDiff(id, filePath);
        if (!diff) {
          sendJson(res, 404, { error: 'Live drift target not found for session/file' });
          return;
        }
        sendJson(res, 200, { diff });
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
