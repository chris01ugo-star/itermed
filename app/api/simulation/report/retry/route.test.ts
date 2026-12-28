import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

const state = {
  userId: "user-1" as string | null,
  row: null as Record<string, unknown> | null,
  scheduled: [] as Array<Record<string, unknown>>,
};
const jobQueue = {
  liveSessionId: "session-1",
  evaluationChatHistory: [],
  exams: [],
  normalizedReportText: "Referto.",
  finalDiagnosis: "STEMI",
};

mock.module("@/lib/api-session", {
  namedExports: {
    getSessionUserId: async () => state.userId,
    unauthorizedJson: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
  },
});
mock.module("@/lib/security/rate-limit", { namedExports: { enforceRateLimit: async () => null } });
mock.module("@/lib/services/simulation-report-scheduler", {
  namedExports: { scheduleSimulationReportJob: async (input: Record<string, unknown>) => void state.scheduled.push(input) },
});
mock.module("@/lib/prisma", {
  namedExports: {
    prisma: {
      sessionReport: {
        findUnique: async () => state.row,
        updateMany: async ({ where, data }: { where: { status: string }; data: Record<string, unknown> }) => {
          if (state.row?.status !== where.status) return { count: 0 };
          state.row = { ...state.row, ...data };
          return { count: 1 };
        },
      },
    },
  },
});

let POST: (req: Request) => Promise<Response>;
const call = () =>
  POST(new Request("http://localhost/api/simulation/report/retry", { method: "POST", body: JSON.stringify({ reportId: "r1" }) }));

before(async () => {
  ({ POST } = await import("./route"));
});
beforeEach(() => {
  state.userId = "user-1";
  state.scheduled = [];
  state.row = { id: "r1", userId: "user-1", caseId: "car-f01", status: "FAILED", rawTrace: { jobQueue } };
});

describe("report retry", () => {
  it("runs the saved evaluation again, once", async () => {
    assert.equal((await call()).status, 202);
    assert.equal((await call()).status, 202);
    assert.equal(state.row?.status, "PENDING");
    assert.equal(state.scheduled.length, 1);
    assert.equal(state.scheduled[0]!.finalDiagnosis, "STEMI");
    assert.equal(state.scheduled[0]!.caseId, "car-f01");
  });

  it("refuses other users, graded reports and reports without saved data", async () => {
    state.userId = null;
    assert.equal((await call()).status, 401);
    state.userId = "user-2";
    assert.equal((await call()).status, 404);
    state.userId = "user-1";
    state.row = { ...state.row, status: "COMPLETED" };
    assert.equal((await call()).status, 409);
    state.row = { ...state.row, status: "FAILED", rawTrace: {} };
    assert.equal((await call()).status, 409);
    assert.equal(state.scheduled.length, 0);
  });
});
