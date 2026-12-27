import { after } from "next/server";
import { getSessionUserId, unauthorizedJson } from "@/lib/api-session";
import {
  accessFromLoadedSession,
  assertUserCanPlayCase,
  caseIdsReferToSameResolvedCase,
  resolveCanonicalCaseId,
  userCanPlayCase,
} from "@/lib/access";
import { sanitizeLiveSessionId } from "@/lib/simulator/session-id";
import {
  assertAllowedChatModel,
  assertCanSendChatMessage,
  assertCanStartSimulation,
  gateToResponse,
  resolveChatModel,
  resolveClinicalUserMessageLimit,
} from "@/lib/billing/access-gate";
import { countSimulationsStartedAllTime, countSimulationsStartedToday } from "@/lib/billing/daily-sim-quota";
import { getUserBillingProfile } from "@/lib/billing/user-billing";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { sanitizeUserMessagesForAI } from "@/lib/security/sanitize-for-ai";
import {
  MAX_CHAT_MESSAGES,
  shouldRejectUserChatInput,
} from "@/lib/security/prompt-injection-guard";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { AI_RATE_LIMITS, CHAT_MESSAGES_PER_MINUTE } from "@/lib/security/ai-rate-limits";
import { applyPatientChatWindow } from "@/lib/simulator/chat-context-window";
import { extractPatientPromptFromNode, usablePatientPrompt } from "@/lib/cases/case-payload";
import { selectRoleplayScript } from "@/lib/cases/roleplay-script";
import { buildPatientSimulatorCaseInput } from "@/lib/simulator/patientCaseContext";
import {
  generatePatientResponse,
  logOpenAIStreamError,
} from "@/lib/simulator/generatePatientResponse";
import { resolvePlayableChart } from "@/lib/cases/resolve-patient-profile";
import { getCaseById } from "@/lib/data/cases/registry";
import { ensureRegisteredCaseInDb } from "@/lib/cases/ensure-registered-case";
import { isKnowledgeBaseCaseIdShape } from "@/lib/data/cases/registry-store";
import type { ClinicalCase, PatientProfile } from "@/lib/data/cases/types";
import { flattenCatalogExams } from "@/lib/exam-catalog-structure";
import { isDevAuthBypass } from "@/lib/require-user";
import { persistChatTurn } from "@/lib/simulator/persist-chat-turn";
import {
  CHAT_SERVER_TIMEOUT_MS,
  isChatTimeoutError,
} from "@/lib/simulator/chat-error";
import { lockCaseSessionForUpdate } from "@/lib/simulator/case-session-lock";
import {
  appendStressTimeline,
  computePatientStress,
  resolveCaseStressProfile,
  withDeteriorationStress,
  type StressTimelineEntry,
} from "@/lib/simulator/patient-stress-engine";
import {
  isHiddenSystemActionLog,
  isPrescriptionTrace,
  parseSessionPrescriptions,
} from "@/lib/simulator/prescription-trace";
import {
  buildDeteriorationInstruction,
  computeElapsedMinutesFromExams,
  inferCompletedGoldSteps,
  isGoldStandardMet,
  parseExamLatencies,
  parseGoldStandardPath,
} from "@/lib/cases/simulation-time";

export const runtime = "nodejs";
export const maxDuration = 300;

const chatLogger = createLogger("chat-api");

type ChatBody = Record<string, unknown> & {
  messages?: unknown;
  casePrompt?: unknown;
  sessionId?: unknown;
  patientStress?: unknown;
  caseId?: unknown;
  requestedExamIds?: unknown;
  completedGoldSteps?: unknown;
  model?: unknown;
  /** Optional per-case override for the user-message anamnesis cap. */
  maxUserMessages?: unknown;
  caseInput?: unknown;
};

type ChatTurn = { role: "user" | "assistant" | "system"; content: string };

function clampStress(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
}

function normalizeChatMessages(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  return (raw as { role: string; content: string }[]).filter(
    (m) =>
      (m.role === "user" || m.role === "assistant" || m.role === "system") &&
      typeof m.content === "string",
  ) as ChatTurn[];
}

function getLastUserMessage(messages: ChatTurn[]): string | undefined {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "user" && messages[i].content.trim()) {
      return messages[i].content.trim();
    }
  }
  return undefined;
}

/** What the patient can already tell has happened in this encounter. No unread reports. */
function perceiveVisit(messages: ChatTurn[]): {
  currentTurn: number;
  proposedTherapies: string[];
  consentCollected: boolean;
} {
  const therapies: string[] = [];
  let consentCollected = false;
  let currentTurn = 0;
  for (const message of messages) {
    if (message.role !== "user") continue;
    const text = message.content.trim();
    if (!text) continue;
    if (isHiddenSystemActionLog(text)) {
      const drug = text.replace(/^\[SISTEMA - AZIONE MEDICO\]:\s*Somministrata terapia:\s*/i, "").trim();
      if (drug) therapies.push(drug);
      continue;
    }
    if (isPrescriptionTrace(text)) {
      const match = text.match(/ha prescritto\s+([^(]+)/i);
      if (match?.[1]?.trim()) therapies.push(match[1].trim());
      continue;
    }
    if (/consenso informato/i.test(text)) consentCollected = true;
    currentTurn += 1;
  }
  return {
    currentTurn,
    proposedTherapies: [...new Set(therapies)],
    consentCollected,
  };
}

/**
 * Authored simulator script. Prefer the DB case node, then the knowledge-base
 * payload. The client copy is only a fallback so a player cannot strip the roleplay.
 */
type ChatAnamnesisClue = { prompt: string; rationale: string; expectedKeywords?: string[] };

function anamnesisCluesFrom(raw: unknown): ChatAnamnesisClue[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { prompt?: unknown; rationale?: unknown; expectedKeywords?: unknown };
    const prompt = typeof row.prompt === "string" ? row.prompt.trim() : "";
    const rationale = typeof row.rationale === "string" ? row.rationale.trim() : "";
    const expectedKeywords = Array.isArray(row.expectedKeywords)
      ? row.expectedKeywords.filter((keyword): keyword is string => typeof keyword === "string" && keyword.trim().length > 0)
      : [];
    if (!prompt && !rationale && expectedKeywords.length === 0) return [];
    return [{ prompt, rationale, ...(expectedKeywords.length > 0 ? { expectedKeywords } : {}) }];
  });
}

type ChatClinicalCase = {
  id?: string | null;
  title?: string | null;
  description: string;
  correctSolution: string | null;
  baselineExamFindings: unknown;
  examLatencies?: unknown;
  goldStandardPath?: unknown;
  patientDeteriorationThreshold?: number | null;
  setting?: string | null;
  condition?: string | null;
  presentation?: string | null;
  pastMedicalHistory?: string | null;
  diagnosis?: string | null;
  redHerrings?: string[];
  anamnesisClues?: ChatAnamnesisClue[];
  physicalExamSummary?: string | null;
  patientProfile?: PatientProfile | null;
  patientPrompt?: string | null;
};

function richFieldsFromCase(disk: ClinicalCase | undefined): Pick<
  ChatClinicalCase,
  | "setting"
  | "condition"
  | "presentation"
  | "pastMedicalHistory"
  | "redHerrings"
  | "anamnesisClues"
  | "physicalExamSummary"
  | "patientProfile"
  | "patientPrompt"
> {
  return {
    setting: disk?.setting ?? null,
    condition: disk?.condition ?? null,
    presentation:
      disk?.presentation ??
      (disk?.baselineExamFindings &&
      typeof disk.baselineExamFindings === "object" &&
      !Array.isArray(disk.baselineExamFindings) &&
      typeof (disk.baselineExamFindings as { presentation?: unknown }).presentation === "string"
        ? (disk.baselineExamFindings as { presentation: string }).presentation
        : null),
    pastMedicalHistory: disk?.pastMedicalHistory ?? null,
    redHerrings: disk?.redHerrings ?? [],
    anamnesisClues: anamnesisCluesFrom(disk?.anamnesisQuestions),
    physicalExamSummary: disk?.physicalExam?.summary ?? null,
    patientProfile: disk?.patientProfile ?? null,
    patientPrompt: usablePatientPrompt(disk?.patientPrompt),
  };
}

async function loadServerRoleplayScript(
  caseId: string,
  preloadedDisk?: ClinicalCase | null,
): Promise<string> {
  if (preloadedDisk !== undefined) {
    const fromFile = usablePatientPrompt(preloadedDisk?.patientPrompt);
    if (fromFile) return fromFile;
  } else {
    try {
      const fromFile = usablePatientPrompt((await getCaseById(caseId))?.patientPrompt);
      if (fromFile) return fromFile;
    } catch (err) {
      chatLogger.warn("Roleplay script file lookup failed", { caseId, err });
    }
  }

  try {
    const node = await prisma.caseNode.findFirst({
      where: { caseId },
      orderBy: { order: "asc" },
      select: { content: true },
    });
    const fromNode = extractPatientPromptFromNode(node?.content, "");
    if (fromNode) return fromNode;

    if (!isKnowledgeBaseCaseIdShape(caseId)) {
      const kb = await prisma.knowledgeBaseCase.findUnique({
        where: { id: caseId },
        select: { caseData: true },
      });
      if (kb?.caseData && typeof kb.caseData === "object" && !Array.isArray(kb.caseData)) {
        const prompt = usablePatientPrompt(
          (kb.caseData as { patientPrompt?: unknown }).patientPrompt,
        );
        if (prompt) return prompt;
      }
    }
  } catch (err) {
    chatLogger.warn("Roleplay script DB lookup failed; trying case file", { caseId, err });
  }

  if (preloadedDisk !== undefined) return "";

  try {
    const fromFile = usablePatientPrompt((await getCaseById(caseId))?.patientPrompt);
    if (fromFile) return fromFile;
  } catch (err) {
    chatLogger.warn("Roleplay script file lookup failed", { caseId, err });
  }
  return "";
}

function chatCaseFromDisk(disk: ClinicalCase, includeSolution: boolean): ChatClinicalCase {
  const rich = richFieldsFromCase(disk);
  return {
    id: disk.id,
    title: disk.title,
    description: disk.description,
    correctSolution: includeSolution ? disk.correctSolution ?? null : null,
    baselineExamFindings: disk.baselineExamFindings,
    examLatencies: disk.examLatencies,
    goldStandardPath: disk.goldStandardPath,
    patientDeteriorationThreshold: disk.patientDeteriorationThreshold,
    ...rich,
  };
}

/** Prisma clinical row, then the knowledge-base JSON used by the play page. */
async function loadClinicalCaseForChat(
  caseId: string,
  includeSolution: boolean,
  preloadedDisk?: ClinicalCase | null,
): Promise<ChatClinicalCase | null> {
  let diskFirst = preloadedDisk ?? undefined;
  if (preloadedDisk === undefined) {
    try {
      diskFirst = await getCaseById(caseId);
    } catch (err) {
      chatLogger.warn("clinical case file lookup failed", { caseId, err });
    }
  }
  if (diskFirst?.description?.trim()) return chatCaseFromDisk(diskFirst, includeSolution);
  // Withdrawn knowledge-base cases must not be reconstructed from leftover Prisma rows.
  if (isKnowledgeBaseCaseIdShape(caseId)) return null;

  let row: {
    description: string;
    correctSolution: string | null;
    pastMedicalHistory: string | null;
    baselineExamFindings: unknown;
    examLatencies: unknown;
    goldStandardPath: unknown;
    patientDeteriorationThreshold: number | null;
  } | null = null;
  try {
    row = await prisma.clinicalCase.findUnique({
      where: { id: caseId },
      select: {
        description: true,
        correctSolution: true,
        pastMedicalHistory: true,
        baselineExamFindings: true,
        examLatencies: true,
        goldStandardPath: true,
        patientDeteriorationThreshold: true,
      },
    });
  } catch (err) {
    chatLogger.warn("clinicalCase lookup failed; trying case file", { caseId, err });
  }

  let disk = diskFirst;
  if (preloadedDisk === undefined) {
    try {
      disk = await getCaseById(caseId);
    } catch (err) {
      chatLogger.warn("clinical case file lookup failed", { caseId, err });
    }
  }

  const description = disk?.description?.trim() || row?.description?.trim() || "";
  if (!description) return null;
  const rich = richFieldsFromCase(disk);
  const baselineClues = anamnesisCluesFrom(
    row?.baselineExamFindings &&
      typeof row.baselineExamFindings === "object" &&
      !Array.isArray(row.baselineExamFindings)
      ? (row.baselineExamFindings as { anamnesisQuestions?: unknown }).anamnesisQuestions
      : undefined,
  );

  return {
    id: disk?.id ?? caseId,
    title: disk?.title ?? null,
    description,
    correctSolution: includeSolution
      ? row?.correctSolution ?? disk?.correctSolution ?? null
      : null,
    baselineExamFindings: disk?.baselineExamFindings ?? row?.baselineExamFindings,
    examLatencies: row?.examLatencies ?? disk?.examLatencies,
    goldStandardPath: row?.goldStandardPath ?? disk?.goldStandardPath,
    patientDeteriorationThreshold:
      row?.patientDeteriorationThreshold ?? disk?.patientDeteriorationThreshold ?? null,
    ...rich,
    presentation:
      rich.presentation ||
      (row?.baselineExamFindings &&
      typeof row.baselineExamFindings === "object" &&
      !Array.isArray(row.baselineExamFindings) &&
      typeof (row.baselineExamFindings as { presentation?: unknown }).presentation === "string"
        ? (row.baselineExamFindings as { presentation: string }).presentation
        : null),
    pastMedicalHistory: rich.pastMedicalHistory || row?.pastMedicalHistory || null,
    anamnesisClues: rich.anamnesisClues?.length ? rich.anamnesisClues : baselineClues,
    patientPrompt: rich.patientPrompt || null,
  };
}

type ChatCasePack = {
  clinicalCase: ChatClinicalCase | null;
  roleplayScript: string;
  fromDisk: boolean;
};

type LoadedChatSession = {
  id: string;
  userId: string;
  caseId: string;
  isVariant: boolean;
  variantPrompt: string | null;
  requestedExamIds: unknown;
  completedGoldSteps: unknown;
  prescribedMedications: unknown;
  case: {
    examLatencies: unknown;
    goldStandardPath: unknown;
    patientDeteriorationThreshold: number | null;
  } | null;
};

let examNameById: Map<string, string> | null = null;

function labelsForExamIds(ids: string[]): string[] {
  if (!examNameById) {
    examNameById = new Map(flattenCatalogExams().map((exam) => [exam.id, exam.name]));
  }
  return ids.map((id) => examNameById?.get(id) ?? id.replace(/-/g, " "));
}

/** One case-file read shared by the clinical row and the roleplay script. */
async function loadChatCasePack(caseId: string, includeSolution: boolean): Promise<ChatCasePack> {
  let disk: ClinicalCase | undefined;
  try {
    disk = await getCaseById(caseId);
  } catch (err) {
    chatLogger.warn("clinical case file lookup failed", { caseId, err });
  }
  const [clinicalCase, roleplayScript] = await Promise.all([
    loadClinicalCaseForChat(caseId, includeSolution, disk ?? null),
    loadServerRoleplayScript(caseId, disk ?? null),
  ]);
  return {
    clinicalCase,
    roleplayScript,
    fromDisk: Boolean(disk?.description?.trim()),
  };
}

async function loadChatSession(sessionId: string): Promise<LoadedChatSession | null> {
  return prisma.caseSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      userId: true,
      caseId: true,
      isVariant: true,
      variantPrompt: true,
      requestedExamIds: true,
      completedGoldSteps: true,
      prescribedMedications: true,
      case: {
        select: {
          examLatencies: true,
          goldStandardPath: true,
          patientDeteriorationThreshold: true,
        },
      },
    },
  });
}

function parseStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

/**
 * Resolves `caseInput.maxUserMessages` (or top-level `maxUserMessages`) for the session cap.
 */
function resolveMaxUserMessagesOverride(body: ChatBody): unknown {
  if (body.maxUserMessages != null) return body.maxUserMessages;
  const caseInput = body.caseInput;
  if (caseInput && typeof caseInput === "object" && !Array.isArray(caseInput)) {
    const record = caseInput as Record<string, unknown>;
    if (record.maxUserMessages != null) return record.maxUserMessages;
  }
  return undefined;
}

async function logChatAccessDenied(params: {
  sessionId: string | null;
  requestedCaseId: string | null;
  sessionCaseId: string | null;
  code: string;
}): Promise<void> {
  const [canonicalRequestedCaseId, canonicalSessionCaseId] = await Promise.all([
    params.requestedCaseId ? resolveCanonicalCaseId(params.requestedCaseId) : Promise.resolve(null),
    params.sessionCaseId ? resolveCanonicalCaseId(params.sessionCaseId) : Promise.resolve(null),
  ]);
  chatLogger.warn("Patient chat access denied", {
    sessionId: params.sessionId,
    requestedCaseId: params.requestedCaseId,
    sessionCaseId: params.sessionCaseId,
    canonicalRequestedCaseId,
    canonicalSessionCaseId,
    code: params.code,
  });
}

function chatJsonError(status: number, error: string, code: string): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(req: Request) {
  try {
    return await handleChatPost(req);
  } catch (error) {
    chatLogger.error("Patient chat failed", {
      error,
      code: "CHAT_INTERNAL_ERROR",
      cause:
        error instanceof Error && error.cause != null
          ? error.cause instanceof Error
            ? error.cause.message
            : String(error.cause)
          : undefined,
    });
    return chatJsonError(
      500,
      "La chat non è riuscita a rispondere. Riprova.",
      "CHAT_INTERNAL_ERROR",
    );
  }
}

async function handleChatPost(req: Request) {
  const userId = await getSessionUserId();

  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    if (!userId) {
      await logChatAccessDenied({
        sessionId: null,
        requestedCaseId: null,
        sessionCaseId: null,
        code: "UNAUTHORIZED",
      });
      return unauthorizedJson();
    }
    return chatJsonError(400, "Invalid JSON body", "CHAT_BAD_REQUEST");
  }

  const unauthorizedSessionId =
    typeof body.sessionId === "string" ? sanitizeLiveSessionId(body.sessionId) ?? body.sessionId.trim() : "";
  const unauthorizedCaseId = typeof body.caseId === "string" ? body.caseId.trim() : "";
  if (!userId) {
    await logChatAccessDenied({
      sessionId: unauthorizedSessionId || null,
      requestedCaseId: unauthorizedCaseId || null,
      sessionCaseId: null,
      code: "UNAUTHORIZED",
    });
    return unauthorizedJson();
  }

  // The limit is still applied before any model call.
  const rateLimitPromise = enforceRateLimit(req, {
    namespace: "api-chat",
    limit: CHAT_MESSAGES_PER_MINUTE ?? AI_RATE_LIMITS.chat,
    userId,
  });
  const billingPromise = getUserBillingProfile(userId);

  const { messages, casePrompt, sessionId, patientStress, patientStressBefore, caseId, requestedExamIds, completedGoldSteps, model } = body;
  const stressClamped = clampStress(patientStress);
  const stressBefore = clampStress(patientStressBefore ?? patientStress);
  const chatMessagesPreview = normalizeChatMessages(messages);

  if (chatMessagesPreview.length > MAX_CHAT_MESSAGES) {
    return new Response(
      JSON.stringify({
        error: "Too many messages in conversation payload.",
        code: "CHAT_PAYLOAD_TOO_LARGE",
      }),
      { status: 413, headers: { "Content-Type": "application/json" } },
    );
  }

  const lastRawUserMessage = getLastUserMessage(chatMessagesPreview);
  if (
    lastRawUserMessage &&
    !isPrescriptionTrace(lastRawUserMessage) &&
    shouldRejectUserChatInput(lastRawUserMessage)
  ) {
    chatLogger.warn("Blocked chat input (injection / malicious payload)", {
      userId,
      length: lastRawUserMessage.length,
    });
    return new Response(
      JSON.stringify({
        error: "Messaggio non consentito: contenuto potenzialmente malevolo o non valido.",
        code: "CHAT_INPUT_REJECTED",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  // Sanitize early so downstream gold-inference never sees raw injection text.
  const chatMessages = sanitizeUserMessagesForAI(chatMessagesPreview);

  const rawSessionId = typeof sessionId === "string" ? sessionId : "";
  let resolvedCaseId = typeof caseId === "string" ? caseId.trim() : "";
  const liveCandidate = sanitizeLiveSessionId(rawSessionId);
  const clientRequestedExams = parseStringArray(requestedExamIds);
  const clientGoldSteps = parseStringArray(completedGoldSteps);

  const sessionPromise = liveCandidate ? loadChatSession(liveCandidate) : Promise.resolve(null);
  // Refresh the Postgres mirror, including tutorial cases, without blocking the reply.
  if (resolvedCaseId) void ensureRegisteredCaseInDb(resolvedCaseId, userId);
  const casePackPromise = resolvedCaseId
    ? loadChatCasePack(resolvedCaseId, Boolean(liveCandidate))
    : Promise.resolve(null);
  const quotaPromise = liveCandidate
    ? Promise.resolve(null)
    : Promise.all([
        countSimulationsStartedToday(userId),
        countSimulationsStartedAllTime(userId),
      ]);
  const playGatePromise = (async (): Promise<Response | null> => {
    const pack = await casePackPromise;
    if (!resolvedCaseId || isDevAuthBypass() || pack?.fromDisk) return null;
    const profile = await billingPromise;
    if (!liveCandidate) {
      const canPlay = await userCanPlayCase(userId, resolvedCaseId);
      if (!canPlay) {
        await logChatAccessDenied({
          sessionId: liveCandidate ?? null,
          requestedCaseId: resolvedCaseId || null,
          sessionCaseId: null,
          code: "FORBIDDEN_CASE",
        });
        return new Response(JSON.stringify({ error: "Forbidden", code: "FORBIDDEN_CASE" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
    }
    return assertUserCanPlayCase(userId, resolvedCaseId, { profile });
  })();

  const [rateLimited, billingProfile, session, loadedCasePack, quota, playDenied] = await Promise.all([
    rateLimitPromise,
    billingPromise,
    sessionPromise,
    casePackPromise,
    quotaPromise,
    playGatePromise,
  ]).catch((error: unknown) => {
    chatLogger.error("Patient chat pre-stream failed", {
      error,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  });

  // Turn-1 clients that omit caseId still own the live session. Bind the chart
  // to that session so the reply stays on the opened case.
  const caseIdWasMissing = !resolvedCaseId;
  if (!resolvedCaseId && session?.caseId) {
    resolvedCaseId = session.caseId;
  }
  const casePack =
    loadedCasePack ??
    (resolvedCaseId ? await loadChatCasePack(resolvedCaseId, Boolean(liveCandidate)) : null);
  if (caseIdWasMissing && resolvedCaseId) {
    void ensureRegisteredCaseInDb(resolvedCaseId, userId);
  }

  if (rateLimited) return rateLimited;
  if (!billingProfile) {
    return chatJsonError(404, "User not found", "CHAT_USER_NOT_FOUND");
  }

  const maxUserMessagesOverride = resolveMaxUserMessagesOverride(body);
  const clinicalUserMessageLimit = resolveClinicalUserMessageLimit(maxUserMessagesOverride);

  const chatGate = assertCanSendChatMessage(billingProfile, chatMessages, {
    maxUserMessages: clinicalUserMessageLimit,
  });
  if (!chatGate.allowed) {
    chatLogger.info("Clinical anamnesis soft-stop", {
      userId,
      code: chatGate.code,
      limit: clinicalUserMessageLimit,
    });
    return gateToResponse(chatGate);
  }

  const modelGate = assertAllowedChatModel(billingProfile, model);
  if (!modelGate.allowed) {
    return gateToResponse(modelGate);
  }

  const chatModel = resolveChatModel(billingProfile);

  const canonicalRequestedCaseId = resolvedCaseId
    ? await resolveCanonicalCaseId(resolvedCaseId)
    : "";
  const canonicalSessionCaseId = session?.caseId
    ? await resolveCanonicalCaseId(session.caseId)
    : "";
  const access = accessFromLoadedSession({
    userId,
    rawSessionId,
    expectedCaseId: canonicalRequestedCaseId || resolvedCaseId || null,
    session: session
      ? { userId: session.userId, caseId: canonicalSessionCaseId || session.caseId }
      : null,
  });
  if (!access.ok) {
    if (access.code === "FORBIDDEN_CASE") {
      await logChatAccessDenied({
        sessionId: liveCandidate ?? (rawSessionId || null),
        requestedCaseId: resolvedCaseId || null,
        sessionCaseId: session?.caseId ?? null,
        code: access.code,
      });
    }
    return new Response(JSON.stringify({ error: access.error, code: access.code }), {
      status: access.status,
      headers: { "Content-Type": "application/json" },
    });
  }
  const liveSessionId = sanitizeLiveSessionId(access.liveSessionId) ?? null;

  if (!liveSessionId) {
    const [usedToday, lifetimeUsed] = quota ?? [0, 0];
    const simGate = assertCanStartSimulation(billingProfile, { usedToday, lifetimeUsed });
    if (!simGate.allowed) return gateToResponse(simGate);
  }

  if (playDenied) {
    if (playDenied.status === 403) {
      const deniedBody = await playDenied.clone().json().catch(() => null) as { code?: string } | null;
      if (deniedBody?.code === "FORBIDDEN_CASE") {
        await logChatAccessDenied({
          sessionId: liveSessionId,
          requestedCaseId: resolvedCaseId || null,
          sessionCaseId: session?.caseId ?? null,
          code: "FORBIDDEN_CASE",
        });
      }
    }
    return playDenied;
  }

  if (
    caseIdWasMissing &&
    resolvedCaseId &&
    !isDevAuthBypass() &&
    !casePack?.fromDisk
  ) {
    const recoveredDenied = await assertUserCanPlayCase(userId, resolvedCaseId, {
      profile: billingProfile,
    });
    if (recoveredDenied) return recoveredDenied;
  }

  if (
    liveSessionId &&
    session &&
    resolvedCaseId &&
    !(await caseIdsReferToSameResolvedCase(session.caseId, resolvedCaseId))
  ) {
    await logChatAccessDenied({
      sessionId: liveSessionId,
      requestedCaseId: resolvedCaseId,
      sessionCaseId: session.caseId,
      code: "FORBIDDEN_CASE",
    });
    return new Response(JSON.stringify({ error: "Forbidden", code: "FORBIDDEN_CASE" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  const sessionVariantPrompt: string | null = session?.variantPrompt ?? null;
  let elapsedMinutes = 0;
  let deteriorationInstruction: string | null = null;
  let mergedExamIds = clientRequestedExams;
  let completedGoldStepsNow: string[] = [];
  let sessionStateData: {
    elapsedMinutes: number;
    requestedExamIds: string[];
    completedGoldSteps: string[];
    patientStress: number;
  } | null = null;

  if (liveSessionId && session?.case) {
    const examLatencies = parseExamLatencies(
      casePack?.fromDisk ? casePack.clinicalCase?.examLatencies ?? session.case.examLatencies : session.case.examLatencies,
    );
    const goldPath = parseGoldStandardPath(
      casePack?.fromDisk ? casePack.clinicalCase?.goldStandardPath ?? session.case.goldStandardPath : session.case.goldStandardPath,
    );
    const sessionRequestedExamIds = Array.isArray(session.requestedExamIds)
      ? session.requestedExamIds.filter((id): id is string => typeof id === "string")
      : [];
    const sessionCompletedGoldSteps = Array.isArray(session.completedGoldSteps)
      ? session.completedGoldSteps.filter((id): id is string => typeof id === "string")
      : [];
    mergedExamIds = [...new Set([...sessionRequestedExamIds, ...clientRequestedExams])];
    elapsedMinutes = computeElapsedMinutesFromExams(mergedExamIds, examLatencies);
    const inferredGold = inferCompletedGoldSteps({
      goldStandardPath: goldPath,
      requestedExamIds: mergedExamIds,
      clientCompletedSteps: [...sessionCompletedGoldSteps, ...clientGoldSteps],
      lastUserMessage: getLastUserMessage(chatMessages),
    });
    completedGoldStepsNow = inferredGold;
    deteriorationInstruction = buildDeteriorationInstruction({
      elapsedMinutes,
      threshold: session.case.patientDeteriorationThreshold,
      goldStandardMet: isGoldStandardMet(goldPath, inferredGold),
      goldStandardPath: goldPath,
      examLatencies,
      caseContext: {
        presentation: casePack?.clinicalCase?.presentation,
        description: casePack?.clinicalCase?.description,
        patientPrompt: casePack?.roleplayScript,
        setting: casePack?.clinicalCase?.setting,
        physicalExamSummary: casePack?.clinicalCase?.physicalExamSummary,
      },
    });
    sessionStateData = {
      elapsedMinutes,
      requestedExamIds: mergedExamIds,
      completedGoldSteps: inferredGold,
      patientStress: stressClamped,
    };
  }

  const clinicalCase = casePack?.clinicalCase ?? null;
  const authorizedLiveSession = Boolean(liveSessionId);
  if (clinicalCase && !authorizedLiveSession) {
    const examLatencies = parseExamLatencies(clinicalCase.examLatencies);
    const goldPath = parseGoldStandardPath(clinicalCase.goldStandardPath);
    elapsedMinutes = computeElapsedMinutesFromExams(clientRequestedExams, examLatencies);
    mergedExamIds = clientRequestedExams;
    const inferredGold = inferCompletedGoldSteps({
      goldStandardPath: goldPath,
      requestedExamIds: clientRequestedExams,
      clientCompletedSteps: clientGoldSteps,
      lastUserMessage: getLastUserMessage(chatMessages),
    });
    completedGoldStepsNow = inferredGold;
    deteriorationInstruction = buildDeteriorationInstruction({
      elapsedMinutes,
      threshold: clinicalCase.patientDeteriorationThreshold,
      goldStandardMet: isGoldStandardMet(goldPath, inferredGold),
      goldStandardPath: goldPath,
      examLatencies,
      caseContext: {
        presentation: clinicalCase.presentation,
        description: clinicalCase.description,
        patientPrompt: clinicalCase.patientPrompt,
        setting: clinicalCase.setting,
        physicalExamSummary: clinicalCase.physicalExamSummary,
      },
    });
  }

  const roleplayScript = selectRoleplayScript({
    isVariant: Boolean(session?.isVariant),
    variantPrompt: sessionVariantPrompt,
    catalogPrompt: casePack?.roleplayScript,
    clientPrompt: typeof casePrompt === "string" ? casePrompt : "",
  });

  const stressBaseline =
    clinicalCase?.baselineExamFindings && typeof clinicalCase.baselineExamFindings === "object"
      ? (clinicalCase.baselineExamFindings as Record<string, unknown>)
      : undefined;
  const stressVitals =
    stressBaseline?.vitals && typeof stressBaseline.vitals === "object"
      ? (stressBaseline.vitals as Record<string, unknown>)
      : {};
  const stressProfile = resolveCaseStressProfile({
    id: clinicalCase?.id ?? (typeof caseId === "string" ? caseId : null),
    title: clinicalCase?.title,
    description: clinicalCase?.description ?? "",
    presentation: clinicalCase?.presentation,
    patientPrompt: roleplayScript || clinicalCase?.patientPrompt,
    setting: clinicalCase?.setting,
    emotionalState: clinicalCase?.patientProfile?.emotionalState,
    communicationStyle: clinicalCase?.patientProfile?.communicationStyle,
    baselineExamFindings: stressBaseline,
    goldStandardPath: parseGoldStandardPath(clinicalCase?.goldStandardPath),
  });
  const doctorLines = chatMessages
    .filter((message) => message.role === "user" && typeof message.content === "string")
    .map((message) => message.content);
  const spo2 = Number(stressVitals.spo2);
  const respiratoryRate = Number(stressVitals.respiratoryRate);
  const systolic = Number(String(stressVitals.bloodPressure ?? "").split("/")[0]);
  const communicationEvent = computePatientStress({
    currentStress: stressBefore,
    profile: stressProfile,
    lastUserMessage: doctorLines.at(-1) ?? "",
    recentDoctorMessages: doctorLines.slice(0, -1).slice(-4),
    requestedExamIds: mergedExamIds,
    spo2: Number.isFinite(spo2) ? spo2 : null,
    respiratoryRate: Number.isFinite(respiratoryRate) ? respiratoryRate : null,
    systolic: Number.isFinite(systolic) ? systolic : null,
    description: clinicalCase?.description,
  });
  const perception = perceiveVisit(chatMessages);
  const sessionTherapyLabels = parseSessionPrescriptions(session?.prescribedMedications).flatMap((rx) =>
    [rx.commercialName, rx.activeIngredient, `${rx.commercialName} ${rx.dosageForm}`.trim()].filter(
      (label) => label.trim().length > 0,
    ),
  );
  const proposedTherapies = [...new Set([...perception.proposedTherapies, ...sessionTherapyLabels])];
  const goldActionsStarted = completedGoldStepsNow.length > 0 || proposedTherapies.length > 0;
  const stressEvent = deteriorationInstruction
    ? withDeteriorationStress(communicationEvent, { stabilize: goldActionsStarted })
    : communicationEvent;
  if (sessionStateData) sessionStateData.patientStress = stressEvent.stress;
  const stressTimelineEntry: StressTimelineEntry = {
    atMinute: elapsedMinutes,
    turn: doctorLines.length,
    stress: stressEvent.stress,
    delta: stressEvent.delta,
    reason: stressEvent.reason,
    category: stressEvent.category,
  };

  let sessionStateSaved = sessionStateData == null;
  const sessionStateWrite =
    liveSessionId && sessionStateData
      ? prisma
          .$transaction(async (tx) => {
            const locked = await lockCaseSessionForUpdate(tx, liveSessionId);
            if (!locked) return;
            const row = await tx.caseSession.findUnique({
              where: { id: liveSessionId },
              select: { stressTimeline: true },
            });
            const seeded =
              row?.stressTimeline == null
                ? [
                    {
                      atMinute: 0,
                      turn: 0,
                      stress: stressProfile.initialStress,
                      delta: 0,
                      reason: stressProfile.caseContext.baselineStatusLabel,
                      category: "baseline" as const,
                    },
                  ]
                : row.stressTimeline;
            await tx.caseSession.update({
              where: { id: liveSessionId },
              data: {
                ...sessionStateData,
                stressTimeline: appendStressTimeline(seeded, stressTimelineEntry),
              },
            });
          })
          .then(() => {
            sessionStateSaved = true;
          })
          .catch(async (error: unknown) => {
            chatLogger.error("Session state persistence failed", { error, sessionId: liveSessionId });
            sessionStateSaved = false;
          })
      : Promise.resolve();
  if (liveSessionId && sessionStateData && process.env.VERCEL) {
    try {
      after(() => sessionStateWrite);
    } catch (error) {
      chatLogger.error("after() unavailable; session state write already started", {
        error,
        sessionId: liveSessionId,
      });
    }
  }

  let caseData = buildPatientSimulatorCaseInput({
    body: { ...body, casePrompt },
    clinicalCase: clinicalCase
      ? {
          ...clinicalCase,
          id: clinicalCase.id ?? (typeof caseId === "string" ? caseId : null),
          patientPrompt: roleplayScript || clinicalCase.patientPrompt,
        }
      : null,
    patientStress: stressClamped,
  });
  const variantNote = sessionVariantPrompt?.trim()
    ? `Variante di scenario: ${sessionVariantPrompt.trim()}`
    : "";
  const chartProfile = clinicalCase
    ? resolvePlayableChart({
        id: clinicalCase.id ?? (typeof caseId === "string" ? caseId : null),
        title: clinicalCase.title,
        description: clinicalCase.description,
        patientPrompt: roleplayScript || clinicalCase.patientPrompt,
        pastMedicalHistory: clinicalCase.pastMedicalHistory,
        presentation: clinicalCase.presentation,
        setting: clinicalCase.setting,
        baselineExamFindings: clinicalCase.baselineExamFindings,
        correctSolution: clinicalCase.correctSolution,
        diagnosis: clinicalCase.diagnosis,
        condition: clinicalCase.condition,
      })
    : null;
  caseData = {
    ...caseData,
    caseId: clinicalCase?.id ?? (typeof caseId === "string" ? caseId : null),
    roleplayScript: roleplayScript || clinicalCase?.patientPrompt || "",
    elapsedMinutes,
    completedExamLabels: labelsForExamIds(mergedExamIds),
    clinicalStory: [chartProfile?.triageAnamnesis || caseData.chiefComplaint, variantNote]
      .filter(Boolean)
      .join("\n\n"),
    setting: chartProfile?.setting || clinicalCase?.setting,
    condition: clinicalCase?.condition,
    caseTitle: clinicalCase?.title || chartProfile?.displayTitle || "",
    presentation:
      clinicalCase?.presentation ||
      (clinicalCase?.baselineExamFindings &&
      typeof clinicalCase.baselineExamFindings === "object" &&
      !Array.isArray(clinicalCase.baselineExamFindings) &&
      typeof (clinicalCase.baselineExamFindings as { presentation?: unknown }).presentation === "string"
        ? (clinicalCase.baselineExamFindings as { presentation: string }).presentation
        : "") ||
      chartProfile?.triageAnamnesis ||
      "",
    pastMedicalHistory: clinicalCase?.pastMedicalHistory || "",
    sourceDescription: clinicalCase?.description || "",
    redHerrings: clinicalCase?.redHerrings,
    anamnesisClues: clinicalCase?.anamnesisClues,
    physicalExamSummary: clinicalCase?.physicalExamSummary,
    patientProfile: clinicalCase?.patientProfile,
    patientAge: chartProfile?.age != null ? String(chartProfile.age) : caseData.patientAge,
    patientName: chartProfile?.name || caseData.patientName,
    patientSex: chartProfile?.sex || caseData.patientSex,
    knownAllergies: chartProfile?.allergies ?? caseData.knownAllergies,
    baselineExamFindings: clinicalCase?.baselineExamFindings ?? caseData.baselineExamFindings,
    patientStress: stressEvent.stress,
    stressReactivity: stressProfile.reactivityType,
    stressReason: stressEvent.reason,
    deteriorationInstruction: deteriorationInstruction ?? undefined,
  };

  const lastUserMessage = getLastUserMessage(chatMessages);
  const windowed = applyPatientChatWindow(chatMessages);
  caseData = {
    ...caseData,
    currentTurn: perception.currentTurn,
    proposedTherapies,
    consentCollected: perception.consentCollected,
    dialogueMemorySummary: windowed.memorySummary,
  };

  chatLogger.info("Patient chat stream started", {
    userId,
    sessionId: liveSessionId ?? undefined,
    caseId: clinicalCase?.id ?? resolvedCaseId ?? undefined,
    presentationPreview: (chartProfile?.triageAnamnesis || caseData.chiefComplaint || "").slice(0, 160),
    promptSource: casePack?.fromDisk ? "disk" : clinicalCase ? "db" : "client",
    messageCount: chatMessages.length,
    patientStress: stressEvent.stress,
    chatModel,
    planType: billingProfile.planType,
    elapsedMinutes,
    deteriorating: Boolean(deteriorationInstruction),
  });

  let stream: Awaited<ReturnType<typeof generatePatientResponse>>;
  const openAiAbort = AbortSignal.timeout(CHAT_SERVER_TIMEOUT_MS);
  try {
    stream = await generatePatientResponse({
      caseData,
      messages: windowed.messages,
      model: chatModel,
      abortSignal: openAiAbort,
      onFinish: liveSessionId
        ? async ({ text }) => {
            try {
              await sessionStateWrite;
              if (!sessionStateSaved && sessionStateData) {
                await prisma.caseSession.update({
                  where: { id: liveSessionId },
                  data: sessionStateData,
                });
              }
              await persistChatTurn({
                sessionId: liveSessionId,
                userMessage: lastUserMessage,
                assistantMessage: text,
              });
            } catch (error) {
              chatLogger.error("Async chat persistence failed", {
                error,
                sessionId: liveSessionId,
              });
            }
          }
        : undefined,
    });
  } catch (error) {
    if (openAiAbort.aborted || isChatTimeoutError(error)) {
      chatLogger.error("[CHAT_TIMEOUT]", {
        sessionId: liveSessionId,
        caseId: typeof caseId === "string" ? caseId : undefined,
        timeoutMs: CHAT_SERVER_TIMEOUT_MS,
        code: "CHAT_TIMEOUT",
      });
      return new Response(
        JSON.stringify({
          error: "Il paziente non riesce a rispondere in questo momento. Riprova.",
          code: "CHAT_TIMEOUT",
        }),
        { status: 504, headers: { "Content-Type": "application/json" } },
      );
    }
    const described = logOpenAIStreamError(error);
    chatLogger.error("[CHAT_LLM_ERROR]", {
      status: described.status ?? null,
      message: described.message,
      caseId: typeof caseId === "string" ? caseId : undefined,
    });
    return new Response(
      JSON.stringify({
        error: "Il paziente non riesce a rispondere in questo momento. Riprova.",
        code: "CHAT_LLM_ERROR",
      }),
      { status: 502, headers: { "Content-Type": "application/json" } },
    );
  }

  return stream.toDataStreamResponse({
    headers: {
      "x-aequan-stress": String(stressEvent.stress),
      "x-aequan-stress-delta": String(stressEvent.delta),
      "x-aequan-stress-reason": encodeURIComponent(stressEvent.reason.slice(0, 180)),
      "x-aequan-stress-category": stressEvent.category,
      "x-aequan-stress-severity": stressEvent.severity,
    },
    getErrorMessage: (error) => {
      if (openAiAbort.aborted || isChatTimeoutError(error)) {
        chatLogger.error("[CHAT_TIMEOUT]", {
          sessionId: liveSessionId,
          caseId: typeof caseId === "string" ? caseId : undefined,
          timeoutMs: CHAT_SERVER_TIMEOUT_MS,
          code: "CHAT_TIMEOUT",
        });
        return JSON.stringify({ code: "CHAT_TIMEOUT" });
      }
      logOpenAIStreamError(error);
      return JSON.stringify({ code: "CHAT_LLM_ERROR" });
    },
  });
}
