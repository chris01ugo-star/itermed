import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { getSessionUserId, unauthorizedJson } from "../../../../lib/api-session";
import { authorizeOwnedLiveSession } from "../../../../lib/access";
import { sanitizeForExternalAI } from "@/lib/security/sanitize-for-ai";
import { AI_RATE_LIMITS } from "@/lib/security/ai-rate-limits";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { getCaseById } from "@/lib/data/cases/registry";
import { resolveExpectedDiagnosis, verifyFinalDiagnosis } from "@/lib/services/diagnosis-check-service";
import { createLogger } from "@/lib/logger";

const log = createLogger("check-diagnosis");

export const runtime = "nodejs";
export const maxDuration = 300;

const bodySchema = z.object({
  caseId: z.string().min(1),
  sessionId: z.string().min(1),
  /** Vuota ammessa: una diagnosi mancante è un tentativo errato, non una richiesta non valida. */
  diagnosisText: z.string().max(2000),
  clinicalSummary: z.string().max(8000).optional(),
});

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return unauthorizedJson();

  const rateLimited = await enforceRateLimit(req, {
    namespace: "api-check-diagnosis",
    limit: AI_RATE_LIMITS.checkDiagnosis,
    userId,
  });
  if (rateLimited) return rateLimited;

  const json = await req.json();
  const { caseId, sessionId, diagnosisText, clinicalSummary } = bodySchema.parse(json);

  const access = await authorizeOwnedLiveSession({ userId, sessionId, expectedCaseId: caseId });
  if (!access.ok) {
    return new Response(JSON.stringify({ error: access.error, code: access.code }), {
      status: access.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  const liveSessionId = access.liveSessionId;
  const summary = clinicalSummary?.trim() ?? "";
  if (summary) {
    await prisma.caseSession.update({
      where: { id: liveSessionId },
      data: { clinicalSummary: summary },
    });
  }

  const session = await prisma.caseSession.findUnique({
    where: { id: liveSessionId },
    include: { case: true },
  });

  const clinicalCase = session?.case
    ? {
        title: session.case.title,
        description: session.case.description,
        correctSolution: session.case.correctSolution,
      }
    : await prisma.clinicalCase.findUnique({
        where: { id: access.caseId },
        select: { correctSolution: true, title: true, description: true },
      });

  if (!clinicalCase) {
    return new Response(JSON.stringify({ error: "Case not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const registeredCase = await getCaseById(access.caseId);
  const expectedDiagnosis = resolveExpectedDiagnosis({
    currentTargetCondition: session?.currentTargetCondition,
    variantSolution: session?.variantSolution,
    registryDiagnosis: registeredCase?.diagnosis,
    registryCondition: registeredCase?.condition,
    correctSolution: clinicalCase.correctSolution,
  });

  try {
    const verdict = await verifyFinalDiagnosis({
      sessionId: liveSessionId,
      diagnosisText: sanitizeForExternalAI(diagnosisText.trim()),
      expectedDiagnosis,
      caseTitle: clinicalCase.title,
      caseDescription: clinicalCase.description,
      countAttempt: true,
    });
    if (verdict.level === null) {
      log.warn("Case has no expected diagnosis", { caseId: access.caseId });
    }
    // La diagnosi attesa resta sul server.
    return Response.json({
      isCorrect: verdict.level !== "WRONG_OR_EMPTY",
      verdict: verdict.level,
      rationale: verdict.rationale,
    });
  } catch (error) {
    log.error("Diagnosis check failed", {
      caseId: access.caseId,
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ error: "Verifica della diagnosi non disponibile. Riprova." }, { status: 503 });
  }
}
