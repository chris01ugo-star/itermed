/**
 * Audit che va in timeout o fallisce: nuovo tentativo, poi report parziale senza voto.
 *
 *   NODE_ENV=test DEV_AUTH_BYPASS=false tsx --import ./scripts/allow-server-only.mjs --experimental-test-module-mocks --test lib/services/simulation-report-partial.test.ts
 */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { AuditTimeoutError, runAuditCall } from "@/lib/ai/audit-call";
import * as clinicalService from "@/lib/services/clinical-audit-service";
import type { ClinicalAuditResult } from "@/lib/services/clinical-audit-service";
import * as legalService from "@/lib/services/legal-audit-service";
import type { LegalAuditResult } from "@/lib/services/legal-audit-service";
import type { SimulationReportJobInput } from "@/lib/services/simulation-report-worker";

type Row = Record<string, unknown> & { status: string; rawTrace?: Record<string, unknown> };

const state = {
  row: { status: "PENDING" } as Row,
  milestones: [] as Array<Record<string, unknown>>,
  failing: null as "clinical" | "legal" | null,
  legalCalls: 0,
};

const START = new Date("2026-12-01T08:00:00Z");
const GOLD = ["ecg", "troponina-hs", "elettroliti", "creat-urea-gfr", "pt-ptt-inr", "emocromo", "ecocardio", "coronarografia"];

function updateRow(data: Record<string, unknown>) {
  state.row = { ...state.row, ...data } as Row;
  return state.row;
}

const clinicalObject: ClinicalAuditResult = {
  status: "EVALUATED",
  overallVerdict: "EXCELLENT_MANAGEMENT",
  clinicalAccuracyScore: 95,
  executiveSummary: "Condotta corretta.",
  diagnosticMatch: { userDiagnosis: "STEMI", goldDiagnosis: "STEMI", isCorrect: true, diagnosticAccuracyDescription: "" },
  therapeuticCompliance: { correctInterventions: [], omittedEssentialInterventions: [], contraindicatedOrIatrogenicActions: [] },
  timeCriticalCompliance: { wereTimeLimitsRespected: true, delayNotes: [] },
};
const legalObject: LegalAuditResult = {
  status: "EVALUATED",
  overallVerdict: "FULLY_PROTECTED",
  complianceScore: 90,
  executiveSummary: "Condotta tutelata.",
  comparativeAnalysis: [],
  uncoveredAreas: [],
  guidelineCitations: [],
};

mock.module("@/lib/services/clinical-audit-service", {
  namedExports: {
    ...clinicalService,
    runClinicalAudit: async () => {
      if (state.failing === "clinical") throw new AuditTimeoutError("clinical", 60_000);
      return clinicalObject;
    },
  },
});
mock.module("@/lib/services/legal-audit-service", {
  namedExports: {
    ...legalService,
    // Il servizio vero, con il suo secondo tentativo. Solo la chiamata al modello è finta.
    runLegalAudit: (params: Parameters<typeof legalService.runLegalAudit>[0]) =>
      legalService.runLegalAudit(params, {
        generate: async () => {
          state.legalCalls += 1;
          if (state.failing === "legal") throw new AuditTimeoutError("legal", 60_000);
          return legalObject;
        },
      }),
  },
});

mock.module("@/lib/access", { namedExports: { userCanPlayCase: async () => true } });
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
mock.module("@/lib/prisma", {
  namedExports: {
    prisma: {
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
      sessionReport: {
        update: async ({ data }: { data: Record<string, unknown> }) => updateRow(data),
        updateMany: async ({ where, data }: { where: { status?: string; OR?: Array<{ status: string }> }; data: Record<string, unknown> }) => {
          // Una riga PROCESSING appena scritta non è ancora ferma da 4 minuti.
          const allowed = where.status ? [where.status] : where.OR ? ["PENDING"] : [state.row.status];
          if (!allowed.includes(state.row.status)) return { count: 0 };
          updateRow(data);
          return { count: 1 };
        },
      },
      clinicalCase: { findUnique: async () => null },
      knowledgeBaseCase: { findUnique: async () => null },
      medicalSpecialty: { findFirst: async () => null },
      simulationMilestone: {
        findMany: async () => state.milestones,
        findUnique: async () => null,
        upsert: async () => ({}),
      },
      caseSession: {
        findUnique: async () => ({
          requestedExamIds: GOLD,
          prescribedMedications: [],
          chatHistory: [
            { role: "user", content: "Da quanto tempo ha il dolore? Ha allergie, prende farmaci?" },
            { role: "assistant", content: "Da un'ora. Ramipril." },
          ],
          clinicalSummary: "STEMI anteriore, esclusa dissezione. Avviato in emodinamica.",
          elapsedMinutes: 20,
          createdAt: START,
          failedDiagnosisAttempts: 0,
          patientStress: 30,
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
  reportId: "report-1",
  userId: "user-1",
  caseId: "car-f01",
  liveSessionId: "session-1",
  evaluationChatHistory: [],
  exams: GOLD.map((id) => ({ id, name: id, cost: 10, timeMinutes: 5 })),
  normalizedReportText: "Referto: STEMI anteriore con sopraslivellamento in V1-V4, inviato in emodinamica.",
  finalDiagnosis: "STEMI anteriore",
  requestedExamIds: GOLD,
  executedActionIds: ["informed_consent"],
  physicalExams: [],
};

let processJob: (input: SimulationReportJobInput) => Promise<void>;
let readPartial: (trace: unknown) => { failedPillars: string[] } | null;

before(async () => {
  ({ processSimulationReportJob: processJob } = await import("@/lib/services/simulation-report-worker"));
  ({ readPartialReport: readPartial } = await import("@/lib/services/simulation-report-data"));
});

beforeEach(() => {
  state.row = { status: "PENDING" };
  state.milestones = [];
  state.failing = null;
  state.legalCalls = 0;
});

describe("audit call", () => {
  it("retries a timeout and returns the second answer", async () => {
    let calls = 0;
    const value = await runAuditCall(
      "legal",
      async () => {
        calls += 1;
        if (calls === 1) return new Promise<string>(() => {});
        return "ok";
      },
      { timeoutMs: 15, baseDelayMs: 1 },
    );
    assert.equal(value, "ok");
    assert.equal(calls, 2);
  });

  it("gives up after two attempts and aborts the request", async () => {
    const signals: AbortSignal[] = [];
    await assert.rejects(
      runAuditCall(
        "clinical",
        (signal) => {
          signals.push(signal);
          return new Promise<never>(() => {});
        },
        { timeoutMs: 15, baseDelayMs: 1 },
      ),
      AuditTimeoutError,
    );
    assert.equal(signals.length, 2);
    assert.ok(signals.every((signal) => signal.aborted));
  });
});

describe("report job", () => {
  it("gives no grade when the legal audit fails, and keeps the measured pillars", async () => {
    state.failing = "legal";
    await processJob(job);
    const partial = readPartial(state.row.rawTrace);
    assert.deepEqual(partial?.failedPillars, ["legal"]);
    assert.equal(state.legalCalls, 2);
    assert.equal(state.row.status, "FAILED");
    assert.equal(state.row.totalScore, 0);
    assert.match(String(state.row.notes), /Report parziale: audit medico-legale/);
    // Nessun tetto silenzioso a 15 su Esami.
    assert.ok(Number(state.row.prescribingAppropriateness) > 15, String(state.row.prescribingAppropriateness));
    assert.deepEqual(state.row.rawTrace?.blockingFails, []);
  });

  it("gives no grade when the clinical audit fails", async () => {
    state.failing = "clinical";
    await processJob(job);
    assert.deepEqual(readPartial(state.row.rawTrace)?.failedPillars, ["clinical"]);
  });

  it("completes when only secondary audits fail, and ignores a consent claimed by the client", async () => {
    await processJob(job);
    assert.equal(state.row.status, "COMPLETED", String(state.row.notes));
    assert.equal(readPartial(state.row.rawTrace), null);
    assert.equal((state.row.rawTrace?.informedConsent as { status: string }).status, "MISSING");
    assert.equal((state.row.rawTrace?.diagnosisVerdict as { level: string }).level, "EXACT_OR_SYNONYM");
    assert.ok(Number(state.row.totalScore) > 0);
  });

  it("does not overwrite a report that another worker already closed", async () => {
    state.row = { status: "COMPLETED", totalScore: 25 };
    await processJob(job);
    assert.equal(state.row.totalScore, 25);
  });
});
