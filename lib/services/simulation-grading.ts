/**
 * Voto finale della simulazione. Funzione pura: nessun database e nessuna chiamata LLM.
 * Il worker e i test dei profili A/B/C usano lo stesso codice.
 */
import { isPerformableAction } from "@/lib/exam-aliases";
import { EMERGENCY_MILESTONE_SOURCE } from "@/lib/simulator/emergency-commands";
import { classifyDoctorIntentLexical, type ClassifiedDoctorTurn } from "@/lib/reports/d-rime-engine";
import type { CaseCommunicationProfile } from "@/lib/services/case-communication-profile";
import { detectAllergyFatalPrescriptions } from "@/lib/services/evaluation-allergies";
import {
  assessFatalErrors,
  computeFinalTrentesimiWithKillerSwitch,
  type KillerSwitchCaseContext,
} from "@/lib/services/evaluation-killer-switch";
import type { FatalError } from "@/lib/services/evaluation-report-types";
import {
  CLINICAL_ANAMNESIS_SEVERITY_CAP,
  INVALID_CLINICAL_REPORT,
  communicationStressPenalty,
  fatalErrorsIncludeInvalidReport,
  type BlockingFail,
  type DimensionScores,
} from "@/lib/services/evaluation-scoring";
import type { AnalyticalEvaluation, EvaluationResult } from "@/lib/services/evaluation-service";
import {
  composeHybridPillarScores,
  physicalExamAdjustment,
  type HybridScoreInput,
  type ScoreWaterfall,
} from "@/lib/services/hybrid-pillar-scoring";
import type { ConsentAssessment } from "@/lib/services/informed-consent-policy";
import { computeLegalBase, type LegalBase } from "@/lib/services/legal-deterministic-base";
import { procedurePenalty, type AssessedProcedure } from "@/lib/services/procedure-role";
import type { DiagnosisLevel } from "@/lib/services/semantic-diagnosis-aligner";
import { DISCHARGE_MIN_CHARS } from "@/lib/services/unified-simulation-trace";

/** Tetto del voto quando c'è un errore fatale. */
export const KILLER_SWITCH_CAP = 17.9;

type ChatTurn = { role: string; content: string };

export type GradingInput = {
  evaluation: AnalyticalEvaluation & Pick<EvaluationResult, "scores" | "scoreBreakdown">;
  caseContext: KillerSwitchCaseContext;
  chatHistory: ChatTurn[];
  reportText: string;
  writtenReport: { invalid: boolean; reason?: string | null };
  dischargeNote: string;
  diagnosisLevel: DiagnosisLevel | null;
  communication: CaseCommunicationProfile;
  consent: ConsentAssessment;
  physicalExamCount: number;
  /** Comandi registrati, già classificati con `assessProcedures`. */
  procedures: readonly AssessedProcedure[];
  failedDiagnosisAttempts: number;
  finalStress: number | null;
  /** Punteggi degli audit LLM. `null`: non valutato. */
  clinicalAuditScore: number | null;
  legalAuditScore: number | null;
  relationalScore: number | null;
  economyComment?: string | null;
  classifiedIntents?: ClassifiedDoctorTurn[] | null;
  emergency?: HybridScoreInput["emergency"];
  ragClinical?: HybridScoreInput["ragClinical"];
  ragLegal?: HybridScoreInput["ragLegal"];
  ragSourceTitles?: readonly string[] | null;
};

export type GradingResult = {
  /** Dopo sbarramenti e tetti. */
  scores: DimensionScores;
  /** Prima degli sbarramenti tra pilastri. */
  measuredScores: DimensionScores;
  /** Senza la voce finale: la aggiunge `stampWaterfallFinals` sui punteggi salvati. */
  waterfall: ScoreWaterfall;
  fatalErrors: FatalError[];
  /** Errori proposti dall'LLM e non confermati dal registro. Nessun effetto sul voto. */
  unverifiedClaims: FatalError[];
  rawTotal: number;
  finalTotal: number;
  killerSwitchApplied: boolean;
  failedByCap: boolean;
  blockingFails: BlockingFail[];
};

const HOSTILE_INTENTS = new Set(["PATERNALISTIC_COMMAND", "EMOTIONAL_BYPASS", "DISCORDANCE"]);

export function sanitizeDimensionScores(scores: Partial<DimensionScores> | null | undefined): DimensionScores {
  const clamp = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
  };
  return {
    clinical: clamp(scores?.clinical),
    legal: clamp(scores?.legal),
    exams: clamp(scores?.exams),
    economy: clamp(scores?.economy),
    empathy: clamp(scores?.empathy),
  };
}

export function doctorText(chatHistory: readonly ChatTurn[]): string {
  return chatHistory
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .join("\n");
}

/** Base legale dai soli fatti accertati. Serve al voto e, come fatti, al prompt dell'audit CTU. */
export function legalBaseFor(
  input: Pick<
    GradingInput,
    "evaluation" | "caseContext" | "chatHistory" | "reportText" | "dischargeNote" | "communication" | "consent"
  >,
): LegalBase {
  const classI = input.evaluation.scoreBreakdown?.clinical?.classI;
  // Un'azione senza comando nel simulatore non è un'omissione del medico.
  const omitted = (classI?.omittedIds ?? []).filter(isPerformableAction);
  const therapy = input.evaluation.scoreBreakdown?.clinical?.therapy;
  const omittedDrugs = therapy?.applicable ? therapy.omitted.map((item) => item.label) : [];
  return computeLegalBase({
    consent: input.consent,
    dischargeValid: input.dischargeNote.trim().length >= DISCHARGE_MIN_CHARS,
    chatHistory: input.chatHistory,
    reportText: input.reportText,
    clinicalSummary: input.dischargeNote,
    requiredCount:
      (classI?.executed ?? 0) + omitted.length + (therapy?.applicable ? therapy.indicatedExpected : 0),
    omittedActions: [...omitted, ...omittedDrugs],
    prescribedCount: input.caseContext.prescribedMedications?.length ?? 0,
    executedCount: input.caseContext.executedActionIds?.length ?? 0,
    communication: input.communication,
  });
}

export function gradeSimulation(input: GradingInput): GradingResult {
  const clinical = input.evaluation.scoreBreakdown?.clinical;
  const assessed = assessFatalErrors(input.evaluation, {
    ...input.caseContext,
    // Solo parole del medico: "il soccorritore: niente adrenalina" non prova un gesto.
    narrativeText: [doctorText(input.chatHistory), input.reportText].join("\n"),
  });
  const fatalErrors = [...assessed.fatalErrors];
  const push = (error: FatalError) => {
    if (!fatalErrors.some((known) => known.description === error.description)) fatalErrors.push(error);
  };

  const allergyHits = detectAllergyFatalPrescriptions({
    baselineExamFindings: input.caseContext.baselineExamFindings,
    prescriptions: input.caseContext.prescribedMedications,
  });
  if (clinical?.iatrogenicCritical) {
    const events = clinical.iatrogenicEvents ?? [];
    for (const event of events) {
      // Le reazioni allergiche portano già la dicitura completa.
      const allergy = event.name.startsWith("Reazione allergica iatrogena grave");
      push({
        description: allergy ? event.name : `Danno iatrogeno critico: ${event.name}`,
        rationale: event.rationale,
      });
    }
    if (events.length === 0) {
      push({
        description: "Danno iatrogeno critico: azione controindicata",
        rationale: clinical.qualitativeLabel || "Azione controindicata presente nel registro.",
      });
    }
  }
  for (const exam of input.evaluation.scoreBreakdown?.exams?.killerSwitchExams ?? []) push(exam);
  for (const hit of allergyHits) push({ description: hit.description, rationale: hit.rationale });

  const clinicalKiller =
    clinical?.iatrogenicCritical === true ||
    allergyHits.length > 0 ||
    fatalErrors.some((error) => /^Azione letale eseguita|iatrogen/i.test(error.description));
  const legalSevereCap =
    clinicalKiller || fatalErrors.some((error) => error.description.startsWith("Omissione salvavita"));

  if (input.writtenReport.invalid && !fatalErrorsIncludeInvalidReport(fatalErrors)) {
    fatalErrors.push({
      description: INVALID_CLINICAL_REPORT,
      rationale: input.writtenReport.reason ?? "Referto clinico assente, ripetuto o invalido.",
    });
  }

  const legalBase = legalBaseFor(input);
  const careDelivered =
    (input.caseContext.executedActionIds?.length ?? 0) > 0 ||
    (input.caseContext.prescribedMedications?.length ?? 0) > 0;
  // In arresto o in coma gli ordini sono per la squadra, non per il paziente.
  const hostile =
    input.communication.state === "NON_VERBAL" &&
    (input.classifiedIntents ?? []).some((turn) =>
      turn.intents.some((intent) => HOSTILE_INTENTS.has(intent.category)),
    );

  const doctorTurns = input.chatHistory.filter(
    (turn) => turn.role === "user" && turn.content.trim() && !turn.content.trim().startsWith("["),
  );
  // Anche asciutta, una visita senza ordini né frasi sprezzanti non vale zero.
  const courteousVisit =
    doctorTurns.length >= 3 &&
    !doctorTurns.some((turn) => classifyDoctorIntentLexical(turn.content) === "PATERNALISTIC_COMMAND") &&
    !(input.classifiedIntents ?? []).some((turn) =>
      turn.intents.some((intent) => intent.category === "PATERNALISTIC_COMMAND"),
    );

  const hybrid = composeHybridPillarScores({
    matrixClinical: clinical?.prePenaltyScore ?? input.evaluation.scores.clinical,
    diagnosisLevel: input.diagnosisLevel,
    contraindicatedDrugs: (clinical?.therapy?.contraindicated ?? []).map(
      (item) => item.matchedPrescription ?? item.label,
    ),
    anamnesisCap: clinical?.anamnesisCapped ? CLINICAL_ANAMNESIS_SEVERITY_CAP : null,
    clinicalAuditScore: input.clinicalAuditScore,
    clinicalAuditEvaluable: input.clinicalAuditScore != null,
    timeMalusFraction: clinical?.timeMalusFraction ?? 0,
    failedDiagnosisAttempts: input.failedDiagnosisAttempts,
    clinicalKiller,
    legalBase,
    legalAuditScore: input.legalAuditScore,
    consentNote: input.consent.rationale,
    legalSevereCap,
    appropriatenessScore: input.evaluation.scores.exams,
    physicalExamDelta: physicalExamAdjustment(input.physicalExamCount),
    procedurePenalty: procedurePenalty(input.procedures),
    economyScore: input.evaluation.scores.economy,
    economyComment: input.economyComment,
    empathyComposite:
      input.relationalScore ??
      Math.min(100, input.evaluation.scores.empathy + communicationStressPenalty(input.finalStress).stressPenalty),
    finalStress: input.finalStress,
    nonVerbal: input.communication.canGiveHistory
      ? null
      : { reason: input.communication.reason ?? "Il paziente non può parlare.", careDelivered, hostile },
    courteousVisit,
    emergency: input.emergency,
    ragClinical: input.ragClinical,
    ragLegal: input.ragLegal,
    ragSourceTitles: input.ragSourceTitles,
  });

  const measuredScores = sanitizeDimensionScores(hybrid.scores);
  const graded = computeFinalTrentesimiWithKillerSwitch(measuredScores, fatalErrors);
  const blockingFails =
    input.diagnosisLevel === "WRONG_OR_EMPTY"
      ? graded.blockingFails.map((fail) =>
          fail.pillar === "clinical"
            ? { ...fail, reason: `Diagnosi finale errata o assente. ${fail.reason}` }
            : fail,
        )
      : graded.blockingFails;

  return {
    scores: graded.scoresForPersist,
    measuredScores,
    waterfall: hybrid.waterfall,
    fatalErrors,
    unverifiedClaims: assessed.comments,
    rawTotal: graded.rawTotal,
    finalTotal: graded.finalTotal,
    killerSwitchApplied: graded.killerSwitchApplied,
    failedByCap: graded.failedByCap,
    blockingFails,
  };
}

/** Pilastri senza i quali il voto non esiste. */
export type CriticalPillar = "clinical" | "legal" | "diagnosis";

export const CRITICAL_PILLAR_LABEL: Record<CriticalPillar, string> = {
  clinical: "audit clinico",
  legal: "audit medico-legale",
  diagnosis: "verifica della diagnosi",
};

/** Minuti simulati dalla prima richiesta di ogni esame. Senza orario l'esame non viene giudicato. */
export function buildActionTimings(params: {
  milestones: ReadonlyArray<{ source: string; evidence?: string | null; detectedAt?: Date | string | null }>;
  startedAt: Date | null;
  elapsedMinutes: number | null;
}): Record<string, number> {
  const timings: Record<string, number> = {};
  if (!params.startedAt) return timings;
  const start = params.startedAt.getTime();
  for (const milestone of params.milestones) {
    const timed = milestone.source === "exam_request" || milestone.source === EMERGENCY_MILESTONE_SOURCE;
    if (!timed || !milestone.detectedAt) continue;
    const id = (milestone.evidence ?? "").split(" — ")[0]?.trim();
    const at = new Date(milestone.detectedAt).getTime();
    if (!id || !Number.isFinite(at)) continue;
    const wall = Math.max(0, (at - start) / 60_000);
    const minute = params.elapsedMinutes == null ? wall : Math.min(wall, params.elapsedMinutes);
    timings[id] = Math.min(timings[id] ?? Infinity, Math.round(minute * 10) / 10);
  }
  return timings;
}
