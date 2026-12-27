/**
 * POST /api/chat integration: turn-1 client payload, stream, and error mapping.
 *
 *   NODE_ENV=test DEV_AUTH_BYPASS=false tsx --import ./scripts/allow-server-only.mjs --experimental-test-module-mocks --test lib/simulator/chat-route.integration.test.ts
 */
import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { buildPatientChatRequestBody } from "@/lib/simulator/chat-request";
import { mapChatError, formatChatErrorCode } from "@/lib/simulator/chat-error";

type StreamMode = "ok" | "llm";

const state = {
  userId: "user-chat-1" as string | null,
  streamMode: "ok" as StreamMode,
  sessionCaseId: "TUTORIAL-001",
  clinicalCaseById: null as null | { id: string; title: string },
  dbThrows: false,
};

const billingProfile = {
  id: "user-chat-1",
  email: "chat-test@example.com",
  role: "ADMIN",
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  subscriptionStatus: null,
  planType: "ADMIN",
  freeTrialUsageCount: 0,
  purchasedBundleIds: [] as string[],
  isActive: true,
  freeSimulationLimit: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  firstPaidAt: null,
  stripePaymentFingerprint: null,
};

function turn1Payload(overrides?: { caseId?: string; sessionId?: string }) {
  return buildPatientChatRequestBody({
    caseId: overrides?.caseId ?? "TUTORIAL-001",
    casePrompt: "Sei un uomo di 58 anni. Hai dolore al petto.",
    patientAge: 58,
    patientSex: "M",
    patientName: "P.R.",
    chiefComplaint: "Dolore al petto da un'ora",
    vitalSigns: null,
    abnormalExams: [],
    sessionId: overrides?.sessionId ?? "sess-live-1",
    patientStressBefore: 8,
    patientStress: 10,
    requestedExamIds: [],
    messages: [{ role: "user", content: "Buongiorno, mi racconta cosa è successo?" }],
  });
}

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

mock.module("@/lib/api-session", {
  namedExports: {
    getSessionUserId: async () => state.userId,
    unauthorizedJson: () =>
      new Response(JSON.stringify({ error: "Unauthorized", code: "UNAUTHORIZED" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
  },
});

mock.module("@/lib/prisma", {
  namedExports: {
    prisma: {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $queryRaw: async () => [{ id: "sess-live-1" }],
          caseSession: {
            findUnique: async () => ({ stressTimeline: null }),
            update: async () => ({ id: "sess-live-1" }),
          },
        }),
      user: {
        findUnique: async () => {
          if (state.dbThrows) throw new Error("database unavailable");
          return billingProfile;
        },
      },
      caseSession: {
        findUnique: async () => {
          if (state.dbThrows) throw new Error("database unavailable");
          return {
            id: "sess-live-1",
            userId: "user-chat-1",
            caseId: state.sessionCaseId,
            isVariant: false,
            variantPrompt: null,
            requestedExamIds: [],
            completedGoldSteps: [],
            prescribedMedications: [],
            stressTimeline: null,
            case: {
              examLatencies: null,
              goldStandardPath: null,
              patientDeteriorationThreshold: null,
            },
          };
        },
        update: async () => ({ id: "sess-live-1" }),
      },
      clinicalCase: {
        findUnique: async (args?: { where?: { id?: string } }) => {
          const id = args?.where?.id;
          if (state.clinicalCaseById && id === state.clinicalCaseById.id) {
            return {
              id: state.clinicalCaseById.id,
              title: state.clinicalCaseById.title,
              description: "Caso clinico",
              correctSolution: null,
              pastMedicalHistory: null,
              baselineExamFindings: null,
              examLatencies: null,
              goldStandardPath: null,
              patientDeteriorationThreshold: null,
            };
          }
          return null;
        },
        findFirst: async (args?: { where?: { id?: { in?: string[] } | string } }) => {
          const wanted = args?.where?.id;
          const ids = typeof wanted === "string" ? [wanted] : wanted?.in ?? [];
          if (state.clinicalCaseById && ids.includes(state.clinicalCaseById.id)) {
            return { id: state.clinicalCaseById.id, title: state.clinicalCaseById.title };
          }
          return null;
        },
        upsert: async () => ({ id: "TUTORIAL-001" }),
      },
      caseNode: {
        findFirst: async () => null,
        create: async () => ({ id: "node-1" }),
        update: async () => ({ id: "node-1" }),
      },
      knowledgeBaseCase: {
        findUnique: async () => null,
      },
      chatMessage: {
        create: async () => ({ id: "msg-1" }),
      },
    },
  },
});

mock.module("@/lib/simulator/generatePatientResponse", {
  namedExports: {
    generatePatientResponse: async () => {
      if (state.streamMode === "llm") {
        throw new Error("provider unavailable");
      }
      return {
        toDataStreamResponse: () =>
          new Response("0:\"Buongiorno\"\n", {
            status: 200,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          }),
      };
    },
    logOpenAIStreamError: () => ({ message: "provider unavailable" }),
  },
});

describe("POST /api/chat turn 1", () => {
  let POST: (req: Request) => Promise<Response>;

  before(async () => {
    const route = await import("@/app/api/chat/route");
    POST = route.POST;
  });

  it("streams 200 for the exact turn-1 payload built by the simulator client", async () => {
    state.userId = "user-chat-1";
    state.streamMode = "ok";
    state.dbThrows = false;
    state.sessionCaseId = "TUTORIAL-001";

    const payload = turn1Payload();
    assert.equal(payload.caseId, "TUTORIAL-001");
    assert.equal(payload.sessionId, "sess-live-1");

    const response = await POST(jsonRequest(payload));
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.match(text, /Buongiorno/);
  });

  it("returns 400 CHAT_BAD_REQUEST for invalid JSON and maps it on the client", async () => {
    state.userId = "user-chat-1";
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      }),
    );
    assert.equal(response.status, 400);
    const body = await response.text();
    const parsed = JSON.parse(body) as { code: string };
    assert.equal(parsed.code, "CHAT_BAD_REQUEST");
    const mapped = mapChatError({ status: response.status, body, message: body });
    assert.equal(mapped.kind, "bad_request");
    assert.equal(formatChatErrorCode(mapped), "[codice: 400/CHAT_BAD_REQUEST]");
    assert.doesNotMatch(mapped.message, /timeout o rete/);
  });

  it("streams 200 when the same case is sent as slug and stored as code", async () => {
    state.userId = "user-chat-1";
    state.streamMode = "ok";
    state.dbThrows = false;
    state.sessionCaseId = "car-f01";
    state.clinicalCaseById = null;

    const response = await POST(jsonRequest(turn1Payload({ caseId: "CAR-F01" })));
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.match(text, /Buongiorno/);
  });

  it("streams 200 when the session stores a Prisma cuid for the same catalog case", async () => {
    state.userId = "user-chat-1";
    state.streamMode = "ok";
    state.dbThrows = false;
    state.sessionCaseId = "clcasecuidcarf01alias01";
    state.clinicalCaseById = {
      id: "clcasecuidcarf01alias01",
      title: "Uomo 58 anni con dolore toracico oppressivo e sudorazione",
    };

    const response = await POST(jsonRequest(turn1Payload({ caseId: "car-f01" })));
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.match(text, /Buongiorno/);
    state.clinicalCaseById = null;
    state.sessionCaseId = "TUTORIAL-001";
  });

  it("returns 403 FORBIDDEN_CASE when the live session belongs to another case", async () => {
    state.userId = "user-chat-1";
    state.sessionCaseId = "CARDIO-003";
    state.streamMode = "ok";
    state.dbThrows = false;

    const response = await POST(jsonRequest(turn1Payload({ caseId: "CAR-F01" })));
    assert.equal(response.status, 403);
    const body = await response.text();
    const parsed = JSON.parse(body) as { code: string };
    assert.equal(parsed.code, "FORBIDDEN_CASE");
    const mapped = mapChatError({ status: response.status, body, message: body });
    assert.equal(mapped.kind, "forbidden_case");
    assert.equal(formatChatErrorCode(mapped), "[codice: 403/FORBIDDEN_CASE]");
    assert.doesNotMatch(mapped.message, /timeout o rete/);
  });

  it("returns 500 CHAT_INTERNAL_ERROR when the database throws", async () => {
    state.userId = "user-chat-1";
    state.sessionCaseId = "TUTORIAL-001";
    state.dbThrows = true;
    state.streamMode = "ok";

    const response = await POST(jsonRequest(turn1Payload()));
    assert.equal(response.status, 500);
    const body = await response.text();
    const parsed = JSON.parse(body) as { code: string; error: string };
    assert.equal(parsed.code, "CHAT_INTERNAL_ERROR");
    assert.doesNotMatch(parsed.error, /database unavailable|stack/i);
    const mapped = mapChatError({ status: response.status, body, message: body });
    assert.equal(mapped.kind, "internal");
    assert.equal(formatChatErrorCode(mapped), "[codice: 500/CHAT_INTERNAL_ERROR]");
    assert.doesNotMatch(mapped.message, /timeout o rete/);
    state.dbThrows = false;
  });

  it("returns 502 CHAT_LLM_ERROR when the model provider throws", async () => {
    state.userId = "user-chat-1";
    state.sessionCaseId = "TUTORIAL-001";
    state.dbThrows = false;
    state.streamMode = "llm";

    const response = await POST(jsonRequest(turn1Payload()));
    assert.equal(response.status, 502);
    const body = await response.text();
    const parsed = JSON.parse(body) as { code: string };
    assert.equal(parsed.code, "CHAT_LLM_ERROR");
    const mapped = mapChatError({ status: response.status, body, message: body });
    assert.equal(mapped.kind, "llm");
    assert.equal(formatChatErrorCode(mapped), "[codice: 502/CHAT_LLM_ERROR]");
    assert.doesNotMatch(mapped.message, /timeout o rete|provider unavailable/i);
    state.streamMode = "ok";
  });
});
