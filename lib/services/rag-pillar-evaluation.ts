import { generateObject } from "ai";
import { MODEL_GPT_61_TERRA, openAIObjectCall } from "@/lib/ai/models";
import { asReportSchema } from "@/lib/ai/strict-schema";
import { z } from "zod";
import { TRACE_PROMPT_MAX_CHARS } from "@/lib/services/unified-simulation-trace";
import { runAuditCall } from "@/lib/ai/audit-call";
import { createLogger } from "@/lib/logger";
import type { RagPillarTrace } from "@/lib/reports/pillar-radar";
import { stripRetrievalMeta, stripScoringJargon } from "@/lib/text/report-text";
import { isLabEvaluationCase } from "@/lib/reports/lab-evaluation-labels";
import type { RelevantGuidelines } from "@/lib/services/rag-service";
import { formatAuditChatTranscript } from "@/lib/services/audit-chat-transcript";
import { sanitizeForExternalAI } from "@/lib/security/sanitize-for-ai";
import { fenceContext, truncateForLlmContext } from "@/lib/security/prompt-context";

const log = createLogger("rag-pillar-evaluation");

const PILLAR_FEEDBACK_MAX = 700;

const pillarSchema = z.object({
  score: z.number().min(0).max(100),
  feedback: z
    .string()
    .max(PILLAR_FEEDBACK_MAX)
    .describe("2-4 frasi complete rivolte allo studente. Nessun commento su documenti mancanti o estratti."),
  /** Titoli dei documenti che fondano il feedback, copiati dal contesto. Vuoto se nessuno è pertinente. */
  fonti: z.array(z.string()),
});

/** Structured examiner output: four pillars, each with score and analytical feedback. */
export const RagPillarEvaluationSchema = z.object({
  clinica: pillarSchema,
  economia: pillarSchema,
  legale: pillarSchema,
  empatia: pillarSchema,
});

export type SelectedReportOption = {
  id: string;
  label: string;
  nodeId?: string;
};

export type ReportCaseData = {
  id?: string;
  title?: string;
  specialty?: string;
  description?: string;
  patientPrompt?: string;
  difficulty?: string;
};

export type RagTraceChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/**
 * Search query for the vector store: case title, current specialty,
 * and the key choices the user made on decision nodes.
 */
export function buildDocumentSearchQuery(input: {
  title?: string | null;
  specialty?: string | null;
  selectedOptions?: SelectedReportOption[] | null;
}): string {
  const optionText = (input.selectedOptions ?? [])
    .map((option) => option.label?.trim() || option.id?.trim())
    .filter((part): part is string => Boolean(part))
    .slice(0, 12)
    .join("; ");

  const parts = [
    input.title?.trim(),
    input.specialty?.trim(),
    optionText,
    "linee guida cliniche Legge 219/2017 nomenclatore tariffario choosing wisely consenso informato",
  ].filter((part): part is string => Boolean(part && part.length > 0));

  return parts.join("\n");
}

/** Concatenates protocol, tariff and legal chunks into the examiner context. */
export function concatenateRetrievedContext(guidelines: RelevantGuidelines): string {
  const sections = [guidelines.protocol, guidelines.economic, guidelines.legal]
    .map((section) => section?.combinedText?.trim() ?? "")
    .filter((text) => text.length > 0);

  if (sections.length === 0) {
    return "Nessun frammento documentale recuperato dal database (linee guida cliniche, Legge 219/2017, nomenclatori tariffari).";
  }

  return truncateForLlmContext(sections.join("\n\n---\n\n"), 14_000);
}

export function buildRagExaminerSystemPrompt(retrievedContext: string): string {
  return `Sei un esaminatore universitario inflessibile. Il tuo compito è valutare il tracciato dell'utente confrontandolo ESCLUSIVAMENTE con i seguenti documenti ufficiali estratti dal database:
${retrievedContext}
Regole per i 4 pilastri:
1. CLINICA: Valuta la coerenza tra le scelte dell'utente (selectedOptions) e i gold standard presenti nei documenti estratti. Penalizza ogni deviazione dai protocolli. Cita esplicitamente quale linea guida è stata violata o rispettata.
2. ECONOMIA E PRESCRIZIONI: Cerca nei documenti riferimenti a costi, appropriatezza e choosing wisely. Se l'utente ha richiesto esami ridondanti o non indicati in urgenza, penalizzalo citando lo spreco di risorse.
3. TUTELA LEGALE: Confronta l'operato con i documenti legali (es. Legge 219). Controlla se è stato violato il consenso informato, se sono stati eseguiti test senza autorizzazione o se la refertazione omette dati critici.
4. EMPATIA (Comunicazione): Analizza la \`chatHistory\`. L'utente è stato chiaro, rassicurante e ha evitato gergo medico incomprensibile? Ha gestito le ansie del paziente/collega secondo i framework comunicativi standard?
Per ogni pilastro cita l'azione specifica dell'utente. NON inventare regole mediche non presenti nei documenti.
FONTI E TESTO:
- In "fonti" copia i titoli dei soli documenti che fondano davvero il giudizio di quel pilastro e che riguardano la patologia del caso. Se nessuno è pertinente, lascia "fonti" vuoto e giudica solo i fatti del tracciato.
- Il lettore è lo studente: non sa che esistono documenti estratti. È VIETATO commentare i documenti ricevuti: non scrivere mai che un estratto contiene solo bibliografia, che mancano estratti, linee guida o framework, che il contesto non permette di stabilire qualcosa. Ciò che non puoi fondare su un documento, omettilo.
- Non nominare file, identificativi, punteggi o penalità.`;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function cleanFeedback(value: string): string {
  return stripRetrievalMeta(stripScoringJargon(value));
}

type PillarKey = keyof NonNullable<RagPillarTrace["pillarSources"]>;

const EMPATHY_SOURCE = /empat|calgary|spikes|comunica|rubrica psicometrica/i;

/** Documenti che un pilastro può citare: la clinica non cita il nomenclatore, l'empatia non cita l'ESC. */
function allowedSources(guidelines: RelevantGuidelines): Record<PillarKey, string[]> {
  const protocol = guidelines.protocol?.sources ?? [];
  const economic = guidelines.economic?.sources ?? [];
  const legal = guidelines.legal?.sources ?? [];
  const empathy = [...protocol, ...legal, ...economic].filter((title) => EMPATHY_SOURCE.test(title));
  const other = (titles: string[]) => titles.filter((title) => !EMPATHY_SOURCE.test(title));
  return {
    clinica: other(protocol),
    economia: other(economic),
    legale: other(legal),
    empatia: empathy,
  };
}

const sourceKey = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Fonti citate dal valutatore e davvero recuperate per quel pilastro. */
function citedSources(cited: string[] | undefined, allowed: string[]): string[] {
  const keys = (cited ?? []).map(sourceKey).filter((key) => key.length > 3);
  return [...new Set(allowed)].filter((title) => {
    const own = sourceKey(title);
    return keys.some((key) => key.includes(own) || own.includes(key));
  });
}

function sourceTitles(guidelines: RelevantGuidelines): string[] {
  const titles = [
    ...(guidelines.protocol?.sources ?? []),
    ...(guidelines.economic?.sources ?? []),
    ...(guidelines.legal?.sources ?? []),
  ];
  return [...new Set(titles.map((title) => title.trim()).filter(Boolean))].slice(0, 24);
}

function buildUserPrompt(input: {
  caseData: ReportCaseData;
  selectedOptions: SelectedReportOption[];
  chatHistory: RagTraceChatMessage[];
  exams: Array<{ id: string; name: string; cost: number }>;
  reportText?: string;
  simulationTrace?: string;
}): string {
  const casePayload = {
    id: input.caseData.id ?? "",
    title: input.caseData.title ?? "",
    specialty: input.caseData.specialty ?? "",
    difficulty: input.caseData.difficulty ?? "",
    description: sanitizeForExternalAI(input.caseData.description ?? "").slice(0, 2500),
    patientPrompt: sanitizeForExternalAI(input.caseData.patientPrompt ?? "").slice(0, 2500),
  };
  const options = input.selectedOptions.slice(0, 40).map((option) => ({
    id: option.id.slice(0, 200),
    label: sanitizeForExternalAI(option.label).slice(0, 400),
    ...(option.nodeId ? { nodeId: option.nodeId.slice(0, 200) } : {}),
  }));
  const chat = formatAuditChatTranscript(
    input.chatHistory.slice(-220).map((turn) => ({
      role: turn.role,
      content: sanitizeForExternalAI(turn.content).slice(0, 1500),
    })),
  );
  const exams = input.exams.slice(0, 40).map((exam) => ({
    id: exam.id.slice(0, 120),
    name: sanitizeForExternalAI(exam.name).slice(0, 200),
    cost: Number.isFinite(exam.cost) ? exam.cost : 0,
  }));

  return [
    "Valuta il tracciato seguente. Restituisci solo i 4 pilastri (clinica, economia, legale, empatia), ciascuno con score 0-100, feedback sull'azione dell'utente e fonti usate.",
    fenceContext("CASE_DATA", JSON.stringify(casePayload)),
    fenceContext("SELECTED_OPTIONS", JSON.stringify(options)),
    fenceContext("CHAT_HISTORY", chat),
    fenceContext("EXAMS", JSON.stringify(exams)),
    fenceContext(
      "REPORT_TEXT",
      sanitizeForExternalAI(input.reportText ?? "").slice(0, 4000) || "Nessun referto.",
    ),
    fenceContext(
      "SIMULATION_TRACE",
      sanitizeForExternalAI(input.simulationTrace ?? "").slice(0, TRACE_PROMPT_MAX_CHARS) || "Traccia non disponibile.",
    ),
  ].join("\n\n");
}

export async function evaluateTraceAgainstDocuments(input: {
  caseData: ReportCaseData;
  selectedOptions: SelectedReportOption[];
  chatHistory: RagTraceChatMessage[];
  exams?: Array<{ id: string; name: string; cost: number }>;
  reportText?: string;
  simulationTrace?: string;
  guidelines: RelevantGuidelines;
  specialty?: string | null;
  caseId?: string | null;
}): Promise<RagPillarTrace> {
  const retrievedContext = concatenateRetrievedContext(input.guidelines);
  const isLab = isLabEvaluationCase({
    specialty: input.caseData.specialty ?? input.specialty,
    caseId: input.caseData.id ?? input.caseId,
  });

  const result = await runAuditCall("rag", (abortSignal) =>
    generateObject({
      ...openAIObjectCall(MODEL_GPT_61_TERRA),
      schema: asReportSchema(RagPillarEvaluationSchema),
      maxRetries: 0,
      abortSignal,
      system: buildRagExaminerSystemPrompt(retrievedContext),
      prompt: buildUserPrompt({
        caseData: input.caseData,
        selectedOptions: input.selectedOptions,
        chatHistory: input.chatHistory,
        exams: input.exams ?? [],
        reportText: input.reportText,
        simulationTrace: input.simulationTrace,
      }),
    }),
  );

  const object = result.object;
  const allowed = allowedSources(input.guidelines);
  const pillarSources = {
    clinica: citedSources(object.clinica.fonti, allowed.clinica),
    economia: citedSources(object.economia.fonti, allowed.economia),
    legale: citedSources(object.legale.fonti, allowed.legale),
    empatia: citedSources(object.empatia.fonti, allowed.empatia),
  };
  const trace: RagPillarTrace = {
    authoritative: false,
    isLab,
    retrievedQuery: input.guidelines.query,
    sourceTitles: sourceTitles(input.guidelines),
    pillarSources,
    clinica: {
      score: clampScore(object.clinica.score),
      feedback: cleanFeedback(object.clinica.feedback),
    },
    economia: {
      score: clampScore(object.economia.score),
      feedback: cleanFeedback(object.economia.feedback),
    },
    legale: {
      score: clampScore(object.legale.score),
      feedback: cleanFeedback(object.legale.feedback),
    },
    empatia: {
      score: clampScore(object.empatia.score),
      feedback: cleanFeedback(object.empatia.feedback),
    },
  };

  log.info("RAG pillar evaluation completed", {
    isLab,
    clinica: trace.clinica.score,
    economia: trace.economia.score,
    legale: trace.legale.score,
    empatia: trace.empatia.score,
    sourceCount: trace.sourceTitles.length,
    contextChars: retrievedContext.length,
  });

  return trace;
}
