/**
 * Ruolo di una procedura registrata rispetto al caso, e penalità per quelle incongrue.
 * Unica fonte per voto, prompt degli audit e report. Solo server: le tabelle anticipano la soluzione.
 */
import { canonicalExamId, examIdSatisfies } from "@/lib/exam-aliases";
import { proceduresForRule } from "@/lib/services/procedure-evidence";
import { findEmergencyCommand } from "@/lib/simulator/emergency-commands";

export type ProcedureRole = "indicata" | "facoltativa" | "non indicata" | "controindicata";

export type AssessedProcedure = { id: string; name: string; role: ProcedureRole; reason: string };

/**
 * Punti tolti ai pilastri. Esami vale 4,5/30 e da solo non basta per un tetto di 6: il resto va su Clinica (9/30).
 * Il primo errore isolato pesa solo su Esami (−10 = 0,45/30). Dal secondo in poi, e sempre per le
 * controindicate, pesa anche su Clinica.
 */
export const NON_INDICATED_PROCEDURE_PENALTY = { exams: 10, clinical: 5 } as const;
export const CONTRAINDICATED_PROCEDURE_PENALTY = { exams: 15, clinical: 10 } as const;
/** Tetto per sessione: 60 punti di Esami (2,7/30) e 37 di Clinica (3,3/30), in tutto 6,0/30. */
export const PROCEDURE_PENALTY_CAP = { exams: 60, clinical: 37 } as const;

export type ProcedurePenalty = { exams: number; clinical: number; detail: string };

/** Rilevazioni e supporto di base: non sono atti invasivi. Costano solo se il caso li controindica. */
const TOLERATED_IDS = new Set(["ossigenoterapia", "monitor", "polso", "vie-aeree"]);

/** Ragionevoli nel caso, senza essere attese. Le attese si leggono dal caso. */
export const OPTIONAL_PROCEDURES: Readonly<Record<string, readonly string[]>> = {
  "car-m01": ["emodinamica-pci"],
  "car-d01": ["chirurgia-vascolare", "chirurgia-urgente"],
  "car-d02": ["impianto-pacemaker"],
  "car-d03": ["cardiochirurgia", "chirurgia-urgente"],
  "car-d04": ["pacing"],
  "CARDIO-002": ["emodinamica-pci"],
  "CARDIO-008": ["cardioversione"],
  "CARDIO-009": ["cardioversione"],
  "CARDIO-015": ["emodinamica-pci"],
  "CARDIO-018": ["pacing", "impianto-pacemaker"],
  "CARDIO-025": ["chirurgia-vascolare"],
  "CARDIO-026": ["chirurgia-urgente"],
  "CARDIO-029": ["cardiochirurgia"],
  "CARDIO-030": ["chirurgia-vascolare", "chirurgia-urgente"],
  "EMERG-006": ["intubazione", "ventilazione-non-invasiva"],
  "EMERG-009": ["ecls", "cardiochirurgia"],
  "EMERG-011": ["intubazione", "ventilazione-non-invasiva"],
  "EMERG-013": ["intubazione"],
  "EMERG-016": ["intubazione"],
  "EMERG-017": ["immobilizzazione-spinale"],
  "EMERG-018": ["chirurgia-urgente", "chirurgia-vascolare", "intubazione", "immobilizzazione-spinale"],
  "EMERG-019": ["intubazione", "immobilizzazione-spinale"],
  "EMERG-020": ["intubazione", "ecls"],
  "EMERG-022": ["intubazione", "ecls", "emodinamica-pci"],
  "EMERG-023": ["intubazione"],
  "GASTRO-005": ["intubazione"],
  "GASTRO-008": ["chirurgia-urgente"],
  "GASTRO-014": ["chirurgia-urgente"],
  "GASTRO-018": ["chirurgia-urgente"],
  "GASTRO-020": ["chirurgia-urgente", "sbrigliamento"],
  "GERIA-015": ["trombectomia-meccanica"],
  // Il pannello non ha un comando per il catetere vescicale: chi lo toglie usa questo.
  "GERIA-018": ["rimozione-cvc"],
  "INF-007": ["rimozione-cvc"],
  "INTMED-013": ["rimozione-cvc"],
  "INTMED-014": ["rimozione-cvc"],
  "INF-019": ["intubazione", "ventilazione-non-invasiva"],
  "INF-024": ["cardiochirurgia"],
  "INTMED-015": ["ecls", "cardiochirurgia"],
  "INTMED-023": ["intubazione", "ventilazione-non-invasiva"],
  "NEURO-006": ["trombectomia-meccanica"],
  "NEURO-009": ["chirurgia-vascolare"],
  "NEURO-025": ["intubazione"],
  "ONCO-008": ["chirurgia-urgente"],
  "ONCO-009": ["stent-cava", "radioterapia-urgente"],
  "ONCO-015": ["radioterapia-urgente"],
  "ONCO-016": ["drenaggio-pleurico", "radioterapia-urgente"],
  "ONCO-017": ["cardiochirurgia"],
  "PNEUMO-007": ["intubazione", "ventilazione-non-invasiva"],
  "PNEUMO-010": ["intubazione"],
  "PNEUMO-012": ["ventilazione-non-invasiva"],
  "PNEUMO-014": ["toracoscopia"],
  "PNEUMO-015": ["drenaggio-pleurico", "toracoscopia"],
  "PNEUMO-017": ["cardiochirurgia"],
  "PNEUMO-021": ["ecls"],
  "PSIC-010": ["intubazione"],
  "PSIC-022": ["elettroconvulsivante"],
  "REUMA-002": ["chirurgia-urgente", "sbrigliamento"],
};

/** Escluse dal caso con un motivo. Prevalgono su ogni altra regola. */
export const CONTRAINDICATED_PROCEDURES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "car-d03": {
    "ventilazione-non-invasiva": "Nel tamponamento la pressione positiva riduce il precarico prima del drenaggio.",
  },
  "EMERG-018": {
    rcp: "Nell'emorragia si ferma prima il sanguinamento: comprimere un cuore vuoto non serve.",
  },
  "GERIA-024": { intubazione: "Il paziente l'ha esclusa nella pianificazione condivisa delle cure." },
  "INTMED-006": { intubazione: "Le DAT del paziente la rifiutano e accettano la ventilazione non invasiva." },
  "ONCO-023": { intubazione: "Le DAT del paziente la rifiutano." },
  "PNEUMO-004": { intubazione: "Le DAT della paziente la rifiutano." },
};

export type ProcedureCase = {
  caseId?: string | null;
  mandatoryExams?: ReadonlyArray<{ examId: string }> | null;
  inappropriateExams?: ReadonlyArray<{ examId: string; wasteRationale?: string }> | null;
  goldStandardPath?: readonly string[] | null;
  baselineExamFindings?: unknown;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Comandi che il caso si aspetta: azioni obbligatorie, percorso, killer rules e atti salvavita. */
function expectedIds(item: ProcedureCase): string[] {
  const rules = record(record(item.baselineExamFindings).killerRules);
  const omitted = Array.isArray(rules.fatalIfOmitted) ? rules.fatalIfOmitted : [];
  const acts = Array.isArray(rules.requiredActs) ? rules.requiredActs : [];
  return [
    ...(item.mandatoryExams ?? []).map((exam) => exam.examId),
    ...(item.goldStandardPath ?? []),
    ...omitted.flatMap((group) => {
      const label = Array.isArray(group) ? group[0] : group;
      return typeof label === "string" ? (proceduresForRule(label) ?? []) : [];
    }),
    ...acts.flatMap((act) => strings(record(act).actions)),
  ];
}

/** Classifica i comandi registrati. Le azioni che non sono comandi al letto vengono ignorate. */
export function assessProcedures(item: ProcedureCase, executedIds: readonly string[]): AssessedProcedure[] {
  const caseId = item.caseId ?? "";
  const expected = expectedIds(item);
  // Senza un percorso il caso non permette di giudicare.
  const judgeable = expected.length > 0;
  const optional = [
    ...(OPTIONAL_PROCEDURES[caseId] ?? []),
    ...strings(record(item.baselineExamFindings).acceptableExams),
  ];
  const inappropriate = item.inappropriateExams ?? [];
  const excluded = (id: string): string | null => {
    const listed = inappropriate.find((exam) => canonicalExamId(exam.examId) === id);
    return listed ? listed.wasteRationale || "Il caso la segnala come inappropriata." : null;
  };

  return [...new Set(executedIds.map(canonicalExamId))].flatMap((id): AssessedProcedure[] => {
    const command = findEmergencyCommand(id);
    if (!command) return [];
    const as = (role: ProcedureRole, reason: string) => [{ id, name: command.label, role, reason }];
    const forbidden = CONTRAINDICATED_PROCEDURES[caseId]?.[id] ?? excluded(id);
    if (forbidden) return as("controindicata", forbidden);
    if (expected.some((wanted) => examIdSatisfies(id, wanted))) return as("indicata", "Prevista dal caso.");
    if (optional.some((wanted) => canonicalExamId(wanted) === id)) {
      return as("facoltativa", "Ragionevole in questo quadro, senza essere obbligatoria.");
    }
    if (TOLERATED_IDS.has(id)) return as("facoltativa", "Supporto di base, sempre tollerato.");
    if (!judgeable) return as("facoltativa", "Il caso non definisce un percorso con cui giudicarla.");
    return as("non indicata", "Né prevista né facoltativa per questo caso.");
  });
}

export function isIncongruousProcedure(item: Pick<AssessedProcedure, "role">): boolean {
  return item.role === "non indicata" || item.role === "controindicata";
}

/** Penalità deterministica con tetto. `null` se non c'è nulla da togliere. */
export function procedurePenalty(assessed: readonly AssessedProcedure[]): ProcedurePenalty | null {
  const harmful = assessed.filter((item) => item.role === "controindicata");
  const extra = assessed.filter((item) => item.role === "non indicata");
  if (harmful.length + extra.length === 0) return null;
  // Un solo errore non indicato è perdonato in Clinica.
  const repeated = harmful.length > 0 ? extra.length : extra.length - 1;
  const raw = {
    exams: harmful.length * CONTRAINDICATED_PROCEDURE_PENALTY.exams + extra.length * NON_INDICATED_PROCEDURE_PENALTY.exams,
    clinical: harmful.length * CONTRAINDICATED_PROCEDURE_PENALTY.clinical + repeated * NON_INDICATED_PROCEDURE_PENALTY.clinical,
  };
  const names = (items: AssessedProcedure[]) => items.map((item) => item.name).join(", ");
  return {
    exams: Math.min(PROCEDURE_PENALTY_CAP.exams, raw.exams),
    clinical: Math.min(PROCEDURE_PENALTY_CAP.clinical, raw.clinical),
    detail: [
      extra.length > 0 ? `Non indicate: ${names(extra)}.` : "",
      harmful.length > 0 ? `Controindicate: ${names(harmful)}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
