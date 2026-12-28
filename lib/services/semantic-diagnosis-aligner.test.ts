/** Diagnosi finale a tre livelli. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyDiagnosisDeterministic } from "@/lib/services/semantic-diagnosis-aligner";
import { resolveExpectedDiagnosis } from "@/lib/services/diagnosis-check-service";

const STEMI = "STEMI anteriore acuto (occlusione tipica IVA) — Killip I";
const level = (user: string, expected: string) => classifyDiagnosisDeterministic(user, expected)?.level ?? "DA_VALUTARE";

describe("final diagnosis levels", () => {
  it("accepts the exact diagnosis and true clinical synonyms", () => {
    assert.equal(level("STEMI anteriore", STEMI), "EXACT_OR_SYNONYM");
    assert.equal(level("Infarto miocardico con sopraslivellamento del tratto ST", STEMI), "EXACT_OR_SYNONYM");
    assert.equal(level("CAP", "Polmonite acquisita in comunità"), "EXACT_OR_SYNONYM");
    assert.equal(level("fibrillazione ventricolare", "Arresto in fibrillazione ventricolare, ritmo defibrillabile"), "EXACT_OR_SYNONYM");
  });

  it("marks a correct but less specific syndrome as partial", () => {
    assert.equal(level("Sindrome coronarica acuta", "NSTEMI"), "PARTIAL_SYNDROMIC");
    assert.equal(level("Insufficienza respiratoria acuta", "Polmonite acquisita in comunità"), "PARTIAL_SYNDROMIC");
    assert.equal(level("Ictus", "Ictus ischemico"), "PARTIAL_SYNDROMIC");
  });

  it("does not accept a syndrome that does not fit the case", () => {
    assert.notEqual(level("Insufficienza respiratoria", STEMI), "PARTIAL_SYNDROMIC");
    assert.notEqual(level("Sindrome coronarica acuta", "Polmonite"), "PARTIAL_SYNDROMIC");
  });

  it("rejects empty, meaningless and wrong diagnoses", () => {
    for (const text of ["", "   ", "a", "non", "tc", "ecg", "dolore toracico", "aaaa", "123", "non so", "NSTEMI", "embolia polmonare"]) {
      assert.equal(level(text, STEMI), "WRONG_OR_EMPTY", JSON.stringify(text));
    }
  });

  it("never matches by substring", () => {
    assert.equal(level("emi", STEMI), "DA_VALUTARE");
    assert.notEqual(level("anteriore", STEMI), "EXACT_OR_SYNONYM");
    assert.equal(level("STEMI", "NSTEMI"), "WRONG_OR_EMPTY");
  });

  it("leaves a plausible unknown text to the semantic check", () => {
    assert.equal(level("Sindrome di Takotsubo", STEMI), "DA_VALUTARE");
  });
});

describe("expected diagnosis", () => {
  it("uses the diagnosis and never the management solution", () => {
    assert.equal(
      resolveExpectedDiagnosis({ registryDiagnosis: "NSTEMI", correctSolution: "ASA e coronarografia" }).expected,
      "NSTEMI",
    );
  });

  it("uses the condition when the diagnosis field holds a management note", () => {
    const resolved = resolveExpectedDiagnosis({
      registryDiagnosis: "Adrenalina dopo il terzo shock. Non si aspetta la famiglia.",
      registryCondition: "Arresto in fibrillazione ventricolare",
      correctSolution: "Shock subito.",
    });
    assert.equal(resolved.expected, "Arresto in fibrillazione ventricolare");
    assert.match(resolved.managementNote ?? "", /terzo shock/);
  });

  it("follows a complication that changed the case in progress", () => {
    assert.equal(
      resolveExpectedDiagnosis({ currentTargetCondition: "Tamponamento cardiaco", registryDiagnosis: "STEMI" }).expected,
      "Tamponamento cardiaco",
    );
  });
});
