import type { TrackingSessionSummary } from './types.ts';

/** Returns true when a tracking session recorded at least one changed ABAP object. */
export function hasSessionChanges(session: Pick<TrackingSessionSummary, 'filesCount' | 'additions' | 'deletions'>): boolean {
  return session.filesCount > 0 || session.additions > 0 || session.deletions > 0;
}

/**
 * Filters sessions for the selector dropdown.
 * When `onlyWithChanges` is true, empty closed sessions are hidden while
 * an active recording session stays visible so live tracking remains reachable.
 */
export function filterVisibleSessions(
  sessions: TrackingSessionSummary[],
  onlyWithChanges: boolean,
): TrackingSessionSummary[] {
  if (!onlyWithChanges) return sessions;
  return sessions.filter((session) => session.status === 'recording' || hasSessionChanges(session));
}

export function countEmptyClosedSessions(sessions: TrackingSessionSummary[]): number {
  return sessions.filter((session) => session.status === 'closed' && !hasSessionChanges(session)).length;
}

export function resolveSelectedSessionId(
  visibleSessions: TrackingSessionSummary[],
  currentSelectedId: string | null,
  activeSessionId: string | null | undefined,
): string | null {
  if (currentSelectedId && visibleSessions.some((session) => session.id === currentSelectedId)) {
    return currentSelectedId;
  }
  if (activeSessionId && visibleSessions.some((session) => session.id === activeSessionId)) {
    return activeSessionId;
  }
  return visibleSessions[0]?.id ?? null;
}
