/**
 * Quanto è pronto il catalogo per il motore di valutazione?
 *
 * Distingue due livelli:
 *   ERRORE STRUTTURALE  il caso è illeggibile o contraddittorio, il voto non è affidabile
 *   LACUNA DI CONTENUTO il caso funziona, ma una parte non viene giudicata o lo è a metà
 *
 * Sola lettura, fuori dalla CI. Esce sempre con 0: con `--strict` esce con 1 se trova
 * errori strutturali. Le lacune di contenuto non cambiano mai il codice di uscita.
 *
 *   npm run audit:readiness
 *   npm run audit:readiness -- --strict
 *   npm run audit:readiness -- --json readiness.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { knowledgeBaseCaseSchema } from "@/lib/cases/knowledge-base-case-schema";
import { getKnowledgeBaseIndex } from "@/lib/data/cases/load-kb-case-file";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import {
  EXAM_ACTION_ALIASES,
  canonicalExamId,
  equivalentExamIds,
  examIdMatchesExactly,
  isPerformableAction,
} from "@/lib/exam-aliases";
import { isNarrativeDiagnosis } from "@/lib/services/diagnosis-check-service";
import { resolveClassIActions } from "@/lib/services/evaluation-clinical-esc";
import { extractPatientAllergies } from "@/lib/services/evaluation-allergies";
import { readFormulary, type FormularyDrug } from "@/lib/services/testing/optimal-conduct";
import { evaluateTherapyAppropriateness, resolveTherapyMatrix } from "@/lib/services/evaluation-medications";

type Level = "structural" | "content";

const CHECKS = {
  schema: ["structural", "File JSON non valido per lo schema dei casi"],
  duplicate_id: ["structural", "Id usato da più casi"],
  no_diagnosis: ["structural", "Né diagnosi né condizione: la diagnosi finale non è giudicabile"],
  no_required_actions: ["structural", "Nessun esame obbligatorio e nessun percorso: la clinica non è giudicabile"],
  exam_required_and_wrong: ["structural", "Stesso esame obbligatorio e inappropriato"],
  drug_indicated_and_critical: ["structural", "Stesso farmaco indicato e controindicato critico"],

  narrative_diagnosis: ["content", "`diagnosis` contiene una nota di gestione: si confronta `condition`"],
  narrative_diagnosis_only: ["content", "`diagnosis` è una nota di gestione e manca `condition`"],
  no_performable_action: ["content", "Nessuna azione obbligatoria eseguibile: la clinica resta insufficiente anche con una condotta ottima"],
  unperformable_action: ["content", "Azione obbligatoria senza un comando nel simulatore: esclusa dal voto"],
  required_outside_path: ["content", "Esame obbligatorio assente dal gold path"],
  wrong_exam_generic: ["content", "Esame da evitare riconoscibile solo da un comando generico"],
  no_therapy: ["content", "Terapia assente: i farmaci non vengono giudicati"],
  no_dosages: ["content", "Terapia senza dosi accettate: la posologia non viene giudicata"],
  drug_not_in_formulary: ["content", "Farmaco indicato assente dal ricettario"],
  drug_indicated_and_wrong: ["content", "Stesso farmaco indicato e controindicato: vale solo l'indicazione"],
  no_red_flags: ["content", "Nessun errore fatale definito nel caso"],
  no_allergies: ["content", "Allergie non strutturate"],
  no_patient_profile: ["content", "Profilo relazionale del paziente assente"],
  no_budget: ["content", "Budget esami assente: si usa quello predefinito"],
  no_time_limit: ["content", "Tempo limite assente: il ritardo non viene giudicato"],
} as const satisfies Record<string, readonly [Level, string]>;

type CheckId = keyof typeof CHECKS;
type Finding = { caseId: string; check: CheckId; detail: string };

function auditCase(
  item: ClinicalCase,
  /** Budget scritto nel file: il registro ne assegna uno predefinito. */
  authoredBudget: unknown,
  formulary: readonly FormularyDrug[],
  add: (check: CheckId, detail?: string) => void,
) {
  const baseline = (item.baselineExamFindings ?? {}) as Record<string, unknown>;
  const mandatory = item.mandatoryExams ?? [];
  const wrong = item.inappropriateExams ?? [];
  const path = item.goldStandardPath ?? [];
  const diagnosis = item.diagnosis?.trim() ?? "";
  const condition = item.condition?.trim() ?? "";

  if (!diagnosis && !condition) add("no_diagnosis");
  else if (diagnosis && isNarrativeDiagnosis(diagnosis)) add(condition ? "narrative_diagnosis" : "narrative_diagnosis_only");
  if (mandatory.length === 0 && path.length === 0) add("no_required_actions");

  const required = [...new Set([...mandatory.map((exam) => exam.examId), ...path].map(canonicalExamId))];
  const both = wrong.filter((exam) => required.includes(canonicalExamId(exam.examId)));
  if (both.length > 0) add("exam_required_and_wrong", both.map((exam) => exam.examId).join(", "));

  const actions = resolveClassIActions(item);
  const unperformable = actions.filter(
    (exam) => !isPerformableAction(exam.examId) && !(exam.componentExamIds ?? []).some(isPerformableAction),
  );
  if (unperformable.length > 0) {
    add(
      unperformable.length === actions.length ? "no_performable_action" : "unperformable_action",
      unperformable.map((exam) => exam.examId).join(", "),
    );
  }

  const pathIds = new Set(path.flatMap(equivalentExamIds));
  // Un pannello è nel percorso se lo sono le sue voci.
  const outside = mandatory.filter(
    (exam) => ![exam.examId, ...(exam.componentExamIds ?? [])].flatMap(equivalentExamIds).some((id) => pathIds.has(id)),
  );
  if (path.length > 0 && outside.length > 0) add("required_outside_path", outside.map((exam) => exam.examId).join(", "));

  const generic = wrong.filter((exam) => {
    const commands = equivalentExamIds(exam.examId).filter(isPerformableAction);
    return commands.length > 0 && !commands.some((id) => isCatalogCommand(id) && examIdMatchesExactly(id, exam.examId));
  });
  if (generic.length > 0) add("wrong_exam_generic", generic.map((exam) => exam.examId).join(", "));

  const matrix = resolveTherapyMatrix(baseline);
  if (!matrix) {
    // `indicated: []` scritto nel caso dichiara che non serve nessun farmaco.
    const authored = baseline.therapyMatrix as { indicated?: unknown } | undefined;
    if (!Array.isArray(authored?.indicated)) add("no_therapy");
  } else {
    const all = evaluateTherapyAppropriateness({ baselineExamFindings: baseline, prescriptions: formulary });
    if (all.omitted.length > 0) add("drug_not_in_formulary", all.omitted.map((drug) => drug.label).join("; "));
    const options = matrix.indicated.flatMap((slot) => slot.options);
    if (options.length > 0 && !options.some((option) => (option.validDosages ?? []).length > 0)) add("no_dosages");
    const names = (target: { aliases?: string[]; label: string }) =>
      (target.aliases?.length ? target.aliases : [target.label]).map((name) => name.trim().toLowerCase());
    const indicated = new Set(options.flatMap(names));
    for (const target of matrix.contraindicated) {
      if (!names(target).some((name) => indicated.has(name))) continue;
      add(target.critical ? "drug_indicated_and_critical" : "drug_indicated_and_wrong", target.label);
    }
  }

  const rules = (baseline.killerRules ?? {}) as Record<string, unknown[] | undefined>;
  const hasRules = Boolean(rules.fatalIfPrescribed?.length || rules.fatalIfOmitted?.length || rules.requiredActs?.length);
  const hasFatalExam = mandatory.some((exam) => exam.isFatal) || wrong.some((exam) => exam.isFatal || exam.iatrogenicCritical);
  const hasCriticalDrug = matrix?.contraindicated.some((drug) => drug.critical) ?? false;
  if (!hasRules && !hasFatalExam && !hasCriticalDrug) add("no_red_flags");

  // "nessuna" è un valore esplicito: manca solo ciò che il caso non dichiara.
  const declaresAllergies = Array.isArray(baseline.allergies) && baseline.allergies.length > 0;
  if (!declaresAllergies && extractPatientAllergies(baseline).length === 0) add("no_allergies");
  if (!item.patientProfile) add("no_patient_profile");
  if (typeof authoredBudget !== "number") add("no_budget");
  if (!(Number(item.timeLimitMinutes) > 0)) add("no_time_limit");
}

/** Id presente nel catalogo o tra le manovre, non solo raggiunto da un alias. */
function isCatalogCommand(id: string): boolean {
  return !(id in EXAM_ACTION_ALIASES) && isPerformableAction(id);
}

async function main() {
  const args = process.argv.slice(2);
  const jsonPath = args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined;
  if (args.includes("--json") && (!jsonPath || jsonPath.startsWith("--"))) {
    throw new Error("--json richiede il percorso del file");
  }
  const findings: Finding[] = [];

  const seen = new Map<string, string>();
  const budgets = new Map<string, unknown>();
  const { files } = await getKnowledgeBaseIndex();
  for (const file of files) {
    const name = relative(process.cwd(), file);
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      findings.push({ caseId: name, check: "schema", detail: error instanceof Error ? error.message : String(error) });
      continue;
    }
    const id = String((raw as { id?: unknown }).id ?? name).toLowerCase();
    const parsed = knowledgeBaseCaseSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      findings.push({ caseId: id, check: "schema", detail: `${issue?.path.join(".")}: ${issue?.message}` });
    }
    const previous = seen.get(id);
    if (previous) findings.push({ caseId: id, check: "duplicate_id", detail: `${previous}, ${name}` });
    seen.set(id, name);
    budgets.set(id, (raw as { baselineExamFindings?: { examBudgetEuro?: unknown } }).baselineExamFindings?.examBudgetEuro);
  }

  const cases = await getCaseRegistry();
  const formulary = readFormulary();
  for (const item of cases) {
    const key = item.id.toLowerCase();
    const budget = budgets.has(key) ? budgets.get(key) : item.baselineExamFindings?.examBudgetEuro;
    auditCase(item, budget, formulary, (check, detail = "") => findings.push({ caseId: item.id, check, detail }));
  }

  console.log(`Casi analizzati: ${cases.length}. File JSON: ${files.length}. Farmaci nel ricettario: ${formulary.length}.`);
  for (const level of ["structural", "content"] as const) {
    const rows = findings.filter((finding) => CHECKS[finding.check][0] === level);
    const affected = new Set(rows.map((row) => row.caseId)).size;
    console.log(`\n${level === "structural" ? "ERRORI STRUTTURALI" : "LACUNE DI CONTENUTO"}: ${affected} casi`);
    for (const check of Object.keys(CHECKS) as CheckId[]) {
      const hits = rows.filter((row) => row.check === check);
      if (hits.length === 0) continue;
      console.log(`  ${String(new Set(hits.map((hit) => hit.caseId)).size).padStart(4)}  ${CHECKS[check][1]}`);
      const shown = level === "structural" ? hits : hits.slice(0, 3);
      for (const hit of shown) console.log(`          ${hit.caseId}${hit.detail ? `: ${hit.detail.slice(0, 140)}` : ""}`);
      if (hits.length > shown.length) console.log(`          e altri ${hits.length - shown.length}`);
    }
  }
  if (jsonPath) {
    writeFileSync(
      jsonPath,
      JSON.stringify(
        findings.map((finding) => ({ ...finding, level: CHECKS[finding.check][0], label: CHECKS[finding.check][1] })),
        null,
        2,
      ),
    );
    console.log(`\nDettaglio completo: ${jsonPath}`);
  }

  const structural = findings.some((finding) => CHECKS[finding.check][0] === "structural");
  if (structural && args.includes("--strict")) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
