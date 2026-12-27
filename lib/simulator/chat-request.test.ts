/**
 * Turn-1 patient chat payload.
 *
 *   npx tsx --test lib/simulator/chat-request.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPatientChatRequestBody } from "@/lib/simulator/chat-request";

describe("buildPatientChatRequestBody", () => {
  it("keeps caseId and chart fields on the turn-1 body even when useChat passes no requestBody", () => {
    const body = buildPatientChatRequestBody({
      caseId: "TUTORIAL-001",
      casePrompt: "Sei un uomo di 58 anni.",
      patientAge: 58,
      patientSex: "M",
      patientName: "P.R.",
      chiefComplaint: "Dolore al petto",
      vitalSigns: { spo2: 98 },
      abnormalExams: [],
      sessionId: "sess-live-1",
      patientStressBefore: 10,
      patientStress: 12,
      requestedExamIds: [],
      messages: [{ role: "user", content: "Buongiorno, cosa la porta qui?" }],
    });

    assert.equal(body.caseId, "TUTORIAL-001");
    assert.equal(body.sessionId, "sess-live-1");
    assert.equal(body.patientName, "P.R.");
    assert.deepEqual(body.messages, [
      { role: "user", content: "Buongiorno, cosa la porta qui?" },
    ]);
  });

  it("drops offline registry session tokens", () => {
    const body = buildPatientChatRequestBody({
      caseId: "TUTORIAL-001",
      sessionId: "registry_TUTORIAL-001",
      messages: [{ role: "user", content: "Buongiorno" }],
    });
    assert.equal(body.caseId, "TUTORIAL-001");
    assert.equal("sessionId" in body, false);
  });
});
