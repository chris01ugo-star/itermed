/**
 * Chat session access: missing caseId vs cross-case mismatch.
 *
 *   npx tsx --test lib/access-chat-session.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accessFromLoadedSession } from "@/lib/access";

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
});
