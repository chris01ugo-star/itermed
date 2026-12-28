/**
 * Proprietà del job di valutazione. Chi prende in carico il report riceve un token e può
 * scrivere solo finché quel token è sulla riga: un job lento, superato da un tentativo più
 * recente, non sovrascrive nulla.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** A PROCESSING row with no progress write for this long may be claimed again. */
export const REPORT_PROCESSING_STALE_MS = 4 * 60 * 1000;

export type ReportLease = { reportId: string; workerToken: string };

export class ReportLeaseLostError extends Error {
  constructor(reportId: string) {
    super(`Report ${reportId}: preso in carico da un tentativo più recente.`);
    this.name = "ReportLeaseLostError";
  }
}

/**
 * Atomically move PENDING (or a PROCESSING row stale for 4 minutes) to PROCESSING.
 * Returns null when another worker owns the row, or it is already COMPLETED/FAILED.
 */
export async function claimSimulationReportJob(reportId: string): Promise<ReportLease | null> {
  const workerToken = randomUUID();
  const staleBefore = new Date(Date.now() - REPORT_PROCESSING_STALE_MS);
  const claimed = await prisma.sessionReport.updateMany({
    where: {
      id: reportId,
      OR: [{ status: "PENDING" }, { status: "PROCESSING", updatedAt: { lt: staleBefore } }],
    },
    data: {
      status: "PROCESSING",
      workerToken,
      progress: 15,
      progressMessage: "Preparazione analisi caso...",
    },
  });
  return claimed.count > 0 ? { reportId, workerToken } : null;
}

/** Scrive solo se il token è ancora quello sulla riga, altrimenti interrompe il job. */
export async function writeOwnedReport(
  lease: ReportLease,
  data: Prisma.SessionReportUncheckedUpdateManyInput,
): Promise<void> {
  const written = await prisma.sessionReport.updateMany({
    where: { id: lease.reportId, workerToken: lease.workerToken, status: "PROCESSING" },
    data,
  });
  if (written.count === 0) throw new ReportLeaseLostError(lease.reportId);
}
