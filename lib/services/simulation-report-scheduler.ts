import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { buildJobQueueRawTrace, readJobQueue } from "@/lib/services/simulation-report-job-queue";
import {
  processSimulationReportJob,
  shouldResumeReportJob,
  type SimulationReportJobInput,
} from "@/lib/services/simulation-report-worker";

export { buildJobQueueRawTrace, shouldResumeReportJob };

const schedulerLogger = createLogger("simulation-report-scheduler");

const globalForScheduler = globalThis as unknown as {
  simulationReportJobs?: Map<string, Promise<void>>;
};

const activeJobs = globalForScheduler.simulationReportJobs ?? new Map<string, Promise<void>>();
globalForScheduler.simulationReportJobs = activeJobs;

export function scheduleSimulationReportJob(
  input: SimulationReportJobInput,
  options?: { reclaim?: boolean },
): Promise<void> {
  const existing = activeJobs.get(input.reportId);
  if (existing && !options?.reclaim) {
    schedulerLogger.info("Report job already running — skip duplicate schedule", {
      reportId: input.reportId,
      caseId: input.caseId,
    });
    return existing;
  }

  schedulerLogger.info("Scheduling simulation report job", {
    reportId: input.reportId,
    caseId: input.caseId,
    userId: input.userId,
  });

  let job!: Promise<void>;
  job = processSimulationReportJob(input)
    .catch((error) => {
      schedulerLogger.error("Unhandled simulation report job rejection", {
        reportId: input.reportId,
        error,
      });
    })
    .finally(() => {
      if (activeJobs.get(input.reportId) === job) {
        activeJobs.delete(input.reportId);
      }
      schedulerLogger.info("Simulation report job slot released", {
        reportId: input.reportId,
      });
    });

  activeJobs.set(input.reportId, job);
  return job;
}

/**
 * Riprende un job perso. Restituisce la promessa del job, così la route può tenerlo
 * vivo con `after()`; `null` se non c'è nulla da riprendere.
 */
export async function ensureSimulationReportProcessing(
  reportId: string,
  userId: string,
): Promise<{ job: Promise<void> } | null> {
  const report = await prisma.sessionReport.findUnique({
    where: { id: reportId },
    select: {
      id: true,
      userId: true,
      caseId: true,
      status: true,
      updatedAt: true,
      rawTrace: true,
    },
  });

  if (!report || report.userId !== userId) {
    return null;
  }

  if (!shouldResumeReportJob(report.status, report.updatedAt)) {
    return null;
  }

  // Same-isolate dedup only while the row is still PENDING. A stale PROCESSING
  // row must be reclaimable even if this process still holds a hung promise.
  if (report.status === "PENDING" && activeJobs.has(reportId)) {
    return null;
  }

  const queue = readJobQueue(report.rawTrace);
  if (!queue) {
    schedulerLogger.warn("Cannot kick report job — missing jobQueue payload", { reportId });
    return null;
  }

  schedulerLogger.info("Kicking simulation report job from status poll", {
    reportId,
    status: report.status,
  });

  const job = scheduleSimulationReportJob(
    {
      ...queue,
      reportId: report.id,
      userId: report.userId,
      caseId: report.caseId,
    },
    { reclaim: report.status === "PROCESSING" },
  );
  return { job };
}

export function isSimulationReportJobActive(reportId: string): boolean {
  return activeJobs.has(reportId);
}
