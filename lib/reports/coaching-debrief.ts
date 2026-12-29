/** Debrief didattico: cosa è successo, perché conta, cosa fare la prossima volta. */

import { economyComment, proceduresComment } from "@/lib/reports/pillar-comments";
import type { EconomicAnalysis, EmpathyCoachingNotes } from "@/lib/services/evaluation-report-types";
import type { ClinicalAuditResult } from "@/lib/services/clinical-audit-service";
import { decodeHtmlEntities, stripMissingPrice, stripRetrievalMeta, stripScoringJargon } from "@/lib/text/report-text";

export type DebriefItem = {
  key: "clinical" | "exams" | "economy" | "empathy";
  label: string;
  whatHappened: string[];
  whyItMatters: string[];
  nextTime: string[];
};

type MatrixExam = { id: string; name: string; classification?: string };

const MAX_POINTS = 4;

function tidy(text: string | null | undefined): string {
  return stripRetrievalMeta(stripScoringJargon(decodeHtmlEntities(text ?? ""))).trim();
}

function points(items: Array<string | false | null | undefined>): string[] {
  return [...new Set(items.map((item) => tidy(item || "")).filter(Boolean))].slice(0, MAX_POINTS);
}

function names(items: readonly string[]): string {
  const unique = [...new Set(items.map((item) => decodeHtmlEntities(item).trim().replace(/\.$/, "")).filter(Boolean))];
  if (unique.length <= 1) return unique[0] ?? "";
  return `${unique.slice(0, -1).join(", ")} e ${unique[unique.length - 1]}`;
}

function euro(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(2).replace(".", ",")} €`;
}

export function buildCoachingDebrief(input: {
  clinicalAudit?: ClinicalAuditResult | null;
  exams?: { requested?: MatrixExam[]; omittedIndicated?: string[] } | null;
  procedures?: Array<{ name: string; role?: string }> | null;
  economicAnalysis?: EconomicAnalysis | null;
  economy?: { totalCostEuro: number; budgetEuro: number; overPrescriptionWasteEuro?: number } | null;
  empathy?: EmpathyCoachingNotes | null;
}): DebriefItem[] {
  const items: DebriefItem[] = [];

  const audit = input.clinicalAudit?.status === "EVALUATED" ? input.clinicalAudit : null;
  if (audit) {
    const { correctInterventions, omittedEssentialInterventions, contraindicatedOrIatrogenicActions } =
      audit.therapeuticCompliance;
    const done = names(correctInterventions.map((item) => item.actionName));
    const missed = names(omittedEssentialInterventions.map((item) => item.actionName));
    const harmful = names(contraindicatedOrIatrogenicActions.map((item) => item.actionName));
    items.push({
      key: "clinical",
      label: "Clinica",
      whatHappened: points([
        done && `Hai gestito bene: ${done}.`,
        missed && `Non risultano: ${missed}.`,
        harmful && `Scelte a rischio per il paziente: ${harmful}.`,
        ...audit.timeCriticalCompliance.delayNotes,
      ]),
      whyItMatters: points([
        ...contraindicatedOrIatrogenicActions.map((item) => item.riskDescription),
        ...omittedEssentialInterventions.map((item) => item.clinicalImpact),
      ]),
      nextTime: points([
        missed && `Inserisci nel percorso: ${missed}.`,
        harmful && `Prima di prescrivere verifica indicazione e controindicazioni di: ${harmful}.`,
        !missed && !harmful && done && "Mantieni la stessa sequenza e motiva ogni passaggio nel diario clinico.",
      ]),
    });
  }

  const requested = input.exams?.requested ?? [];
  const omitted = input.exams?.omittedIndicated ?? [];
  const byKind = (...kinds: string[]) =>
    requested.filter((exam) => kinds.includes(exam.classification ?? "")).map((exam) => exam.name);
  const indicated = names(byKind("indicato"));
  const extra = names(byKind("ridondante", "inappropriato", "controindicato"));
  const missing = names(omitted);
  const incongruous = proceduresComment(input.procedures);
  if (requested.length > 0 || omitted.length > 0 || incongruous) {
    items.push({
      key: "exams",
      label: "Esami",
      whatHappened: points([
        indicated && `Richiesti in modo appropriato: ${indicated}.`,
        missing && `Indicati ma non richiesti: ${missing}.`,
        incongruous,
        extra && `Richiesti senza una domanda clinica in questo quadro: ${extra}.`,
      ]),
      whyItMatters: points((input.economicAnalysis?.missedRequiredExams ?? []).map((item) => stripMissingPrice(item.reason))),
      nextTime: points([
        missing && `Richiedi ${missing} appena il sospetto clinico è formulato.`,
        extra && "Per ogni esame chiediti quale decisione cambia: se nessuna, non richiederlo.",
        incongruous && "Prima di attivare una procedura verifica che ci sia un'indicazione: ogni atto invasivo espone il paziente a un rischio.",
        !missing && !extra && !incongruous && "Hai scelto gli esami utili: conserva questo metodo.",
      ]),
    });
  }

  const expenses = input.economicAnalysis?.unnecessaryExpenses ?? [];
  if (input.economy) {
    const priced = expenses.map((item) => (item.cost > 0 ? `${item.examName} (${euro(item.cost)})` : item.examName));
    const saving = expenses.reduce((sum, item) => sum + Math.max(0, item.cost), 0);
    items.push({
      key: "economy",
      label: "Economia",
      whatHappened: points([
        expenses.length > 0 ? `Voci evitabili: ${names(priced)}.` : economyComment(input.economy),
      ]),
      whyItMatters: points(expenses.map((item) => stripMissingPrice(item.reason))),
      nextTime: points([
        saving > 0
          ? `Senza queste voci avresti risparmiato ${euro(saving)}, da destinare agli esami che servono.`
          : input.economy.budgetEuro > 0 && input.economy.totalCostEuro > input.economy.budgetEuro
            ? "Confronta il costo del percorso con il budget prima di aggiungere una richiesta."
            : "La spesa è proporzionata al caso: continua a motivare ogni richiesta.",
      ]),
    });
  }

  if (input.empathy) {
    const { strengths, missed, suggestions, trajectory } = input.empathy;
    items.push({
      key: "empathy",
      label: "Empatia",
      whatHappened: points([...strengths.slice(0, 2), ...missed.slice(0, 2), strengths.length + missed.length === 0 ? trajectory : ""]),
      whyItMatters: points([
        missed.length > 0
          ? "Un'emozione che non riceve risposta aumenta l'ansia e rende meno affidabile il racconto del paziente."
          : "Un paziente che si sente ascoltato riferisce meglio i sintomi e accetta più facilmente le cure.",
      ]),
      nextTime: points(
        suggestions.length > 0
          ? suggestions.slice(0, 2).map((phrase) => `Puoi dire: «${phrase}»`)
          : ["Prima di chiudere, chiedi al paziente se ha domande o timori."],
      ),
    });
  }

  return items.filter((item) => item.whatHappened.length > 0);
}
