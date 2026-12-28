/**
 * Una sola verità per matrice clinica, Gold Standard, forze e miglioramenti.
 * I fatti registrati dalla sessione prevalgono sul testo del modello.
 * Il punteggio è già calcolato: qui cambia solo ciò che lo studente legge.
 */

import { mentionsExam } from "@/lib/services/fatal-error-verification";
import type { ClinicalDeltaRow, EconomicAnalysis } from "@/lib/services/evaluation-report-types";
import type { UnifiedSimulationTrace } from "@/lib/services/unified-simulation-trace";
import {
  clipText,
  decodeHtmlEntities,
  dropSentences,
  stripMissingPrice,
  stripRetrievalMeta,
  stripScoringJargon,
} from "@/lib/text/report-text";

type NamedExam = { id: string; name: string };
type ChatTurn = { role: string; content: string };

export type SessionFacts = {
  trace: UnifiedSimulationTrace;
  chatHistory: readonly ChatTurn[];
  /** Esami indicati dal caso, richiesti o no. */
  indicatedExams: readonly NamedExam[];
  reportInvalid: boolean;
  clinicalScore: number | null;
};

const VITALS_ROW =
  /parametri vital|pressione arterios|(?:^|[^\p{L}])(?:pa|fc|spo2|spo₂)(?=$|[^\p{L}])|frequenza cardiac|saturazion/iu;
const VITAL_VALUES = [
  /(?:^|[^\p{L}])PA\s*:?\s*\d{2,3}\s*\/\s*\d{2,3}(?:\s*mmHg)?/iu,
  /\d{2,3}\s*\/\s*\d{2,3}\s*mmHg/i,
  /(?:^|[^\p{L}])FC\s*:?\s*\d{2,3}(?:\s*bpm)?/iu,
  /(?:^|[^\p{L}])FR\s*:?\s*\d{1,2}(?:\s*(?:atti)?\/min)?/iu,
  /SpO[₂2]\s*:?\s*\d{2,3}\s*%/i,
  /(?:^|[^\p{L}])(?:TC|T)\s*:?\s*3\d(?:[.,]\d)?\s*°\s*C/iu,
];

/** Parametri rilevati con le manovre, nel formato mostrato allo studente. */
export function recordedVitals(trace: Pick<UnifiedSimulationTrace, "physicalExams">): string[] {
  const text = trace.physicalExams.map((exam) => exam.finding).join(" · ");
  const values: string[] = [];
  for (const pattern of VITAL_VALUES) {
    const value = pattern.exec(text)?.[0].replace(/^[^\p{L}\d]+/u, "").trim();
    // "140/85 mmHg" è già dentro "PA 140/85 mmHg".
    if (value && !values.some((known) => known.includes(value))) values.push(value);
  }
  return values;
}

type Topic = {
  label: string;
  /** L'argomento nel testo di una riga o di un rilievo. */
  topic: RegExp;
  /** L'argomento nelle parole del paziente. */
  patient: RegExp;
};

const TOPICS: readonly Topic[] = [
  {
    label: "caratteristiche del dolore",
    topic: /dolore|insorgenz|irradiaz|esordio|durata|sintom/i,
    patient:
      /(?:dolore|peso|oppress|costrizion|fitta|brucior|male)[\s\S]*(?:\d+\s*(?:min|or[ae]|giorn)|da (?:stamattina|ieri|stanotte|circa|un|una|qualche)|bracci|mandibol|schiena|sterno|spall|petto)|(?:\d+\s*(?:min|or[ae]|giorn))[\s\S]*(?:dolore|peso|oppress|male)/i,
  },
  {
    label: "farmaci in uso",
    topic: /farmac|terapia (?:domiciliar|in (?:corso|atto)|cronica)|antiipertensiv/i,
    patient:
      /\b(?:prendo|assumo|uso|in cura con)\b|pastigli|compress|pillol|ramipril|cardioaspirin|nessun farmaco|nessuna (?:medicina|terapia)/i,
  },
  { label: "allergie", topic: /allerg/i, patient: /allerg/i },
  { label: "fumo", topic: /fum|tabag/i, patient: /fum|sigarett/i },
  { label: "alcol e sostanze", topic: /alcol|sostanz|droghe|stupefacent/i, patient: /alcol|bevo|drog|sostanz|vino|birra/i },
  {
    label: "familiarità",
    topic: /familiar/i,
    patient: /(?:padre|madre|fratell|sorell|nonn|zi[oa]|famiglia)/i,
  },
  {
    label: "patologie note",
    topic: /patologi\w* (?:pregress|not|remot)|anamnesi (?:patologic|remot)|comorbid|ipertensione|diabet|fattori di rischio/i,
    patient: /ipertes|ipertensi|pressione alta|diabet|colesterol|operat|soffr[oe]|malatti/i,
  },
  {
    label: "sanguinamenti e controindicazioni",
    topic: /sanguin|emorrag|ulcera|controindicazion/i,
    patient: /sangu|emorrag|ulcera/i,
  },
];

const HISTORY_ROW =
  /anamnes|chied|chiest|indag|domand|raccogl|raccolt|interrog|caratterizz|esplor|accert|durata|irradiaz|esordio|insorgenz|allerg|farmaci|fattori di rischio|fum|alcol|sostanz|familiar/i;
const TREATMENT_ROW =
  /somministr|prescriv|prescriz|trattar|analges|antiaggreg|\bdapt\b|eparin|morfin|ossigenoterap|trasfer|emodinamic|riperfus|defibrill/i;
const NEGATIVE =
  /\bnon\b|\bn[eé]\b|mancat|assen[tz]|omess|omission|senza|trascurat|nessun|dimenticat|avrebbe dovuto|insufficien|incomplet|ritardat/i;
const INVALID_REPORT = /INVALID_CLINICAL_REPORT|referto (?:invalid|non valid|assente)|validità clinica/i;
const EXAM_META =
  /risultat\w*(?: e modalit[àa])? non documentat|modalit[àa] non documentat|esito non documentat|refert\w* non documentat/i;

type CoveredTopic = { label: string; turn: number; quote: string };

function coveredTopics(chat: readonly ChatTurn[]): Map<string, CoveredTopic> {
  const turns = chat.filter(
    (turn) => (turn.role === "user" || turn.role === "assistant") && turn.content.trim().length > 0,
  );
  const covered = new Map<string, CoveredTopic>();
  for (const { label, topic, patient } of TOPICS) {
    const index = turns.findIndex((turn, position) => {
      if (turn.role !== "assistant") return false;
      if (patient.test(turn.content)) return true;
      // "No, nessuna": la risposta non ripete l'argomento, ma la domanda sì.
      const question = turns[position - 1];
      return question?.role === "user" && question.content.includes("?") && topic.test(question.content);
    });
    if (index < 0) continue;
    const content = turns[index]!.content.replace(/\s+/g, " ").trim();
    const sentence = content.split(/(?<=[.!?…])\s+/).find((part) => patient.test(part)) ?? content;
    covered.set(label, { label, turn: index + 1, quote: clipText(sentence, 160) });
  }
  return covered;
}

function reportOf(exam: UnifiedSimulationTrace["diagnosticExams"][number]): string {
  return clipText(exam.summary || exam.formattedText, 220);
}

function examNames(exams: readonly { name: string }[]): string {
  return exams.map((exam) => exam.name).join(", ");
}

/** Testo dello studente: niente entità HTML, scuse sul recupero o calcoli interni. */
export function cleanReportText(text: string | null | undefined): string {
  return stripRetrievalMeta(stripScoringJargon(decodeHtmlEntities(text ?? ""))).trim();
}

export function reconcileDeltaTable(rows: readonly ClinicalDeltaRow[], facts: SessionFacts): ClinicalDeltaRow[] {
  const { trace } = facts;
  const vitals = recordedVitals(trace);
  const covered = coveredTopics(facts.chatHistory);
  const omitted = facts.indicatedExams.filter((exam) =>
    trace.omittedIndicatedExams.some((id) => id.toLowerCase() === exam.id.toLowerCase()),
  );

  return rows.map((raw) => {
    const row: ClinicalDeltaRow = {
      ...raw,
      protocolAction: decodeHtmlEntities(raw.protocolAction).trim(),
      userAction: decodeHtmlEntities(raw.userAction).trim(),
      penaltyOrBonusReason: cleanReportText(raw.penaltyOrBonusReason),
    };
    const action = row.protocolAction;

    const requestedHere = trace.diagnosticExams.filter((exam) =>
      mentionsExam(action, { examId: exam.id, name: exam.name }),
    );
    const omittedHere = omitted.filter((exam) => mentionsExam(action, { examId: exam.id, name: exam.name }));
    if (requestedHere.length > 0 || omittedHere.length > 0) {
      const missing = omittedHere.length > 0 ? `Non richiesto: ${examNames(omittedHere)}.` : "";
      if (requestedHere.length === 0) return { ...row, status: "MISSED", userAction: missing };
      const done = requestedHere
        .map((exam) => {
          const report = reportOf(exam);
          return `${exam.name}: richiesto.${report ? ` Referto: ${report}` : ""}`;
        })
        .join(" ");
      return {
        ...row,
        status: missing ? "PARTIAL" : row.status === "DELAYED" ? "DELAYED" : "MET",
        userAction: [done, missing].filter(Boolean).join(" "),
      };
    }

    if (VITALS_ROW.test(action) && vitals.length > 0) {
      return {
        ...row,
        status: row.status === "DELAYED" ? "DELAYED" : "MET",
        userAction: `Rilevati: ${vitals.join(", ")}.`,
        penaltyOrBonusReason: row.status === "MISSED" ? "" : row.penaltyOrBonusReason,
      };
    }

    if (/esame obiettivo/i.test(action) && row.status === "MISSED" && trace.physicalExams.length > 0) {
      return {
        ...row,
        status: "MET",
        userAction: `Eseguito: ${examNames(trace.physicalExams)}.`,
        penaltyOrBonusReason: "",
      };
    }

    if (row.status === "MISSED" && HISTORY_ROW.test(action) && !TREATMENT_ROW.test(action)) {
      const topics = TOPICS.filter(({ topic }) => topic.test(action));
      const found = topics.flatMap(({ label }) => covered.get(label) ?? []);
      if (found.length > 0) {
        const missing = topics.filter(({ label }) => !covered.has(label)).map(({ label }) => label);
        const quotes = [...new Map(found.map((item) => [item.turn, item])).values()]
          .map((item) => `Turno #${item.turn}, paziente: «${item.quote}»`)
          .join(" ");
        return {
          ...row,
          status: missing.length > 0 ? "PARTIAL" : "MET",
          userAction: missing.length > 0 ? `${quotes} Non emerso: ${missing.join(", ")}.` : quotes,
          penaltyOrBonusReason: "",
        };
      }
    }

    return { ...row, userAction: dropSentences(row.userAction, (part) => EXAM_META.test(part)) || row.userAction };
  });
}

/** Toglie i rilievi smentiti dal registro e aggiunge gli esami mancanti se nessuno li nomina. */
export function reconcileFeedback(
  feedback: { strengths: readonly string[]; weaknesses: readonly string[] },
  facts: SessionFacts,
): { strengths: string[]; weaknesses: string[] } {
  const { trace } = facts;
  const vitals = recordedVitals(trace);
  const covered = coveredTopics(facts.chatHistory);
  const omitted = facts.indicatedExams.filter((exam) =>
    trace.omittedIndicatedExams.some((id) => id.toLowerCase() === exam.id.toLowerCase()),
  );
  const named = (text: string, exam: NamedExam) => mentionsExam(text, { examId: exam.id, name: exam.name });

  const contradicted = (text: string): boolean => {
    if (INVALID_REPORT.test(text)) return true;
    if (!NEGATIVE.test(text)) return false;
    const namesOmitted = omitted.some((exam) => named(text, exam));
    if (namesOmitted) return false;
    if (vitals.length > 0 && VITALS_ROW.test(text)) return true;
    if (trace.diagnosticExams.some((exam) => exam.classification === "indicato" && named(text, exam))) {
      return /non (?:\p{L}+\s+)?(?:richiest|eseguit|prescritt|effettuat)|mancat|omess|omission/iu.test(text);
    }
    if (!HISTORY_ROW.test(text) || TREATMENT_ROW.test(text)) return false;
    const topics = TOPICS.filter(({ topic }) => topic.test(text));
    return topics.length > 0 && topics.every(({ label }) => covered.has(label));
  };

  const strengths = feedback.strengths
    .map(cleanReportText)
    .filter((text) => text && !(omitted.some((exam) => named(text, exam)) && !NEGATIVE.test(text)));

  const weaknesses = feedback.weaknesses.map(cleanReportText).filter((text) => text && !contradicted(text));
  const unnamed = omitted.filter((exam) => !weaknesses.some((text) => named(text, exam)));
  if (unnamed.length > 0) weaknesses.unshift(`Esami indicati non richiesti: ${examNames(unnamed)}.`);
  if (facts.reportInvalid) {
    weaknesses.push(
      facts.clinicalScore === 0
        ? "Referto invalido: validità clinica azzerata."
        : "Il referto scritto è assente o non utilizzabile: descrivi quadro, diagnosi e piano.",
    );
  }
  return { strengths: [...new Set(strengths)], weaknesses: [...new Set(weaknesses)] };
}

/** Un'omissione contestata che il registro smentisce. */
export function isContradictedOmission(text: string, facts: SessionFacts): boolean {
  if (VITALS_ROW.test(text) && recordedVitals(facts.trace).length > 0) return true;
  const omitted = facts.trace.omittedIndicatedExams;
  const requested = facts.trace.diagnosticExams.filter((exam) => mentionsExam(text, { examId: exam.id, name: exam.name }));
  return requested.length > 0 && !omitted.some((id) => mentionsExam(text, { examId: id }));
}

export type PricedExam = NamedExam & { costEuro: number };

/** Elenchi di spesa e omissioni dal registro, con le tariffe del nomenclatore. */
export function buildEconomicLists(params: {
  trace: Pick<UnifiedSimulationTrace, "diagnosticExams">;
  requested: readonly PricedExam[];
  omitted: readonly PricedExam[];
  /** Motivazioni del caso e dell'audit, per id. */
  wasteReasons: ReadonlyMap<string, string>;
  omissionReasons: ReadonlyMap<string, string>;
}): Pick<EconomicAnalysis, "unnecessaryExpenses" | "missedRequiredExams"> {
  const costById = new Map(params.requested.map((exam) => [exam.id, exam.costEuro]));
  const unnecessary = params.trace.diagnosticExams.filter((exam) =>
    ["ridondante", "inappropriato", "controindicato"].includes(exam.classification),
  );
  return {
    unnecessaryExpenses: unnecessary.map((exam) => ({
      examName: exam.name,
      cost: costById.get(exam.id) ?? exam.costEuro,
      reason:
        stripMissingPrice(cleanReportText(params.wasteReasons.get(exam.id))) ||
        (exam.classification === "controindicato"
          ? "Controindicato in questo quadro clinico."
          : "Il risultato non cambia la diagnosi né le decisioni in questo caso."),
    })),
    missedRequiredExams: params.omitted.map((exam) => ({
      examName: exam.name,
      cost: exam.costEuro,
      reason: stripMissingPrice(cleanReportText(params.omissionReasons.get(exam.id))) || "Previsto dal percorso di riferimento del caso.",
    })),
  };
}
