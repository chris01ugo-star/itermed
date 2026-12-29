/** Commenti dei pilastri Esami ed Economia, ciascuno sui propri dati. */

type ReportedExam = { id: string; name: string; classification?: string };

type ReportedProcedure = { name: string; role?: string };

function list(names: string[], max = 5): string {
  const shown = names.slice(0, max).join(", ");
  return names.length > max ? `${shown} e ${names.length - max === 1 ? "un altro" : `altri ${names.length - max}`}` : shown;
}

/** Scelta degli esami: indicati, mancanti e fuori indicazione. Nessun riferimento ai costi. */
export function examsComment(
  exams: { requested?: ReportedExam[]; omittedIndicated?: string[] } | null | undefined,
  procedures?: ReportedProcedure[] | null,
): string | null {
  const incongruous = proceduresComment(procedures);
  const base = requestedExamsComment(exams);
  return [base, incongruous].filter(Boolean).join(" ") || null;
}

/** Procedure eseguite fuori indicazione. `null` se non ce ne sono. */
export function proceduresComment(procedures: ReportedProcedure[] | null | undefined): string | null {
  const named = (role: string) => (procedures ?? []).filter((item) => item.role === role).map((item) => item.name);
  const extra = named("non indicata");
  const harmful = named("controindicata");
  return (
    [
      harmful.length > 0 ? `Procedure controindicate: ${list(harmful)}.` : "",
      extra.length > 0 ? `Procedure non indicate: ${list(extra)}.` : "",
    ]
      .filter(Boolean)
      .join(" ") || null
  );
}

function requestedExamsComment(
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

/** Spesa sostenuta rispetto al budget del caso. Nessun giudizio sulla scelta clinica. */
export function economyComment(
  economy:
    | {
        totalCostEuro: number;
        budgetEuro: number;
        overPrescriptionWasteEuro?: number;
      }
    | null
    | undefined,
): string | null {
  if (!economy) return null;
  const spent = Math.round(economy.totalCostEuro);
  const budget = Math.round(economy.budgetEuro);
  const over = spent - budget;
  const waste = Math.round(economy.overPrescriptionWasteEuro ?? 0);
  const balance =
    budget <= 0
      ? `Spesa di ${spent} €.`
      : over > 0
        ? `Spesa di ${spent} € su un budget di ${budget} €: ${over} € oltre il limite.`
        : `Spesa di ${spent} €, entro il budget di ${budget} €.`;
  return waste > 0 ? `${balance} Di questi, ${waste} € per esami non necessari.` : balance;
}

/** Somma dei contributi già arrotondati, come nel calcolo del voto. */
export function sumContributions(points: readonly number[]): number {
  return Math.min(30, Math.max(0, Math.round(points.reduce((sum, value) => sum + value, 0) * 10) / 10));
}
