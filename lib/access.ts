import { prisma } from "./prisma";
import { isDevAuthBypass } from "./require-user";
import { visibleCasesWhere } from "./access-queries";
import {
  assertCanAccessBundle,
  gateToResponse,
  hasActiveSubscription,
} from "./billing/access-gate";
import { getUserBillingProfile, type UserBillingProfile } from "./billing/user-billing";
import { countSimulationsStartedAllTime } from "@/lib/billing/daily-sim-quota";
import { getCaseById } from "@/lib/data/cases/registry";
import {
  isKnowledgeBaseCaseIdShape,
  isRegisteredCaseId,
  knowledgeBaseIdCandidates,
  normalizeCaseLookupKey,
} from "@/lib/data/cases/registry-store";
import { isOfflineSessionId, sanitizeLiveSessionId } from "@/lib/simulator/session-id";

export { attachableCasesWhere, visibleCasesWhere } from "./access-queries";

/** True when a ClinicalCase row exists and has been withdrawn from the catalog. */
export async function isRetiredClinicalCase(caseId: string): Promise<boolean> {
  const ids = knowledgeBaseIdCandidates(caseId);
  if (ids.length === 0) return false;
  try {
    const row = await prisma.clinicalCase.findFirst({
      where: { id: { in: ids } },
      select: { isActive: true },
    });
    return row?.isActive === false;
  } catch {
    return false;
  }
}

export async function userCanPlayCase(userId: string, caseId: string): Promise<boolean> {
  if (isDevAuthBypass()) return true;
  if (await isRetiredClinicalCase(caseId)) return false;
  const normalized = normalizeCaseLookupKey(caseId);
  // Gold-standard Prassi registry cases are always playable for authenticated users.
  if (isRegisteredCaseId(caseId) || isRegisteredCaseId(normalized)) return true;
  if (await getCaseById(caseId)) return true;
  // A withdrawn knowledge-base id must not reopen from a leftover ClinicalCase row.
  if (isKnowledgeBaseCaseIdShape(caseId) || isKnowledgeBaseCaseIdShape(normalized)) return false;

  try {
    const ids = knowledgeBaseIdCandidates(caseId);
    if (ids.length === 0) return false;
    const n = await prisma.clinicalCase.count({
      where: {
        id: { in: ids },
        ...visibleCasesWhere(userId),
      },
    });
    return n > 0;
  } catch {
    // Fail-open for authored registry cases if DB is unreachable.
    return isRegisteredCaseId(caseId) || isRegisteredCaseId(normalized);
  }
}

/** Returns a billing-aware HTTP response when case access is denied; null if allowed. */
export async function assertUserCanPlayCase(
  userId: string,
  caseId: string,
  options?: { profile?: UserBillingProfile | null },
): Promise<Response | null> {
  if (isDevAuthBypass()) return null;

  if (await isRetiredClinicalCase(caseId)) {
    return new Response(
      JSON.stringify({
        error: "Questo caso non è disponibile o non è più attivo.",
        code: "CASE_NOT_VISIBLE",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  if (isRegisteredCaseId(caseId) || (await getCaseById(caseId))) {
    return null;
  }
  if (isKnowledgeBaseCaseIdShape(caseId)) {
    return new Response(
      JSON.stringify({
        error: "Questo caso non è disponibile o non è più attivo.",
        code: "CASE_NOT_VISIBLE",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  const clinicalCase = await prisma.clinicalCase.findFirst({
    where: { id: { in: knowledgeBaseIdCandidates(caseId) }, ...visibleCasesWhere(userId) },
    select: { id: true, caseBundleId: true },
  });

  if (!clinicalCase) {
    return new Response(
      JSON.stringify({
        error: "Questo caso non è disponibile o non è più attivo.",
        code: "CASE_NOT_VISIBLE",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  if (!clinicalCase.caseBundleId) return null;

  const profile =
    options && "profile" in options ? options.profile : await getUserBillingProfile(userId);
  if (!profile) {
    return new Response(
      JSON.stringify({
        error: "Profilo utente non trovato.",
        code: "USER_NOT_FOUND",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  const bundleGate = assertCanAccessBundle(profile, clinicalCase.caseBundleId, {
    lifetimeUsed: await countSimulationsStartedAllTime(userId),
  });
  if (!bundleGate.allowed) {
    return gateToResponse(bundleGate);
  }

  return null;
}

export { hasActiveSubscription };

export async function userCanManageCase(userId: string, caseId: string): Promise<boolean> {
  const n = await prisma.clinicalCase.count({
    where: { id: caseId, createdById: userId },
  });
  return n > 0;
}

export async function verifyLiveSessionOwner(
  sessionId: string,
  userId: string,
): Promise<boolean> {
  if (isDevAuthBypass()) return true;
  // Offline / registry tokens are not Prisma CaseSession rows.
  if (isOfflineSessionId(sessionId)) return false;

  try {
    const row = await prisma.caseSession.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });
    return row?.userId === userId;
  } catch {
    return false;
  }
}

export function caseIdsReferToSameCase(left: string, right: string): boolean {
  if (left === right) return true;
  const a = normalizeCaseLookupKey(left);
  const b = normalizeCaseLookupKey(right);
  if (a && b && a === b) return true;
  const leftIds = new Set(knowledgeBaseIdCandidates(left));
  const rightIds = new Set(knowledgeBaseIdCandidates(right));
  for (const id of leftIds) {
    if (rightIds.has(id)) return true;
  }
  return leftIds.has(right) || rightIds.has(left);
}

/**
 * Strict IDOR guard: the caller must own the live Prisma CaseSession.
 * Offline/registry tokens and missing session ids are denied.
 */
export async function authorizeOwnedLiveSession(params: {
  userId: string;
  sessionId?: string | null;
  expectedCaseId?: string | null;
}): Promise<
  | { ok: true; liveSessionId: string; caseId: string }
  | { ok: false; status: 400 | 403; error: string; code: string }
> {
  const raw = params.sessionId?.trim() ?? "";
  if (!raw) {
    return { ok: false, status: 400, error: "sessionId required", code: "SESSION_REQUIRED" };
  }

  const liveSessionId = sanitizeLiveSessionId(raw);
  if (!liveSessionId) {
    return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_SESSION" };
  }

  try {
    const row = await prisma.caseSession.findUnique({
      where: { id: liveSessionId },
      select: { userId: true, caseId: true },
    });
    if (!row || row.userId !== params.userId) {
      return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_SESSION" };
    }
    const expected = params.expectedCaseId?.trim();
    if (expected && !caseIdsReferToSameCase(expected, row.caseId)) {
      return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_CASE" };
    }
    return { ok: true, liveSessionId, caseId: row.caseId };
  } catch {
    return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_SESSION" };
  }
}

export type SimulationAccessResult =
  | { ok: true; liveSessionId?: string; caseId?: string }
  | { ok: false; status: 400 | 403; error: string; code: string };

/**
 * Same IDOR rules as `authorizeSimulationAction`, using a CaseSession row the
 * caller already loaded. Avoids a second read on the chat hot path.
 */
export function accessFromLoadedSession(params: {
  userId: string;
  rawSessionId: string;
  expectedCaseId?: string | null;
  session: { userId: string; caseId: string } | null;
}): SimulationAccessResult {
  if (isDevAuthBypass()) {
    return {
      ok: true,
      liveSessionId: sanitizeLiveSessionId(params.rawSessionId),
      caseId: params.expectedCaseId?.trim() || params.session?.caseId || undefined,
    };
  }

  const rawSession = params.rawSessionId.trim();
  const liveSessionId = sanitizeLiveSessionId(rawSession);
  const caseIdRaw = params.expectedCaseId?.trim() || undefined;

  if (rawSession && !liveSessionId && !isOfflineSessionId(rawSession)) {
    return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_SESSION" };
  }

  if (liveSessionId) {
    const row = params.session;
    if (!row || row.userId !== params.userId) {
      return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_SESSION" };
    }
    // Owned live sessions stay playable when the client omits caseId.
    // An explicit caseId for a different case is rejected.
    if (caseIdRaw && !caseIdsReferToSameCase(caseIdRaw, row.caseId)) {
      return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_CASE" };
    }
    return { ok: true, liveSessionId, caseId: row.caseId };
  }

  if (caseIdRaw) {
    return { ok: true, caseId: caseIdRaw };
  }

  return {
    ok: false,
    status: 400,
    error: "sessionId or caseId required",
    code: "SESSION_OR_CASE_REQUIRED",
  };
}

/**
 * Authorize examine / report / chat against an optional live session and/or case.
 * - `registry_*` offline tokens are ignored (treated as no session) so play can
 *   continue via caseId when Prisma CaseSession creation falls back offline.
 * - A foreign or stale *live* sessionId is always 403 (no case-level fallback — IDOR).
 */
export async function authorizeSimulationAction(params: {
  userId: string;
  sessionId?: string | null;
  caseId?: string | null;
}): Promise<SimulationAccessResult> {
  if (isDevAuthBypass()) {
    return {
      ok: true,
      liveSessionId: sanitizeLiveSessionId(params.sessionId),
      caseId: params.caseId?.trim() || undefined,
    };
  }

  const rawSession = params.sessionId?.trim() ?? "";
  const liveSessionId = sanitizeLiveSessionId(rawSession);
  const caseIdRaw = params.caseId?.trim() || undefined;

  // Offline/registry tokens are not Prisma sessions — fall through to case auth.
  // Only reject non-empty ids that are neither live nor offline (malformed).
  if (rawSession && !liveSessionId && !isOfflineSessionId(rawSession)) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden",
      code: "FORBIDDEN_SESSION",
    };
  }

  if (liveSessionId) {
    const owned = await authorizeOwnedLiveSession({
      userId: params.userId,
      sessionId: liveSessionId,
      expectedCaseId: caseIdRaw,
    });
    if (!owned.ok) return owned;
    return { ok: true, liveSessionId: owned.liveSessionId, caseId: owned.caseId };
  }

  if (caseIdRaw) {
    const allowed = await userCanPlayCase(params.userId, caseIdRaw);
    if (!allowed) {
      return { ok: false, status: 403, error: "Forbidden", code: "FORBIDDEN_CASE" };
    }
    return { ok: true, caseId: caseIdRaw };
  }

  return {
    ok: false,
    status: 400,
    error: "sessionId or caseId required",
    code: "SESSION_OR_CASE_REQUIRED",
  };
}
