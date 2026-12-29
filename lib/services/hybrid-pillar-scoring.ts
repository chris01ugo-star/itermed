/**
 * One formula per pillar. RAG may nudge Clinica and Tutela by at most 5 points
 * when a citation is present. It cannot replace a score or lift a killer zero.
 */

import type { RagPillarTrace } from "@/lib/reports/pillar-radar";
import { applyEmergencySettingEmpathyPenalty } from "@/lib/reports/d-rime-engine";
import {
  DIAGNOSIS_ATTEMPT_PENALTY_POINTS,
  LLM_AUDIT_MARGIN,
  PILLAR_INSUFFICIENCY_THRESHOLD,
  boundedLlmShift,
  communicationStressPenalty,
  type DimensionScores,
} from "@/lib/services/evaluation-scoring";
import { CONTRAINDICATED_CLINICAL_PENALTY } from "@/lib/services/evaluation-medications";
import type { LegalBase } from "@/lib/services/legal-deterministic-base";
import type { ProcedurePenalty } from "@/lib/services/procedure-role";
import type { DiagnosisLevel } from "@/lib/services/semantic-diagnosis-aligner";

export type WaterfallKind = "base" | "blend" | "bonus" | "penalty" | "rag_adj" | "cap" | "final";

export type WaterfallStep = {
  label: string;
  delta: number;
  valueAfter: number;
  detail: string;
  kind: WaterfallKind;
};

export type ScoreWaterfall = Record<keyof DimensionScores, WaterfallStep[]>;

export type GuidelineEvidenceItem = {
  pillar: string;
  text: string;
  sources: string[];
};

const RAG_LIMIT = 5;
const LEGAL_SEVERE_CAP = 35;
/** Inquadramento sindromico corretto ma non specifico. Nessuno sbarramento automatico. */
export const PARTIAL_DIAGNOSIS_PENALTY = 15;
/** Diagnosi errata o vuota: la clinica resta sotto la soglia di sufficienza. */
export const WRONG_DIAGNOSIS_CLINICAL_CAP = PILLAR_INSUFFICIENCY_THRESHOLD - 1;
/** Paziente che non può parlare: la relazione con lui non è valutabile e non toglie punti. */
export const NON_VERBAL_NEUTRAL_EMPATHY = 75;

/** Visita asciutta ma corretta: poche parole di accoglienza non valgono come ostilità. */
export const COURTEOUS_VISIT_EMPATHY_FLOOR = 35;

/** Small, targeted physical-exam completeness nudge. Never a second exams score. */
export function physicalExamAdjustment(maneuverCount: number): number {
  if (maneuverCount >= 3) return 4;
  if (maneuverCount <= 0) return -4;
  return 0;
}

export function clampPillar(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function pushStep(
  steps: WaterfallStep[],
  label: string,
  before: number,
  after: number,
  kind: WaterfallKind,
  detail: string,
): number {
  const valueAfter = clampPillar(after);
  steps.push({
    label,
    delta: round1(valueAfter - before),
    valueAfter,
    detail,
    kind,
  });
  return valueAfter;
}

/** Parole dei titoli che non identificano un documento. */
const GENERIC_TITLE_WORDS = new Set([
  "linee", "linea", "guida", "guideline", "guidelines", "protocollo", "protocolli", "documento", "legge", "decreto",
  "clinico", "clinica", "clinici", "medico", "medica", "medicina", "gestione", "italiane", "italiano", "nazionale",
  "della", "delle", "dello", "degli", "nella", "sulla", "pazienti", "paziente", "versione", "tutela", "legale", "caso",
]);

function titleTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.(?:pdf|docx?|txt|md)\b/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((token) => (/^\d+$/.test(token) ? token.length >= 2 : token.length >= 3) && !GENERIC_TITLE_WORDS.has(token));
}

/**
 * La citazione è reale se il testo nomina uno dei documenti recuperati per il caso.
 * Una sigla o "linea guida" senza un documento non basta: "dolore escluso" non cita l'ESC.
 */
export function citationBacked(
  feedback: string | null | undefined,
  sourceTitles: readonly string[] | null | undefined,
): boolean {
  const words = new Set(titleTokens(feedback ?? ""));
  if (words.size === 0) return false;
  return (sourceTitles ?? []).some((title) => {
    const tokens = [...new Set(titleTokens(title))];
    if (tokens.length === 0) return false;
    const hits = tokens.filter((token) => words.has(token)).length;
    return hits >= Math.min(2, tokens.length) && hits / tokens.length >= 0.5;
  });
}

/** Difference toward the RAG score, clamped to [-5, +5]. Zero when frozen or uncited. */
export function boundedRagAdjustment(params: {
  deterministic: number;
  ragScore: number | null | undefined;
  feedback?: string | null;
  sourceTitles?: readonly string[] | null;
  frozen: boolean;
}): number {
  if (params.frozen) return 0;
  if (params.ragScore == null || !Number.isFinite(params.ragScore)) return 0;
  if (!citationBacked(params.feedback, params.sourceTitles)) return 0;
  const raw = Math.round(params.ragScore - params.deterministic);
  return Math.max(-RAG_LIMIT, Math.min(RAG_LIMIT, raw));
}

/** Un ritocco LLM non trasforma un pilastro insufficiente in sufficiente, né il contrario. */
function sameSideOfThreshold(before: number, after: number): number {
  return before >= PILLAR_INSUFFICIENCY_THRESHOLD
    ? Math.max(PILLAR_INSUFFICIENCY_THRESHOLD, after)
    : Math.min(PILLAR_INSUFFICIENCY_THRESHOLD - 1, after);
}

export type HybridScoreInput = {
  /** Matrice + terapia, prima di ogni malus (`breakdown.clinical.prePenaltyScore`). */
  matrixClinical: number;
  /** Verdetto sulla diagnosi finale. `null`: il caso non definisce una diagnosi attesa. */
  diagnosisLevel: DiagnosisLevel | null;
  /** Farmaci controindicati prescritti, senza danno grave. */
  contraindicatedDrugs: readonly string[];
  /** Tetto per anamnesi insufficiente. `null` se non applicabile. */
  anamnesisCap: number | null;
  clinicalAuditScore?: number | null;
  clinicalAuditEvaluable: boolean;
  timeMalusFraction: number;
  failedDiagnosisAttempts: number;
  /** Fatal allergy or Class III iatrogenic harm. Forces clinical to 0 after every other step. */
  clinicalKiller: boolean;
  /** Fatti accertati sul server. */
  legalBase: LegalBase;
  /** Punteggio dell'audit CTU. `null` se non valutato. */
  legalAuditScore: number | null;
  consentNote: string;
  legalSevereCap: boolean;
  appropriatenessScore: number;
  physicalExamDelta: number;
  /** Procedure registrate né attese né facoltative (`procedurePenalty`). */
  procedurePenalty?: ProcedurePenalty | null;
  economyScore: number;
  economyComment?: string | null;
  empathyComposite: number;
  finalStress: number | null;
  /** Paziente in arresto, incosciente o che non può parlare. */
  nonVerbal?: { reason: string; careDelivered: boolean; hostile: boolean } | null;
  /** Colloquio svolto davvero, senza ordini paternalistici. */
  courteousVisit?: boolean;
  emergency?: {
    chatHistory?: Array<{ role: string; content: string }> | null;
    initialPatientStress?: number | null;
    reactivityType?: "hyper" | "hypo" | "standard" | null;
  };
  ragClinical?: { score: number; feedback: string } | null;
  ragLegal?: { score: number; feedback: string } | null;
  ragSourceTitles?: readonly string[] | null;
};

export function composeHybridPillarScores(input: HybridScoreInput): {
  scores: DimensionScores;
  waterfall: ScoreWaterfall;
} {
  const clinicalSteps: WaterfallStep[] = [];
  let clinical = pushStep(
    clinicalSteps,
    "Matrice deterministica",
    0,
    input.clinicalKiller ? 0 : input.matrixClinical,
    "base",
    "Azioni raccomandate, errori evitati, sequenza e terapia con posologia.",
  );
  if (!input.clinicalKiller && input.clinicalAuditEvaluable && input.clinicalAuditScore != null) {
    // Pesi 60/40, con lo stesso limite della Tutela: l'audit rifinisce, non decide.
    const shift = boundedLlmShift(clinical, clinical * 0.6 + input.clinicalAuditScore * 0.4);
    clinical = pushStep(
      clinicalSteps,
      "Blend audit clinico",
      clinical,
      clinical + shift,
      "blend",
      `60% motore deterministico, 40% audit su anamnesi, differenziale, referti e diario (${Math.round(input.clinicalAuditScore)}/100): sposta la base di ${shift > 0 ? "+" : ""}${shift} (limite ±${LLM_AUDIT_MARGIN}, senza attraversare la soglia di ${PILLAR_INSUFFICIENCY_THRESHOLD}).`,
    );
  } else if (!input.clinicalKiller) {
    clinical = pushStep(
      clinicalSteps,
      "Audit clinico non valutabile",
      clinical,
      clinical,
      "blend",
      "Il pilastro resta al 100% sul motore deterministico.",
    );
  }
  const clinicalAdj = boundedRagAdjustment({
    deterministic: clinical,
    ragScore: input.ragClinical?.score,
    feedback: input.ragClinical?.feedback,
    sourceTitles: input.ragSourceTitles,
    frozen: input.clinicalKiller || clinical === 0,
  });
  clinical = pushStep(
    clinicalSteps,
    "Verifica linee guida",
    clinical,
    sameSideOfThreshold(clinical, clinical + clinicalAdj),
    "rag_adj",
    clinicalAdj === 0
      ? "Nessun aggiustamento: manca la citazione di un documento recuperato, oppure un killer blocca il rialzo."
      : `Aggiustamento citato ${clinicalAdj > 0 ? "+" : ""}${clinicalAdj} (limite ±5).`,
  );
  if (input.contraindicatedDrugs.length > 0 && !input.clinicalKiller) {
    clinical = pushStep(
      clinicalSteps,
      "Farmaci controindicati",
      clinical,
      clinical - input.contraindicatedDrugs.length * CONTRAINDICATED_CLINICAL_PENALTY,
      "penalty",
      `−${CONTRAINDICATED_CLINICAL_PENALTY} sull'intera clinica per ciascuno: ${input.contraindicatedDrugs.join(", ")}.`,
    );
  }
  if (input.timeMalusFraction > 0) {
    clinical = pushStep(
      clinicalSteps,
      "Malus tempo",
      clinical,
      clinical * (1 - input.timeMalusFraction),
      "penalty",
      `Decurtazione ${(Math.round(input.timeMalusFraction * 1000) / 10).toString()}% sul tempo di gestione.`,
    );
  }
  const diagnosisMalus = Math.max(0, input.failedDiagnosisAttempts) * DIAGNOSIS_ATTEMPT_PENALTY_POINTS;
  if (diagnosisMalus > 0) {
    clinical = pushStep(
      clinicalSteps,
      "Diagnosi errate",
      clinical,
      clinical - diagnosisMalus,
      "penalty",
      `−${DIAGNOSIS_ATTEMPT_PENALTY_POINTS} per ciascuno dei ${input.failedDiagnosisAttempts} tentativi errati.`,
    );
  }
  if (input.diagnosisLevel === "PARTIAL_SYNDROMIC") {
    clinical = pushStep(
      clinicalSteps,
      "Diagnosi non specifica",
      clinical,
      clinical - PARTIAL_DIAGNOSIS_PENALTY,
      "penalty",
      `Inquadramento sindromico corretto, diagnosi specifica assente: −${PARTIAL_DIAGNOSIS_PENALTY}.`,
    );
  }
  if (input.procedurePenalty && input.procedurePenalty.clinical > 0 && !input.clinicalKiller) {
    // Da sola non porta la clinica sotto la soglia: lo sbarramento resta agli errori fatali.
    const floor = Math.min(clinical, PILLAR_INSUFFICIENCY_THRESHOLD);
    clinical = pushStep(
      clinicalSteps,
      "Procedure non appropriate",
      clinical,
      Math.max(floor, clinical - input.procedurePenalty.clinical),
      "penalty",
      input.procedurePenalty.detail,
    );
  }
  if (input.anamnesisCap != null && clinical > input.anamnesisCap) {
    clinical = pushStep(
      clinicalSteps,
      "Tetto anamnesi",
      clinical,
      input.anamnesisCap,
      "cap",
      `Meno del 20% dei punti chiave dell'anamnesi: clinica non oltre ${input.anamnesisCap}/100.`,
    );
  }
  if (input.diagnosisLevel === "WRONG_OR_EMPTY" && clinical > WRONG_DIAGNOSIS_CLINICAL_CAP) {
    clinical = pushStep(
      clinicalSteps,
      "Sbarramento diagnosi",
      clinical,
      WRONG_DIAGNOSIS_CLINICAL_CAP,
      "cap",
      `Diagnosi finale errata o assente: clinica non oltre ${WRONG_DIAGNOSIS_CLINICAL_CAP}/100 e voto finale sotto 18/30.`,
    );
  }
  if (input.clinicalKiller) {
    clinical = pushStep(
      clinicalSteps,
      "Killer clinico",
      clinical,
      0,
      "cap",
      "Allergia violata o danno iatrogeno grave: voto clinico 0.",
    );
  }

  const legalSteps: WaterfallStep[] = [];
  let legal = pushStep(legalSteps, "Punteggio di partenza", 0, 100, "base", "Si parte da 100 e si tolgono solo fatti accertati sul server.");
  for (const finding of input.legalBase.findings) {
    legal = pushStep(legalSteps, finding.label, legal, legal - finding.penalty, "penalty", finding.detail);
  }
  if (!input.legalBase.findings.some((finding) => finding.id === "consent" || finding.id === "hiv")) {
    legal = pushStep(legalSteps, "Consenso informato", legal, legal, "bonus", input.consentNote);
  }
  const legalAudit = boundedLlmShift(legal, input.legalAuditScore);
  legal = pushStep(
    legalSteps,
    "Audit CTU",
    legal,
    legal + legalAudit,
    "blend",
    input.legalAuditScore == null
      ? "Perizia non disponibile: nessun aggiustamento."
      : `Perizia ${Math.round(input.legalAuditScore)}/100: sposta la base di ${legalAudit > 0 ? "+" : ""}${legalAudit} (limite ±${LLM_AUDIT_MARGIN}, senza attraversare la soglia di ${PILLAR_INSUFFICIENCY_THRESHOLD}).`,
  );
  const legalRag = boundedRagAdjustment({
    deterministic: legal,
    ragScore: input.ragLegal?.score,
    feedback: input.ragLegal?.feedback,
    sourceTitles: input.ragSourceTitles,
    frozen: input.legalSevereCap && legal === 0,
  });
  legal = pushStep(
    legalSteps,
    "Verifica linee guida",
    legal,
    sameSideOfThreshold(legal, legal + legalRag),
    "rag_adj",
    legalRag === 0
      ? "Nessun aggiustamento senza la citazione di un documento recuperato."
      : `Aggiustamento citato ${legalRag > 0 ? "+" : ""}${legalRag} (limite ±5).`,
  );
  if (input.legalSevereCap) {
    legal = pushStep(
      legalSteps,
      "Tetto medico-legale",
      legal,
      Math.min(legal, LEGAL_SEVERE_CAP),
      "cap",
      "Omissione salvavita o allergia fatale: tutela non oltre 35/100.",
    );
  }

  const examSteps: WaterfallStep[] = [];
  let exams = pushStep(
    examSteps,
    "Appropriatezza diagnostica",
    0,
    input.appropriatenessScore,
    "base",
    "Copertura degli esami di I livello e penalità per esami incongrui, ridondanti o controindicati.",
  );
  if (input.physicalExamDelta !== 0) {
    exams = pushStep(
      examSteps,
      "Esame obiettivo",
      exams,
      exams + input.physicalExamDelta,
      input.physicalExamDelta > 0 ? "bonus" : "penalty",
      "Aggiustamento mirato sulla completezza delle manovre pertinenti.",
    );
  }

  if (input.procedurePenalty) {
    exams = pushStep(
      examSteps,
      "Procedure non appropriate",
      exams,
      exams - input.procedurePenalty.exams,
      "penalty",
      input.procedurePenalty.detail,
    );
  }

  const economySteps: WaterfallStep[] = [];
  let economy = pushStep(
    economySteps,
    "Sostenibilità SSN",
    0,
    input.economyScore,
    "base",
    "Spesa reale di esami e farmaci rispetto alla spesa ideale, spreco, omissioni e budget.",
  );
  economy = pushStep(
    economySteps,
    "Commento audit economico",
    economy,
    economy,
    "blend",
    input.economyComment?.trim() ||
      "Il commento LLM descrive sprechi e omissioni e non sostituisce il punteggio deterministico.",
  );

  const empathySteps: WaterfallStep[] = [];
  let empathy = pushStep(
    empathySteps,
    "D-RIME",
    0,
    input.empathyComposite,
    "base",
    "Punteggio relazionale composito, già con i tetti per empatia formulaica o OPTION non elicitata.",
  );
  if (input.nonVerbal && input.nonVerbal.careDelivered && !input.nonVerbal.hostile) {
    empathy = pushStep(
      empathySteps,
      "Paziente che non può parlare",
      empathy,
      Math.max(empathy, NON_VERBAL_NEUTRAL_EMPATHY),
      "bonus",
      `${input.nonVerbal.reason} Il dialogo mancato non è una colpa: valore neutro ${NON_VERBAL_NEUTRAL_EMPATHY}/100.`,
    );
    return finish();
  }
  const stress = communicationStressPenalty(input.finalStress);
  empathy = pushStep(
    empathySteps,
    "Stress del paziente",
    empathy,
    empathy - stress.stressPenalty,
    "penalty",
    stress.criticalPatientStress
      ? `Stress finale ${stress.finalStressLevel} ≥ 80: −${stress.stressPenalty}.`
      : stress.stressPenalty > 0
        ? `Stress finale ${stress.finalStressLevel}: −${stress.stressPenalty}.`
        : "Stress sotto la soglia di penalità.",
  );
  if (input.courteousVisit && empathy < COURTEOUS_VISIT_EMPATHY_FLOOR) {
    empathy = pushStep(
      empathySteps,
      "Visita essenziale ma corretta",
      empathy,
      COURTEOUS_VISIT_EMPATHY_FLOOR,
      "bonus",
      `Colloquio svolto con rispetto: l'empatia non scende sotto ${COURTEOUS_VISIT_EMPATHY_FLOOR}/100.`,
    );
  }
  const emergency = applyEmergencySettingEmpathyPenalty({
    score: empathy,
    chatHistory: input.emergency?.chatHistory,
    initialPatientStress: input.emergency?.initialPatientStress,
    reactivityType: input.emergency?.reactivityType,
  });
  if (emergency.penalized) {
    empathy = pushStep(
      empathySteps,
      "Setting di emergenza",
      empathy,
      emergency.score,
      "cap",
      emergency.reason ?? "Penalità di presa in carico tardiva in emergenza.",
    );
  }

  return finish();

  function finish(): { scores: DimensionScores; waterfall: ScoreWaterfall } {
    return {
      scores: { clinical, legal, exams, economy, empathy },
      waterfall: {
        clinical: clinicalSteps,
        legal: legalSteps,
        exams: examSteps,
        economy: economySteps,
        empathy: empathySteps,
      },
    };
  }
}

/** After killer switch and the non-compensatory cap, the last step equals the saved score. */
export function stampWaterfallFinals(waterfall: ScoreWaterfall, scores: DimensionScores): ScoreWaterfall {
  const next = { ...waterfall };
  (Object.keys(scores) as Array<keyof DimensionScores>).forEach((key) => {
    const steps = [...(waterfall[key] ?? [])];
    const previous = steps.length > 0 ? steps[steps.length - 1].valueAfter : 0;
    const saved = clampPillar(scores[key]);
    if (saved !== previous) {
      steps.push({
        label: "Sbarramento finale",
        delta: round1(saved - previous),
        valueAfter: saved,
        detail: "Killer switch o tetto non compensatorio sui cinque punteggi unificati.",
        kind: "cap",
      });
    }
    steps.push({
      label: "Voto finale",
      delta: 0,
      valueAfter: saved,
      detail: `${saved}/100 salvati nel pilastro.`,
      kind: "final",
    });
    next[key] = steps;
  });
  return next;
}

export function waterfallFinals(waterfall: ScoreWaterfall): DimensionScores {
  const read = (key: keyof DimensionScores) => {
    const steps = waterfall[key] ?? [];
    const final = [...steps].reverse().find((step) => step.kind === "final") ?? steps[steps.length - 1];
    return clampPillar(final?.valueAfter ?? 0);
  };
  return {
    clinical: read("clinical"),
    legal: read("legal"),
    exams: read("exams"),
    economy: read("economy"),
    empathy: read("empathy"),
  };
}

/** Un pilastro compare solo se il giudizio è fondato su una fonte pertinente. */
export function buildGuidelineEvidence(
  rag: RagPillarTrace | null,
): GuidelineEvidenceItem[] {
  if (!rag?.pillarSources) return [];
  const { pillarSources } = rag;
  return [
    { pillar: "Clinica", text: rag.clinica.feedback, sources: pillarSources.clinica },
    { pillar: "Tutela", text: rag.legale.feedback, sources: pillarSources.legale },
    { pillar: "Economia", text: rag.economia.feedback, sources: pillarSources.economia },
    { pillar: "Empatia", text: rag.empatia.feedback, sources: pillarSources.empatia },
  ].filter((item) => item.text.trim().length > 0 && item.sources.length > 0);
}
