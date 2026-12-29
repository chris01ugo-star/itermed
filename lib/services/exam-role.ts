/**
 * Ruolo di un esame richiesto rispetto al caso. Una sola regola per matrice del report,
 * appropriatezza ed economia: un esame "appropriato" non può essere penalizzato altrove.
 */
import { canonicalExamId, examIdMatchesExactly, examIdSatisfies, isPerformableAction, panelOfComponent } from "@/lib/exam-aliases";

export type ExamRole = "indicato" | "appropriato" | "ridondante" | "inappropriato" | "controindicato";

type RoleExam = {
  examId: string;
  componentExamIds?: string[];
  isFatal?: boolean;
  iatrogenicCritical?: boolean;
};

export type ExamRoleRules = {
  indicated: readonly string[];
  acceptable: readonly string[];
  inappropriate: readonly string[];
  fatal: readonly string[];
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function examRoleRules(input: {
  mandatoryExams?: readonly RoleExam[] | null;
  goldStandardPath?: readonly string[] | null;
  inappropriateExams?: readonly RoleExam[] | null;
  /** `acceptableExams`: ragionevoli ma non obbligatori. */
  baselineExamFindings?: unknown;
}): ExamRoleRules {
  const mandatory = input.mandatoryExams ?? [];
  const wrong = input.inappropriateExams ?? [];
  const baseline = record(input.baselineExamFindings);
  const authored = Array.isArray(baseline.acceptableExams)
    ? baseline.acceptableExams.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  const indicated = [...mandatory.map((exam) => exam.examId), ...(input.goldStandardPath ?? [])];
  return {
    // Un passo senza comando non è un'omissione, ma un pannello resta coperto dalle sue voci.
    indicated: [...new Set(indicated.map((id) => id.trim()).filter(isPerformableAction))],
    acceptable: [...new Set([...mandatory.flatMap((exam) => exam.componentExamIds ?? []), ...authored])],
    inappropriate: wrong.map((exam) => exam.examId),
    fatal: wrong.filter((exam) => exam.iatrogenicCritical).map((exam) => exam.examId),
  };
}

export function classifyExamRole(id: string, rules: ExamRoleRules): ExamRole {
  if (rules.fatal.some((flagged) => examIdMatchesExactly(id, flagged))) return "controindicato";
  const listed = (ids: readonly string[]) => ids.some((item) => canonicalExamId(item) === canonicalExamId(id));
  if (listed(rules.inappropriate) && !listed(rules.indicated)) return "inappropriato";
  if (rules.indicated.some((wanted) => examIdSatisfies(id, wanted))) return "indicato";
  if (rules.inappropriate.some((flagged) => examIdMatchesExactly(id, flagged))) return "inappropriato";
  if (rules.acceptable.some((item) => examIdSatisfies(id, item))) return "appropriato";
  // La sodiemia dove il caso chiede gli elettroliti è una parte della richiesta, non uno spreco.
  const panel = panelOfComponent(id);
  if (panel && [...rules.indicated, ...rules.acceptable].some((item) => canonicalExamId(item) === panel)) {
    return "appropriato";
  }
  // Fuori dal percorso del caso, ma non segnato come errore. Senza un percorso non si giudica.
  return rules.indicated.length + rules.acceptable.length > 0 ? "ridondante" : "appropriato";
}

/** Solo questi ruoli costano punti in appropriatezza e in economia. */
export function isPenalisedRole(role: ExamRole): boolean {
  return role === "ridondante" || role === "inappropriato" || role === "controindicato";
}
