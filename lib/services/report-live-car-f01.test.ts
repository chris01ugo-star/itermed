/**
 * Sessione reale su CAR-F01 vista in produzione: worker, dati salvati e schermata.
 * Solo database, ricerca documentale e modello sono finti. Le risposte del modello
 * contengono le frasi difettose lette nel report live.
 *
 *   NODE_ENV=test DEV_AUTH_BYPASS=false tsx --import ./scripts/allow-server-only.mjs --experimental-test-module-mocks --test lib/services/report-live-car-f01.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { before, describe, it, mock } from "node:test";
import { pathToFileURL } from "node:url";
import * as ai from "ai";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getCaseById } from "@/lib/data/cases/registry";
import { EXAM_DEFAULT_VALUES } from "@/lib/exam-default-values";
import type { SimulationReportJobInput } from "@/lib/services/simulation-report-worker";

const NOW = new Date("2026-12-28T12:00:00Z");
const EXAMS: Array<[string, string]> = [
  ["ecg", "ECG 12 derivazioni"],
  ["ecocardio", "Ecocardiografia"],
  ["elettroliti", "Elettroliti"],
  ["creat-urea-gfr", "Creatinina, urea, GFR"],
  ["emocromo", "Emocromo"],
  ["cpk", "CPK"],
  ["amilasi-lipasi", "Amilasi/Lipasi"],
  ["bilirubina", "Bilirubina"],
  ["pcr-pct", "PCR/PCT"],
  ["ldh", "LDH"],
];
const CHAT = [
  { role: "user", content: "Buongiorno, cosa succede?" },
  { role: "assistant", content: "Ho un forte dolore al petto da circa un'ora, come un peso, che va al braccio sinistro." },
  { role: "user", content: "Prende farmaci?" },
  { role: "assistant", content: "Sì, prendo ramipril per la pressione alta." },
  { role: "user", content: "Fuma, beve alcolici o usa droghe?" },
  { role: "assistant", content: "No, non assumo droghe. Di alcol bevo solo occasionalmente." },
  { role: "user", content: "Va bene, ora la visito e faccio un elettrocardiogramma." },
  { role: "assistant", content: "D'accordo, dottore." },
].map((turn) => ({ ...turn, createdAt: NOW.toISOString() }));
const SHARED_NARRATIVE =
  "Il quadro è compatibile con una possibile sindrome coronarica acuta. La spesa supera il percorso ideale, senza applicare penalità di punteggio previste per sforamento >50% perché non è dimostrato che tale scarto sia ingiustificato.";
const LONG_CLINICAL =
  "La sindrome coronarica acuta è stata riconosciuta, ma l'amiodarone endovenoso non era indicato. Il punteggio è 100 − 20 con tetto a 20 per l'azione iatrogena critica; nei 5–10 minuti iniziali serviva l'ECG.";

const RAW = {
  evaluation: {
    criticalActions: [
      { description: "Eseguire ECG entro 10 minuti", performed: true, criticalLevel: "HIGH", feedback: null, evidenceCitation: "ecg" },
    ],
    inappropriateActions: [],
    empathyChecklist: [{ parameter: "Accoglienza", met: false, feedback: null }],
    feedback: {
      strengths: [
        "Il paziente ha riferito spontaneamente durata e caratteristiche del dolore al turno #2.",
        "La domanda sui farmaci ha fatto emergere l'uso di ramipril per ipertensione ai turni #3–#4.",
      ],
      weaknesses: [
        "Referto invalido: validità clinica azzerata",
        "Non sono stati rilevati i parametri vitali nel dolore toracico acuto.",
        "Door-to-Balloon &lt;90' non garantito.",
      ],
      clinicalNote: LONG_CLINICAL,
      prescribingNote: SHARED_NARRATIVE,
      empathyNote: null,
      economyNote: SHARED_NARRATIVE,
      correctSolution: null,
    },
    evidence: { legalSources: [], protocolSources: [] },
    clinicalDeltaTable: [
      ["Rilevare i parametri vitali nel dolore toracico acuto", "Non eseguito / non documentato", "MISSED"],
      ["Raccogliere durata, irradiazione e caratteristiche del dolore", "Non eseguito", "MISSED"],
      ["Indagare i farmaci in uso", "Non eseguito", "MISSED"],
      ["Eseguire ECG 12 derivazioni", "ECG richiesto; risultato e modalità non documentati", "MET"],
      ["Ecocardiografia", "Richiesta; risultato e modalità non documentati", "MET"],
      ["Coronarografia con Door-to-Balloon &lt;90'", "Non eseguita", "MISSED"],
    ].map(([protocolAction, userAction, status]) => ({
      protocolAction,
      userAction,
      status,
      penaltyOrBonusReason: "",
      evidenceCitation: "",
    })),
    economicAnalysis: { targetBudget: 120, actualSpent: 204, unnecessaryExpenses: [], missedRequiredExams: [] },
    coachingFeedback: { accuratezza: LONG_CLINICAL, economicita: SHARED_NARRATIVE, tutelaLegale: "", empatia: "" },
    neurologicalRedFlagDetected: false,
    fatalErrors: [],
  },
  clinical: {
    status: "EVALUATED",
    overallVerdict: "CRITICAL_CLINICAL_ERROR",
    clinicalAccuracyScore: 20,
    executiveSummary: LONG_CLINICAL,
    diagnosticMatch: { userDiagnosis: "SCA", goldDiagnosis: "STEMI", isCorrect: true, diagnosticAccuracyDescription: "" },
    therapeuticCompliance: {
      correctInterventions: [{ actionName: "ECG precoce", guidelineRef: "" }],
      omittedEssentialInterventions: [
        { actionName: "Coronarografia urgente", clinicalImpact: "Ritarda la riperfusione.", guidelineRef: "" },
      ],
      contraindicatedOrIatrogenicActions: [
        { actionName: "Amiodarone EV", riskDescription: "Può causare ipotensione e bradicardia.", isCriticalIatrogenic: true },
      ],
    },
    timeCriticalCompliance: { wereTimeLimitsRespected: true, delayNotes: [] },
  },
  economic: {
    status: "EVALUATED",
    overallVerdict: "OPTIMAL_STEWARDSHIP",
    efficiencyScore: 100,
    executiveSummary: SHARED_NARRATIVE,
    financialSummary: { totalSpentEuro: 198.6, idealCostEuro: 88.5, deltaEuro: 110.1, inappropriateSpendEuro: 98 },
    inappropriateExams: [],
    omittedEssentialExams: [
      { examId: "coronarografia", examName: "Coronarografia", costEuro: 0, clinicalImpactOfOmission: "Ritarda la riperfusione; costo non fornito nel catalogo disponibile." },
    ],
    appropriateExamsCount: 5,
  },
  rag: {
    clinica: {
      score: 40,
      feedback:
        "L'estratto ESC 2023 sulle sindromi coronariche acute fornito contiene solo riferimenti bibliografici. Hai richiesto subito l'ECG.",
      fonti: ["Linee guida ESC 2023 – Sindromi coronariche acute", "ESC_2021_Heart_Failure_Guidelines"],
    },
    economia: { score: 100, feedback: "Non è però possibile stabilire dagli estratti forniti se la spesa è giustificata.", fonti: [] },
    legale: { score: 60, feedback: "Il consenso informato non è stato raccolto.", fonti: ["Legge 219/2017 – Consenso informato"] },
    empatia: { score: 30, feedback: "Non sono presenti nel contesto estratti di framework comunicativi specifici.", fonti: [] },
  },
  legal: {
    status: "EVALUATED",
    overallVerdict: "PARTIALLY_PROTECTED",
    complianceScore: 60,
    executiveSummary: "Il diario clinico è essenziale ma il consenso informato manca.",
    comparativeAnalysis: [],
    uncoveredAreas: [],
    guidelineCitations: [],
  },
  diagnosis: { level: "PARTIAL_SYNDROMIC", confidence: 0.9, standardizedDiagnosis: "SCA", rationale: "Sindrome corretta ma generica." },
  intents: {
    turns: [0, 1, 2, 3].map((turnIndex) => ({
      turnIndex,
      utteranceExcerpt: "",
      intents: [{ category: "EMOTIONAL_BYPASS", confidence: 0.9, explanation: "" }],
    })),
  },
};

const state = { legalDown: true, row: {} as Record<string, unknown>, systems: [] as string[] };

// I servizi caricano la versione CommonJS del pacchetto: il finto va registrato su quel file.
mock.module(pathToFileURL(createRequire(__filename).resolve("ai")).href, {
  namedExports: {
    ...ai,
    generateObject: async ({ system = "" }: { system?: string }) => {
      state.systems.push(system);
      const answer = (object: unknown) => ({ object: structuredClone(object) });
      if (/arbitro clinico/i.test(system)) return answer(RAW.diagnosis);
      if (/esaminatore universitario/i.test(system)) return answer(RAW.rag);
      if (/APPROPRIATEZZA PRESCRITTIVA E GOVERNANCE/.test(system)) return answer(RAW.economic);
      if (/CHIEF MEDICAL OFFICER/.test(system)) return answer(RAW.clinical);
      if (/LEGAL_CORPUS/.test(system)) {
        if (state.legalDown) throw Object.assign(new Error("Too many requests"), { statusCode: 429 });
        return answer(RAW.legal);
      }
      if (/D-RIME|intent/i.test(system) && !/clinicalDeltaTable/.test(system)) return answer(RAW.intents);
      return answer(RAW.evaluation);
    },
  },
});
mock.module("@/lib/access", { namedExports: { userCanPlayCase: async () => true } });
mock.module("@/lib/api-session", { namedExports: { getSessionUserId: async () => "user-1" } });
mock.module("@/lib/require-user", { namedExports: { isDevAuthBypass: () => false } });
mock.module("@/lib/simulator/load-lab-flow", { namedExports: { loadStoredLabBlueprint: async () => null } });
mock.module("@/lib/exam-values-service", { namedExports: { getExamValuesCatalog: async () => EXAM_DEFAULT_VALUES } });

const source = (title: string) => ({
  source: "pinecone",
  chunks: [{ chunkId: title, title, content: `Raccomandazioni di ${title}.` }],
  sources: [title],
  combinedText: `Raccomandazioni di ${title}.`,
});
mock.module("@/lib/services/rag-service", {
  namedExports: {
    ragService: {
      getRelevantGuidelines: async () => ({
        query: "",
        legal: source("Legge 219/2017 – Consenso informato"),
        protocol: source("Linee guida ESC 2023 – Sindromi coronariche acute"),
        economic: source("Nomenclatore tariffario della specialistica ambulatoriale"),
      }),
    },
  },
});

mock.module("@/lib/prisma", {
  namedExports: {
    prisma: {
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
      sessionReport: {
        findUnique: async () => state.row,
        update: async ({ data }: { data: Record<string, unknown> }) => Object.assign(state.row, data),
        updateMany: async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.row, data);
          return { count: 1 };
        },
      },
      clinicalCase: {
        findUnique: async () => {
          const registered = await getCaseById("car-f01");
          return { ...registered, medicalSpecialtyId: null, medicalSpecialty: null, secondarySpecialties: [] };
        },
      },
      knowledgeBaseCase: { findUnique: async () => null },
      medicalSpecialty: { findFirst: async () => null },
      simulationMilestone: { findMany: async () => [], findUnique: async () => null, upsert: async () => ({}) },
      caseSession: {
        findUnique: async () => ({
          requestedExamIds: EXAMS.map(([id]) => id),
          prescribedMedications: [
            {
              id: "rx-1",
              commercialName: "Amiodarone",
              activeIngredient: "amiodarone",
              dosageForm: "fiale 150mg",
              price: 5.4,
              route: "endovenosa",
              category: "",
              posology: "1 fiala EV",
              trace: "",
              prescribedAt: NOW.toISOString(),
            },
          ],
          chatHistory: CHAT,
          clinicalSummary: "Dolore toracico, sospetta sindrome coronarica acuta. Monitorato e trattato in pronto soccorso.",
          elapsedMinutes: 12,
          createdAt: NOW,
          failedDiagnosisAttempts: 0,
          patientStress: 82,
          examOverrides: null,
          currentTargetCondition: null,
          variantSolution: null,
          stressTimeline: null,
        }),
        update: async () => ({}),
      },
    },
  },
});

const job: SimulationReportJobInput = {
  reportId: "report-live",
  userId: "user-1",
  caseId: "car-f01",
  liveSessionId: "session-live",
  evaluationChatHistory: [],
  exams: EXAMS.map(([id, name]) => ({ id, name, cost: EXAM_DEFAULT_VALUES[id]?.price ?? 0, timeMinutes: 5 })),
  normalizedReportText:
    "Paziente con dolore toracico oppressivo irradiato al braccio sinistro da un'ora. Sospetta sindrome coronarica acuta. Avviato monitoraggio.",
  finalDiagnosis: "Sindrome coronarica acuta",
  requestedExamIds: EXAMS.map(([id]) => id),
  executedActionIds: ["blood-pressure"],
  physicalExams: [
    { id: "blood-pressure", name: "Pressione arteriosa", finding: "140/85 mmHg" },
    {
      id: "general-exam",
      name: "Esame obiettivo generale",
      finding: "Paziente vigile, PA 140/85 mmHg, FC 90 bpm ritmica, SpO₂ 97%.",
    },
  ],
};

type Saved = {
  reportStatus?: string;
  failureCauses?: Record<string, string>;
  feedback: { strengths: string[]; weaknesses: string[]; prescribingNote: string; economyNote: string };
  guidelineEvidence: Array<{ pillar: string; text: string; sources: string[] }>;
  analytical: {
    clinicalDeltaTable: Array<{ protocolAction: string; userAction: string; status: string }>;
    economicAnalysis: {
      unnecessaryExpenses: Array<{ examName: string; cost: number }>;
      missedRequiredExams: Array<{ examName: string; cost: number; reason: string }>;
    };
    empathyCoaching: { missed: string[]; suggestions: string[] };
  };
};
type Run = { row: Record<string, unknown>; trace: Saved; html: string; text: string };

/** Ogni stringa salvata, per i controlli su tutto il report. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => strings(item, out));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => strings(item, out));
  return out;
}

const runs = {} as Record<"partial" | "complete", Run>;

async function runSession(legalDown: boolean): Promise<Run> {
  const { processSimulationReportJob } = await import("@/lib/services/simulation-report-worker");
  const { default: CaseResultsPage } = await import("@/app/case/[id]/results/page");
  state.legalDown = legalDown;
  state.row = { id: "report-live", userId: "user-1", caseId: "car-f01", status: "PENDING", completedAt: NOW };
  await processSimulationReportJob(job);
  const page = await CaseResultsPage({ params: { id: "car-f01" }, searchParams: { sessionId: "report-live" } });
  assert.ok(isValidElement(page));
  const html = renderToStaticMarkup(createElement("main", null, page as ReactElement as ReactNode));
  const text = html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return { row: { ...state.row }, trace: state.row.rawTrace as Saved, html, text };
}

before(async () => {
  runs.partial = await runSession(true);
  runs.complete = await runSession(false);
});

describe("CAR-F01 live session", () => {
  it("scores exams below 70 and economy on real waste, with two different texts", () => {
    for (const { row, trace } of [runs.partial, runs.complete]) {
      assert.ok(Number(row.prescribingAppropriateness) < 70, `Esami ${row.prescribingAppropriateness}`);
      // Spreco reale (53,50 €) e omissioni diagnostiche, senza i 1.800 € della coronarografia.
      const economy = Number(row.economicSustainability);
      // Il budget (200 €) copre la condotta corretta con ticagrelor: qui lo sforamento non si somma allo spreco.
      assert.ok(economy >= 15 && economy <= 55, `Economia ${economy}`);
      const { prescribingNote, economyNote } = trace.feedback;
      assert.ok(prescribingNote && economyNote);
      assert.notEqual(prescribingNote, economyNote);
      for (const exam of [/troponina/i, /coronarografia/i, /PT/]) assert.match(prescribingNote, exam);
      // L'emocromo è una voce del pannello obbligatorio; il consenso è valutato in Tutela.
      assert.doesNotMatch(prescribingNote, /€|emocromo|consenso/i);
      const { unnecessaryExpenses } = trace.analytical.economicAnalysis;
      assert.deepEqual(
        unnecessaryExpenses.map((item) => item.examName),
        ["CPK", "Amilasi/Lipasi", "Bilirubina", "PCR/PCT", "LDH"],
      );
      const waste = unnecessaryExpenses.reduce((sum, item) => sum + item.cost, 0);
      assert.match(economyNote, new RegExp(`${Math.round(waste)} € per esami non necessari`));
      assert.match(economyNote, /€/);
    }
    // Il calcolo passo per passo è nel DOM per la stampa: qui contano i commenti sempre visibili.
    const visible = runs.complete.html.replace(/<tr data-waterfall=[\s\S]*?<\/tr>/g, " ");
    assert.notEqual(visible, runs.complete.html);
    assert.doesNotMatch(visible, /compatibile con una possibile sindrome coronarica acuta/);
  });

  it("never cuts a sentence in the middle", () => {
    const narrative = [
      ...strings(runs.complete.trace.feedback),
      ...strings(runs.complete.trace.analytical),
      ...strings(runs.complete.trace.guidelineEvidence),
    ];
    for (const text of narrative) {
      // Una frase lunga finisce con un segno di chiusura o con i puntini dopo una parola intera.
      if (text.length > 120) assert.match(text, /[.!?…»)"']$/, text);
      assert.doesNotMatch(text, /ingiustifici$|5–$/);
    }
  });

  it("agrees with the registered vitals and history", () => {
    const { clinicalDeltaTable: rows } = runs.complete.trace.analytical;
    const row = (pattern: RegExp) => rows.find((item) => pattern.test(item.protocolAction))!;
    assert.equal(row(/parametri vitali/).status, "MET");
    assert.match(row(/parametri vitali/).userAction, /140\/85/);
    assert.notEqual(row(/dolore$/).status, "MISSED");
    assert.equal(row(/farmaci/).status, "MET");
    assert.equal(row(/Coronarografia/).status, "MISSED");
    assert.equal(row(/Coronarografia/).protocolAction, "Coronarografia con Door-to-Balloon <90'");
    const { strengths, weaknesses } = runs.complete.trace.feedback;
    assert.equal(strengths.filter((item) => /turn[oi] #/.test(item)).length, 2);
    assert.doesNotMatch(weaknesses.join(" "), /parametri vitali|azzerata/);
    assert.doesNotMatch(strings(rows).join(" "), /modalità non documentat/);
  });

  it("shows clean text: no entities, scoring formulas, debug prices or retrieval excuses", () => {
    for (const { html, text, trace } of [runs.partial, runs.complete]) {
      // renderToStaticMarkup codifica una volta il testo: un doppio passaggio è un'entità grezza a schermo.
      assert.doesNotMatch(html, /&amp;(?:lt|gt|amp|quot|#\d+);/);
      assert.match(text, /Door-to-Balloon &lt;90/);
      assert.doesNotMatch(text, /€\s*0(?![.,\d])|(?<![\d.,])0(?:,00)? €|costo non fornito|catalogo disponibile/);
      assert.doesNotMatch(text, /tetto a 20|100 − 20/);
      const saved = strings([trace.feedback, trace.analytical, trace.guidelineEvidence]).join(" ");
      for (const shown of [text, saved]) {
        assert.doesNotMatch(shown, /estratt[oi]|riferimenti bibliografici|framework comunicativi/i);
        assert.doesNotMatch(shown, /ESC_20|_Guidelines|Heart_Failure|Cardiomyopath|\.pdf/);
      }
    }
  });

  it("cites only relevant sources, one list per pillar", () => {
    const evidence = runs.complete.trace.guidelineEvidence;
    assert.deepEqual(
      evidence.map((item) => item.sources),
      [["Linee guida ESC 2023 – Sindromi coronariche acute"], ["Legge 219/2017 – Consenso informato"]],
    );
  });

  it("does not ask for empathy on factual turns and does not collapse to zero", () => {
    for (const { row, trace } of [runs.partial, runs.complete]) {
      const { missed, suggestions } = trace.analytical.empathyCoaching;
      assert.equal(new Set(suggestions).size, suggestions.length);
      assert.doesNotMatch(missed.join(" "), /droghe|alcol/);
      assert.ok(Number(row.empathy) >= 15, `Empatia ${row.empathy}`);
    }
  });

  it("structures the clinical coaching in three steps", () => {
    for (const heading of ["Cosa è successo", "Perché conta", "Cosa fare la prossima volta"]) {
      assert.match(runs.complete.text, new RegExp(heading));
    }
  });

  it("shows a partial report with a retry button when the legal audit fails", () => {
    const { row, trace, text, html } = runs.partial;
    assert.equal(row.status, "FAILED");
    assert.equal(trace.reportStatus, "PARTIAL");
    assert.match(trace.failureCauses?.legal ?? "", /http_error 429/);
    assert.match(html, /<button[^>]*>(?:(?!<\/button>)[\s\S])*Riprova valutazione/);
    assert.match(text, /Valutazione non completata/);
    assert.doesNotMatch(text, /Chiudere di nuovo il caso|timeout, rete o validazione/i);
    // Tutela non ha un voto: nessuno 0/100 accanto al pilastro.
    assert.doesNotMatch(text, /Tutela[^%]{0,40}\b0\s*\/\s*100/);
  });

  it("completes and hides the button when the legal audit works", () => {
    assert.equal(runs.complete.row.status, "COMPLETED", String(runs.complete.row.notes));
    assert.doesNotMatch(runs.complete.text, /Riprova valutazione/);
  });
});
