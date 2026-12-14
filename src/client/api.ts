import type {
  AbapDiffSettings,
  DiffDetailResponse,
  McpBehaviorEvent,
  ReconcileSummary,
  StorageStats,
  TrackerStateSummary,
  TrackingSession,
  TrackingSessionSummary,
} from '../shared/types.ts';

const API_BASE = '/dsh-abap-diff';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string })?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export interface McpEventsQuery {
  dshSession?: string;
  server?: string;
  category?: string;
  status?: string;
  trackingSession?: string;
  q?: string;
  limit?: number;
}

export const abapDiffApi = {
  getState: () => fetchJson<TrackerStateSummary>(`${API_BASE}/state`),
  listSessions: () => fetchJson<{ sessions: TrackingSessionSummary[] }>(`${API_BASE}/sessions`),
  getSession: (id: string) =>
    fetchJson<{ session: TrackingSession }>(`${API_BASE}/sessions/${encodeURIComponent(id)}`),
  getDiff: (id: string, filePath: string, turn: string = 'all', dshSessionId?: string) =>
    fetchJson<{ diff: DiffDetailResponse }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/diff?file=${encodeURIComponent(filePath)}&turn=${encodeURIComponent(turn)}${dshSessionId ? `&dshSession=${encodeURIComponent(dshSessionId)}` : ''}`,
    ),
  reconcileSession: (
    id: string,
    opts: { checkInactive?: boolean; checkDrift?: boolean; filePath?: string } = {},
  ) =>
    fetchJson<{ summary: ReconcileSummary; session: TrackingSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/reconcile`,
      {
        method: 'POST',
        body: JSON.stringify(opts),
      },
    ),
  getLiveDrift: (id: string, filePath: string) =>
    fetchJson<{ diff: DiffDetailResponse }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/live-drift?file=${encodeURIComponent(filePath)}`,
    ),
  exportSession: (
    id: string,
    format: 'markdown' | 'patch',
    turn: string = 'all',
    dshSessionId?: string,
  ) =>
    fetchJson<{ filename: string; contentType: string; content: string }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/export?format=${format}&turn=${encodeURIComponent(turn)}${dshSessionId ? `&dshSession=${encodeURIComponent(dshSessionId)}` : ''}`,
    ),
  listMcpEvents: (query: McpEventsQuery = {}) => {
    const params = new URLSearchParams();
    if (query.dshSession) params.set('dshSession', query.dshSession);
    if (query.server) params.set('server', query.server);
    if (query.category) params.set('category', query.category);
    if (query.status) params.set('status', query.status);
    if (query.trackingSession) params.set('trackingSession', query.trackingSession);
    if (query.q) params.set('q', query.q);
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return fetchJson<{ events: McpBehaviorEvent[] }>(
      `${API_BASE}/mcp-events${qs ? `?${qs}` : ''}`,
    );
  },
  clearMcpEvents: () =>
    fetchJson<{ removed: number }>(`${API_BASE}/mcp-events/clear`, {
      method: 'POST',
      body: '{}',
    }),
  getStorageStats: () => fetchJson<{ stats: StorageStats }>(`${API_BASE}/storage`),
  runRepoGc: () =>
    fetchJson<{ beforeBytes: number; afterBytes: number; stats: StorageStats }>(
      `${API_BASE}/storage/gc`,
      { method: 'POST', body: '{}' },
    ),
  getSettings: () => fetchJson<{ settings: AbapDiffSettings }>(`${API_BASE}/settings`),
  updateSettings: (patch: Partial<AbapDiffSettings>) =>
    fetchJson<{ settings: AbapDiffSettings }>(`${API_BASE}/settings`, {
      method: 'POST',
      body: JSON.stringify(patch),
    }),
  startSession: (title?: string) =>
    fetchJson<{ session: TrackingSession }>(`${API_BASE}/sessions/start`, {
      method: 'POST',
      body: JSON.stringify(title ? { title } : {}),
    }),
  stopSession: () =>
    fetchJson<{ session: TrackingSession | null }>(`${API_BASE}/sessions/stop`, {
      method: 'POST',
      body: '{}',
    }),
  deleteSession: (id: string) =>
    fetchJson<{ ok: boolean }>(`${API_BASE}/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  purgeEmptySessions: () =>
    fetchJson<{ removed: number }>(`${API_BASE}/sessions/purge-empty`, {
      method: 'POST',
      body: '{}',
    }),
};

// Shared reactive store powered by SSE + slow fallback polling
type StateListener = () => void;

let currentState: TrackerStateSummary | null = null;
let currentError: string | null = null;
const listeners = new Set<StateListener>();
let timer: ReturnType<typeof setTimeout> | null = null;
let eventSource: EventSource | null = null;
let sseConnected = false;
let inFlight = false;

function notify(): void {
  for (const fn of listeners) fn();
}

export async function refreshTrackerState(): Promise<TrackerStateSummary | null> {
  if (inFlight) return currentState;
  inFlight = true;
  try {
    const next = await abapDiffApi.getState();
    currentState = next;
    currentError = null;
    notify();
    return next;
  } catch (err) {
    currentError = err instanceof Error ? err.message : String(err);
    notify();
    return currentState;
  } finally {
    inFlight = false;
  }
}

function connectEventStream(): void {
  if (typeof EventSource === 'undefined' || eventSource) return;
  try {
    const es = new EventSource(`${API_BASE}/events`, { withCredentials: true });
    es.addEventListener('open', () => {
      sseConnected = true;
    });
    es.addEventListener('update', (ev: MessageEvent) => {
      sseConnected = true;
      try {
        const next = JSON.parse(String(ev.data)) as TrackerStateSummary;
        if (next && typeof next.version === 'number') {
          currentState = next;
          currentError = null;
          notify();
          return;
        }
      } catch {
        // fall through to explicit refresh
      }
      void refreshTrackerState();
    });
    es.addEventListener('error', () => {
      sseConnected = false;
    });
    eventSource = es;
  } catch {
    sseConnected = false;
  }
}

function disconnectEventStream(): void {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  sseConnected = false;
}

function scheduleNextPoll(): void {
  if (timer !== null) clearTimeout(timer);
  if (listeners.size === 0) {
    timer = null;
    return;
  }
  const interval = sseConnected
    ? 15000
    : currentState?.recording || (currentState?.runningMcpCount ?? 0) > 0
      ? 1500
      : 4000;
  timer = setTimeout(async () => {
    if (typeof document === 'undefined' || !document.hidden) {
      await refreshTrackerState();
    }
    scheduleNextPoll();
  }, interval);
}

export function subscribeTrackerState(fn: StateListener): () => void {
  listeners.add(fn);
  if (listeners.size === 1) {
    connectEventStream();
    void refreshTrackerState().then(() => scheduleNextPoll());
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      disconnectEventStream();
    }
  };
}

export function getTrackerSnapshot(): { state: TrackerStateSummary | null; error: string | null } {
  return { state: currentState, error: currentError };
}

// Lightweight focus handoff when opening workbench from a specific conversation's HeaderPill
let pendingConversationFocus: string | null = null;
const focusListeners = new Set<() => void>();

export function setPendingConversationFocus(dshSessionId?: string): void {
  pendingConversationFocus = dshSessionId ?? null;
  if (pendingConversationFocus) {
    for (const fn of focusListeners) fn();
  }
}

export function consumePendingConversationFocus(): string | null {
  const next = pendingConversationFocus;
  pendingConversationFocus = null;
  return next;
}

export function subscribeConversationFocus(fn: () => void): () => void {
  focusListeners.add(fn);
  return () => {
    focusListeners.delete(fn);
  };
}
