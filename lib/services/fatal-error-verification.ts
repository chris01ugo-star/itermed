import { equivalentExamIds, isPerformableAction } from "@/lib/exam-aliases";
import type { CaseExamDefinition } from "@/lib/data/cases/types";
import type { AnalyticalEvaluation } from "@/lib/services/evaluation-service";
import type { FatalError } from "@/lib/services/evaluation-report-types";
import { isActionIdExecuted, isIatrogenicCriticalExam } from "@/lib/services/evaluation-clinical-esc";
import type { TherapyEvaluation } from "@/lib/services/evaluation-medications";

/**
 * Un errore fatale proposto dall'LLM conta solo se il registro lo conferma.
 * Omissione: l'azione è prevista dal caso, ha un comando nel simulatore, è salvavita
 * e non risulta eseguita né prescritta.
 * Commissione: l'azione risulta eseguita o prescritta ed è segnata pericolosa nel caso.
 * Tutto il resto diventa un commento, senza effetto sul voto.
 */
export type FatalClaim = {
  kind: "omission" | "commission" | "unknown";
  description: string;
  rationale: string;
};

export type FatalVerdict = { confirmed: FatalError[]; comments: FatalError[] };

export type VerificationRegistry = {
  executedActionIds: readonly string[];
  mandatoryExams?: readonly { examId: string; name?: string; isFatal?: boolean; componentExamIds?: string[] }[] | null;
  inappropriateExams?: readonly { examId: string; name?: string; isFatal?: boolean; componentExamIds?: string[] }[] | null;
  goldStandardPath?: readonly string[] | null;
  therapy?: Pick<TherapyEvaluation, "omitted" | "criticalContraindicated"> | null;
};

/** Azioni la cui omissione può costare la vita. */
export const LIFE_SAVING_ACTION =
  /\btc\s*(?:encefal|cran)|\btac\s*(?:encefal|cran)|angio[\s-]?tc|\brm\s*encefal|fibrinol|\brt[\s-]?pa\b|alteplas|trombol|coronarograf|angioplast|\bpci\b|\becg\b|elettrocardiogramm|aspirin|acetilsalicil|\basa\b|antiaggreg|defibrill|\brcp\b|massaggio cardiac|intubaz|vie?\s*aere|adrenalin|epinefrin|naloxon|ceftriaxon|emocoltur/i;

function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function containsPhrase(text: string, phrase: string): boolean {
  return phrase.length >= 2 && ` ${text} `.includes(` ${phrase} `);
}

/** Il testo nomina l'esame: id, alias o nome come frase intera, mai come sottostringa. */
export function mentionsExam(text: string, exam: { examId: string; name?: string }): boolean {
  const hay = slug(text);
  if (!hay) return false;
  if (equivalentExamIds(exam.examId).some((id) => containsPhrase(hay, slug(id)))) return true;
  const name = slug(exam.name ?? "");
  if (!name) return false;
  return containsPhrase(hay, name) || (hay.length >= 5 && name.startsWith(`${hay} `));
}

function mentionsLabel(text: string, label: string): boolean {
  const hay = slug(text);
  return slug(label)
    .split(" ")
    .some((token) => token.length >= 6 && containsPhrase(hay, token));
}

export function collectLlmFatalClaims(analytical: AnalyticalEvaluation): FatalClaim[] {
  const claims: FatalClaim[] = [];
  for (const action of analytical.criticalActions ?? []) {
    if (action?.performed || action?.criticalLevel !== "HIGH") continue;
    if (!LIFE_SAVING_ACTION.test(action.description ?? "")) continue;
    claims.push({ kind: "omission", description: action.description, rationale: action.feedback ?? "" });
  }
  for (const row of analytical.clinicalDeltaTable ?? []) {
    if (row?.status !== "MISSED" || !LIFE_SAVING_ACTION.test(row.protocolAction ?? "")) continue;
    claims.push({ kind: "omission", description: row.protocolAction, rationale: row.penaltyOrBonusReason ?? "" });
  }
  for (const action of analytical.inappropriateActions ?? []) {
    if (!action?.performed || (action.penaltyWeight ?? 0) < 40) continue;
    claims.push({
      kind: "commission",
      description: action.description ?? "",
      rationale: action.evidenceCitation || action.feedback || "",
    });
  }
  for (const fatal of analytical.fatalErrors ?? []) {
    if (!fatal?.description) continue;
    claims.push({ kind: "unknown", description: fatal.description, rationale: fatal.rationale ?? "" });
  }
  return claims;
}

export function verifyFatalClaims(claims: readonly FatalClaim[], registry: VerificationRegistry): FatalVerdict {
  const executed = new Set(registry.executedActionIds);
  const mandatory = registry.mandatoryExams ?? [];
  const inappropriate = registry.inappropriateExams ?? [];
  const catalog = [...mandatory, ...inappropriate] as CaseExamDefinition[];
  const expected = [
    ...mandatory,
    ...(registry.goldStandardPath ?? [])
      .filter((step) => !mandatory.some((exam) => exam.examId === step))
      .map((step) => ({ examId: step, name: step.replace(/[-_]/g, " ") })),
  ];

  const omittedAction = (text: string): string | null => {
    if (!LIFE_SAVING_ACTION.test(text)) return null;
    const exams = expected.filter((exam) => mentionsExam(text, exam));
    if (exams.length > 0) {
      const missing = exams.find((exam) => isPerformableAction(exam.examId) && !isActionIdExecuted(exam.examId, executed, catalog));
      return missing ? missing.name?.trim() || missing.examId : null;
    }
    return (registry.therapy?.omitted ?? []).find((item) => mentionsLabel(text, item.label))?.label ?? null;
  };

  const dangerousAction = (text: string): string | null => {
    const exam = inappropriate.find(
      (item) =>
        (item.isFatal === true || isIatrogenicCriticalExam(item as CaseExamDefinition)) &&
        mentionsExam(text, item) &&
        isActionIdExecuted(item.examId, executed, catalog, { strict: true }),
    );
    if (exam) return exam.name?.trim() || exam.examId;
    const drug = (registry.therapy?.criticalContraindicated ?? []).find(
      (item) => mentionsLabel(text, item.label) || mentionsLabel(text, item.matchedPrescription ?? ""),
    );
    return drug ? drug.matchedPrescription ?? drug.label : null;
  };

  const confirmed = new Map<string, FatalError>();
  const comments = new Map<string, FatalError>();
  for (const claim of claims) {
    const omitted = claim.kind !== "commission" ? omittedAction(claim.description) : null;
    const dangerous = claim.kind !== "omission" && !omitted ? dangerousAction(claim.description) : null;
    if (omitted) {
      const description = `Omissione salvavita: ${omitted}`;
      confirmed.set(description, { description, rationale: claim.rationale || "Azione prevista dal caso e assente dal registro." });
    } else if (dangerous) {
      const description = `Azione letale eseguita: ${dangerous}`;
      confirmed.set(description, { description, rationale: claim.rationale || "Azione controindicata nel caso e presente nel registro." });
    } else {
      comments.set(claim.description, { description: claim.description, rationale: claim.rationale });
    }
  }
  return { confirmed: [...confirmed.values()], comments: [...comments.values()] };
}
