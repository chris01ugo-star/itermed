import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { loadSessionRecap, type RecapSource } from "@/lib/services/session-recap-service";
import { queueSessionReport } from "@/lib/services/simulation-report-session";
import { getSessionUserId, unauthorizedJson } from "../../../../lib/api-session";
import { caseIdsReferToSameResolvedCase, userCanPlayCase, verifyLiveSessionOwner } from "../../../../lib/access";
import { releaseShortLivedSession } from "../../../../lib/billing/session-credits";
import { sanitizeLiveSessionId } from "../../../../lib/simulator/session-id";

const bodySchema = z.object({
  caseId: z.string().min(1),
  liveSessionId: z.string().optional(),
  clinicalSummary: z.string().max(8000).optional(),
});

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return unauthorizedJson();

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "Invalid body" }, { status: 400 });
  }

  const { caseId, liveSessionId, clinicalSummary } = parsed.data;
  const summary = clinicalSummary?.trim() ?? "";

  const allowed = await userCanPlayCase(userId, caseId);
  if (!allowed) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const liveId = sanitizeLiveSessionId(liveSessionId);
  if (liveId) {
    const owns = await verifyLiveSessionOwner(liveId, userId);
    if (!owns) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    const live = await prisma.caseSession.findUnique({
      where: { id: liveId },
      select: { caseId: true },
    });
    if (live && !(await caseIdsReferToSameResolvedCase(live.caseId, caseId))) {
      return Response.json({ error: "Session mismatch" }, { status: 400 });
    }

    const short = await releaseShortLivedSession({ userId, sessionId: liveId });
    if (short.released) {
      return Response.json({ released: true, sessionId: null });
    }

    if (summary) {
      await prisma.caseSession.update({
        where: { id: liveId },
        data: { clinicalSummary: summary },
      });
    }
  }

  // Il voto resta 0, ma quello che è stato fatto resta consultabile.
  const closedAt = new Date();
  let activity: RecapSource | null = null;
  if (liveId) {
    try {
      activity = await loadSessionRecap(liveId, { closedAt });
    } catch (error) {
      console.error("[session/dismiss] recap unavailable", error);
    }
  }

  const feedback = {
    strengths: [] as string[],
    weaknesses: ["Simulazione interrotta dall'utente prima del completamento."],
    clinicalNote:
      "Caso abbandonato: nessuna valutazione clinica applicata. Punteggio registrato come 0.",
    prescribingNote:
      "Caso abbandonato: nessuna valutazione sull'appropriatezza prescrittiva. Punteggio registrato come 0.",
    empathyNote:
      "Caso abbandonato: nessuna valutazione sull'empatia. Punteggio registrato come 0.",
    economyNote:
      "Caso abbandonato: nessuna valutazione economica. Punteggio registrato come 0.",
    correctSolution: "",
  };

  // Se la sessione ha già un report, l'abbandono non lo sostituisce e non ne aggiunge un altro.
  const { report } = await queueSessionReport({
    userId,
    caseId,
    liveSessionId: liveId ?? null,
    clinicalAccuracy: 0,
    legalComplianceGelliBianco: 0,
    prescribingAppropriateness: 0,
    economicSustainability: 0,
    empathy: 0,
    totalScore: 0,
    status: "COMPLETED",
    progress: 100,
    progressMessage: "Report pronto!",
    completedAt: closedAt,
    notes:
      "Caso abbandonato dall'utente (Dismiss case): tutti i punteggi registrati a 0 per policy IterMed.",
    rawTrace: {
      dismissed: true,
      liveSessionId: liveId ?? null,
      clinicalSummary: summary || null,
      chatHistory: (activity?.chat ?? []).map(({ role, content }) => ({ role, content })),
      ...(activity
        ? {
            recap: JSON.parse(JSON.stringify(activity.recap)),
            examReports: JSON.parse(JSON.stringify(activity.examReports)),
          }
        : {}),
      exams: [],
      reportText: "",
      feedback,
      evidence: { legalSources: [], protocolSources: [] },
    },
  });

  return Response.json({ sessionId: report.id });
}
