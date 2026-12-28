/**
 * Condizioni della matrice terapeutica, risolte sulla singola sessione.
 * `unlessDone` su una voce indicata: il farmaco non è più atteso se l'atto è stato fatto.
 * `unlessDone` su un controindicato: il divieto cade se l'atto è stato fatto.
 */
import { mentionsAffirmatively } from "@/lib/clinical/negation";
import { examIdSatisfies } from "@/lib/exam-aliases";

export type TherapySessionFacts = {
  executedActionIds?: readonly string[] | null;
  /** Solo parole del medico e referto: una frase del paziente non prova un atto. */
  narrativeText?: string | null;
};

const MATRIX_LISTS = ["indicated", "inappropriate", "contraindicated"] as const;

function isDone(terms: unknown, facts: TherapySessionFacts): boolean {
  if (!Array.isArray(terms)) return false;
  return terms.some(
    (term) =>
      typeof term === "string" &&
      ((facts.executedActionIds ?? []).some((id) => examIdSatisfies(id, term)) ||
        mentionsAffirmatively(facts.narrativeText ?? "", term)),
  );
}

/** Restituisce la baseline con la sola matrice valida per questa sessione. L'originale non cambia. */
export function applyTherapyConditions<T>(baseline: T, facts: TherapySessionFacts): T {
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline)) return baseline;
  const matrix = (baseline as { therapyMatrix?: unknown }).therapyMatrix;
  if (!matrix || typeof matrix !== "object" || Array.isArray(matrix)) return baseline;
  const resolved: Record<string, unknown> = { ...matrix };
  for (const list of MATRIX_LISTS) {
    const entries = resolved[list];
    if (!Array.isArray(entries)) continue;
    resolved[list] = entries.filter(
      (entry) => !isDone((entry as { unlessDone?: unknown } | null)?.unlessDone, facts),
    );
  }
  return { ...baseline, therapyMatrix: resolved };
}
