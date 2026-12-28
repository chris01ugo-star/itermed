import { after } from "next/server";
import { getSessionUserId, unauthorizedJson } from "@/lib/api-session";
import { toApiErrorResponse, ValidationError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { mapClinicalAuditToDTO } from "@/lib/mappers/clinical-audit-mapper";
import { mapEconomicAuditToDTO } from "@/lib/mappers/economic-audit-mapper";
import { mapLegalAuditToDTO } from "@/lib/mappers/legal-audit-mapper";
import { mapRelationalAuditToDTO } from "@/lib/mappers/relational-audit-mapper";
import { prisma } from "@/lib/prisma";
import type { ClinicalAuditResult } from "@/lib/services/clinical-audit-service";
import type { EconomicAuditResult } from "@/lib/services/economic-audit-service";
import type { LegalAuditResult } from "@/lib/services/legal-audit-service";
import type { RelationalAuditResult } from "@/lib/services/relational-audit-service";
import { PARTIAL_REPORT_STATUS, buildReportDataFromSession, readPartialReport } from "@/lib/services/simulation-report-data";
import {
  ensureSimulationReportProcessing,
  shouldResumeReportJob,
} from "@/lib/services/simulation-report-scheduler";

export const runtime = "nodejs";
/** La ripresa di un job interrotto gira dopo la risposta e serve tutto il tempo del job. */
export const maxDuration = 300;

function extractAuditFromRawTrace<T extends object>(
  rawTrace: unknown,
  key: "legalAudit" | "economicAudit" | "clinicalAudit" | "relationalAudit",
): T | null {
  if (!rawTrace || typeof rawTrace !== "object") return null;
  const value = (rawTrace as Record<string, unknown>)[key];
  if (!value || typeof value !== "object") return null;
  return value as T;
}

export async function GET(request: Request) {
  const routeLogger = createLogger("simulation-report-status");

  try {
    const userId = await getSessionUserId();
    if (!userId) return unauthorizedJson();

    const params = new URL(request.url).searchParams;
    const reportId = params.get("reportId") ?? params.get("sessionId");

    if (!reportId) {
      throw new ValidationError("reportId (or sessionId) query parameter is required.");
    }

    const report = await prisma.sessionReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        userId: true,
        status: true,
        updatedAt: true,
        progress: true,
        progressMessage: true,
        notes: true,
        clinicalAccuracy: true,
        legalComplianceGelliBianco: true,
        prescribingAppropriateness: true,
        economicSustainability: true,
        empathy: true,
        totalScore: true,
        rawTrace: true,
      },
    });

    if (!report || report.userId !== userId) {
      routeLogger.info("Polling status — report not found or forbidden", { reportId, userId });
      return Response.json({ error: "Not found", code: "NOT_FOUND" }, { status: 404 });
    }

    if (shouldResumeReportJob(report.status, report.updatedAt)) {
      const resumed = await ensureSimulationReportProcessing(reportId, userId);
      // Senza `after` Vercel congela l'istanza alla risposta e il job ripreso si perde di nuovo.
      if (resumed && process.env.VERCEL) after(() => resumed.job);
    }

    routeLogger.info("Polling status checked", {
      reportId,
      status: report.status,
      progress: report.progress,
      progressMessage: report.progressMessage,
    });

    const partial =
      report.status === "FAILED" || report.status === "COMPLETED" ? readPartialReport(report.rawTrace) : null;
    const hasReport = report.status === "COMPLETED" || partial !== null;
    const legalReport = hasReport
      ? mapLegalAuditToDTO(
          extractAuditFromRawTrace<LegalAuditResult>(report.rawTrace, "legalAudit"),
        )
      : null;
    const economicReport = hasReport
      ? mapEconomicAuditToDTO(
          extractAuditFromRawTrace<EconomicAuditResult>(report.rawTrace, "economicAudit"),
        )
      : null;
    const clinicalReport = hasReport
      ? mapClinicalAuditToDTO(
          extractAuditFromRawTrace<ClinicalAuditResult>(report.rawTrace, "clinicalAudit"),
        )
      : null;
    const relationalReport = hasReport
      ? mapRelationalAuditToDTO(
          extractAuditFromRawTrace<RelationalAuditResult>(report.rawTrace, "relationalAudit"),
        )
      : null;

    return Response.json({
      reportId: report.id,
      sessionId: report.id,
      status: partial ? PARTIAL_REPORT_STATUS : report.status,
      ...(partial ? { failedPillars: partial.failedPillars, canRetry: partial.canRetry } : {}),
      progress: report.progress,
      progressMessage: report.progressMessage,
      ...(report.status === "FAILED" && !partial && typeof report.notes === "string" && report.notes
        ? { error: report.notes }
        : {}),
      reportData: hasReport ? buildReportDataFromSession(report) : null,
      legalReport,
      economicReport,
      clinicalReport,
      relationalReport,
    });
  } catch (error) {
    routeLogger.error("Report status lookup failed", { error });
    return toApiErrorResponse(error);
  }
}
