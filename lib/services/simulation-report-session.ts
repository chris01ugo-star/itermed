/** Un solo report per sessione di simulazione, anche con doppio clic, refresh o due schede. */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PARTIAL_REPORT_STATUS, readPartialReport } from "@/lib/services/simulation-report-data";

const SELECT = {
  id: true,
  userId: true,
  status: true,
  progress: true,
  progressMessage: true,
  rawTrace: true,
} as const;

export type SessionReportRow = Prisma.SessionReportGetPayload<{ select: typeof SELECT }>;

export function findSessionReport(liveSessionId: string): Promise<SessionReportRow | null> {
  return prisma.sessionReport.findUnique({ where: { liveSessionId }, select: SELECT });
}

/** Fallito senza un voto parziale: il nuovo invio può ripartire sulla stessa riga. */
export function canRestartReport(report: Pick<SessionReportRow, "status" | "rawTrace">): boolean {
  return report.status === "FAILED" && readPartialReport(report.rawTrace) === null;
}

/** Risposta di avvio per un report che esiste già. */
export function existingReportPayload(report: SessionReportRow) {
  const partial = report.status === "FAILED" && !canRestartReport(report);
  return {
    reportId: report.id,
    sessionId: report.id,
    status: partial ? PARTIAL_REPORT_STATUS : report.status,
    progress: report.progress,
    progressMessage: report.progressMessage,
    reused: true,
  };
}

export type QueuedReport = { report: SessionReportRow; started: boolean };

/**
 * Mette in coda il report della sessione. `started` è vero solo per la richiesta che deve
 * avviare il job: le altre ricevono il report già esistente. Il vincolo unico decide le corse.
 */
export async function queueSessionReport(
  data: Prisma.SessionReportUncheckedCreateInput,
): Promise<QueuedReport> {
  const { liveSessionId } = data;
  if (!liveSessionId) {
    return { report: await prisma.sessionReport.create({ data, select: SELECT }), started: true };
  }
  const existing = await findSessionReport(liveSessionId);
  if (!existing) {
    try {
      return { report: await prisma.sessionReport.create({ data, select: SELECT }), started: true };
    } catch (error) {
      const raced = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      const winner = raced ? await findSessionReport(liveSessionId) : null;
      if (!winner) throw error;
      return { report: winner, started: false };
    }
  }
  if (!canRestartReport(existing)) return { report: existing, started: false };

  const { userId, caseId: _caseId, ...fresh } = data;
  const restarted = await prisma.sessionReport.updateMany({
    where: { id: existing.id, userId, status: "FAILED" },
    data: { completedAt: null, notes: null, ...fresh, workerToken: null },
  });
  const current = (await findSessionReport(liveSessionId)) ?? existing;
  return { report: current, started: restarted.count > 0 };
}
