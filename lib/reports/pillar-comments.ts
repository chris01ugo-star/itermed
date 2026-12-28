/** Commenti dei pilastri Esami ed Economia, ciascuno sui propri dati. */

type ReportedExam = { id: string; name: string; classification?: string };

function list(names: string[], max = 5): string {
  const shown = names.slice(0, max).join(", ");
  return names.length > max ? `${shown} e altri ${names.length - max}` : shown;
}

/** Scelta degli esami: indicati, mancanti e fuori indicazione. Nessun riferimento ai costi. */
export function examsComment(
  exams: { requested?: ReportedExam[]; omittedIndicated?: string[] } | null | undefined,
): string | null {
  if (!exams) return null;
  const requested = exams.requested ?? [];
  const missing = exams.omittedIndicated ?? [];
  if (requested.length === 0 && missing.length === 0) return null;
  if (requested.length === 0) return `Nessun esame richiesto. Mancano: ${list(missing)}.`;
  const named = (...kinds: string[]) =>
    requested.filter((exam) => kinds.includes(exam.classification ?? "")).map((exam) => exam.name);
  const indicated = named("indicato");
  const harmful = named("controindicato");
  const wrong = named("inappropriato");
  const extra = named("ridondante");
  return [
    indicated.length === 1 ? "1 esame indicato richiesto." : `${indicated.length} esami indicati richiesti.`,
    missing.length > 0 ? `Mancano: ${list(missing)}.` : "Nessun esame indicato mancante.",
    harmful.length > 0 ? `Controindicati: ${list(harmful)}.` : "",
    wrong.length > 0 ? `Non appropriati: ${list(wrong)}.` : "",
    extra.length > 0 ? `Fuori dal percorso del caso: ${list(extra)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Spesa: usato quando l'audit economico non ha un proprio testo. */
export function economyComment(
  economy:
    | { totalCostEuro: number; budgetEuro: number; idealSpendEuro?: number; overPrescriptionWasteEuro?: number }
    | null
    | undefined,
): string | null {
  if (!economy) return null;
  const ideal = economy.idealSpendEuro ?? economy.budgetEuro;
  const waste = economy.overPrescriptionWasteEuro ?? 0;
  return `Spesa di ${economy.totalCostEuro.toFixed(0)} € contro ${ideal.toFixed(0)} € attesi.${
    waste > 0 ? ` Spreco stimato: ${waste.toFixed(0)} €.` : ""
  }`;
}

/** Somma dei contributi già arrotondati, come nel calcolo del voto. */
export function sumContributions(points: readonly number[]): number {
  return Math.min(30, Math.max(0, Math.round(points.reduce((sum, value) => sum + value, 0) * 10) / 10));
}
