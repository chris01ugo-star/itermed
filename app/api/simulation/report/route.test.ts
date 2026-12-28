/** Un solo report per sessione (M12) e un solo worker proprietario (M13). */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { Prisma } from "@prisma/client";

type Row = Record<string, unknown> & { id: string; status: string; liveSessionId: string | null; updatedAt: Date };
type Where = { id?: string; userId?: string; workerToken?: string; status?: string; OR?: Array<{ status: string; updatedAt?: { lt: Date } }> };

const state = { rows: [] as Row[], scheduled: [] as string[] };
const tick = () => new Promise((resolve) => setImmediate(resolve));

function matches(row: Row, where: Where): boolean {
  if (where.id && row.id !== where.id) return false;
  if (where.userId && row.userId !== where.userId) return false;
  if (where.workerToken && row.workerToken !== where.workerToken) return false;
  if (where.status && row.status !== where.status) return false;
  if (!where.OR) return true;
  return where.OR.some((option) => row.status === option.status && (!option.updatedAt || row.updatedAt < option.updatedAt.lt));
}

mock.module("@/lib/api-session", {
  namedExports: { getSessionUserId: async () => "user-1", unauthorizedJson: () => Response.json({}, { status: 401 }) },
});
mock.module("@/lib/security/rate-limit", { namedExports: { enforceRateLimit: async () => null } });
mock.module("@/lib/access", {
  namedExports: { authorizeSimulationAction: async ({ sessionId }: { sessionId?: string }) => ({ ok: true, liveSessionId: sessionId }) },
});
mock.module("@/lib/billing/user-billing", { namedExports: { getUserBillingProfile: async () => ({}) } });
mock.module("@/lib/billing/access-gate", {
  namedExports: { assertCanStartSimulation: () => ({ allowed: true }), gateToResponse: () => Response.json({}, { status: 402 }) },
});
mock.module("@/lib/billing/daily-sim-quota", {
  namedExports: { countSimulationsStartedToday: async () => 0, countSimulationsStartedAllTime: async () => 0 },
});
mock.module("@/lib/cases/ensure-registered-case", {
  namedExports: { ensureRegisteredCaseInDb: async () => ({ id: "car-f01" }), findClinicalCaseForSimulation: async () => null },
});
mock.module("@/lib/services/simulation-report-scheduler", {
  namedExports: {
    buildJobQueueRawTrace: (payload: unknown) => ({ jobQueue: payload }),
    scheduleSimulationReportJob: async ({ reportId }: { reportId: string }) => void state.scheduled.push(reportId),
  },
});
mock.module("@/lib/prisma", {
  namedExports: {
    prisma: {
      caseSession: { update: async () => ({}) },
      sessionReport: {
        findUnique: async ({ where }: { where: { liveSessionId: string } }) => {
          const found = state.rows.find((row) => row.liveSessionId === where.liveSessionId) ?? null;
          await tick();
          return found;
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          await tick();
          if (data.liveSessionId && state.rows.some((row) => row.liveSessionId === data.liveSessionId)) {
            throw new Prisma.PrismaClientKnownRequestError("Unique constraint", { code: "P2002", clientVersion: "test" });
          }
          const row = { ...data, id: `r${state.rows.length + 1}`, updatedAt: new Date() } as Row;
          state.rows.push(row);
          return row;
        },
        updateMany: async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
          const hits = state.rows.filter((row) => matches(row, where));
          for (const row of hits) Object.assign(row, data, { updatedAt: new Date() });
          return { count: hits.length };
        },
      },
    },
  },
});

let POST: (req: Request) => Promise<Response>;
let lease: typeof import("@/lib/services/simulation-report-lease");
const call = async (sessionId?: string) => {
  const res = await POST(
    new Request("http://localhost/api/simulation/report", {
      method: "POST",
      body: JSON.stringify({ caseId: "car-f01", ...(sessionId ? { sessionId } : {}) }),
    }),
  );
  return { status: res.status, body: (await res.json()) as { reportId: string; status: string } };
};

before(async () => {
  ({ POST } = await import("./route"));
  lease = await import("@/lib/services/simulation-report-lease");
});
beforeEach(() => {
  state.rows = [];
  state.scheduled = [];
});

describe("one report per session (M12)", () => {
  it("a double click and a refresh share one report and one job", async () => {
    const both = await Promise.all([call("s1"), call("s1"), call("s1")]);
    const later = await call("s1");
    assert.deepEqual(both.map((item) => item.status), [202, 202, 202]);
    assert.equal(new Set([...both, later].map((item) => item.body.reportId)).size, 1);
    assert.equal(state.rows.length, 1);
    assert.equal(state.scheduled.length, 1);
  });

  it("returns the graded or partial report instead of grading again", async () => {
    await call("s1");
    state.rows[0]!.status = "COMPLETED";
    assert.equal((await call("s1")).body.status, "COMPLETED");
    Object.assign(state.rows[0]!, {
      status: "FAILED",
      rawTrace: { reportStatus: "PARTIAL", failedPillars: ["legal"], jobQueue: { evaluationChatHistory: [] } },
    });
    assert.equal((await call("s1")).body.status, "PARTIAL");
    assert.equal(state.scheduled.length, 1);
  });

  it("restarts a failed report on the same row, once", async () => {
    await call("s1");
    state.rows[0]!.status = "FAILED";
    await Promise.all([call("s1"), call("s1")]);
    assert.equal(state.rows.length, 1);
    assert.equal(state.rows[0]!.status, "PENDING");
    assert.equal(state.scheduled.length, 2);
  });

  it("different sessions, and reports without a session, stay separate", async () => {
    await call("s1");
    await call("s2");
    await call();
    await call();
    assert.equal(state.rows.length, 4);
  });
});

describe("worker lease (M13)", () => {
  it("only one worker takes the job", async () => {
    const { body } = await call("s1");
    const claims = await Promise.all([1, 2, 3].map(() => lease.claimSimulationReportJob(body.reportId)));
    assert.equal(claims.filter(Boolean).length, 1);
  });

  it("a slow job never overwrites a more recent attempt", async () => {
    const { body } = await call("s1");
    const slow = (await lease.claimSimulationReportJob(body.reportId))!;
    state.rows[0]!.updatedAt = new Date(Date.now() - lease.REPORT_PROCESSING_STALE_MS - 1000);
    const recent = (await lease.claimSimulationReportJob(body.reportId))!;
    assert.notEqual(slow.workerToken, recent.workerToken);

    // Mentre il nuovo tentativo lavora, e poi quando ha finito.
    await assert.rejects(lease.writeOwnedReport(slow, { status: "COMPLETED", totalScore: 12 }), lease.ReportLeaseLostError);
    await lease.writeOwnedReport(recent, { status: "COMPLETED", totalScore: 27 });
    await assert.rejects(lease.writeOwnedReport(slow, { status: "FAILED" }), lease.ReportLeaseLostError);
    assert.equal(state.rows[0]!.status, "COMPLETED");
    assert.equal(state.rows[0]!.totalScore, 27);
  });
});
