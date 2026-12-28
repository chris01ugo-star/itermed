/**
 * Malus di comunicazione in base allo stress finale del paziente.
 *
 *   npx tsx --test lib/services/evaluation-stress-penalty.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  communicationStressPenalty,
  computeBehavioralEmpathyScore,
} from "@/lib/services/evaluation-scoring";

describe("communicationStressPenalty", () => {
  it("applies no penalty below 50", () => {
    assert.deepEqual(communicationStressPenalty(49), {
      finalStressLevel: 49,
      stressPenalty: 0,
      criticalPatientStress: false,
    });
  });

  it("grows from 5 to 15 points between 50 and 79", () => {
    assert.equal(communicationStressPenalty(50).stressPenalty, 5);
    assert.equal(communicationStressPenalty(79).criticalPatientStress, false);
    assert.equal(communicationStressPenalty(79).stressPenalty, 15);
    for (let level = 1; level <= 100; level += 1) {
      assert.ok(communicationStressPenalty(level).stressPenalty >= communicationStressPenalty(level - 1).stressPenalty);
    }
  });

  it("subtracts 15 to 20 points and flags critical stress from 80", () => {
    const critical = communicationStressPenalty(80);
    assert.equal(critical.stressPenalty, 15);
    assert.equal(critical.criticalPatientStress, true);
    assert.equal(communicationStressPenalty(100).stressPenalty, 20);
  });
});

describe("computeBehavioralEmpathyScore stress", () => {
  it("subtracts the stress malus from the D-RIME score and keeps the floor at zero", () => {
    const calm = computeBehavioralEmpathyScore({ chatHistory: [], finalPatientStress: 20 });
    const agitated = computeBehavioralEmpathyScore({ chatHistory: [], finalPatientStress: 65 });
    const critical = computeBehavioralEmpathyScore({ chatHistory: [], finalPatientStress: 90 });

    assert.equal(agitated.score, Math.max(0, calm.score - 10));
    assert.equal(agitated.breakdown.stressPenalty, 10);
    assert.equal(agitated.breakdown.finalStressLevel, 65);
    assert.equal(agitated.breakdown.criticalPatientStress, false);

    assert.equal(critical.score, Math.max(0, calm.score - communicationStressPenalty(90).stressPenalty));
    assert.equal(critical.breakdown.stressPenalty, communicationStressPenalty(90).stressPenalty);
    assert.equal(critical.breakdown.criticalPatientStress, true);
    assert.ok(critical.score >= 0);
  });
});
