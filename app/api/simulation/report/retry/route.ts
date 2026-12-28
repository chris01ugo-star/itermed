import type { Prisma } from "@prisma/client";
import { after } from "next/server";
import { z } from "zod";
import { getSessionUserId, unauthorizedJson } from "@/lib/api-session";
import { toApiErrorResponse, ValidationError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJobQueue } from "@/lib/services/simulation-report-job-queue";
import { scheduleSimulationReportJob } from "@/lib/services/simulation-report-scheduler";

export const runtime = "nodejs";
export const maxDuration = 300;

const RetryBodySchema = z.object({ reportId: z.string().trim().min(1).max(120) });

/** Rifà la valutazione di un report non riuscito con gli stessi dati della sessione. */
export async function POST(req: Request) {
  const log = createLogger("simulation-report-retry");
  try {
    const userId = await getSessionUserId();
    if (!userId) return unauthorizedJson();

    const parsed = RetryBodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ValidationError("reportId is required.");
    const { reportId } = parsed.data;

    const rateLimited = await enforceRateLimit(req, {
      namespace: "api-simulation-report-retry",
      limit: 3,
      userId,
    });
    if (rateLimited) return rateLimited;

    const report = await prisma.sessionReport.findUnique({
      where: { id: reportId },
      select: { id: true, userId: true, caseId: true, status: true, rawTrace: true },
    });
    if (!report || report.userId !== userId) {
      return Response.json({ error: "Report non trovato.", code: "NOT_FOUND" }, { status: 404 });
    }
    const accepted = () => Response.json({ reportId, status: "PENDING", progress: 10 }, { status: 202 });
    // Doppio clic o seconda scheda: la valutazione è già ripartita.
    if (report.status === "PENDING" || report.status === "PROCESSING") return accepted();

    const queue = readJobQueue(report.rawTrace);
    if (report.status !== "FAILED" || !queue) {
      return Response.json(
        { error: "Questo report non può essere rivalutato.", code: "NOT_RETRYABLE" },
        { status: 409 },
      );
    }

    // Il vecchio report parziale resta salvato finché il nuovo non è pronto.
    const reset = await prisma.sessionReport.updateMany({
      where: { id: reportId, userId, status: "FAILED" },
      data: {
        status: "PENDING",
        workerToken: null,
        progress: 10,
        progressMessage: "Nuova valutazione in corso...",
      } satisfies Prisma.SessionReportUpdateManyMutationInput,
    });
    if (reset.count === 0) return accepted();

    log.info("Report evaluation retry requested", { reportId, caseId: report.caseId });
    const run = () =>
      scheduleSimulationReportJob({ ...queue, reportId, userId, caseId: report.caseId });
    if (process.env.VERCEL) after(run);
    else void run();
    return accepted();
  } catch (error) {
    log.error("Report retry failed", { error });
    return toApiErrorResponse(error);
  }
}
