/**
 *   npx tsx --test lib/cases/simulation-time.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDeteriorationInstruction,
  computeElapsedMinutesFromExams,
  sumGoldStandardExamLatencies,
} from "@/lib/cases/simulation-time";

const cardio008Latencies = {
  ecg: 8,
  elettroliti: 30,
  "troponina-hs": 35,
  "pt-ptt-inr": 30,
  ecocardio: 20,
};
const cardio008Gold = ["ecg", "elettroliti", "troponina-hs", "pt-ptt-inr", "ecocardio"];

describe("deterioration clock", () => {
  it("does not fire on CARDIO-008 gold workup whose latencies exceed the authored 10 min threshold", () => {
    const elapsed = computeElapsedMinutesFromExams(cardio008Gold, cardio008Latencies);
    assert.equal(elapsed, 123);
    assert.equal(sumGoldStandardExamLatencies(cardio008Gold, cardio008Latencies), 123);
    assert.equal(
      buildDeteriorationInstruction({
        elapsedMinutes: elapsed,
        threshold: 10,
        goldStandardMet: false,
        goldStandardPath: cardio008Gold,
        examLatencies: cardio008Latencies,
        caseContext: {
          presentation: "palpitazioni, affanno e oppressione toracica",
        },
      }),
      null,
    );
  });

  it("does not fire on CAR-F02 after ECG and electrolytes", () => {
    const latencies = { ecg: 8, elettroliti: 30, ecocardio: 18 };
    const gold = ["ecg", "elettroliti", "ecocardio", "consenso-informato"];
    const elapsed = computeElapsedMinutesFromExams(["ecg", "elettroliti"], latencies);
    assert.equal(elapsed, 38);
    assert.equal(
      buildDeteriorationInstruction({
        elapsedMinutes: elapsed,
        threshold: 12,
        goldStandardMet: false,
        goldStandardPath: gold,
        examLatencies: latencies,
        caseContext: { presentation: "cardiopalmo e astenia" },
      }),
      null,
    );
  });

  it("uses a palpitation narrative instead of the fixed respiratory-failure text", () => {
    const text = buildDeteriorationInstruction({
      elapsedMinutes: 80,
      threshold: 12,
      goldStandardMet: false,
      goldStandardPath: ["ecg"],
      examLatencies: { ecg: 8, coronarografia: 40 },
      caseContext: { presentation: "cardiopalmo e battito irregolare" },
    });
    assert.ok(text);
    assert.match(text ?? "", /cardiopalmo|battito/i);
    assert.doesNotMatch(text ?? "", /SpO₂ in calo/);
  });
});
