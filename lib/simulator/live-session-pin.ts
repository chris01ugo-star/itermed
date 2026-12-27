import { normalizeCaseLookupKey } from "@/lib/data/cases/registry-store";
import { sanitizeLiveSessionId } from "@/lib/simulator/session-id";

/**
 * In-progress CaseSession id for the open play tab.
 * React state on SimulatorClient is wiped when the client remounts (the play
 * page updates `?sessionId=` via history.replaceState, so the RSC prop stays
 * empty). This pin survives that remount for the lifetime of the tab.
 */
const memoryPins = new Map<string, string>();
const LIVE_SESSION_STORAGE_PREFIX = "aequan:live-session:";

function pinKey(caseId: string): string {
  return normalizeCaseLookupKey(caseId) || caseId.trim();
}

function storageKey(caseId: string): string {
  return `${LIVE_SESSION_STORAGE_PREFIX}${pinKey(caseId)}`;
}

/**
 * Session-storage pin only. In the browser an empty key wins over the
 * in-memory mirror, so a cleared pin cannot be resurrected after remount.
 * The mirror is used when `sessionStorage` is unavailable (SSR, private mode).
 */
export function readLiveSessionIdFromSessionStorage(caseId: string): string | undefined {
  const key = pinKey(caseId);
  if (!key) return undefined;

  if (typeof window === "undefined") {
    return sanitizeLiveSessionId(memoryPins.get(key));
  }

  try {
    const stored = sanitizeLiveSessionId(window.sessionStorage.getItem(storageKey(key)));
    if (stored) {
      memoryPins.set(key, stored);
      return stored;
    }
    memoryPins.delete(key);
    return undefined;
  } catch {
    return sanitizeLiveSessionId(memoryPins.get(key));
  }
}

export function readPinnedLiveSessionId(caseId: string): string | undefined {
  return readLiveSessionIdFromSessionStorage(caseId);
}

export function readLiveSessionIdFromLocation(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return sanitizeLiveSessionId(new URL(window.location.href).searchParams.get("sessionId"));
  } catch {
    return undefined;
  }
}

/** Drop `?sessionId=` without a Next.js navigation. */
export function clearSessionIdFromUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("sessionId")) return;
    url.searchParams.delete("sessionId");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* ignore malformed URL edge cases */
  }
}

/** True when this session id is pinned to a different case in the same tab. */
export function liveSessionPinnedToOtherCase(caseId: string, sessionId: string): boolean {
  const current = caseId.trim();
  const id = sanitizeLiveSessionId(sessionId);
  if (!current || !id) return false;

  for (const [pinnedCaseId, pinnedSessionId] of memoryPins) {
    if (
      normalizeCaseLookupKey(pinnedCaseId) !== normalizeCaseLookupKey(current) &&
      pinnedSessionId === id
    ) {
      return true;
    }
  }

  if (typeof window === "undefined") return false;
  try {
    const storage = window.sessionStorage;
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(LIVE_SESSION_STORAGE_PREFIX)) continue;
      const pinnedCaseId = key.slice(LIVE_SESSION_STORAGE_PREFIX.length);
      if (!pinnedCaseId || normalizeCaseLookupKey(pinnedCaseId) === normalizeCaseLookupKey(current)) continue;
      if (sanitizeLiveSessionId(storage.getItem(key)) === id) return true;
    }
  } catch {
    /* private mode or blocked storage */
  }
  return false;
}

/**
 * URL session for this case. A `?sessionId=` pinned to another case is ignored
 * so changing case cannot reuse the previous encounter.
 */
export function readLiveSessionIdFromLocationForCase(caseId: string): string | undefined {
  const fromUrl = readLiveSessionIdFromLocation();
  if (!fromUrl) return undefined;
  if (liveSessionPinnedToOtherCase(caseId, fromUrl)) return undefined;
  return fromUrl;
}

/** Forget the live session for this case and remove it from the address bar. */
export function resetLiveSessionForCase(caseId: string): void {
  clearPinnedLiveSessionId(caseId);
  clearSessionIdFromUrl();
}

/** Remember a live CaseSession id. Offline/registry tokens are ignored. */
export function pinLiveSessionId(
  caseId: string,
  sessionId: string | null | undefined,
): string | undefined {
  const key = pinKey(caseId);
  const id = sanitizeLiveSessionId(sessionId);
  if (!key || !id) return undefined;

  memoryPins.set(key, id);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(storageKey(key), id);
    } catch {
      /* private mode or blocked storage — memory pin still holds the id */
    }
  }
  return id;
}

export function clearPinnedLiveSessionId(caseId: string): void {
  const key = pinKey(caseId);
  if (!key) return;
  memoryPins.delete(key);
  memoryPins.delete(caseId.trim());
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(storageKey(key));
  } catch {
    /* ignore */
  }
}

/**
 * Click-time lookup. Empty values are skipped and never overwrite a later hit.
 * 1. React ref  2. sessionStorage  3. `?sessionId=`
 */
export function resolveAnchoredLiveSessionId(
  caseId: string,
  refValue?: string | null,
): string | undefined {
  return (
    sanitizeLiveSessionId(refValue) ??
    readLiveSessionIdFromSessionStorage(caseId) ??
    readLiveSessionIdFromLocationForCase(caseId)
  );
}

/**
 * First non-empty explicit candidate, then sessionStorage, then the address bar.
 * Undefined/null/"" candidates are ignored — they must not clear a known id.
 */
export function resolvePersistedLiveSessionId(
  caseId: string,
  ...candidates: Array<string | null | undefined>
): string | undefined {
  for (const candidate of candidates) {
    const id = sanitizeLiveSessionId(candidate);
    if (id) return id;
  }
  return readLiveSessionIdFromSessionStorage(caseId) ?? readLiveSessionIdFromLocationForCase(caseId);
}
