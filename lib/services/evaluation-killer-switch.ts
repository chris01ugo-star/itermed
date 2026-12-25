import type { AnalyticalEvaluation } from "@/lib/services/evaluation-service";
import type { FatalError } from "@/lib/services/evaluation-report-types";
import type { DimensionScores, ScoreBreakdown } from "@/lib/services/evaluation-scoring";
import type { MilestoneScoreBreakdown } from "@/lib/services/evaluation-milestone-scoring";
import {
  MACRO_AREA_WEIGHTS,
  applyNonCompensatoryCap,
  collectCaseFatalErrors,
  computeTotalScoreTrentesimi,
  dimensionContributionTrentesimi,
  fatalErrorsIncludeInvalidReport,
  normalizeExamSlug,
  type BlockingFail,
  type CaseFatalExamRef,
} from "@/lib/services/evaluation-scoring";
import { detectAllergyFatalPrescriptions } from "@/lib/services/evaluation-allergies";
import { classifyIncongruentExamPenalty } from "@/lib/services/exam-incongruence-penalty";

const KILLER_SWITCH_CAP = 17.9;

/**
 * Life-saving actions only — matched against protocolAction / critical description,
 * NOT against free-text rationales (avoids stroke/ACS keyword false positives).
 */
const FATAL_LIFE_SAVING_ACTION_PATTERN =
  /tc\s*encefal|tac\s*encefal|angio[\s-]?tc|rm\s*encefal|fibrinol|rt[\s-]?pa|alteplase|trombol|perfus(?:ione)?\s*coronar|pci\s*primar|angioplast(?:ica)?\s*primar|ecg\s*12|aspirina|acetilsalicilico|asa\s*carico|doppio\s*antiaggreg|defibrill|rcp\s*avanzat|intubaz|via\s*aerea|adrenalina|epinefrina|adrenalina\s*im/i;

const FATAL_ALLERGY_DRUG_ACTION_PATTERN =
  /allerg|anafil|controindicazion[ei].{0,40}farmac|farmaco.{0,40}controindic/i;

export type KillerSwitchCaseContext = {
  mandatoryExams?: CaseFatalExamRef[] | null;
  inappropriateExams?: CaseFatalExamRef[] | null;
  executedActionIds?: readonly string[] | null;
  /** Baseline del caso: `allergies` o `patient.allergies`. */
  baselineExamFindings?: unknown;
  prescribedMedications?: ReadonlyArray<{
    id: string;
    commercialName: string;
    activeIngredient: string;
  }> | null;
  /** Chat, referto e azioni: per farmaci e gesti che non sono id di esame. */
  narrativeText?: string | null;
};

function readKillerRules(baseline: unknown): {
  fatalIfPrescribed: string[][];
  fatalIfOmitted: string[][];
} {
  const empty = { fatalIfPrescribed: [], fatalIfOmitted: [] };
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline)) return empty;
  const raw = (baseline as { killerRules?: unknown }).killerRules;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return empty;
  const record = raw as { fatalIfPrescribed?: unknown; fatalIfOmitted?: unknown };
  return {
    fatalIfPrescribed: aliasGroups(record.fatalIfPrescribed),
    fatalIfOmitted: aliasGroups(record.fatalIfOmitted),
  };
}

function aliasGroups(raw: unknown): string[][] {
  if (!Array.isArray(raw)) return [];
  const groups: string[][] = [];
  for (const entry of raw) {
    if (typeof entry === "string" && entry.trim()) {
      groups.push([entry.trim().toLowerCase()]);
      continue;
    }
    if (!Array.isArray(entry)) continue;
    const aliases = entry
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim().toLowerCase());
    if (aliases.length > 0) groups.push(aliases);
  }
  return groups;
}

function textMentionsExam(text: string, exam: CaseFatalExamRef): boolean {
  const hay = normalizeExamSlug(text);
  if (!hay) return false;
  const id = normalizeExamSlug(exam.examId);
  const name = normalizeExamSlug(exam.name ?? "");
  if (id.length >= 3 && (hay === id || hay.includes(id))) return true;
  if (name.length >= 6 && (hay === name || hay.includes(name))) return true;
  return false;
}

/** Detects clinically fatal errors from the case flag `isFatal` and the legacy regex. */
export function detectFatalErrors(
  analytical: AnalyticalEvaluation,
  caseContext?: KillerSwitchCaseContext | null,
): FatalError[] {
  const seen = new Set<string>();
  const errors: FatalError[] = [];

  const push = (description: string, rationale: string) => {
    const key = description.slice(0, 80);
    if (seen.has(key)) return;
    seen.add(key);
    errors.push({ description, rationale });
  };

  for (const action of analytical.criticalActions ?? []) {
    if (!action?.performed && action?.criticalLevel === "HIGH") {
      const desc = action.description ?? "";
      // Only treat HIGH omissions as fatal when the omitted action itself is life-saving.
      if (FATAL_LIFE_SAVING_ACTION_PATTERN.test(desc) || FATAL_ALLERGY_DRUG_ACTION_PATTERN.test(desc)) {
        push(desc || "Azione critica salvavita omessa", action.feedback ?? "");
      }
    }
  }

  for (const action of analytical.inappropriateActions ?? []) {
    if (!action?.performed) continue;
    const desc = action.description ?? "";
    const tier = classifyIncongruentExamPenalty({
      isFatal: (action.penaltyWeight ?? 0) >= 40,
      name: desc,
      description: `${action.feedback ?? ""} ${action.evidenceCitation ?? ""}`,
    });
    if (tier.triggersKillerSwitch) {
      push(
        `Azione letale eseguita: ${desc || "esame controindicato"}`,
        action.evidenceCitation || action.feedback || tier.rationale,
      );
      continue;
    }
    if (
      (action.penaltyWeight ?? 0) >= 40 &&
      (FATAL_LIFE_SAVING_ACTION_PATTERN.test(desc) || FATAL_ALLERGY_DRUG_ACTION_PATTERN.test(desc))
    ) {
      push(`Azione inappropriata: ${desc || "n/d"}`, action.evidenceCitation || action.feedback || "");
    }
  }

  for (const row of analytical.clinicalDeltaTable ?? []) {
    if (!row || (row.status !== "MISSED" && row.status !== "DELAYED")) continue;
    // Match ONLY the protocol action label — never explanatory penalty text.
    const protocol = row.protocolAction ?? "";
    if (!FATAL_LIFE_SAVING_ACTION_PATTERN.test(protocol)) continue;
    if (row.status === "DELAYED") {
      // Delayed life-saving step is fatal only when reason explicitly marks time-critical harm.
      const reason = row.penaltyOrBonusReason ?? "";
      if (!/entro\s*\d|finestra|tempo.?dipendent|ritardo\s*critico|fatale|catastrof/i.test(reason)) {
        continue;
      }
    }
    push(protocol || "Omissione critica salvavita", row.penaltyOrBonusReason ?? "");
  }

  for (const fatal of analytical.fatalErrors ?? []) {
    if (!fatal) continue;
    push(fatal.description ?? "Errore fatale", fatal.rationale ?? "");
  }

  const prescriptionHay = (caseContext?.prescribedMedications ?? [])
    .flatMap((med) => [med.id, med.commercialName, med.activeIngredient])
    .join("\n")
    .toLowerCase();
  const narrative = [
    caseContext?.narrativeText ?? "",
    ...(caseContext?.executedActionIds ?? []),
    prescriptionHay,
  ]
    .join("\n")
    .toLowerCase();
  const rules = readKillerRules(caseContext?.baselineExamFindings);
  for (const aliases of rules.fatalIfPrescribed) {
    if (!aliases.some((alias) => prescriptionHay.includes(alias))) continue;
    push(
      `Azione letale eseguita: ${aliases[0]}`,
      "Farmaco marcato fatale nel caso clinico e presente in ricetta.",
    );
  }
  const canJudgeOmission = narrative.trim().length > 40;
  for (const aliases of rules.fatalIfOmitted) {
    if (!canJudgeOmission) continue;
    if (aliases.some((alias) => narrative.includes(alias))) continue;
    push(
      `Omissione salvavita: ${aliases[0]}`,
      "Azione marcata fatale nel caso clinico e assente da chat, prescrizioni e registro esecutivo.",
    );
  }

  const mandatoryExams = caseContext?.mandatoryExams ?? [];
  const inappropriateExams = caseContext?.inappropriateExams ?? [];
  for (const flagged of collectCaseFatalErrors({
    mandatoryExams,
    inappropriateExams,
    executedActionIds: caseContext?.executedActionIds,
  })) {
    push(flagged.description, flagged.rationale);
  }

  // Senza registro esecutivo, lo stesso flag si legge sulla checklist analitica.
  if (!Array.isArray(caseContext?.executedActionIds)) {
    for (const exam of mandatoryExams) {
      if (exam?.isFatal !== true) continue;
      const missed = (analytical.clinicalDeltaTable ?? []).some(
        (row) =>
          (row?.status === "MISSED" || row?.status === "DELAYED") &&
          textMentionsExam(row.protocolAction ?? "", exam),
      );
      const omitted = (analytical.criticalActions ?? []).some(
        (action) =>
          action?.performed === false && textMentionsExam(action.description ?? "", exam),
      );
      if (!missed && !omitted) continue;
      push(
        `Omissione salvavita: ${exam.name?.trim() || exam.examId}`,
        exam.finding?.trim() || "Azione obbligatoria marcata isFatal nel caso clinico.",
      );
    }

    for (const exam of inappropriateExams) {
      if (exam?.isFatal !== true) continue;
      const performed = (analytical.inappropriateActions ?? []).some(
        (action) => action?.performed === true && textMentionsExam(action.description ?? "", exam),
      );
      if (!performed) continue;
      push(
        `Azione letale eseguita: ${exam.name?.trim() || exam.examId}`,
        exam.finding?.trim() || "Azione inappropriata marcata isFatal nel caso clinico.",
      );
    }
  }

  return errors;
}

/** Killer Switch: fatal clinical error caps final grade at ≤17.9/30. */
export function applyKillerSwitch(totalScore: number, fatalErrors: FatalError[]): number {
  if (fatalErrors.length === 0) return totalScore;
  return Math.min(totalScore, KILLER_SWITCH_CAP);
}

export type MacroAreaRationale = {
  label: string;
  weightPercent: number;
  scorePercent: number;
  contributionTrentesimi: number;
  rationale: string;
};

export function buildMacroAreaRationales(
  scores: DimensionScores,
  breakdown: ScoreBreakdown,
  milestoneBreakdown?: MilestoneScoreBreakdown,
): MacroAreaRationale[] {
  const mb = milestoneBreakdown;

  return [
    {
      label: "Accuratezza Clinica",
      weightPercent: MACRO_AREA_WEIGHTS.clinicalDiagnostic * 100,
      scorePercent: scores.clinical,
      contributionTrentesimi: dimensionContributionTrentesimi(
        scores.clinical,
        MACRO_AREA_WEIGHTS.clinicalDiagnostic,
      ),
      rationale: (() => {
        const clin = breakdown.clinical;
        if (clin.iatrogenicCritical) {
          return `Danno Iatrogeno Critico (Classe III ESC/AHA) — Accuratezza 0. Registro: ${(clin.classI?.executed ?? 0)}/${(clin.classI?.expected ?? 0)} Classe I.`;
        }
        const dims = clin.dimensions;
        if (dims) {
          const therapy = clin.therapy?.applicable
            ? ` · Terapia ${clin.therapy.indicatedMet}/${clin.therapy.indicatedExpected} (${clin.therapy.score}/100, peso ${Math.round(clin.therapy.weight * 100)}%${
                (clin.therapy.wrongDosage?.length ?? 0) > 0
                  ? `, posologia errata ${clin.therapy.wrongDosage.length}`
                  : ""
              }).`
            : "";
          return `ESC/AHA: Classe I ${dims.classIAdherence.met}/${dims.classIAdherence.expected} (${dims.classIAdherence.score}/100) · Classe III evitamento ${dims.classIIIAvoidance.score}/100 · Sequenza ${dims.diagnosticSequencing.score}/100${therapy}`;
        }
        return clin.qualitativeLabel
          ? clin.qualitativeLabel
          : `Accuratezza diagnostico-terapeutica: ${clin.final}/100.`;
      })(),
    },
    {
      label: "Sicurezza del Paziente",
      weightPercent: MACRO_AREA_WEIGHTS.legalCompliance * 100,
      scorePercent: scores.legal,
      contributionTrentesimi: dimensionContributionTrentesimi(
        scores.legal,
        MACRO_AREA_WEIGHTS.legalCompliance,
      ),
      rationale: (() => {
        const leg = breakdown.legal;
        const n = leg.rilievi?.length ?? 0;
        const status = leg.formalLabel || leg.conformityStatus || "n/d";
        const src = leg.sourceRef ? ` · ${leg.sourceRef}` : "";
        return `${status} — ${n} rilievi medico-legali deduplicati (motore RAG specialty)${src}.`;
      })(),
    },
    {
      label: "Appropriatezza Prescrittiva (Esami)",
      weightPercent: MACRO_AREA_WEIGHTS.examAppropriateness * 100,
      scorePercent: scores.exams,
      contributionTrentesimi: dimensionContributionTrentesimi(
        scores.exams,
        MACRO_AREA_WEIGHTS.examAppropriateness,
      ),
      rationale: mb
        ? `Base 100% − ${mb.appropriateness.penaltyPercent}% (${mb.appropriateness.inappropriateCount} inappropriate + ${mb.appropriateness.tier3WithoutIndication} esami III livello senza indicazione).`
        : `Appropriatezza prescrittiva (scores.exams): ${breakdown.exams.final}/100.`,
    },
    {
      label: "Comunicazione e Relazione Clinica",
      weightPercent: MACRO_AREA_WEIGHTS.empathy * 100,
      scorePercent: scores.empathy,
      contributionTrentesimi: dimensionContributionTrentesimi(
        scores.empathy,
        MACRO_AREA_WEIGHTS.empathy,
      ),
      rationale: (() => {
        const emp = breakdown.empathy;
        const dims = emp.dimensions;
        const dimLine = emp.dRime
          ? `D-RIME: SPIKES ${emp.dRime.spikesEmpathyScore} · RIAS ${emp.dRime.riasAlignmentScore} · CARE ${emp.dRime.careTrustScore} · Alleanza ${emp.dRime.allianceScore}`
          : dims
            ? `A ascolto ${dims.activeListening.score}/100 · B validazione ${dims.emotionalValidation.score}/100 · C contesto ${dims.clinicalContext.score}/100 (D-RIME)`
            : emp.qualitativeLabel || `Comunicazione ${emp.final}/100`;
        const mil = mb
          ? ` · milestone telemetria ${mb.empathy.met}/${mb.empathy.expected}`
          : "";
        return `${dimLine}${mil}.`;
      })(),
    },
    {
      label: "Sostenibilità Economica (SSN)",
      weightPercent: MACRO_AREA_WEIGHTS.economicSustainability * 100,
      scorePercent: scores.economy,
      contributionTrentesimi: dimensionContributionTrentesimi(
        scores.economy,
        MACRO_AREA_WEIGHTS.economicSustainability,
      ),
      rationale: `Economia HTA: effettiva €${breakdown.economy.totalCostEuro.toFixed(2)} vs ideale €${(breakdown.economy.idealSpendEuro ?? breakdown.economy.budgetEuro).toFixed(2)} · efficienza ${breakdown.economy.efficiencyPercent ?? breakdown.economy.final}%.`,
    },
  ];
}

export function computeFinalTrentesimiWithKillerSwitch(
  scores: DimensionScores,
  fatalErrors: FatalError[],
): {
  rawTotal: number;
  finalTotal: number;
  killerSwitchApplied: boolean;
  /** Pillar sbarramento: clinical or legal under 40/100 holds the total at 17.9. */
  failedByCap: boolean;
  blockingFails: BlockingFail[];
  /** @deprecated Kept for callers — identical to scoresForPersist (cap-only, no pillar wipe). */
  adjustedScoresForTotal: DimensionScores;
  /** Dimension scores after rule 1 clamps (invalid report or legal fail). */
  scoresForPersist: DimensionScores;
} {
  // Unconstrained weighted sum, before pillar clamps, so the trace can show the raw math.
  const rawTotal = computeTotalScoreTrentesimi(scores);
  const afterKiller = applyKillerSwitch(rawTotal, fatalErrors);
  const graded = applyNonCompensatoryCap(afterKiller, scores, {
    invalidClinicalReport: fatalErrorsIncludeInvalidReport(fatalErrors),
  });
  return {
    rawTotal,
    finalTotal: graded.total,
    killerSwitchApplied: fatalErrors.length > 0,
    failedByCap: graded.failedByCap,
    blockingFails: graded.blockingFails,
    adjustedScoresForTotal: graded.scores,
    scoresForPersist: graded.scores,
  };
}

export { computeTotalScoreTrentesimi };
