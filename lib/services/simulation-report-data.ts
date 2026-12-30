import type { CaseDifficulty, Prisma } from "@prisma/client";
import type { RelevantGuidelines } from "@/lib/services/rag-service";
import type { RagPillarTrace } from "@/lib/reports/pillar-radar";
import type { EvaluationResult } from "@/lib/services/evaluation-service";
import type { LegalAuditResult } from "@/lib/services/legal-audit-service";
import type { EconomicAuditResult } from "@/lib/services/economic-audit-service";
import type { ClinicalAuditResult } from "@/lib/services/clinical-audit-service";
import type { RelationalAuditResult } from "@/lib/services/relational-audit-service";
import type {
  ClinicalDeltaRow,
  CoachingFeedback,
  EconomicAnalysis,
  EmpathyCoachingNotes,
  FatalError,
  LegalProtectionStatus,
} from "@/lib/services/evaluation-report-types";
import type { ChatMessage, ExamPayload } from "@/lib/services/evaluation-service";
import {
  COMPENSATORY_PILLAR_CEILING,
  type BlockingFail,
  type EmpathyBehavioralBreakdown,
  type ScoreBreakdown,
} from "@/lib/services/evaluation-scoring";
import { readRagAuthoritative } from "@/lib/reports/pillar-radar";
import type { DiagnosisVerdict } from "@/lib/services/diagnosis-check-service";
import type { ConsentAssessment } from "@/lib/services/informed-consent-policy";
import { CRITICAL_PILLAR_LABEL, type CriticalPillar } from "@/lib/services/simulation-grading";
import { LEGAL_AUDIT_TECHNICAL_MARKER } from "@/lib/reports/legal-audit-marker";
import { readJobQueue, type JobQueuePayload } from "@/lib/services/simulation-report-job-queue";
import type { SessionPrescription } from "@/lib/simulator/prescription-trace";
import type { StoredExamReport } from "@/lib/simulator/exam-report";
import type { SessionRecap } from "@/lib/simulator/session-recap";

export type ClinicalCaseSnapshot = {
  difficulty: CaseDifficulty;
  medicalSpecialtyId: string | null;
  specialty: string | null;
  medicalSpecialty: { id: string; name: string } | null;
  baselineExamFindings?: unknown;
} | null;

/** Killer-Switch telemetry persisted inside SessionReport.rawTrace (Json). */
export type KillerSwitchTrace = {
  applied: boolean;
  rawTotalTrentesimi: number;
  finalTotalTrentesimi: number;
  cap: number;
};

export const PARTIAL_REPORT_STATUS = "PARTIAL";

/** La perizia non è riuscita per un errore tecnico. Vale anche per i report salvati prima dello stato parziale. */
export function isLegalAuditUnavailable(legalAudit: unknown): boolean {
  if (!legalAudit || typeof legalAudit !== "object") return false;
  const areas = (legalAudit as { uncoveredAreas?: unknown }).uncoveredAreas;
  return Array.isArray(areas) && areas.includes(LEGAL_AUDIT_TECHNICAL_MARKER);
}

export type PartialReport = {
  failedPillars: CriticalPillar[];
  /** I dati della sessione sono salvati: la valutazione si può ripetere. */
  canRetry: boolean;
};

/** Pilastri non valutati di un report parziale. `null` per ogni altro report. */
export function readPartialReport(rawTrace: unknown): PartialReport | null {
  if (!rawTrace || typeof rawTrace !== "object") return null;
  const trace = rawTrace as { reportStatus?: unknown; failedPillars?: unknown; legalAudit?: unknown };
  const legalUnavailable = isLegalAuditUnavailable(trace.legalAudit);
  if (trace.reportStatus !== PARTIAL_REPORT_STATUS && !legalUnavailable) return null;
  const known = Object.keys(CRITICAL_PILLAR_LABEL) as CriticalPillar[];
  const failed = Array.isArray(trace.failedPillars) ? trace.failedPillars : [];
  return {
    failedPillars: known.filter((pillar) => failed.includes(pillar) || (pillar === "legal" && legalUnavailable)),
    canRetry: trace.reportStatus === PARTIAL_REPORT_STATUS && readJobQueue(rawTrace) !== null,
  };
}

export function buildSessionReportData(params: {
  userId: string;
  caseId: string;
  clinicalCase: ClinicalCaseSnapshot;
  evaluationChatHistory: ChatMessage[];
  exams: ExamPayload[];
  normalizedReportText: string;
  evaluation: EvaluationResult;
  guidelines: RelevantGuidelines;
  /** Final grade on 0–30 trentesimi scale. Killer-Switch and pillar sbarramento may cap at 17.9. */
  totalScore: number;
  completedAt: Date;
  /** Wall / clinical simulation minutes (from CaseSession when available). */
  simulationElapsedMinutes?: number | null;
  /** Deterministic fatal errors detected post-evaluation (always persisted). */
  fatalErrors?: FatalError[];
  killerSwitch?: KillerSwitchTrace;
  /** Non-compensatory pillar fails. The /30 total cannot rise above 17.9 while any is present. */
  failedByCap?: boolean;
  blockingFails?: BlockingFail[];
  /** Dedicated LLM legal audit (Gelli-Bianco corpus-bound). */
  legalAudit?: LegalAuditResult;
  /** Dedicated LLM economic / prescribing appropriateness audit. */
  economicAudit?: EconomicAuditResult;
  /** Dedicated LLM clinical diagnostic-therapeutic audit. */
  clinicalAudit?: ClinicalAuditResult;
  /** Dedicated LLM relational / communication audit (RIAS, CARE, SPIKES). */
  relationalAudit?: RelationalAuditResult;
  /** Structured Ricettario prescriptions (AIFA/SSN pack tariffs). */
  prescribedMedications?: SessionPrescription[];
  /** Diario clinico / relazione di dimissione persistita sulla sessione. */
  clinicalSummary?: string | null;
  /** Document-bound examiner. Citations only: it does not replace the five scores. */
  ragPillars?: RagPillarTrace | null;
  /** Un audit critico non è riuscito dopo i retry: nessun voto finale. */
  partial?: {
    failedPillars: CriticalPillar[];
    /** Causa tecnica per pilastro, per la diagnosi: non viene mostrata allo studente. */
    causes?: Partial<Record<CriticalPillar, string>>;
    /** Dati per ripetere la valutazione. */
    jobQueue?: JobQueuePayload;
  } | null;
  empathyCoaching?: EmpathyCoachingNotes | null;
  /** Versione del motore che ha prodotto il report. */
  engineVersion?: string | null;
  diagnosisVerdict?: DiagnosisVerdict | null;
  consent?: ConsentAssessment | null;
  /** Errori proposti dall'LLM e non confermati dal registro. */
  unverifiedClaims?: FatalError[];
  /** Cronologia della sessione. Non entra nel voto. */
  recap?: SessionRecap | null;
  /** Referti completi generati durante la simulazione. */
  examReports?: Record<string, StoredExamReport>;
  scoreProvenance?: {
    scoreWaterfall: unknown;
    clinicalMatrix: unknown;
    guidelineEvidence: unknown;
    unifiedTrace: unknown;
    helpTelemetry?: {
      helpRequested: boolean;
      helpRequestCount: number;
      note: string;
    };
  } | null;
}): Prisma.SessionReportUncheckedUpdateInput {
  const {
    userId,
    caseId,
    clinicalCase,
    evaluationChatHistory,
    normalizedReportText,
    evaluation,
    guidelines,
    totalScore,
    completedAt,
    simulationElapsedMinutes,
    fatalErrors = [],
    killerSwitch,
    failedByCap = false,
    blockingFails = [],
    legalAudit,
    economicAudit,
    clinicalAudit,
    relationalAudit,
    prescribedMedications = [],
    clinicalSummary,
    ragPillars,
    scoreProvenance,
    partial = null,
    engineVersion = null,
    empathyCoaching = null,
    diagnosisVerdict = null,
    consent = null,
    unverifiedClaims = [],
    recap = null,
    examReports = {},
  } = params;

  const scores = evaluation.scores ?? {
    clinical: 0,
    legal: 0,
    exams: 0,
    economy: 0,
    empathy: 0,
  };
  const feedback = evaluation.feedback ?? {
    strengths: [] as string[],
    weaknesses: [] as string[],
    clinicalNote: "",
    prescribingNote: "",
    empathyNote: "",
    economyNote: "",
    correctSolution: "",
  };

  const evalLegalSources = Array.isArray(evaluation.evidence?.legalSources)
    ? evaluation.evidence.legalSources
    : [];
  const evalProtocolSources = Array.isArray(evaluation.evidence?.protocolSources)
    ? evaluation.evidence.protocolSources
    : [];
  const guidelineLegalSources = Array.isArray(guidelines.legal?.sources)
    ? guidelines.legal.sources
    : [];
  const guidelineProtocolSources = Array.isArray(guidelines.protocol?.sources)
    ? guidelines.protocol.sources
    : [];

  const legalEvidenceSources =
    evalLegalSources.length > 0 ? evalLegalSources : guidelineLegalSources;

  const protocolEvidenceSources =
    evalProtocolSources.length > 0 ? evalProtocolSources : guidelineProtocolSources;

  const killerSwitchTrace: KillerSwitchTrace = killerSwitch ?? {
    applied: false,
    rawTotalTrentesimi: totalScore,
    finalTotalTrentesimi: totalScore,
    cap: 17.9,
  };

  let clinicalAccuracy = Number(scores.clinical) || 0;
  let legalComplianceGelliBianco = Number(scores.legal) || 0;
  /** Exam appropriateness (0–100). Kept apart from the SSN economy score. */
  let prescribingAppropriateness = Number(scores.exams) || 0;
  let economicSustainability = Number(scores.economy) || 0;

  const reportBlocked = blockingFails.some((fail) => fail.pillar === "report");
  const legalBlocked = blockingFails.some((fail) => fail.pillar === "legal");
  if (reportBlocked) clinicalAccuracy = 0;
  if (reportBlocked || legalBlocked) {
    prescribingAppropriateness = Math.min(
      Number(prescribingAppropriateness) || 0,
      COMPENSATORY_PILLAR_CEILING,
    );
    economicSustainability = Math.min(
      Number(economicSustainability) || 0,
      COMPENSATORY_PILLAR_CEILING,
    );
  }

  return {
    userId,
    caseId,
    clinicalAccuracy,
    legalComplianceGelliBianco,
    prescribingAppropriateness,
    economicSustainability,
    empathy: scores.empathy,
    // Un report parziale non ha voto: 0 è solo il valore della colonna, la UI non lo mostra.
    totalScore: partial ? 0 : totalScore,
    medicalSpecialtyIdSnapshot: clinicalCase?.medicalSpecialtyId ?? null,
    medicalSpecialtyNameSnapshot:
      clinicalCase?.medicalSpecialty?.name ?? clinicalCase?.specialty ?? null,
    difficultySnapshot: clinicalCase?.difficulty ?? null,
    completedAt,
    // FAILED tiene il report parziale fuori da medie, classifiche e tentativi superati.
    status: partial ? "FAILED" : "COMPLETED",
    progress: 100,
    progressMessage: partial ? "Report parziale: voto non disponibile." : "Report pronto!",
    rawTrace: {
      engineVersion,
      ...(partial
        ? {
            reportStatus: PARTIAL_REPORT_STATUS,
            failedPillars: partial.failedPillars,
            failureCauses: partial.causes ?? {},
            ...(partial.jobQueue ? { jobQueue: JSON.parse(JSON.stringify(partial.jobQueue)) } : {}),
          }
        : {}),
      diagnosisVerdict: diagnosisVerdict
        ? { level: diagnosisVerdict.level, entered: diagnosisVerdict.diagnosisText, rationale: diagnosisVerdict.rationale }
        : null,
      informedConsent: consent,
      unverifiedClaims,
      ...(recap ? { recap: JSON.parse(JSON.stringify(recap)) } : {}),
      examReports: JSON.parse(JSON.stringify(examReports)),

      /** Explicit false so dashboard JSON filters never treat missing keys as dismissed. */
      dismissed: false,
      chatHistory: Array.isArray(evaluationChatHistory) ? evaluationChatHistory : [],
      exams: Array.isArray(evaluation.resolvedExams) ? evaluation.resolvedExams : [],
      resolvedExams: Array.isArray(evaluation.resolvedExams) ? evaluation.resolvedExams : [],
      reportText: normalizedReportText ?? "",
      clinicalSummary: clinicalSummary?.trim() || null,
      feedback,
      analytical: {
        criticalActions: Array.isArray(evaluation.criticalActions)
          ? evaluation.criticalActions
          : [],
        inappropriateActions: Array.isArray(evaluation.inappropriateActions)
          ? evaluation.inappropriateActions
          : [],
        empathyChecklist: Array.isArray(evaluation.empathyChecklist)
          ? evaluation.empathyChecklist
          : [],
        clinicalDeltaTable: Array.isArray(evaluation.clinicalDeltaTable)
          ? evaluation.clinicalDeltaTable
          : [],
        economicAnalysis: evaluation.economicAnalysis,
        coachingFeedback: evaluation.coachingFeedback,
        empathyCoaching,
        fatalErrors: Array.isArray(evaluation.fatalErrors) ? evaluation.fatalErrors : [],
      },
      /** Full deterministic Killer-Switch audit trail for coaching / appeals. */
      fatalErrors: Array.isArray(fatalErrors) ? fatalErrors : [],
      killerSwitch: killerSwitchTrace,
      /** Pillar sbarramento: clinical or legal under 40/100. Partials stay authentic. */
      failedByCap: failedByCap === true,
      blockingFails: Array.isArray(blockingFails) ? blockingFails : [],
      scoreBreakdown: evaluation.scoreBreakdown ?? null,
      /** Explicit empathy behavioral contract for report UI. */
      empathyBreakdown: evaluation.scoreBreakdown?.empathy ?? null,
      examEconomics: {
        budgetEuro: evaluation.examBudgetEuro ?? null,
        totalCostEuro: evaluation.totalExamCostEuro ?? null,
        medicationCostEuro: prescribedMedications.reduce((sum, rx) => sum + rx.price, 0),
      },
      medications: prescribedMedications,
      therapyEvaluation: evaluation.scoreBreakdown?.clinical?.therapy ?? null,
      failedDiagnosisCount: evaluation.scoreBreakdown?.clinical?.failedDiagnosisCount ?? 0,
      diagnosisPenalty: evaluation.scoreBreakdown?.clinical?.diagnosisPenalty ?? 0,
      finalStressLevel: evaluation.scoreBreakdown?.communication?.finalStressLevel ?? null,
      stressPenalty: evaluation.scoreBreakdown?.communication?.stressPenalty ?? 0,
      criticalPatientStress: evaluation.scoreBreakdown?.communication?.criticalPatientStress === true,
      helpTelemetry: scoreProvenance?.helpTelemetry ??
        evaluation.helpTelemetry ?? {
          helpRequested: false,
          helpRequestCount: 0,
        },
      ...(scoreProvenance
        ? {
            scoreWaterfall: JSON.parse(JSON.stringify(scoreProvenance.scoreWaterfall ?? null)),
            clinicalMatrix: JSON.parse(JSON.stringify(scoreProvenance.clinicalMatrix ?? null)),
            guidelineEvidence: JSON.parse(JSON.stringify(scoreProvenance.guidelineEvidence ?? null)),
            unifiedTrace: JSON.parse(JSON.stringify(scoreProvenance.unifiedTrace ?? null)),
          }
        : {}),
      ...(typeof simulationElapsedMinutes === "number" && simulationElapsedMinutes > 0
        ? { simulationElapsedMinutes }
        : {}),
      evidence: {
        ...(evaluation.evidence ?? {}),
        legalSources: legalEvidenceSources,
        protocolSources: protocolEvidenceSources,
      },
      legalEvaluation: {
        retrievalSource: guidelines.legal?.source ?? "none",
        retrievalQuery: guidelines.query ?? "",
        retrievedChunks: Array.isArray(guidelines.legal?.chunks) ? guidelines.legal.chunks : [],
        retrievedSources: guidelineLegalSources,
        overallLegalScore: scores.legal,
      },
      protocolEvaluation: {
        retrievalSource: guidelines.protocol?.source ?? "none",
        retrievedChunks: Array.isArray(guidelines.protocol?.chunks)
          ? guidelines.protocol.chunks
          : [],
        retrievedSources: guidelineProtocolSources,
      },
      ...(legalAudit ? { legalAudit } : {}),
      ...(economicAudit ? { economicAudit } : {}),
      ...(clinicalAudit ? { clinicalAudit } : {}),
      ...(relationalAudit ? { relationalAudit } : {}),
      ...(ragPillars ? { ragPillars } : {}),
    },
    notes: partial
      ? `Report parziale: ${partial.failedPillars.map((pillar) => CRITICAL_PILLAR_LABEL[pillar]).join(", ")} non disponibile.`
      : legalAudit
      ? `Audit legale: ${legalAudit.overallVerdict} (${legalAudit.complianceScore}%)`
      : "",
  };
}

export type EliteReportData = {
  sessionId: string;
  scores: {
    clinical: number;
    legal: number;
    exams: number;
    empathy: number;
    economy: number;
  };
  feedback?: EvaluationResult["feedback"];
  evidence?: {
    legalSources?: string[];
    protocolSources?: string[];
  };
  legalInstrumentReviews?: Array<{
    instrument: string;
    documentTitle: string;
    compliance: "rispettato" | "violato" | "parziale" | "non_applicabile";
    rationale: string;
  }>;
  legalProtectionStatus?: LegalProtectionStatus;
  clinicalDeltaTable?: ClinicalDeltaRow[];
  economicAnalysis?: EconomicAnalysis;
  coachingFeedback?: CoachingFeedback;
  empathyBreakdown?: EmpathyBehavioralBreakdown | null;
  scoreBreakdown?: ScoreBreakdown | null;
  legalAudit?: LegalAuditResult;
  clinicalAudit?: ClinicalAuditResult;
  economicAudit?: EconomicAuditResult;
  totalScore: number;
  ragAuthoritative?: boolean;
};

export function buildReportDataFromSession(session: {
  id: string;
  clinicalAccuracy: number;
  legalComplianceGelliBianco: number;
  prescribingAppropriateness: number;
  economicSustainability: number;
  empathy: number;
  totalScore: number;
  rawTrace: unknown;
}) {
  const trace = (session.rawTrace ?? {}) as {
    feedback?: EvaluationResult["feedback"];
    evidence?: {
      legalSources?: string[];
      protocolSources?: string[];
    };
    legalEvaluation?: {
      instrumentReviews?: EliteReportData["legalInstrumentReviews"];
    };
    analytical?: {
      legalProtectionStatus?: LegalProtectionStatus;
      clinicalDeltaTable?: ClinicalDeltaRow[];
      economicAnalysis?: EconomicAnalysis;
      coachingFeedback?: CoachingFeedback;
    };
    empathyBreakdown?: EmpathyBehavioralBreakdown | null;
    scoreBreakdown?: ScoreBreakdown | null;
    legalAudit?: LegalAuditResult;
    clinicalAudit?: ClinicalAuditResult;
    economicAudit?: EconomicAuditResult;
    ragPillars?: { authoritative?: boolean };
  };

  const legalEvidenceSources = trace.evidence?.legalSources ?? [];
  const protocolEvidenceSources = trace.evidence?.protocolSources ?? [];
  const ragAuthoritative = readRagAuthoritative(trace);

  return {
    sessionId: session.id,
    scores: {
      clinical: session.clinicalAccuracy,
      legal: session.legalComplianceGelliBianco,
      exams: session.prescribingAppropriateness,
      empathy: session.empathy,
      economy: session.economicSustainability,
    },
    feedback: trace.feedback,
    evidence: {
      legalSources: legalEvidenceSources,
      protocolSources: protocolEvidenceSources,
    },
    legalInstrumentReviews: trace.legalEvaluation?.instrumentReviews,
    legalProtectionStatus: trace.analytical?.legalProtectionStatus,
    clinicalDeltaTable: trace.analytical?.clinicalDeltaTable,
    economicAnalysis: trace.analytical?.economicAnalysis,
    coachingFeedback: trace.analytical?.coachingFeedback,
    empathyBreakdown: trace.empathyBreakdown ?? trace.scoreBreakdown?.empathy ?? null,
    scoreBreakdown: trace.scoreBreakdown ?? null,
    legalAudit: trace.legalAudit,
    clinicalAudit: trace.clinicalAudit,
    economicAudit: trace.economicAudit,
    totalScore: session.totalScore,
    ragAuthoritative,
  } satisfies EliteReportData;
}
