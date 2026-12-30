/**
 * Regressione: la conferma della diagnosi riscriveva `examOverrides` e cancellava i referti generati.
 * Il test percorre le route e il worker veri: referti generati, esito, report finale.
 *
 *   NODE_ENV=test DEV_AUTH_BYPASS=false tsx --import ./scripts/allow-server-only.mjs --experimental-test-module-mocks --test lib/services/exam-reports-after-diagnosis.test.ts
 */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import * as clinicalService from "@/lib/services/clinical-audit-service";
import type { ClinicalAuditResult } from "@/lib/services/clinical-audit-service";
import * as legalService from "@/lib/services/legal-audit-service";
import type { LegalAuditResult } from "@/lib/services/legal-audit-service";
import type { SimulationReportJobInput } from "@/lib/services/simulation-report-worker";
import type { StoredExamReport } from "@/lib/simulator/exam-report";
import type { SessionRecap } from "@/lib/simulator/session-recap";

const START = new Date("2026-12-01T08:00:00Z");
const EXAMS = ["ecg", "troponina-hs"];

type Row = Record<string, unknown>;
type Milestone = { milestoneKey: string; source: string; label: string; category: string; evidence: string | null; detectedAt: Date };

function freshSession(): Row {
  return {
    id: "session-1",
    caseId: "car-f01",
    userId: "user-1",
    requestedExamIds: EXAMS,
    prescribedMedications: [],
    chatHistory: [
      { role: "user", content: "Da quanto tempo ha il dolore?", createdAt: "2026-12-01T08:01:00.000Z" },
      { role: "assistant", content: "Da un'ora.", createdAt: "2026-12-01T08:01:00.000Z" },
    ],
    clinicalSummary: "STEMI anteriore, avviato in emodinamica.",
    elapsedMinutes: 20,
    createdAt: START,
    failedDiagnosisAttempts: 0,
    patientStress: 30,
    examOverrides: null,
    currentTargetCondition: null,
    variantSolution: null,
    stressTimeline: null,
  };
}

const db = { session: freshSession(), milestones: [] as Milestone[], report: { status: "PENDING" } as Row };
/** Ciò che arriva al valutatore. */
const seenByEvaluator: string[] = [];

/** Le transazioni passano una alla volta, come con `SELECT … FOR UPDATE`. */
let lock: Promise<unknown> = Promise.resolve();
const wait = () => new Promise((resolve) => setImmediate(resolve));

const prisma = {
  $transaction: async (work: unknown) => {
    if (typeof work !== "function") return Promise.all(work as Promise<unknown>[]);
    const run = lock.then(() => work(prisma));
    lock = run.catch(() => undefined);
    return run;
  },
  $queryRaw: async () => [{ id: "session-1" }],
  caseSession: {
    findUnique: async () => {
      const copy = structuredClone(db.session);
      await wait();
      return { ...copy, milestones: structuredClone(db.milestones) };
    },
    update: async ({ data }: { data: Row }) => {
      await wait();
      Object.assign(db.session, structuredClone(data));
      return db.session;
    },
  },
  simulationMilestone: {
    findMany: async () => db.milestones.filter((row) => row.source !== "recap_log"),
    findUnique: async () => null,
    upsert: async () => ({}),
    count: async () => 0,
    createMany: async ({ data }: { data: Array<Omit<Milestone, "detectedAt"> & { detectedAt?: Date }> }) => {
      db.milestones.push(...data.map((row) => ({ detectedAt: new Date(), ...row })));
      return { count: data.length };
    },
  },
  sessionReport: {
    update: async ({ data }: { data: Row }) => Object.assign(db.report, data),
    updateMany: async ({ data }: { data: Row }) => {
      Object.assign(db.report, data);
      return { count: 1 };
    },
  },
  clinicalCase: { findUnique: async () => null },
  knowledgeBaseCase: { findUnique: async () => null },
  medicalSpecialty: { findFirst: async () => null },
};

mock.module("@/lib/prisma", { namedExports: { prisma } });
// Il modello non viene chiamato: le route ricevono uno stato clinico, gli audit secondari falliscono.
let routePhase = false;
mock.module("@/lib/ai/openai-retry", {
  namedExports: {
    withOpenAIRetry: async () => {
      if (!routePhase) throw new Error("modello non disponibile nel test");
      return {
        object: {
          updatedPatientPrompt: "Il paziente riferisce meno dolore.",
          examOverrides: { vitals: { heartRate: 78, bloodPressure: "125/80" }, notes: ["Stabile"] },
        },
      };
    },
  },
});
mock.module("@/lib/api-session", {
  namedExports: { getSessionUserId: async () => "user-1", unauthorizedJson: () => Response.json({}, { status: 401 }) },
});
mock.module("@/lib/security/rate-limit", { namedExports: { enforceRateLimit: async () => null } });
mock.module("@/lib/access", {
  namedExports: {
    userCanPlayCase: async () => true,
    authorizeOwnedLiveSession: async () => ({ ok: true, liveSessionId: "session-1", caseId: "car-f01" }),
  },
});
mock.module("@/lib/simulator/load-lab-flow", { namedExports: { loadStoredLabBlueprint: async () => null } });
mock.module("@/lib/simulator/laboratory-evaluator", {
  namedExports: { persistLaboratoryWorkbenchReportIfReady: async () => false },
});
mock.module("@/lib/exam-values-service", { namedExports: { getExamValuesCatalog: async () => ({}) } });
mock.module("@/lib/services/rag-service", {
  namedExports: {
    ragService: {
      getRelevantGuidelines: async () => ({
        query: "",
        legal: { source: "none", chunks: [], sources: [] },
        protocol: { source: "none", chunks: [], sources: [] },
        economic: { source: "none", chunks: [], sources: [] },
      }),
    },
  },
});
mock.module("@/lib/services/clinical-audit-service", {
  namedExports: {
    ...clinicalService,
    runClinicalAudit: async (params: unknown): Promise<ClinicalAuditResult> => {
      seenByEvaluator.push(JSON.stringify(params));
      return {
        status: "EVALUATED",
        overallVerdict: "EXCELLENT_MANAGEMENT",
        clinicalAccuracyScore: 95,
        executiveSummary: "Condotta corretta.",
        diagnosticMatch: { userDiagnosis: "STEMI", goldDiagnosis: "STEMI", isCorrect: true, diagnosticAccuracyDescription: "" },
        therapeuticCompliance: { correctInterventions: [], omittedEssentialInterventions: [], contraindicatedOrIatrogenicActions: [] },
        timeCriticalCompliance: { wereTimeLimitsRespected: true, delayNotes: [] },
      };
    },
  },
});
mock.module("@/lib/services/legal-audit-service", {
  namedExports: {
    ...legalService,
    runLegalAudit: async (): Promise<LegalAuditResult> => ({
      status: "EVALUATED",
      overallVerdict: "FULLY_PROTECTED",
      complianceScore: 90,
      executiveSummary: "Condotta tutelata.",
      comparativeAnalysis: [],
      uncoveredAreas: [],
      guidelineCitations: [],
    }),
  },
});

const ECG_TEXT = "Sopraslivellamento del tratto ST da V1 a V4, massimo 3 mm.";
const TROPONIN_TEXT = "Troponina ad alta sensibilità 1840 ng/L.";

function report(examId: string, text: string): StoredExamReport {
  return {
    generatedByEngine: true,
    examId,
    title: examId,
    category: examId === "ecg" ? "ecg" : "lab",
    isAbnormal: true,
    summary: text,
    parameters: examId === "ecg" ? null : [{ name: "hs-cTnI", value: "1840", unit: "ng/L", referenceRange: "< 14", flag: "CRITICAL" }],
    sections: null,
    formattedText: text,
    finding: text,
  };
}

const job: SimulationReportJobInput = {
  reportId: "report-1",
  userId: "user-1",
  caseId: "car-f01",
  liveSessionId: "session-1",
  evaluationChatHistory: [],
  exams: EXAMS.map((id) => ({ id, name: id, cost: 10, timeMinutes: 5 })),
  normalizedReportText: "Referto: STEMI anteriore con sopraslivellamento in V1-V4, inviato in emodinamica.",
  finalDiagnosis: "STEMI anteriore",
  requestedExamIds: EXAMS,
  executedActionIds: [],
  physicalExams: [],
};

let overrides: typeof import("@/lib/simulator/session-exam-overrides");
let outcome: (req: Request) => Promise<Response>;
let complication: (req: Request) => Promise<Response>;
let processJob: (input: SimulationReportJobInput) => Promise<void>;

async function post(handler: (req: Request) => Promise<Response>, body: Row): Promise<Response> {
  routePhase = true;
  try {
    return await handler(
      new Request("http://localhost/api/session", {
        method: "POST",
        body: JSON.stringify({ sessionId: "session-1", caseId: "car-f01", basePatientPrompt: "Uomo, 58 anni.", ...body }),
      }),
    );
  } finally {
    routePhase = false;
  }
}

async function generateReports() {
  // In parallelo: lo studente richiede più esami insieme.
  await Promise.all([
    overrides.persistGeneratedReport("session-1", "ecg", report("ecg", ECG_TEXT)),
    overrides.persistGeneratedReport("session-1", "troponina-hs", report("troponina-hs", TROPONIN_TEXT)),
  ]);
}

function storedReports() {
  return overrides.generatedReportsFrom(db.session.examOverrides);
}

before(async () => {
  overrides = await import("@/lib/simulator/session-exam-overrides");
  ({ POST: outcome } = await import("@/app/api/session/outcome/route"));
  ({ POST: complication } = await import("@/app/api/session/complication/route"));
  ({ processSimulationReportJob: processJob } = await import("@/lib/services/simulation-report-worker"));
});

beforeEach(() => {
  db.session = freshSession();
  db.milestones = [];
  db.report = { status: "PENDING" };
  seenByEvaluator.length = 0;
});

describe("exam reports survive the diagnosis", () => {
  it("keeps two reports generated at the same time", async () => {
    await generateReports();
    assert.deepEqual(Object.keys(storedReports()).sort(), ["ecg", "troponina-hs"]);
  });

  for (const result of ["success", "wrong_diagnosis"] as const) {
    it(`keeps the reports after outcome "${result}" and updates the vitals`, async () => {
      await generateReports();
      const res = await post(outcome, { outcome: result });
      assert.equal(res.status, 200);
      assert.equal(storedReports()["ecg"]?.formattedText, ECG_TEXT);
      assert.equal(storedReports()["troponina-hs"]?.parameters?.[0]?.value, "1840");
      assert.equal((db.session.examOverrides as { vitals: { heartRate: number } }).vitals.heartRate, 78);
    });
  }

  it("keeps the reports after a complication", async () => {
    await generateReports();
    const res = await post(complication, { complication: "anaphylaxis" });
    assert.equal(res.status, 200);
    assert.equal(Object.keys(storedReports()).length, 2);
    assert.equal(db.session.currentTargetCondition, "Anafilassi / reazione allergica grave");
  });

  it("replaces the clinical state of a previous outcome, not the reports", () => {
    const next = overrides.replaceClinicalState(
      { thorax: { lungAuscultation: "Rantoli" }, vitals: { heartRate: 120 }, ecg: report("ecg", ECG_TEXT) },
      { vitals: { heartRate: 80 } },
    );
    assert.deepEqual(Object.keys(next).sort(), ["ecg", "vitals"]);
    assert.deepEqual(next.vitals, { heartRate: 80 });
  });

  it("shows full reports in the final report and sends them to the evaluator", async () => {
    await generateReports();
    await post(outcome, { outcome: "success" });
    await processJob(job);

    assert.equal(db.report.status, "COMPLETED", String(db.report.notes));
    const trace = db.report.rawTrace as {
      examReports: Record<string, StoredExamReport>;
      unifiedTrace: { diagnosticExams: Array<{ id: string; summary: string; isAbnormal: boolean | null }> };
      clinicalMatrix: { diagnosticExams: { requested: Array<{ id: string; summary: string }> } };
      recap: SessionRecap;
    };
    assert.equal(trace.unifiedTrace.diagnosticExams.length, 2);
    for (const exam of [...trace.unifiedTrace.diagnosticExams, ...trace.clinicalMatrix.diagnosticExams.requested]) {
      assert.ok(exam.summary.length > 0, `referto vuoto: ${exam.id}`);
    }
    assert.equal(trace.examReports["troponina-hs"]?.parameters?.[0]?.flag, "CRITICAL");
    assert.equal(trace.recap.events.filter((event) => event.kind === "esame" && event.detail).length, 2);

    assert.equal(seenByEvaluator.length, 1);
    assert.ok(seenByEvaluator[0]!.includes(ECG_TEXT));
    assert.ok(seenByEvaluator[0]!.includes(TROPONIN_TEXT));
  });
});
