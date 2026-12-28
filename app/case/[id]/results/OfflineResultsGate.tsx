"use client";

import { useEffect, useState } from "react";
import { EliteResultsClient } from "./EliteResultsClient";
import { readOfflineReportCache } from "@/lib/reports/offline-report-cache";
import { CRITICAL_PILLAR_LABEL, type CriticalPillar } from "@/lib/services/simulation-grading";
import { buildResultsRadar } from "@/lib/reports/pillar-radar";
import type { EliteReportData } from "@/lib/services/simulation-report-data";
import type {
  ClinicalDeltaRow,
  CoachingFeedback,
  EconomicAnalysis,
} from "@/lib/services/evaluation-report-types";

type OfflineResultsGateProps = {
  caseId: string;
  sessionId: string;
  caseTitle?: string;
  correctSolution?: string;
  legalSources?: string[];
};

function safeNum(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function eliteToClientProps(
  data: EliteReportData,
  extras: {
    caseTitle?: string;
    sessionId?: string;
    currentCaseId?: string;
    correctSolution?: string;
    legalSources?: string[];
  },
) {
  const radarData = buildResultsRadar({
    caseId: extras.currentCaseId,
    ragAuthoritative: data.ragAuthoritative === true,
    scores: {
      clinical: safeNum(data.scores.clinical),
      legal: safeNum(data.scores.legal),
      exams: safeNum(data.scores.exams),
      economy: safeNum(data.scores.economy),
      empathy: safeNum(data.scores.empathy),
    },
    clinicalAudit: data.clinicalAudit,
    legalAudit: data.legalAudit,
    economicAudit: data.economicAudit,
  });

  return {
    totalScore: safeNum(data.totalScore),
    radarData,
    caseTitle: extras.caseTitle,
    currentCaseId: extras.currentCaseId,
    sessionId: extras.sessionId || data.sessionId,
    strengths: Array.isArray(data.feedback?.strengths) ? data.feedback.strengths : [],
    weaknesses: Array.isArray(data.feedback?.weaknesses) ? data.feedback.weaknesses : [],
    correctSolution: extras.correctSolution || data.feedback?.correctSolution,
    clinicalDeltaTable: (Array.isArray(data.clinicalDeltaTable)
      ? data.clinicalDeltaTable
      : []) as ClinicalDeltaRow[],
    economicAnalysis: data.economicAnalysis as EconomicAnalysis | undefined,
    coachingFeedback: data.coachingFeedback as CoachingFeedback | undefined,
    empathyBreakdown: data.empathyBreakdown ?? data.scoreBreakdown?.empathy ?? null,
    scoreBreakdown: data.scoreBreakdown ?? null,
    legalReport: data.legalAudit ?? null,
    clinicalAudit: data.clinicalAudit ?? null,
    economicAudit: data.economicAudit ?? null,
    ragAuthoritative: data.ragAuthoritative === true,
  };
}

export function OfflineResultsGate({
  caseId,
  sessionId,
  caseTitle,
  correctSolution,
  legalSources,
}: OfflineResultsGateProps) {
  const [data, setData] = useState<EliteReportData | null>(null);
  const [failedPillars, setFailedPillars] = useState<CriticalPillar[] | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const cached = readOfflineReportCache(sessionId);
    if (cached) {
      setData(cached);
      return;
    }

    if (!sessionId || sessionId.startsWith("local-")) {
      setFailed(true);
      return;
    }

    (async () => {
      try {
        const res = await fetch(
          `/api/simulation/report/status?reportId=${encodeURIComponent(sessionId)}`,
        );
        const payload = (await res.json().catch(() => null)) as {
          status?: string;
          failedPillars?: CriticalPillar[];
          canRetry?: boolean;
          reportData?: EliteReportData | null;
          legalReport?: EliteReportData["legalAudit"] | null;
        } | null;
        if (cancelled) return;
        if (res.ok && (payload?.status === "COMPLETED" || payload?.status === "PARTIAL") && payload.reportData) {
          setFailedPillars(payload.failedPillars ?? null);
          setCanRetry(payload.canRetry === true);
          setData({
            ...payload.reportData,
            legalAudit: payload.reportData.legalAudit ?? payload.legalReport ?? undefined,
          });
          return;
        }
      } catch {
        /* fall through */
      }
      if (!cancelled) setFailed(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (!data && !failed) {
    return (
      <div className="border border-[var(--aequan-border)] bg-[var(--aequan-panel-bg)] px-5 py-8 text-center text-sm text-[var(--aequan-text-secondary)] shadow-sm">
        Caricamento report di fine simulazione…
      </div>
    );
  }

  if (!data) {
    const fallback: EliteReportData = {
      sessionId: sessionId || `local-${caseId}`,
      scores: { clinical: 0, legal: 0, exams: 0, empathy: 0, economy: 0 },
      totalScore: 0,
      feedback: {
        strengths: [],
        weaknesses: [
          "Report non trovato sul database remoto. Mostrata la scheda locale del caso (registry).",
        ],
        clinicalNote: "Punteggi non disponibili: sessione non persistita su Prisma.",
        prescribingNote: "Appropriatezza prescrittiva non calcolata in assenza di sessione remota.",
        empathyNote: "Audit D-RIME non disponibile offline senza snapshot locale.",
        economyNote: "Sostenibilità economica non calcolata in assenza di sessione remota.",
        correctSolution: correctSolution ?? "",
      },
      evidence: { legalSources: legalSources ?? [], protocolSources: [] },
    };
    const props = eliteToClientProps(fallback, {
      caseTitle: caseTitle || caseId,
      currentCaseId: caseId,
      sessionId,
      correctSolution,
      legalSources,
    });
    return <EliteResultsClient {...props} />;
  }

  const props = eliteToClientProps(data, {
    caseTitle: caseTitle || caseId,
    currentCaseId: caseId,
    sessionId,
    correctSolution,
    legalSources,
  });
  return (
    <EliteResultsClient
      {...props}
      partial={
        failedPillars
          ? { failedPillars, canRetry, labels: failedPillars.map((pillar) => CRITICAL_PILLAR_LABEL[pillar]) }
          : null
      }
    />
  );
}
