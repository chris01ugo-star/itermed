import { after } from "next/server";
import { z } from "zod";
import { authorizeSimulationAction } from "@/lib/access";
import { getSessionUserId, unauthorizedJson } from "@/lib/api-session";
import { assertCanStartSimulation, gateToResponse } from "@/lib/billing/access-gate";
import { countSimulationsStartedAllTime, countSimulationsStartedToday } from "@/lib/billing/daily-sim-quota";
import { getUserBillingProfile } from "@/lib/billing/user-billing";
import { toApiErrorResponse, ValidationError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { normalizeReportText, sanitizeChatHistory } from "@/lib/services/evaluation-service";
import {
  sanitizeForExternalAI,
  sanitizeOptionalForExternalAI,
  sanitizeUserMessagesForAI,
} from "@/lib/security/sanitize-for-ai";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import {
  canRestartReport,
  existingReportPayload,
  findSessionReport,
  queueSessionReport,
  type SessionReportRow,
} from "@/lib/services/simulation-report-session";
import {
  buildJobQueueRawTrace,
  scheduleSimulationReportJob,
} from "@/lib/services/simulation-report-scheduler";
import {
  ensureRegisteredCaseInDb,
  findClinicalCaseForSimulation,
} from "@/lib/cases/ensure-registered-case";
import { normalizeCaseLookupKey } from "@/lib/data/cases/registry";

export const runtime = "nodejs";
/** Prisma and the queued evaluation job are Node-only. Edge cannot open this database client. */
export const maxDuration = 300;

const SimulationReportBodySchema = z.object({
  caseId: z.string().min(1, "caseId is required"),
  /** Live CaseSession id — used to load SimulationMilestone rows for evaluation. */
  sessionId: z.string().min(1).optional(),
  chatHistory: z
    .array(
      z.object({
        role: z.enum(["system", "user", "assistant"]),
        content: z.string(),
      }),
    )
    .default([]),
  exams: z
    .array(
      z.object({
        id: z.string().default(""),
        name: z.string().default(""),
        cost: z.coerce.number().finite().default(0),
        timeMinutes: z.coerce.number().finite().default(0),
      }),
    )
    .default([]),
  reportText: z.string().default(""),
  caseContext: z.string().optional(),
  finalDiagnosis: z.string().optional(),
  requestedExamIds: z.array(z.string()).default([]),
  executedActionIds: z.array(z.string()).default([]),
  physicalExams: z
    .array(
      z.object({
        id: z.string().max(120).default(""),
        name: z.string().max(200).default(""),
        finding: z.string().max(500).default(""),
      }),
    )
    .max(40)
    .default([]),
  helpRequested: z.boolean().optional(),
  helpRequestCount: z.coerce.number().int().min(0).max(500).optional(),
  /** Stress del paziente al momento della chiusura (0–100). */
  patientStress: z.coerce.number().finite().min(0).max(100).optional(),
  /** Diario clinico / relazione di dimissione. */
  clinicalSummary: z.string().max(8000).optional(),
  /** Scelte effettuate sui nodi decisionali (e esami richiesti). */
  selectedOptions: z
    .array(
      z.object({
        id: z.string().max(200).default(""),
        label: z.string().max(500).default(""),
        nodeId: z.string().max(200).optional(),
      }),
    )
    .max(40)
    .default([]),
  /** JSON del caso clinico inviato dal simulatore (presentazione, senza gold standard). */
  caseData: z
    .object({
      id: z.string().max(120).optional(),
      title: z.string().max(400).optional(),
      specialty: z.string().max(160).optional(),
      description: z.string().max(8000).optional(),
      patientPrompt: z.string().max(8000).optional(),
      difficulty: z.string().max(40).optional(),
    })
    .optional(),
});

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(req: Request) {
  const routeLogger = createLogger("simulation-report");

  try {
    const userId = await getSessionUserId();
    if (!userId) return unauthorizedJson();

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON request body.");
    }

    const parsed = SimulationReportBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      const message = parsed.error.issues.map((issue) => issue.message).join("; ");
      throw new ValidationError(message);
    }

    const {
      caseId: rawCaseId,
      sessionId: rawSessionId,
      chatHistory,
      exams,
      reportText,
      caseContext,
      finalDiagnosis,
      requestedExamIds,
      executedActionIds,
      physicalExams,
      helpRequested,
      helpRequestCount,
      patientStress,
      clinicalSummary,
      selectedOptions,
      caseData,
    } = parsed.data;
    const caseId = normalizeCaseLookupKey(rawCaseId);
    const log = routeLogger.child({ caseId });

    const rateLimited = await enforceRateLimit(req, {
      namespace: "api-simulation-report",
      limit: 3,
      userId,
    });
    if (rateLimited) return rateLimited;

    const billingProfile = await getUserBillingProfile(userId);
    if (!billingProfile) {
      return jsonResponse({ error: "User not found", code: "NOT_FOUND" }, 404);
    }

    const access = await authorizeSimulationAction({
      userId,
      sessionId: rawSessionId,
      caseId,
    });
    if (!access.ok) {
      return jsonResponse({ error: access.error, code: access.code }, access.status);
    }
    const liveSessionId = access.liveSessionId;
    const reuse = (report: SessionReportRow) => {
      if (report.userId !== userId) return jsonResponse({ error: "Forbidden", code: "FORBIDDEN_SESSION" }, 403);
      log.info("Session already has a report — reusing it", { reportId: report.id, status: report.status });
      return jsonResponse(existingReportPayload(report), 202);
    };

    // Doppio clic, refresh o seconda scheda: la sessione ha già il suo report.
    if (liveSessionId) {
      const existing = await findSessionReport(liveSessionId);
      if (existing && !canRestartReport(existing)) return reuse(existing);
    }

    if (liveSessionId && (patientStress != null || clinicalSummary?.trim())) {
      await prisma.caseSession.update({
        where: { id: liveSessionId },
        data: {
          ...(patientStress != null ? { patientStress: Math.round(patientStress) } : {}),
          ...(clinicalSummary?.trim() ? { clinicalSummary: clinicalSummary.trim() } : {}),
        },
      });
    }

    if (!liveSessionId) {
      const usedToday = await countSimulationsStartedToday(userId);
      const lifetimeUsed = await countSimulationsStartedAllTime(userId);
      const simGate = assertCanStartSimulation(billingProfile, { usedToday, lifetimeUsed });
      if (!simGate.allowed) {
        return gateToResponse(simGate);
      }
    }

    // Materialize registry cases so SessionReport.caseId FK succeeds.
    // Persist the *canonical* ClinicalCase.id (e.g. CARDIO-001), not the
    // lowercased lookup key — otherwise Postgres FK fails with P2003 and the
    // client only sees "An unexpected error occurred."
    const materialized = await ensureRegisteredCaseInDb(caseId, userId);
    const persistCaseId =
      materialized?.id ??
      (await findClinicalCaseForSimulation(caseId))?.id ??
      null;
    if (!persistCaseId) {
      throw new ValidationError("Caso clinico non disponibile per il report.");
    }

    const maneuverIds = physicalExams.map((exam) => exam.id.trim()).filter(Boolean);
    const executedWithManeuvers = [...new Set([...executedActionIds, ...maneuverIds])];
    const normalizedReportText = normalizeReportText(
      sanitizeForExternalAI(reportText),
    );
    const evaluationChatHistory = sanitizeUserMessagesForAI(sanitizeChatHistory(chatHistory));
    const sanitizedCaseContext = sanitizeOptionalForExternalAI(caseContext);
    const sanitizedFinalDiagnosis = sanitizeOptionalForExternalAI(finalDiagnosis);

    const jobInput = {
      reportId: "" as string,
      userId,
      caseId: persistCaseId,
      liveSessionId,
      evaluationChatHistory,
      exams,
      normalizedReportText,
      caseContext: sanitizedCaseContext,
      finalDiagnosis: sanitizedFinalDiagnosis,
      requestedExamIds,
      executedActionIds: executedWithManeuvers,
      physicalExams,
      helpRequested,
      helpRequestCount,
      selectedOptions,
      caseData,
    };

    const { report, started } = await queueSessionReport({
      userId,
      caseId: persistCaseId,
      liveSessionId: liveSessionId ?? null,
      status: "PENDING",
      progress: 10,
      progressMessage: "Inizializzazione report...",
      clinicalAccuracy: 0,
      legalComplianceGelliBianco: 0,
      prescribingAppropriateness: 0,
      economicSustainability: 0,
      empathy: 0,
      totalScore: 0,
      rawTrace: buildJobQueueRawTrace({
        evaluationChatHistory,
        exams,
        normalizedReportText,
        caseContext: sanitizedCaseContext,
        finalDiagnosis: sanitizedFinalDiagnosis,
        liveSessionId,
        requestedExamIds,
        executedActionIds: executedWithManeuvers,
        physicalExams,
        helpRequested,
        helpRequestCount,
        selectedOptions,
        caseData,
      }),
    });
    if (!started) return reuse(report);

    jobInput.reportId = report.id;

    log.info("Simulation report queued", {
      userId,
      reportId: report.id,
      persistCaseId,
    });

    // One starter. On Vercel, `after` keeps the isolate alive until the job
    // promise settles. Local `next dev` drops `after`, so run on the Node process.
    if (process.env.VERCEL) {
      after(async () => {
        await scheduleSimulationReportJob(jobInput);
      });
    } else {
      void scheduleSimulationReportJob(jobInput);
    }

    return jsonResponse(
      {
        reportId: report.id,
        sessionId: report.id,
        status: "PENDING",
        progress: 10,
        progressMessage: "Inizializzazione report...",
      },
      202,
    );
  } catch (error) {
    routeLogger.error("Simulation report enqueue failed", { error });
    return toApiErrorResponse(error);
  }
}
