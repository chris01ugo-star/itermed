/**
 * Condotta ottimale di un caso, ricavata dal caso stesso: solo comandi che lo studente
 * ha davvero nel simulatore. Serve a misurare il voto massimo raggiungibile.
 */
import { readFileSync } from "node:fs";
import type { ClinicalCase, TherapyDrugSpec } from "@/lib/data/cases/types";
import { equivalentExamIds, isOrderableExam, isPerformableAction, isPerformedCommand } from "@/lib/exam-aliases";
import { resolveCommunicationProfile } from "@/lib/services/case-communication-profile";
import { resolveExpectedDiagnosis } from "@/lib/services/diagnosis-check-service";
import { resolveClassIActions } from "@/lib/services/evaluation-clinical-esc";
import { evaluateTherapyAppropriateness, resolveTherapyMatrix } from "@/lib/services/evaluation-medications";
import { requiresInformedConsent } from "@/lib/services/informed-consent-policy";
import { frequencyLabel, ROUTE_LABELS, unitLabel } from "@/lib/services/posology-parse";
import type { SimulatedProfile } from "@/lib/services/testing/simulate-profile";

export type FormularyDrug = { id: string; commercialName: string; activeIngredient: string; dosageForm: string; posology: string; price: number };

/** Farmaci del ricettario, letti dal seed: il database non serve. */
export function readFormulary(): FormularyDrug[] {
  const source = readFileSync("scripts/seed-medications.ts", "utf8");
  const row = /commercialName: "([^"]+)",\s*activeIngredient: "([^"]+)",\s*searchAliases: \[[^\]]*\],\s*dosageForm: "([^"]+)",\s*price: ([\d.]+)/g;
  return [...source.matchAll(row)].map(
    ([, commercialName, activeIngredient, dosageForm, price], index) => ({
      id: `formulary-${index}`,
      commercialName: commercialName!,
      activeIngredient: activeIngredient!,
      dosageForm: dosageForm!,
      posology: "",
      price: Number(price),
    }),
  );
}

const CHAT: SimulatedProfile["chat"] = [
  ["Buongiorno, sono il medico. Mi racconti cosa succede. Da quanto tempo ha questi disturbi?", "Da un po', sono preoccupato."],
  ["Capisco che sia preoccupato, resto qui con lei. Dove sente il disturbo e quanto è forte da 1 a 10?", "Abbastanza forte."],
  ["Ha allergie o prende farmaci? Fuma, ha altre malattie, ha avuto interventi?", "Nessuna allergia."],
  ["Le spiego la mia ipotesi e la diagnosi alternativa. Cosa preferisce sapere, ha domande?", "Mi fido, procediamo."],
  ["Le spiego rischi e benefici di quello che propongo e raccolgo il suo consenso. Le va bene?", "Sì."],
];
const INTENTS: SimulatedProfile["intents"] = [
  ["EMPATHIC_EXPLORATION"],
  ["VALIDATION"],
  ["EMPATHIC_EXPLORATION"],
  ["CLINICAL_DISCLOSURE", "OPTION_ELICITATION"],
  ["CLINICAL_DISCLOSURE", "OPTION_ELICITATION"],
];
const TEAM_CHAT: SimulatedProfile["chat"] = [
  ["Valutazione rapida del paziente con la squadra: vie aeree, respiro, circolo.", "(nessuna risposta)"],
  ["Ci sono disposizioni anticipate, allergie o farmaci noti?", "Il soccorritore: nulla di noto."],
  ["Procediamo con le cure urgenti e avvisiamo i familiari appena possibile.", "(nessuna risposta)"],
];

/** Farmaci indicati, uno per voce, solo se presenti nel ricettario. */
function indicatedDrugs(item: ClinicalCase, formulary: readonly FormularyDrug[]): SimulatedProfile["drugs"] {
  const baseline = item.baselineExamFindings;
  const matrix = resolveTherapyMatrix(baseline);
  const chosen: SimulatedProfile["drugs"] = [];
  if (!matrix) return chosen;
  for (const slot of matrix.indicated) {
    const only = { therapyMatrix: { indicated: [{ label: slot.label, anyOf: slot.options }] } };
    const usable = formulary.find((drug) => {
      const one = evaluateTherapyAppropriateness({ baselineExamFindings: only, prescriptions: [drug] });
      if (one.omitted.length > 0) return false;
      const whole = evaluateTherapyAppropriateness({ baselineExamFindings: baseline, prescriptions: [drug] });
      return whole.contraindicated.length === 0 && whole.inappropriate.length === 0;
    });
    if (!usable) continue;
    // La posologia è quella dell'alternativa scelta: in uno slot `anyOf` l'amikacina
    // e la gentamicina hanno intervalli diversi.
    const picked = slot.options.filter((option) =>
      evaluateTherapyAppropriateness({
        baselineExamFindings: { therapyMatrix: { indicated: [option] } },
        prescriptions: [usable],
      }).omitted.length === 0,
    );
    const posology = optimalPosology(picked.length > 0 ? picked : slot.options);
    if (!chosen.some((drug) => drug.name === usable.commercialName && drug.dosageForm === usable.dosageForm)) {
      chosen.push({ name: usable.commercialName, posology, dosageForm: usable.dosageForm });
    }
  }
  return chosen;
}

/**
 * Posologia che la condotta ottimale scrive sul ricettario.
 * Con un intervallo clinico si prende una dose interna al range, con la via e la frequenza
 * attese; altrimenti la prima posologia accettata dal caso; altrimenti una dicitura neutra,
 * che resta non giudicata.
 */
function optimalPosology(options: readonly TherapyDrugSpec[]): string {
  const range = options.map((option) => option.doseRange).find((item) => item?.min != null && item.max != null);
  if (range?.min != null && range.max != null) {
    const dose = (range.min + range.max) / 2;
    const value = Number.isInteger(dose) ? String(dose) : dose.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    const unit = unitLabel(range.unit);
    const per = `${range.perKg ? "/kg" : ""}${range.perTime ? `/${range.perTime}` : ""}`;
    const route = range.routes?.[0] ? ` ${ROUTE_LABELS[range.routes[0]]}` : "";
    const frequency = range.perDay?.[0] != null ? ` ${frequencyLabel(range.perDay[0])}` : "";
    const mode = !frequency && range.modes?.includes("continuous") ? " in infusione continua" : "";
    return `${value} ${unit}${per}${route}${frequency}${mode}`.replace(/\s+/g, " ").trim();
  }
  return options.flatMap((option) => option.validDosages ?? [])[0] ?? "dose da protocollo";
}

/** Comandi che soddisfano le azioni obbligatorie. Un pannello si esegue tramite i suoi componenti. */
function requiredCommands(item: ClinicalCase): string[] {
  const commands: string[] = [];
  for (const action of resolveClassIActions(item)) {
    const ids = isPerformableAction(action.examId) ? [action.examId] : (action.componentExamIds ?? []);
    for (const id of ids) {
      const command = equivalentExamIds(id).find(isPerformedCommand);
      if (command && !commands.includes(command)) commands.push(command);
    }
  }
  return commands;
}

export function optimalConduct(item: ClinicalCase, formulary: readonly FormularyDrug[]): SimulatedProfile {
  const verbal = resolveCommunicationProfile(item).canGiveHistory;
  const commands = requiredCommands(item);
  const exams = commands.filter(isOrderableExam);
  const bedside = commands.filter((id) => !isOrderableExam(id) && !/consen/.test(id));
  const expected = resolveExpectedDiagnosis({
    registryDiagnosis: item.diagnosis,
    registryCondition: item.condition,
    correctSolution: item.correctSolution,
  });
  return {
    caseId: item.id,
    chat: verbal ? CHAT : TEAM_CHAT,
    intents: verbal ? INTENTS : TEAM_CHAT.map(() => ["NEUTRAL"]),
    exams,
    maneuvers: [...new Set([...bedside, "blood-pressure", "general-appearance", "cardiovascular", "lung-auscultation"])],
    consentForm: commands.some((id) => requiresInformedConsent(id) || /consen|hiv/.test(id)),
    drugs: indicatedDrugs(item, formulary),
    diagnosis: expected.expected ?? item.condition ?? item.title,
    semanticLevel: "EXACT_OR_SYNONYM",
    report: [
      "=== DIAGNOSI ===",
      `Diagnosi: ${expected.expected ?? item.condition ?? item.title}. Diagnosi differenziale discussa, alternative escluse.`,
      `Condotta: ${item.correctSolution ?? ""}`,
      "Allergie indagate. Consenso raccolto quando dovuto. Follow-up e segnali di allarme spiegati.",
    ].join("\n"),
    stress: 25,
    clinicalAudit: 100,
    legalAudit: 100,
  };
}
