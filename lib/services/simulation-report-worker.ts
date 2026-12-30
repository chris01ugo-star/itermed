import { userCanPlayCase } from "@/lib/access";
import { classifyAuditFailure } from "@/lib/ai/audit-failure";
import { createLogger, type Logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { evaluationService } from "@/lib/services/evaluation-service";
import type { EvaluationResult } from "@/lib/services/evaluation-service";
import { ragService } from "@/lib/services/rag-service";
import {
  canonicalSpecialtyName,
  isUniversalSpecialty,
  readSecondarySpecialties,
  specialtyNameFromCaseId,
} from "@/lib/services/specialty-scope";
import { getExamValuesCatalog } from "@/lib/exam-values-service";
import {
  extractMandatoryFirstLevelExams,
  resolveExamBudgetEuro,
  resolveExamCostsFromCatalog,
  writtenReportForEvaluation,
} from "@/lib/services/evaluation-scoring";
import { buildExecutedActionIds } from "@/lib/services/evaluation-clinical-esc";
import {
  BEDSIDE_ACTION_IDS,
  DIALOGUE_ACTION_ID,
  dialogueActionIds,
  examIdSatisfies,
  isPerformableAction,
} from "@/lib/exam-aliases";
import { examRoleRules } from "@/lib/services/exam-role";
import { narratedProcedureIds } from "@/lib/services/procedure-evidence";
import { assessProcedures } from "@/lib/services/procedure-role";
import { emergencyActionsFromMilestones, mergeEmergencyActions } from "@/lib/simulator/emergency-commands";
import { resolveCommunicationProfile } from "@/lib/services/case-communication-profile";
import {
  resolveExpectedDiagnosis,
  verifyFinalDiagnosis,
  type DiagnosisVerdict,
} from "@/lib/services/diagnosis-check-service";
import { CONSENT_ACTION_IDS, assessInformedConsent } from "@/lib/services/informed-consent-policy";
import {
  KILLER_SWITCH_CAP,
  buildActionTimings,
  doctorText,
  gradeSimulation,
  type CriticalPillar,
} from "@/lib/services/simulation-grading";
import { applyTherapyConditions } from "@/lib/services/therapy-conditions";
import {
  buildSessionReportData,
  type ClinicalCaseSnapshot,
} from "@/lib/services/simulation-report-data";
import {
  buildEconomicLists,
  cleanReportText,
  isContradictedOmission,
  reconcileDeltaTable,
  reconcileFeedback,
  type SessionFacts,
} from "@/lib/services/report-consistency";
import {
  REPORT_PROCESSING_STALE_MS,
  ReportLeaseLostError,
  claimSimulationReportJob,
  writeOwnedReport,
  type ReportLease,
} from "@/lib/services/simulation-report-lease";
import { toJobQueuePayload } from "@/lib/services/simulation-report-job-queue";
import { economyComment, examsComment } from "@/lib/reports/pillar-comments";
import type { ChatMessage, ExamPayload } from "@/lib/services/evaluation-service";
import { formatGeneratedReportsForAudit } from "@/lib/simulator/exam-report";
import { buildEmpathyNeuroCoaching, mergeEmpathyCoaching } from "@/lib/services/empathy-neuro-rubric";
import { isLegalAuditTechnicalFailure, legalVerdictForScore, runLegalAudit, createLegalAuditTechnicalFallback, resolveReferenceGuidelines, summarizeLegalCoaching, withInformedConsentAction, type LegalAuditResult } from "@/lib/services/legal-audit-service";
import {
  runEconomicAudit,
  type EconomicAuditResult,
} from "@/lib/services/economic-audit-service";
import {
  runClinicalAudit,
  type ClinicalAuditResult,
} from "@/lib/services/clinical-audit-service";
import {
  extractDoctorIntents,
  runRelationalAudit,
  verdictFromScore,
  type RelationalAuditResult,
} from "@/lib/services/relational-audit-service";
import type { GuidelineChunk } from "@/lib/services/rag-service";
import type { ExamClinicalMeta } from "@/lib/exam-default-values";
import { flattenCatalogExams } from "@/lib/exam-catalog-structure";
import { resolveSsnTariffEuro } from "@/lib/services/exam-ssn-tariff-resolver";
import {
  fetchSessionMilestones,
  parseHelpTelemetryFromMilestones,
} from "@/lib/simulator/milestone-tracker";
import { loadSessionRecap } from "@/lib/services/session-recap-service";
import { generatedReportsFrom } from "@/lib/simulator/session-exam-overrides";
import type { SessionRecap } from "@/lib/simulator/session-recap";
import { asStringArray } from "@/lib/simulator/session-id";
import { parseChatHistory } from "@/lib/simulator/persist-chat-turn";
import { parseGoldStandardPath } from "@/lib/cases/simulation-time";
import {
  mergePrescriptionTracesIntoChat,
  parseSessionPrescriptions,
  type SessionPrescription,
} from "@/lib/simulator/prescription-trace";
import { getCaseById } from "@/lib/data/cases/registry";
import {
  buildDocumentSearchQuery,
  evaluateTraceAgainstDocuments,
  type ReportCaseData,
  type SelectedReportOption,
} from "@/lib/services/rag-pillar-evaluation";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { estimateAgeFromTitle, patientDisplayName } from "@/lib/prassi/demo-vitals";
import { resolveCaseStressProfile } from "@/lib/simulator/patient-stress-engine";
import { persistLaboratoryWorkbenchReportIfReady } from "@/lib/simulator/laboratory-evaluator";
import { loadStoredLabBlueprint } from "@/lib/simulator/load-lab-flow";
import { buildGuidelineEvidence, stampWaterfallFinals } from "@/lib/services/hybrid-pillar-scoring";
import {
  buildClinicalMatrix,
  buildUnifiedSimulationTrace,
  formatUnifiedTraceForPrompt,
} from "@/lib/services/unified-simulation-trace";

function mapLegalChunksForAudit(
  chunks: GuidelineChunk[] | null | undefined,
): Array<{
  chunkId: string;
  title: string;
  section?: string;
  article?: string;
  year?: number;
  text: string;
}> {
  if (!Array.isArray(chunks)) return [];
  return chunks
    .map((chunk, index) => {
      const chunkId =
        (typeof chunk.chunkId === "string" && chunk.chunkId.trim()) ||
        (typeof chunk.documentId === "string" && chunk.documentId.trim()
          ? `${chunk.documentId}-${index}`
          : "");
      if (!chunkId || !chunk.content?.trim()) return null;
      const yearRaw = chunk.year;
      const year =
        typeof yearRaw === "number" && Number.isFinite(yearRaw)
          ? yearRaw
          : typeof yearRaw === "string" && /^(19|20)\d{2}$/.test(yearRaw.trim())
            ? Number(yearRaw.trim())
            : undefined;
      return {
        chunkId,
        title: chunk.title || "Documento legale",
        ...(chunk.section ? { section: chunk.section } : {}),
        ...(chunk.article ? { article: chunk.article } : {}),
        ...(year != null ? { year } : {}),
        text: chunk.content,
      };
    })
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
}

async function safeRunLegalAudit(params: {
  simulationLog: {
    chatHistory: ChatMessage[];
    requestedExams: ExamPayload[];
    finalDiagnosis?: string;
    performedActions?: Array<{ id: string; type: "ACTION" | "DOCUMENT"; name: string }>;
    clinicalSummary?: string;
    reportText?: string;
  };
  legalChunks: ReturnType<typeof mapLegalChunksForAudit>;
  referenceGuidelines?: string[];
  caseNotes?: string | null;
  patientCondition?: string | null;
  verifiedFacts?: string | null;
  log: Logger;
}): Promise<LegalAuditResult> {
  try {
    return await runLegalAudit({
      simulationLog: params.simulationLog,
      legalChunks: params.legalChunks,
      referenceGuidelines: params.referenceGuidelines,
      caseNotes: params.caseNotes,
      patientCondition: params.patientCondition,
      verifiedFacts: params.verifiedFacts,
    });
  } catch (error) {
    const failure = classifyAuditFailure(error);
    params.log.error("Legal audit failed — report will be partial", failure);
    return { ...createLegalAuditTechnicalFallback(), technicalFailures: [failure] };
  }
}

const EXAM_NAME_BY_ID = new Map(
  flattenCatalogExams().map((row) => [row.id, row.name] as const),
);

function resolveExamCostEuro(
  examId: string,
  catalog: Record<string, ExamClinicalMeta>,
  fallbackCost?: number,
  authoredPriceEuro?: number,
): number {
  return resolveSsnTariffEuro({
    examId,
    catalog,
    authoredPriceEuro,
    fallbackCost,
  });
}

/** Nome dell'esame per lo studente: quello del caso, poi quello del catalogo. */
function examDisplayName(id: string, registeredCase: ClinicalCase | undefined): string {
  const authored = [...(registeredCase?.mandatoryExams ?? []), ...(registeredCase?.inappropriateExams ?? [])].find(
    (exam) => exam.examId === id,
  );
  return authored?.name || EXAM_NAME_BY_ID.get(id) || id.replace(/[-_]+/g, " ");
}

function authoredPrice(id: string, registeredCase: ClinicalCase | undefined): number | undefined {
  return registeredCase?.mandatoryExams?.find((exam) => exam.examId === id)?.priceEuro;
}

function buildGoldPathExamsForAudit(params: {
  registeredCase: ClinicalCase | undefined;
  goldStandardPath: string[];
  examCatalog: Record<string, ExamClinicalMeta>;
}): Array<{ id: string; name: string; costEuro: number }> {
  const { registeredCase, goldStandardPath, examCatalog } = params;
  const mandatory = registeredCase?.mandatoryExams;
  if (Array.isArray(mandatory) && mandatory.length > 0) {
    return mandatory.map((exam) => ({
      id: exam.examId,
      name: exam.name || EXAM_NAME_BY_ID.get(exam.examId) || exam.examId,
      costEuro: resolveExamCostEuro(
        exam.examId,
        examCatalog,
        undefined,
        exam.priceEuro,
      ),
    }));
  }

  const path =
    registeredCase?.goldStandardPath?.length
      ? registeredCase.goldStandardPath
      : goldStandardPath;
  const goldIds = extractMandatoryFirstLevelExams(path);
  return goldIds.map((id) => ({
    id,
    name: EXAM_NAME_BY_ID.get(id) || id,
    costEuro: resolveExamCostEuro(id, examCatalog),
  }));
}

function buildRequestedExamsForAudit(params: {
  exams: ExamPayload[];
  requestedExamIds: string[];
  goldPathExams: Array<{ id: string; name: string; costEuro: number }>;
  examCatalog: Record<string, ExamClinicalMeta>;
}): Array<{ id: string; name: string; costEuro: number; isGoldPath: boolean }> {
  const { exams, requestedExamIds, goldPathExams, examCatalog } = params;
  const { exams: resolved } = resolveExamCostsFromCatalog(exams, examCatalog);
  const byId = new Map(resolved.map((e) => [e.id, e]));

  for (const id of requestedExamIds) {
    if (!id || byId.has(id)) continue;
    byId.set(id, {
      id,
      name: EXAM_NAME_BY_ID.get(id) || id,
      cost: resolveExamCostEuro(id, examCatalog),
      timeMinutes: examCatalog[id]?.routineMinutes ?? 60,
    });
  }

  return [...byId.values()].map((exam) => {
    const isGoldPath = goldPathExams.some((gold) => examIdSatisfies(exam.id, gold.id));
    return {
      id: exam.id,
      name: exam.name || EXAM_NAME_BY_ID.get(exam.id) || exam.id,
      costEuro: resolveExamCostEuro(exam.id, examCatalog, exam.cost),
      isGoldPath,
    };
  });
}

function mapProtocolChunksForEconomicAudit(
  chunks: GuidelineChunk[] | null | undefined,
): Array<{ title: string; text: string }> {
  if (!Array.isArray(chunks)) return [];
  return chunks
    .filter((c) => typeof c.content === "string" && c.content.trim().length > 0)
    .map((c) => ({
      title: c.title || "Protocollo clinico",
      text: c.content,
    }));
}

async function safeRunEconomicAudit(params: {
  requestedExams: ReturnType<typeof buildRequestedExamsForAudit>;
  goldPathExams: ReturnType<typeof buildGoldPathExamsForAudit>;
  clinicalContext: string;
  economicGuidelineChunks: Array<{ title: string; text: string }>;
  prescriptions?: Array<{
    commercialName: string;
    activeIngredient?: string;
    route: string;
    posology: string;
    price: number;
  }>;
  log: Logger;
}): Promise<EconomicAuditResult> {
  try {
    return await runEconomicAudit({
      requestedExams: params.requestedExams,
      goldPathExams: params.goldPathExams,
      clinicalContext: params.clinicalContext,
      economicGuidelineChunks: params.economicGuidelineChunks,
      prescriptions: params.prescriptions,
    });
  } catch (error) {
    params.log.warn("Economic audit failed — deterministic comment only", classifyAuditFailure(error));
    const totalSpentEuro = params.requestedExams.reduce((acc, e) => acc + (e.costEuro || 0), 0);
    const idealCostEuro = params.goldPathExams.reduce((acc, e) => acc + (e.costEuro || 0), 0);
    return {
      status: "NOT_EVALUABLE",
      overallVerdict: "MODERATE_OVERTESTING",
      efficiencyScore: 0,
      executiveSummary:
        "Audit economico non completato: il giudizio di appropriatezza e sostenibilità non è disponibile.",
      financialSummary: {
        totalSpentEuro: Number(totalSpentEuro.toFixed(2)),
        idealCostEuro: Number(idealCostEuro.toFixed(2)),
        deltaEuro: Number((totalSpentEuro - idealCostEuro).toFixed(2)),
        inappropriateSpendEuro: 0,
      },
      inappropriateExams: [],
      omittedEssentialExams: [],
      appropriateExamsCount: 0,
    };
  }
}

function buildClinicalAuditInputs(params: {
  registeredCase: ClinicalCase | undefined;
  goldStandardPath: string[];
  finalDiagnosis?: string;
  expectedDiagnosis: string;
  executedActionIds: string[];
  requestedExamIds: string[];
  exams: ExamPayload[];
}): {
  userDiagnosis?: string;
  goldDiagnosis: string;
  goldManagement?: string;
  goldStandardPath: string[];
  performedActions: string[];
  mandatoryExams: Array<{ id: string; name: string; maxLatencyMinutes?: number }>;
  inappropriateExams: Array<{
    id: string;
    name: string;
    iatrogenicCritical?: boolean;
    wasteRationale?: string;
  }>;
} {
  const {
    registeredCase,
    goldStandardPath,
    finalDiagnosis,
    expectedDiagnosis,
    executedActionIds,
    requestedExamIds,
    exams,
  } = params;

  // Il referto non sostituisce la diagnosi: se manca, resta assente.
  const userDiagnosis = finalDiagnosis?.trim() || undefined;

  const goldDiagnosis =
    expectedDiagnosis ||
    (goldStandardPath.length > 0 ? goldStandardPath.join(" → ") : "Diagnosi gold non disponibile");

  const path =
    registeredCase?.goldStandardPath?.length
      ? registeredCase.goldStandardPath
      : goldStandardPath;

  const performedSet = new Set<string>();
  for (const id of executedActionIds) {
    if (id?.trim()) performedSet.add(id.trim());
  }
  for (const id of requestedExamIds) {
    if (id?.trim()) performedSet.add(id.trim());
  }
  for (const exam of exams) {
    if (exam?.id?.trim()) performedSet.add(exam.id.trim());
    if (exam?.name?.trim()) performedSet.add(exam.name.trim());
  }
  const performedActions = [...performedSet];

  const mandatoryExams =
    Array.isArray(registeredCase?.mandatoryExams) && registeredCase!.mandatoryExams.length > 0
      ? registeredCase!.mandatoryExams.map((m) => ({
          id: m.examId,
          name: m.name || EXAM_NAME_BY_ID.get(m.examId) || m.examId,
          ...(typeof m.maxLatencyMinutes === "number"
            ? { maxLatencyMinutes: m.maxLatencyMinutes }
            : {}),
        }))
      : extractMandatoryFirstLevelExams(path).map((id) => ({
          id,
          name: EXAM_NAME_BY_ID.get(id) || id,
        }));

  const inappropriateExams = Array.isArray(registeredCase?.inappropriateExams)
    ? registeredCase!.inappropriateExams.map((exam) => ({
        id: exam.examId,
        name: exam.name || EXAM_NAME_BY_ID.get(exam.examId) || exam.examId,
        ...(exam.iatrogenicCritical ? { iatrogenicCritical: true } : {}),
        ...(exam.wasteRationale ? { wasteRationale: exam.wasteRationale } : {}),
      }))
    : [];

  return {
    ...(userDiagnosis ? { userDiagnosis } : {}),
    goldDiagnosis,
    ...(registeredCase?.correctSolution ? { goldManagement: registeredCase.correctSolution } : {}),
    goldStandardPath: path,
    performedActions,
    mandatoryExams,
    inappropriateExams,
  };
}

async function safeRunClinicalAudit(params: {
  userDiagnosis?: string;
  goldDiagnosis: string;
  goldManagement?: string;
  goldStandardPath: string[];
  performedActions: string[];
  mandatoryExams: Array<{ id: string; name: string; maxLatencyMinutes?: number }>;
  inappropriateExams: Array<{
    id: string;
    name: string;
    iatrogenicCritical?: boolean;
    wasteRationale?: string;
  }>;
  elapsedMinutes: number;
  clinicalGuidelineChunks: Array<{ title: string; text: string }>;
  simulationTrace?: string;
  log: Logger;
}): Promise<{ result: ClinicalAuditResult; failure: string | null }> {
  try {
    const result = await runClinicalAudit({
      userDiagnosis: params.userDiagnosis,
      goldDiagnosis: params.goldDiagnosis,
      goldStandardPath: params.goldStandardPath,
      goldManagement: params.goldManagement,
      performedActions: params.performedActions,
      mandatoryExams: params.mandatoryExams,
      inappropriateExams: params.inappropriateExams,
      elapsedMinutes: params.elapsedMinutes,
      clinicalGuidelineChunks: params.clinicalGuidelineChunks,
      simulationTrace: params.simulationTrace,
    });
    return { result, failure: null };
  } catch (error) {
    const failure = classifyAuditFailure(error);
    params.log.error("Clinical audit failed — report will be partial", failure);
    const result: ClinicalAuditResult = {
      status: "NOT_EVALUABLE",
      overallVerdict: "CRITICAL_CLINICAL_ERROR",
      clinicalAccuracyScore: 0,
      executiveSummary:
        "Audit clinico non completato: il giudizio di accuratezza diagnostico-terapeutica non è disponibile.",
      diagnosticMatch: {
        userDiagnosis: params.userDiagnosis || "Nessuna diagnosi fornita",
        goldDiagnosis: params.goldDiagnosis,
        isCorrect: false,
        diagnosticAccuracyDescription:
          "Audit clinico non completato: errore durante la generazione del giudizio LLM.",
      },
      therapeuticCompliance: {
        correctInterventions: [],
        omittedEssentialInterventions: [],
        contraindicatedOrIatrogenicActions: [],
      },
      timeCriticalCompliance: {
        wereTimeLimitsRespected: false,
        delayNotes: ["Audit clinico non disponibile per errore di sistema."],
      },
    };
    return { result, failure: failure.reason };
  }
}

function buildPatientProfileForRelationalAudit(params: {
  caseId: string;
  registeredCase: ClinicalCase | undefined;
  caseTitle?: string | null;
  caseContext?: string;
}): {
  name?: string;
  age?: number;
  emotionalState?: string;
  isBadNewsCase?: boolean;
} {
  const { caseId, registeredCase, caseTitle, caseContext } = params;
  const title = registeredCase?.title || caseTitle || "";
  const prompt = registeredCase?.patientPrompt || caseContext || "";
  const diagnosis = registeredCase?.diagnosis || "";
  const haystack = `${title}\n${prompt}\n${diagnosis}\n${registeredCase?.correctSolution || ""}`.toLowerCase();

  const name = patientDisplayName(caseId, title);
  const age = estimateAgeFromTitle(title);

  const isBadNewsCase =
    /metastas|prognosi infaust|cattive notizie|comunicazione della diagnosi|decess|fine vita|tumore malign|neoplas|oncolog/.test(
      haystack,
    );

  let emotionalState: string | undefined;
  if (/terror|panico|angosci/.test(haystack)) emotionalState = "angoscia/panico";
  else if (/ansios|agit|paur|distress|preoccup/.test(haystack)) emotionalState = "ansia/distress";
  else if (/calmo|collaborativ/.test(haystack)) emotionalState = "calmo/collaborativo";

  return {
    name,
    age,
    ...(emotionalState ? { emotionalState } : {}),
    ...(isBadNewsCase ? { isBadNewsCase: true } : {}),
  };
}

async function safeRunRelationalAudit(params: {
  chatHistory: Array<{ role: string; content: string }>;
  patientProfile?: {
    name?: string;
    age?: number;
    emotionalState?: string;
    isBadNewsCase?: boolean;
  };
  clinicalPatientProfile?: import("@/lib/data/cases/types").PatientProfile | null;
  classifiedIntents?: import("@/lib/reports/d-rime-engine").ClassifiedDoctorTurn[] | null;
  goldStandardPath?: string[] | null;
  prescribedMedicationCount?: number;
  log: Logger;
}): Promise<RelationalAuditResult> {
  try {
    return await runRelationalAudit({
      chatHistory: params.chatHistory,
      patientProfile: params.patientProfile,
      clinicalPatientProfile: params.clinicalPatientProfile,
      classifiedIntents: params.classifiedIntents,
      goldStandardPath: params.goldStandardPath,
      prescribedMedicationCount: params.prescribedMedicationCount,
    });
  } catch (error) {
    params.log.warn("Relational audit failed", classifyAuditFailure(error));
    return {
      status: "NOT_EVALUABLE",
      overallVerdict: "MECHANICAL_TRANSACTIONAL",
      careEmpathyScore: 0,
      riasMetrics: {
        empathyValidationCount: 0,
        jargonWithoutExplanationCount: 0,
        activeListeningScore: 0,
        sharedDecisionMakingScore: 0,
      },
      careMeasureChecklist: [],
      criticalRelationalFlaws: [
        {
          doctorUtteranceOrOmission: "Audit relazionale non completato.",
          psychologicalImpact: "Valutazione RIAS/CARE/SPIKES non disponibile.",
          riasViolationType: "System Evaluation Failure",
          suggestedEvidenceBasedAlternative:
            "Rieseguire l'audit relazionale quando il servizio LLM è disponibile.",
        },
      ],
      spikesProtocolCompliance: {
        isApplicable: Boolean(params.patientProfile?.isBadNewsCase),
        adherenceScorePercentage: 0,
        missedSteps: [],
      },
    };
  }
}

export type SimulationReportJobInput = {
  reportId: string;
  userId: string;
  caseId: string;
  /** Live CaseSession id for milestone-aware evaluation. */
  liveSessionId?: string;
  evaluationChatHistory: ChatMessage[];
  exams: ExamPayload[];
  normalizedReportText: string;
  caseContext?: string;
  finalDiagnosis?: string;
  /** Optional client-side immutable action registry. */
  executedActionIds?: string[];
  requestedExamIds?: string[];
  /** Maneuvers captured at close. Session data still wins when present. */
  physicalExams?: Array<{ id: string; name: string; finding: string }>;
  helpRequested?: boolean;
  helpRequestCount?: number;
  /** Node choices (and requested exams) sent by the simulator. */
  selectedOptions?: SelectedReportOption[];
  /** Clinical case presentation JSON sent by the client. */
  caseData?: ReportCaseData;
};

export function shouldResumeReportJob(
  status: string,
  updatedAt: Date | null | undefined,
  now = Date.now(),
): boolean {
  if (status === "PENDING") return true;
  if (status !== "PROCESSING" || !updatedAt) return false;
  return now - updatedAt.getTime() > REPORT_PROCESSING_STALE_MS;
}

function readCaseSpecialty(source: unknown): string | undefined {
  if (!source || typeof source !== "object") return undefined;
  const value = (source as Record<string, unknown>).specialty;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export async function processSimulationReportJob(input: SimulationReportJobInput): Promise<void> {
  const log = createLogger("simulation-report-worker").child({
    reportId: input.reportId,
    caseId: input.caseId,
    userId: input.userId,
  });
  const jobStartedAt = Date.now();
  let lease: ReportLease | null = null;

  try {
    lease = await claimSimulationReportJob(input.reportId);
    if (!lease) {
      log.info("Report claim skipped — row is active, completed, or failed", {
        reportId: input.reportId,
      });
      return;
    }
    const owned = lease;

    const allowed = await userCanPlayCase(input.userId, input.caseId);
    if (!allowed) {
      throw new Error("Forbidden");
    }

    const labBlueprintV2 = input.liveSessionId
      ? await loadStoredLabBlueprint(input.caseId)
      : null;
    if (labBlueprintV2) {
      const laboratoryHandled = await persistLaboratoryWorkbenchReportIfReady(
        {
          lease: owned,
          userId: input.userId,
          caseId: input.caseId,
          liveSessionId: input.liveSessionId,
        },
        log,
      );
      if (laboratoryHandled) return;
    }

    const prefetchStartedAt = Date.now();
    // Load case first so RAG can apply a strict specialtyId filter.
    const clinicalCase = await prisma.clinicalCase.findUnique({
      where: { id: input.caseId },
      select: {
        title: true,
        description: true,
        difficulty: true,
        medicalSpecialtyId: true,
        specialty: true,
        baselineExamFindings: true,
        goldStandardPath: true,
        correctSolution: true,
        secondarySpecialties: true,
        medicalSpecialty: { select: { id: true, name: true } },
      },
    });

    const kbRow = await prisma.knowledgeBaseCase.findUnique({
      where: { id: input.caseId },
      select: { caseData: true },
    });
    const registeredCase = await getCaseById(input.caseId);
    const rawSpecialty =
      clinicalCase?.medicalSpecialty?.name?.trim() ||
      clinicalCase?.specialty?.trim() ||
      input.caseData?.specialty?.trim() ||
      readCaseSpecialty(kbRow?.caseData) ||
      registeredCase?.specialty?.trim() ||
      "";
    let specialtyName =
      canonicalSpecialtyName(rawSpecialty) ??
      (rawSpecialty || undefined) ??
      specialtyNameFromCaseId(input.caseId);
    let specialtyId =
      clinicalCase?.medicalSpecialtyId ?? clinicalCase?.medicalSpecialty?.id ?? undefined;
    if (!specialtyId && specialtyName && !isUniversalSpecialty(specialtyName)) {
      const specialtyRow = await prisma.medicalSpecialty.findFirst({
        where: { name: specialtyName },
        select: { id: true, name: true },
      });
      if (specialtyRow) {
        specialtyId = specialtyRow.id;
        specialtyName = specialtyRow.name;
      }
    }
    let secondarySpecialties = clinicalCase?.secondarySpecialties ?? [];
    if (secondarySpecialties.length === 0) {
      secondarySpecialties = readSecondarySpecialties(kbRow?.caseData);
    }
    if (secondarySpecialties.length === 0) {
      secondarySpecialties = readSecondarySpecialties(registeredCase);
    }
    secondarySpecialties = secondarySpecialties
      .map((value) => canonicalSpecialtyName(value) ?? value.trim())
      .filter((value, index, all) => Boolean(value) && all.indexOf(value) === index);

    const documentQuery = buildDocumentSearchQuery({
      title: input.caseData?.title || clinicalCase?.title,
      specialty: input.caseData?.specialty || specialtyName,
      selectedOptions: input.selectedOptions,
    });
    const optionTags = (input.selectedOptions ?? [])
      .map((option) => option.label?.trim() || option.id?.trim())
      .filter((tag): tag is string => Boolean(tag))
      .slice(0, 8);

    const ragStartedAt = Date.now();
    const [guidelines, examCatalog] = await Promise.all([
      ragService.getRelevantGuidelines({
        finalDiagnosis: input.caseData?.title || clinicalCase?.title || input.finalDiagnosis,
        caseTopic: [registeredCase?.diagnosis, registeredCase?.condition, registeredCase?.title ?? clinicalCase?.title]
          .filter(Boolean)
          .join(" · "),
        caseContext: [documentQuery, input.caseContext].filter(Boolean).join("\n"),
        reportText: input.normalizedReportText,
        tags: optionTags,
        specialtyId,
        specialtyName,
        secondarySpecialties,
      }),
      getExamValuesCatalog(),
    ]);
    const prefetchDurationMs = Date.now() - prefetchStartedAt;
    const ragDurationMs = Date.now() - ragStartedAt;

    await writeOwnedReport(owned, {
      progress: 40,
      progressMessage: "Confronto con linee guida e tutele legali...",
    });

    const caseDifficulty = clinicalCase?.difficulty ?? undefined;
    const baselineExamFindings =
      registeredCase?.baselineExamFindings ?? clinicalCase?.baselineExamFindings ?? {};
    const examBudgetEuro = resolveExamBudgetEuro(caseDifficulty, baselineExamFindings);

    log.info("Parallel prefetch completed", {
      prefetchDurationMs,
      ragDurationMs,
      legalSource: guidelines?.legal?.source ?? "none",
      protocolSource: guidelines?.protocol?.source ?? "none",
      specialtyId: specialtyId ?? null,
      specialtyName: specialtyName ?? null,
      difficulty: caseDifficulty ?? null,
      examBudgetEuro,
      hasClinicalCase: Boolean(clinicalCase),
    });

    await writeOwnedReport(owned, {
      progress: 48,
      progressMessage: "Preparazione del tracciato clinico...",
    });

    const sessionMilestones = input.liveSessionId
      ? await fetchSessionMilestones(input.liveSessionId)
      : [];

    // Il catalogo su disco è la fonte: la copia in PostgreSQL può essere precedente a una correzione.
    const goldStandardPath =
      registeredCase?.goldStandardPath && registeredCase.goldStandardPath.length > 0
        ? registeredCase.goldStandardPath
        : parseGoldStandardPath(clinicalCase?.goldStandardPath);

    let sessionClock: {
      elapsedMinutes: number;
      createdAt: Date;
      failedDiagnosisAttempts: number;
      patientStress: number;
      currentTargetCondition: string | null;
      variantSolution: string | null;
    } | null = null;
    let sessionRequestedExamIds = asStringArray(input.requestedExamIds);
    let sessionPrescriptions: SessionPrescription[] = [];
    let trustedChatHistory: Array<{ role: "user" | "assistant"; content: string }> = [];
    let sessionClinicalSummary = "";
    let generatedExamReportText = "";
    let sessionExamOverrides: unknown = null;
    let sessionStressTimeline: unknown = null;
    if (input.liveSessionId) {
      try {
        const liveSession = await prisma.caseSession.findUnique({
          where: { id: input.liveSessionId },
          select: {
            requestedExamIds: true,
            prescribedMedications: true,
            chatHistory: true,
            clinicalSummary: true,
            elapsedMinutes: true,
            createdAt: true,
            failedDiagnosisAttempts: true,
            patientStress: true,
            examOverrides: true,
            currentTargetCondition: true,
            variantSolution: true,
          },
        });
        sessionClock = liveSession;
        if (Array.isArray(liveSession?.requestedExamIds)) {
          sessionRequestedExamIds = [
            ...new Set([
              ...sessionRequestedExamIds,
              ...asStringArray(liveSession.requestedExamIds),
            ]),
          ];
        }
        sessionPrescriptions = parseSessionPrescriptions(liveSession?.prescribedMedications);
        trustedChatHistory = parseChatHistory(liveSession?.chatHistory).map((turn) => ({
          role: turn.role,
          content: turn.content,
        }));
        sessionClinicalSummary = liveSession?.clinicalSummary?.trim() ?? "";
        sessionExamOverrides = liveSession?.examOverrides ?? null;
        generatedExamReportText = formatGeneratedReportsForAudit(liveSession?.examOverrides);
        try {
          const timelineRow = await prisma.caseSession.findUnique({
            where: { id: input.liveSessionId },
            select: { stressTimeline: true },
          });
          sessionStressTimeline = timelineRow?.stressTimeline ?? null;
        } catch (timelineError) {
          log.warn("stressTimeline unavailable — report continues without the curve", {
            error: timelineError instanceof Error ? timelineError.message : String(timelineError),
          });
        }
      } catch (err) {
        console.error("[simulation-report-worker] CaseSession transcript load failed", err);
      }
    } else {
      log.warn("Report evaluation has no liveSessionId — client chatHistory ignored", {
        reportId: input.reportId,
        caseId: input.caseId,
      });
    }

    const physicalExamIds = (input.physicalExams ?? []).map((exam) => exam.id).filter(Boolean);
    const clientActionIds = buildExecutedActionIds({
      executedActionIds: [...asStringArray(input.executedActionIds), ...physicalExamIds],
      requestedExamIds: sessionRequestedExamIds,
      exams: Array.isArray(input.exams) ? input.exams : [],
    });
    // Il registro del server completa quello del browser: un refresh non cancella RCP o shock.
    const emergencyIds = emergencyActionsFromMilestones(sessionMilestones);
    const physicalExams = mergeEmergencyActions(input.physicalExams ?? [], sessionMilestones);
    const doctorNarrative = [doctorText(trustedChatHistory), input.normalizedReportText].join("\n");
    const executedActionIds = [
      ...new Set([...clientActionIds, ...emergencyIds, ...dialogueActionIds(trustedChatHistory)]),
    ].filter(
      (id) => !CONSENT_ACTION_IDS.some((consentId) => examIdSatisfies(id, consentId)),
    );
    const communication = resolveCommunicationProfile({
      title: registeredCase?.title ?? clinicalCase?.title,
      patientPrompt: registeredCase?.patientPrompt,
      description: registeredCase?.description ?? clinicalCase?.description,
      condition: registeredCase?.condition,
      baselineExamFindings,
    });
    const consent = assessInformedConsent({
      milestones: sessionMilestones,
      executedExamIds: executedActionIds,
      communication,
    });
    // Conta solo il modulo registrato sul server, e solo se firmato prima della procedura.
    const consentCollected = consent.status === "VALID";
    if (consentCollected) executedActionIds.push(...CONSENT_ACTION_IDS);
    // Dopo il consenso: una procedura solo proposta a parole non richiede ancora il modulo.
    for (const id of narratedProcedureIds(registeredCase?.mandatoryExams, doctorNarrative)) {
      if (!executedActionIds.includes(id)) executedActionIds.push(id);
    }
    const sessionBaseline = applyTherapyConditions(baselineExamFindings, {
      executedActionIds,
      narrativeText: doctorNarrative,
    });

    const milestoneHelp = parseHelpTelemetryFromMilestones(sessionMilestones);
    const helpRequestCount = Math.max(
      Number(input.helpRequestCount) || 0,
      milestoneHelp.helpRequestCount,
    );
    const helpRequested =
      Boolean(input.helpRequested) || milestoneHelp.helpRequested || helpRequestCount > 0;

    // Server-side trust: the client POST transcript is never scored.
    const chatHistoryForAudit = mergePrescriptionTracesIntoChat(
      trustedChatHistory,
      sessionPrescriptions,
    );
    const relationalPatientProfile = buildPatientProfileForRelationalAudit({
      caseId: input.caseId,
      registeredCase,
      caseTitle: registeredCase?.title,
      caseContext: input.caseContext,
    });
    const completedAt = new Date();
    const liveSession = sessionClock;
    const simulationElapsedMinutes =
      liveSession && liveSession.elapsedMinutes > 0
        ? liveSession.elapsedMinutes
        : liveSession
          ? Math.max(
              1,
              Math.round((completedAt.getTime() - liveSession.createdAt.getTime()) / 60_000),
            )
          : null;

    const expectedDiagnosis = resolveExpectedDiagnosis({
      currentTargetCondition: liveSession?.currentTargetCondition,
      variantSolution: liveSession?.variantSolution,
      registryDiagnosis: registeredCase?.diagnosis,
      registryCondition: registeredCase?.condition,
      correctSolution: registeredCase?.correctSolution ?? clinicalCase?.correctSolution,
    });
    const failedPillars: CriticalPillar[] = [];
    const failureCauses: Partial<Record<CriticalPillar, string>> = {};
    let diagnosisVerdict: DiagnosisVerdict | null = null;
    try {
      diagnosisVerdict = await verifyFinalDiagnosis({
        sessionId: input.liveSessionId ?? null,
        diagnosisText: input.finalDiagnosis ?? "",
        expectedDiagnosis,
        caseTitle: registeredCase?.title ?? clinicalCase?.title,
        caseDescription: registeredCase?.description ?? clinicalCase?.description,
        countAttempt: false,
      });
      log.info("Diagnosis verdict", { level: diagnosisVerdict.level, method: diagnosisVerdict.method });
    } catch (error) {
      failedPillars.push("diagnosis");
      const failure = classifyAuditFailure(error);
      failureCauses.diagnosis = failure.reason;
      log.error("Diagnosis verification failed after retries", failure);
    }

    // Solo racconto della sessione: gli audit e il voto non lo ricevono.
    let recap: SessionRecap | null = null;
    if (input.liveSessionId) {
      try {
        const source = await loadSessionRecap(input.liveSessionId, {
          closedAt: completedAt,
          exams: (Array.isArray(input.exams) ? input.exams : []).map((exam) => ({
            id: exam.id,
            name: exam.name,
            costEuro: exam.cost,
          })),
          physicalExams,
          finalDiagnosis: diagnosisVerdict
            ? { text: diagnosisVerdict.diagnosisText, level: diagnosisVerdict.level }
            : null,
        });
        recap = source?.recap ?? null;
      } catch (error) {
        log.warn("Recap unavailable: report continues without the timeline", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const writtenReport = writtenReportForEvaluation(input.normalizedReportText);
    if (writtenReport.invalid) {
      log.info("Report validity gate", {
        flag: "[REFERTO_INVALIDO]",
        reason: writtenReport.reason,
      });
    }

    const examActions = (Array.isArray(input.exams) ? input.exams : []).map((exam) => ({
      id: exam.id,
      type: "ACTION" as const,
      name: exam.name,
    }));
    const legalChunksForAudit = mapLegalChunksForAudit(guidelines.legal?.chunks);
    const simulationLog = {
      chatHistory: chatHistoryForAudit,
      requestedExams: Array.isArray(input.exams) ? input.exams : [],
      performedActions: withInformedConsentAction(examActions, consentCollected),
      ...(sessionClinicalSummary ? { clinicalSummary: sessionClinicalSummary } : {}),
      ...(input.normalizedReportText?.trim() ? { reportText: input.normalizedReportText } : { reportText: "" }),
      ...(input.finalDiagnosis ? { finalDiagnosis: input.finalDiagnosis } : {}),
    };
    const referenceGuidelines = resolveReferenceGuidelines({
      referenceGuidelines: registeredCase?.referenceGuidelines,
      ragSourceRefs: registeredCase?.legalConformity?.ragReferences?.map(
        (reference) => reference.sourceRef,
      ),
      specialty: registeredCase?.specialty ?? specialtyName,
    });
    const caseLegalNotes = [
      ...(registeredCase?.legalConformity?.criteria ?? []).map((item) => item.description),
      ...(registeredCase?.legalConformity?.ragReferences ?? []).map((item) => item.sourceRef),
    ]
      .map((item) => item?.trim())
      .filter(Boolean)
      .join("\n");
    const goldPathExams = buildGoldPathExamsForAudit({
      registeredCase,
      goldStandardPath,
      examCatalog: examCatalog ?? {},
    });
    const requestedExamsForAudit = buildRequestedExamsForAudit({
      exams: Array.isArray(input.exams) ? input.exams : [],
      requestedExamIds: sessionRequestedExamIds,
      goldPathExams,
      examCatalog: examCatalog ?? {},
    });
    const economicGuidelineChunks = [
      ...mapProtocolChunksForEconomicAudit(guidelines.economic?.chunks),
      ...mapProtocolChunksForEconomicAudit(guidelines.protocol?.chunks),
    ];
    const clinicalContext = [
      registeredCase?.title ? `Caso: ${registeredCase.title}` : null,
      specialtyName ? `Specialità: ${specialtyName}` : null,
      input.caseContext?.trim() || null,
      input.finalDiagnosis?.trim() ? `Diagnosi finale: ${input.finalDiagnosis.trim()}` : null,
      input.normalizedReportText?.trim()
        ? `Referto:\n${input.normalizedReportText.trim().slice(0, 2500)}`
        : null,
      generatedExamReportText
        ? `Referti diagnostici di sessione:\n${generatedExamReportText}`
        : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    const clinicalGuidelineChunks = economicGuidelineChunks;
    const clinicalAuditInputs = buildClinicalAuditInputs({
      registeredCase,
      goldStandardPath,
      finalDiagnosis: input.finalDiagnosis,
      expectedDiagnosis: expectedDiagnosis.expected,
      executedActionIds,
      requestedExamIds: sessionRequestedExamIds,
      exams: Array.isArray(input.exams) ? input.exams : [],
    });
    const clientChat = Array.isArray(input.evaluationChatHistory)
      ? input.evaluationChatHistory.filter(
          (turn) =>
            (turn.role === "user" || turn.role === "assistant") &&
            typeof turn.content === "string" &&
            turn.content.trim().length > 0,
        )
      : [];
    const traceChat = clientChat.length > 0 ? clientChat : chatHistoryForAudit;
    const traceOptions: SelectedReportOption[] =
      Array.isArray(input.selectedOptions) && input.selectedOptions.length > 0
        ? input.selectedOptions
        : (Array.isArray(input.exams) ? input.exams : []).map((exam) => ({
            id: exam.id,
            label: exam.name,
          }));
    const examRules = examRoleRules({
      mandatoryExams: registeredCase?.mandatoryExams,
      goldStandardPath,
      inappropriateExams: registeredCase?.inappropriateExams,
      baselineExamFindings: sessionBaseline,
    });
    const procedures = assessProcedures(
      {
        caseId: registeredCase?.id ?? input.caseId,
        mandatoryExams: registeredCase?.mandatoryExams,
        inappropriateExams: registeredCase?.inappropriateExams,
        goldStandardPath,
        baselineExamFindings: sessionBaseline,
      },
      executedActionIds,
    );
    const unifiedTrace = buildUnifiedSimulationTrace({
      chatHistory: chatHistoryForAudit,
      physicalExams,
      requestedExamIds: sessionRequestedExamIds,
      exams: Array.isArray(input.exams) ? input.exams : [],
      examOverrides: sessionExamOverrides,
      examRules,
      procedures,
      prescriptions: sessionPrescriptions,
      informedConsent: consentCollected,
      consentStatus: consent.status,
      consentEvidence: consent.rationale,
      dischargeNote: sessionClinicalSummary || (input.liveSessionId ? "" : input.normalizedReportText),
      diagnosisEntered: input.finalDiagnosis,
      failedDiagnosisAttempts: liveSession?.failedDiagnosisAttempts ?? 0,
      diagnosisVerdict,
      patientCondition: communication.reason,
      elapsedMinutes: simulationElapsedMinutes,
      timeLimitMinutes: registeredCase?.timeLimitMinutes,
      initialStress: null,
      finalStress: liveSession?.patientStress ?? null,
      stressTimeline: sessionStressTimeline,
    });
    const simulationTraceText = formatUnifiedTraceForPrompt(unifiedTrace);
    // Il valutatore documentale riceve già la chat: qui solo i fatti.
    const simulationFactsText = formatUnifiedTraceForPrompt(unifiedTrace, { includeTranscript: false });
    const actionTimings = buildActionTimings({
      milestones: sessionMilestones,
      startedAt: liveSession?.createdAt ?? null,
      elapsedMinutes: simulationElapsedMinutes,
    });
    const traceCase: ReportCaseData = {
      id: input.caseData?.id || input.caseId,
      title: input.caseData?.title || clinicalCase?.title || registeredCase?.title,
      specialty: input.caseData?.specialty || specialtyName || registeredCase?.specialty || undefined,
      description: input.caseData?.description || clinicalCase?.description || registeredCase?.description,
      patientPrompt: input.caseData?.patientPrompt || input.caseContext,
      difficulty: input.caseData?.difficulty || clinicalCase?.difficulty,
    };

    let completedBranches = 0;
    let progressWrite: Promise<void> = Promise.resolve();
    const noteBranch = (message: string) => {
      completedBranches += 1;
      const progress = Math.min(94, 58 + completedBranches * 6);
      const branch = message;
      progressWrite = progressWrite
        .then(() => writeOwnedReport(owned, { progress, progressMessage: branch }))
        .catch((error: unknown) => {
          log.warn("Progress update failed", { error, message: branch });
        });
    };

    await writeOwnedReport(owned, {
      progress: 58,
      progressMessage: "Analisi clinica, legale ed economica in parallelo...",
    });

    const classifiedIntentsPromise = extractDoctorIntents({
      chatHistory: chatHistoryForAudit,
      patientProfile: relationalPatientProfile,
    })
      .then((turns) => {
        log.info("D-RIME intents extracted", {
          turnCount: turns.length,
          intentCount: turns.reduce((n, turn) => n + turn.intents.length, 0),
        });
        noteBranch("Intenti del medico classificati...");
        return turns;
      })
      .catch((error: unknown) => {
        log.warn("D-RIME intent extraction failed — FSM will use lexical fallback", {
          error: error instanceof Error ? error.message : String(error),
        });
        noteBranch("Intenti del medico non disponibili, proseguo...");
        return [] as import("@/lib/reports/d-rime-engine").ClassifiedDoctorTurn[];
      });

    const llmBatchStartedAt = Date.now();
    const [
      classifiedIntents,
      evaluation,
      legalAuditResult,
      economicAuditResult,
      clinicalAudit,
      ragPillars,
      relationalAuditResult,
    ] = await Promise.all([
      classifiedIntentsPromise,
      evaluationService
        .evaluateSimulation({
          chatHistory: chatHistoryForAudit,
          exams: Array.isArray(input.exams) ? input.exams : [],
          reportText: writtenReport.payload,
          caseId: input.caseId,
          caseTitle: registeredCase?.title,
          caseContext: generatedExamReportText
            ? [input.caseContext?.trim(), `Referti diagnostici di sessione:\n${generatedExamReportText}`]
                .filter(Boolean)
                .join("\n\n")
            : input.caseContext,
          finalDiagnosis: input.finalDiagnosis,
          guidelines,
          difficulty: caseDifficulty,
          specialty: specialtyName,
          examBudgetEuro,
          baselineExamFindings: sessionBaseline,
          examCatalog: examCatalog ?? {},
          goldStandardPath: goldStandardPath.length > 0 ? goldStandardPath : undefined,
          sessionMilestones: Array.isArray(sessionMilestones) ? sessionMilestones : [],
          executedActionIds,
          requestedExamIds: sessionRequestedExamIds,
          prescribedMedications: sessionPrescriptions,
          helpRequested,
          helpRequestCount,
          classifiedIntentsPromise,
          elapsedMinutes: simulationElapsedMinutes,
          timeLimitMinutes: registeredCase?.timeLimitMinutes,
          failedDiagnosisAttempts: liveSession?.failedDiagnosisAttempts ?? 0,
          finalPatientStress: liveSession?.patientStress ?? null,
          actionTimings,
          canGiveHistory: communication.canGiveHistory,
          sessionFacts: simulationFactsText,
        })
        .then((result) => {
          noteBranch("Valutazione analitica completata...");
          return result;
        }),
      safeRunLegalAudit({
        simulationLog,
        legalChunks: legalChunksForAudit,
        referenceGuidelines,
        caseNotes: caseLegalNotes,
        patientCondition: communication.reason,
        verifiedFacts: simulationFactsText,
        log,
      }).then((result) => {
        noteBranch("Audit medico-legale completato...");
        return result;
      }),
      safeRunEconomicAudit({
        requestedExams: requestedExamsForAudit,
        goldPathExams,
        clinicalContext: clinicalContext || "Contesto clinico non disponibile.",
        economicGuidelineChunks,
        prescriptions: sessionPrescriptions.map((rx) => ({
          commercialName: rx.commercialName,
          activeIngredient: rx.activeIngredient,
          route: rx.route,
          posology: rx.posology,
          price: rx.price,
        })),
        log,
      }).then((result) => {
        noteBranch("Audit economico completato...");
        return result;
      }),
      safeRunClinicalAudit({
        ...clinicalAuditInputs,
        elapsedMinutes:
          typeof simulationElapsedMinutes === "number" && simulationElapsedMinutes > 0
            ? simulationElapsedMinutes
            : 0,
        clinicalGuidelineChunks,
        simulationTrace: simulationTraceText,
        log,
      }).then((result) => {
        noteBranch("Audit clinico completato...");
        return result;
      }),
      evaluateTraceAgainstDocuments({
        caseData: traceCase,
        selectedOptions: traceOptions,
        chatHistory: traceChat,
        exams: Array.isArray(input.exams) ? input.exams : [],
        reportText: input.normalizedReportText,
        simulationTrace: simulationFactsText,
        guidelines,
        specialty: traceCase.specialty,
        caseId: traceCase.id,
      })
        .then((result) => {
          noteBranch("Valutazione sui documenti completata...");
          return result;
        })
        .catch((error: unknown) => {
          log.warn("RAG pillar evaluation failed — keeping prior dimension scores", classifyAuditFailure(error));
          noteBranch("Valutazione sui documenti non disponibile...");
          return null;
        }),
      // In parallelo: se la classificazione degli intenti fallisce, l'audit la ripete e può durare a lungo.
      classifiedIntentsPromise.then((intents) =>
        safeRunRelationalAudit({
          chatHistory: chatHistoryForAudit,
          patientProfile: relationalPatientProfile,
          clinicalPatientProfile: registeredCase?.patientProfile ?? null,
          classifiedIntents: intents,
          goldStandardPath,
          prescribedMedicationCount: sessionPrescriptions.length,
          log,
        }),
      ),
    ]);
    const evaluationDurationMs = Date.now() - llmBatchStartedAt;
    await progressWrite;
    log.info("Parallel LLM batch completed", {
      llmBatchDurationMs: evaluationDurationMs,
      ragDurationMs,
    });

    const clinicalAuditResult = clinicalAudit.result;
    // Solo un errore tecnico rende il report parziale. Una sessione vuota ha un voto, e non è sufficiente.
    if (clinicalAudit.failure) {
      failedPillars.push("clinical");
      failureCauses.clinical = clinicalAudit.failure;
    }
    if (isLegalAuditTechnicalFailure(legalAuditResult)) {
      failedPillars.push("legal");
      failureCauses.legal = (legalAuditResult.technicalFailures ?? [])
          .map(({ reason, status, model }) => [reason, status, model].filter(Boolean).join(" "))
          .join(", ") || "unknown";
    }
    const legalEvaluated =
      legalAuditResult.status === "EVALUATED" && legalAuditResult.overallVerdict !== "NOT_EVALUABLE";

    const legalChunks = legalChunksForAudit;
    let evaluationForPersist: EvaluationResult = evaluation;

    log.info("Legal audit completed", {
      status: legalAuditResult.status,
      overallVerdict: legalAuditResult.overallVerdict,
      complianceScore: legalAuditResult.complianceScore,
      legalChunkCount: legalChunks.length,
      retrievalSource: guidelines.legal?.source ?? "none",
    });

    log.info("Economic audit completed", {
      status: economicAuditResult.status,
      overallVerdict: economicAuditResult.overallVerdict,
      efficiencyScore: economicAuditResult.efficiencyScore,
      requestedExamCount: requestedExamsForAudit.length,
      goldPathExamCount: goldPathExams.length,
      protocolChunkCount: economicGuidelineChunks.length,
      totalSpentEuro: economicAuditResult.financialSummary.totalSpentEuro,
      idealCostEuro: economicAuditResult.financialSummary.idealCostEuro,
    });

    log.info("Clinical audit completed", {
      status: clinicalAuditResult.status,
      overallVerdict: clinicalAuditResult.overallVerdict,
      clinicalAccuracyScore: clinicalAuditResult.clinicalAccuracyScore,
      diagnosticMatch: clinicalAuditResult.diagnosticMatch.isCorrect,
      performedActionCount: clinicalAuditInputs.performedActions.length,
      protocolChunkCount: clinicalGuidelineChunks.length,
    });

    log.info("Relational audit completed", {
      status: relationalAuditResult.status,
      overallVerdict: relationalAuditResult.overallVerdict,
      careEmpathyScore: relationalAuditResult.careEmpathyScore,
      chatTurns: chatHistoryForAudit.length,
      isBadNewsCase: Boolean(relationalPatientProfile.isBadNewsCase),
    });

    const neuroEmpathy = buildEmpathyNeuroCoaching(chatHistoryForAudit);
    const empathyNote = mergeEmpathyCoaching({
      neuro: neuroEmpathy,
      ragFeedback: ragPillars?.empatia.feedback ?? "",
      empathyChunksPresent: (ragPillars?.pillarSources?.empatia.length ?? 0) > 0,
    });
    const economicSummary = cleanReportText(economicAuditResult.executiveSummary);

    await writeOwnedReport(owned, {
      progress: 96,
      progressMessage: "Finalizzazione punteggi...",
    });

    const stressProfile = resolveCaseStressProfile({
      description: `${traceCase.description ?? ""} ${input.caseContext ?? ""}`,
      baselineExamFindings:
        typeof baselineExamFindings === "object" && !Array.isArray(baselineExamFindings)
          ? (baselineExamFindings as Record<string, unknown>)
          : null,
      goldStandardPath,
    });
    const graded = gradeSimulation({
      evaluation,
      caseContext: {
        mandatoryExams: registeredCase?.mandatoryExams,
        inappropriateExams: registeredCase?.inappropriateExams,
        executedActionIds,
        goldStandardPath,
        baselineExamFindings: sessionBaseline,
        prescribedMedications: sessionPrescriptions,
      },
      chatHistory: trustedChatHistory,
      reportText: input.normalizedReportText,
      writtenReport,
      dischargeNote: unifiedTrace.dischargeNote.text,
      diagnosisLevel: diagnosisVerdict?.level ?? null,
      communication,
      consent,
      physicalExamCount: unifiedTrace.physicalExams.length,
      procedures,
      failedDiagnosisAttempts: liveSession?.failedDiagnosisAttempts ?? 0,
      finalStress: liveSession?.patientStress ?? unifiedTrace.stress.finalStress,
      clinicalAuditScore: clinicalAuditResult.status === "EVALUATED" ? clinicalAuditResult.clinicalAccuracyScore : null,
      legalAuditScore: legalEvaluated ? legalAuditResult.complianceScore : null,
      relationalScore:
        relationalAuditResult.status === "EVALUATED" ? relationalAuditResult.careEmpathyScore : null,
      economyComment: economicSummary,
      classifiedIntents,
      emergency: {
        chatHistory: chatHistoryForAudit,
        initialPatientStress: stressProfile.initialStress,
        reactivityType: stressProfile.reactivityType,
      },
      ragClinical: ragPillars?.clinica ?? null,
      ragLegal: ragPillars?.legale ?? null,
      ragSourceTitles: ragPillars?.sourceTitles ?? null,
    });
    const partial = failedPillars.length > 0;
    const { fatalErrors } = graded;
    // Senza voto non si applicano sbarramenti: i pilastri valutati restano quelli misurati.
    const scores = partial ? graded.measuredScores : graded.scores;
    const scoreWaterfall = stampWaterfallFinals(graded.waterfall, scores);
    const empathyCap = scoreWaterfall.empathy.find((step) => step.kind === "cap");
    // Il consenso è valutato in Tutela, manovre e procedure al letto: non sono esami da prescrivere.
    const isExamId = (id: string) =>
      ![...BEDSIDE_ACTION_IDS, DIALOGUE_ACTION_ID, ...CONSENT_ACTION_IDS].some((action) => examIdSatisfies(action, id));
    const omittedExams = unifiedTrace.omittedIndicatedExams
      .filter(isExamId)
      .map((id) => ({
        id,
        name: examDisplayName(id, registeredCase),
        costEuro: resolveExamCostEuro(id, examCatalog ?? {}, undefined, authoredPrice(id, registeredCase)),
      }));
    const facts: SessionFacts = {
      trace: unifiedTrace,
      chatHistory: chatHistoryForAudit,
      indicatedExams: examRules.indicated
        .filter(isExamId)
        .map((id) => ({ id, name: examDisplayName(id, registeredCase) })),
      reportInvalid: writtenReport.invalid,
      clinicalScore: partial && failedPillars.includes("clinical") ? null : scores.clinical,
    };
    const economicLists = buildEconomicLists({
      trace: unifiedTrace,
      requested: requestedExamsForAudit,
      omitted: omittedExams,
      wasteReasons: new Map([
        ...economicAuditResult.inappropriateExams.map(
          (exam) => [exam.examId, exam.reasonForInappropriateness] as const,
        ),
        ...(registeredCase?.inappropriateExams ?? []).flatMap((exam) =>
          exam.wasteRationale ? [[exam.examId, exam.wasteRationale] as const] : [],
        ),
      ]),
      omissionReasons: new Map(
        economicAuditResult.omittedEssentialExams.map(
          (exam) => [exam.examId, exam.clinicalImpactOfOmission] as const,
        ),
      ),
    });
    const therapy = evaluation.scoreBreakdown?.clinical?.therapy;
    const clinicalMatrix = buildClinicalMatrix(unifiedTrace, {
      omittedTherapies: therapy?.applicable ? therapy.omitted.map((item) => item.label) : [],
      omittedManeuvers: unifiedTrace.omittedIndicatedExams.filter((id) =>
        BEDSIDE_ACTION_IDS.some((maneuver) => examIdSatisfies(maneuver, id)),
      ),
      empathyImpact: scoreWaterfall.empathy
        .filter((step) => step.kind === "penalty" || step.kind === "cap")
        .map((step) => step.detail)
        .join(" "),
    });
    clinicalMatrix.diagnosticExams.omittedIndicated = omittedExams.map((exam) => exam.name);
    clinicalMatrix.physicalExams.omittedKey = clinicalMatrix.physicalExams.omittedKey.map((id) =>
      examDisplayName(id, registeredCase),
    );
    const guidelineEvidence = buildGuidelineEvidence(ragPillars);
    // Esami ed Economia hanno due testi, ciascuno calcolato sui propri dati.
    const examsNote = examsComment(clinicalMatrix.diagnosticExams, clinicalMatrix.procedures) ?? "";
    const economyNote = economyComment(evaluation.scoreBreakdown?.economy) ?? "";
    const clinicalNote =
      cleanReportText(clinicalAuditResult.executiveSummary) ||
      ragPillars?.clinica.feedback ||
      cleanReportText(evaluation.feedback.clinicalNote);
    evaluationForPersist = {
      ...evaluationForPersist,
      clinicalDeltaTable: reconcileDeltaTable(evaluation.clinicalDeltaTable, facts),
      economicAnalysis: {
        ...evaluation.economicAnalysis,
        unnecessaryExpenses: economicLists.unnecessaryExpenses.map((item) => ({ ...item, evidenceCitation: "" })),
        missedRequiredExams: economicLists.missedRequiredExams.map((item) => ({ ...item, evidenceCitation: "" })),
      },
      coachingFeedback: {
        accuratezza: clinicalNote,
        economicita: economyNote || economicSummary,
        tutelaLegale: summarizeLegalCoaching(legalAuditResult),
        empatia: empathyNote,
      },
      feedback: {
        ...evaluationForPersist.feedback,
        ...reconcileFeedback(evaluation.feedback, facts),
        clinicalNote,
        prescribingNote: examsNote,
        economyNote,
        empathyNote: empathyCap ? `${empathyCap.detail} ${empathyNote}`.trim() : empathyNote,
      },
    };
    // Gli audit salvati mostrano il punteggio del pilastro. Quello originale resta nella cascata.
    // I dettagli tecnici restano nei log: il report conserva solo la causa.
    const { technicalFailures: _technicalFailures, ...publicLegalAudit } = legalAuditResult;
    const legalForPersist: LegalAuditResult = !legalEvaluated
      ? publicLegalAudit
      : {
          ...publicLegalAudit,
          complianceScore: scores.legal,
          overallVerdict: legalVerdictForScore(legalAuditResult.overallVerdict, scores.legal),
        };
    const economicForPersist: EconomicAuditResult =
      economicAuditResult.status === "EVALUATED"
        ? { ...economicAuditResult, efficiencyScore: scores.economy, executiveSummary: economyNote || economicSummary }
        : economicAuditResult;
    const relationalForPersist = {
      ...relationalAuditResult,
      careEmpathyScore: scores.empathy,
      // Il verdetto segue il punteggio salvato, dopo stress, tetti e casi non verbali.
      ...(relationalAuditResult.status === "EVALUATED"
        ? { overallVerdict: verdictFromScore(scores.empathy) }
        : {}),
    };
    const clinicalForPersist: ClinicalAuditResult = {
      ...clinicalAuditResult,
      executiveSummary: cleanReportText(clinicalAuditResult.executiveSummary) || clinicalAuditResult.executiveSummary,
      therapeuticCompliance: {
        ...clinicalAuditResult.therapeuticCompliance,
        omittedEssentialInterventions: clinicalAuditResult.therapeuticCompliance.omittedEssentialInterventions.filter(
          (item) => !isContradictedOmission(item.actionName, facts),
        ),
      },
      ...(clinicalAuditResult.status === "EVALUATED" ? { clinicalAccuracyScore: scores.clinical } : {}),
      ...(diagnosisVerdict?.level
        ? {
            diagnosticMatch: {
              ...clinicalAuditResult.diagnosticMatch,
              isCorrect: diagnosisVerdict.level !== "WRONG_OR_EMPTY",
              diagnosticAccuracyDescription: diagnosisVerdict.rationale,
            },
          }
        : {}),
    };
    evaluationForPersist = { ...evaluationForPersist, scores };
    log.info("Grading", {
      partial,
      failedPillars,
      failedByCap: graded.failedByCap,
      blockingFails: graded.blockingFails.map((fail) => fail.pillar),
      fatalErrorCount: fatalErrors.length,
      unverifiedClaimCount: graded.unverifiedClaims.length,
      rawTotalTrentesimi: graded.rawTotal,
      finalTotalTrentesimi: graded.finalTotal,
    });

    const persistStartedAt = Date.now();
    await writeOwnedReport(owned, {
      ...buildSessionReportData({
        userId: input.userId,
        caseId: input.caseId,
        clinicalCase: clinicalCase as ClinicalCaseSnapshot,
        evaluationChatHistory: chatHistoryForAudit,
        exams: input.exams,
        normalizedReportText: input.normalizedReportText,
        clinicalSummary: sessionClinicalSummary,
        evaluation: evaluationForPersist,
        guidelines,
        totalScore: graded.finalTotal,
        completedAt,
        simulationElapsedMinutes,
        fatalErrors,
        prescribedMedications: sessionPrescriptions,
        killerSwitch: {
          applied: graded.killerSwitchApplied,
          rawTotalTrentesimi: graded.rawTotal,
          finalTotalTrentesimi: graded.finalTotal,
          cap: KILLER_SWITCH_CAP,
        },
        failedByCap: !partial && graded.failedByCap,
        blockingFails: partial ? [] : graded.blockingFails,
        partial: partial ? { failedPillars, causes: failureCauses, jobQueue: toJobQueuePayload(input) } : null,
        engineVersion: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
        empathyCoaching: {
          strengths: neuroEmpathy.strengths,
          missed: neuroEmpathy.missed,
          suggestions: neuroEmpathy.suggestions,
          trajectory: neuroEmpathy.trajectory,
        },
        diagnosisVerdict,
        consent,
        unverifiedClaims: graded.unverifiedClaims,
        recap,
        examReports: generatedReportsFrom(sessionExamOverrides),
        legalAudit: legalForPersist,
        economicAudit: economicForPersist,
        clinicalAudit: clinicalForPersist,
        relationalAudit: relationalForPersist,
        ragPillars,
        scoreProvenance: {
          scoreWaterfall,
          clinicalMatrix,
          guidelineEvidence,
          unifiedTrace,
          helpTelemetry: {
            helpRequested,
            helpRequestCount,
            note: "I consulti chiesti in simulazione sono annotati e non modificano il voto.",
          },
        },
      }),
      ...(liveSession ? { startedAt: liveSession.createdAt } : {}),
    });
    const persistDurationMs = Date.now() - persistStartedAt;

    log.info("Simulation report completed", {
      partial,
      totalScore: graded.finalTotal,
      killerSwitchApplied: graded.killerSwitchApplied,
      failedByCap: graded.failedByCap,
      blockingFailCount: graded.blockingFails.length,
      fatalErrorCount: fatalErrors.length,
      prefetchDurationMs,
      ragDurationMs,
      llmBatchDurationMs: evaluationDurationMs,
      evaluationDurationMs,
      persistDurationMs,
      totalDurationMs: Date.now() - jobStartedAt,
    });
    // Free-trial usage is consumed at POST /api/session/start, not on report completion.
  } catch (error) {
    if (error instanceof ReportLeaseLostError) {
      log.warn("Report row no longer owned by this job — result discarded");
      return;
    }
    const detail =
      error instanceof Error
        ? error.message.slice(0, 280)
        : typeof error === "string"
          ? error.slice(0, 280)
          : "errore sconosciuto";

    log.error("Simulation report job failed", {
      error,
      detail,
      durationMs: Date.now() - jobStartedAt,
    });

    if (!lease) return;

    await writeOwnedReport(lease, {
      status: "FAILED",
      progressMessage: "Errore durante la generazione.",
      notes: `Report generation failed: ${detail}`,
    }).catch((updateError) => {
      log.error("Failed to mark report as FAILED", { updateError });
    });
  }
}
