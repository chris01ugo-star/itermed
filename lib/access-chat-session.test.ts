/**
 * Chat session access: missing caseId vs cross-case mismatch.
 *
 *   npx tsx --test lib/access-chat-session.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  accessFromLoadedSession,
  caseIdsReferToSameCase,
  caseIdsReferToSameResolvedCase,
} from "@/lib/access";

describe("accessFromLoadedSession", () => {
  it("allows an owned live session when the client omitted caseId", () => {
    const access = accessFromLoadedSession({
      userId: "user-1",
      rawSessionId: "sess-live-1",
      expectedCaseId: null,
      session: { userId: "user-1", caseId: "TUTORIAL-001" },
    });
    assert.equal(access.ok, true);
    if (access.ok) assert.equal(access.liveSessionId, "sess-live-1");
  });

  it("rejects a live session whose caseId belongs to another case", () => {
    const access = accessFromLoadedSession({
      userId: "user-1",
      rawSessionId: "sess-live-1",
      expectedCaseId: "CARDIO-003",
      session: { userId: "user-1", caseId: "TUTORIAL-001" },
    });
    assert.equal(access.ok, false);
    if (!access.ok) {
      assert.equal(access.status, 403);
      assert.equal(access.code, "FORBIDDEN_CASE");
    }
  });

  it("allows the same authored case written as slug or code", () => {
    const access = accessFromLoadedSession({
      userId: "user-1",
      rawSessionId: "sess-live-1",
      expectedCaseId: "CAR-F01",
      session: { userId: "user-1", caseId: "car-f01" },
    });
    assert.equal(access.ok, true);
  });
});

describe("case id aliases", () => {
  it("treats car-f01 and CAR-F01 as the same case", async () => {
    assert.equal(caseIdsReferToSameCase("car-f01", "CAR-F01"), true);
    assert.equal(await caseIdsReferToSameResolvedCase("CAR-F01", "car-f01"), true);
  });

  it("treats GASTRO-028 and gastro-028 as the same case", async () => {
    assert.equal(caseIdsReferToSameCase("GASTRO-028", "gastro-028"), true);
    assert.equal(await caseIdsReferToSameResolvedCase("gastro-028", "GASTRO-028"), true);
  });

  it("rejects two different cases", async () => {
    assert.equal(caseIdsReferToSameCase("GASTRO-028", "CAR-F01"), false);
    assert.equal(await caseIdsReferToSameResolvedCase("GASTRO-028", "CAR-F01"), false);
  });
});
