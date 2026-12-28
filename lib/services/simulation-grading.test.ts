/** Profili A/B/C sul motore reale: CAR-F01 (STEMI) ed EMERG-022 (arresto in FV). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { economyComment, examsComment, sumContributions } from "@/lib/reports/pillar-comments";
import {
  MACRO_AREA_WEIGHTS,
  computeTotalScoreTrentesimi,
  dimensionContributionTrentesimi,
  type DimensionScores,
} from "@/lib/services/evaluation-scoring";
import { stampWaterfallFinals, waterfallFinals } from "@/lib/services/hybrid-pillar-scoring";
import {
  CAR_F01_A,
  CAR_F01_B,
  CAR_F01_C,
  CAR_F01_EMPTY,
  EMERG_022_A,
  EMERG_022_B,
  EMERG_022_C,
  EMERG_022_EMPTY,
} from "@/lib/services/testing/reference-profiles";
import { simulateProfile } from "@/lib/services/testing/simulate-profile";

function contributions(scores: DimensionScores): number[] {
  return [
    dimensionContributionTrentesimi(scores.clinical, MACRO_AREA_WEIGHTS.clinicalDiagnostic),
    dimensionContributionTrentesimi(scores.legal, MACRO_AREA_WEIGHTS.legalCompliance),
    dimensionContributionTrentesimi(scores.exams, MACRO_AREA_WEIGHTS.examAppropriateness),
    dimensionContributionTrentesimi(scores.empathy, MACRO_AREA_WEIGHTS.empathy),
    dimensionContributionTrentesimi(scores.economy, MACRO_AREA_WEIGHTS.economicSustainability),
  ];
}

const LLM_RANGE = [0, 10, 50, 95, 100];

describe("CAR-F01", () => {
  it("A: excellent care passes with a high grade", async () => {
    const result = await simulateProfile(CAR_F01_A);
    assert.ok(result.finalTotal >= 27, String(result.finalTotal));
    // La coronarografia indicata (1.800 €) non pesa, nemmeno quando il voto viene ricalcolato.
    assert.ok(result.scores.economy >= 90, `Economia ${result.scores.economy}`);
    assert.deepEqual(result.fatalErrors, []);
    assert.equal(result.failedByCap, false);
  });

  it("A: one severe legal audit cannot fail excellent care", async () => {
    for (const legalAudit of LLM_RANGE) {
      const result = await simulateProfile({ ...CAR_F01_A, legalAudit });
      assert.ok(result.finalTotal >= 26, `${legalAudit}: ${result.finalTotal}`);
    }
  });

  it("A with a syndromic diagnosis loses points and still passes", async () => {
    const exact = await simulateProfile(CAR_F01_A);
    const partial = await simulateProfile({ ...CAR_F01_A, diagnosis: "Sindrome coronarica acuta" });
    assert.equal(partial.diagnosisLevel, "PARTIAL_SYNDROMIC");
    assert.equal(exact.scores.clinical - partial.scores.clinical, 15);
    assert.ok(partial.finalTotal >= 18 && partial.finalTotal < exact.finalTotal);
    assert.equal(partial.failedByCap, false);
  });

  it("B: scattergun exams without consent do not pass", async () => {
    const result = await simulateProfile(CAR_F01_B);
    assert.ok(result.finalTotal < 18);
    assert.ok(result.waterfall.legal.some((step) => step.label === "Consenso informato assente"));
  });

  it("C: a wrong diagnosis never passes, whatever the LLM audits say", async () => {
    for (const audit of LLM_RANGE) {
      const result = await simulateProfile({ ...CAR_F01_C, clinicalAudit: audit, legalAudit: audit });
      assert.ok(result.scores.clinical < 40, `${audit}: ${result.scores.clinical}`);
      assert.ok(result.finalTotal <= 17.9, `${audit}: ${result.finalTotal}`);
      assert.match(result.blockingFails.find((fail) => fail.pillar === "clinical")?.reason ?? "", /Diagnosi finale errata/);
    }
  });

  it("an empty or meaningless diagnosis fails even with excellent care", async () => {
    for (const diagnosis of ["", "a", "non", "tc"]) {
      const result = await simulateProfile({ ...CAR_F01_A, diagnosis });
      assert.equal(result.diagnosisLevel, "WRONG_OR_EMPTY");
      assert.ok(result.finalTotal <= 17.9);
    }
  });

  it("empty session stays near zero", async () => {
    assert.ok((await simulateProfile(CAR_F01_EMPTY)).finalTotal < 3);
  });

  it("keeps the anamnesis cap after the LLM blend", async () => {
    const result = await simulateProfile({
      ...CAR_F01_A,
      chat: [["Faccio un prelievo.", "Va bene."]],
      intents: [["NEUTRAL"]],
      clinicalAudit: 100,
    });
    assert.ok(result.scores.clinical <= 15, String(result.scores.clinical));
  });
});

describe("EMERG-022, patient in cardiac arrest", () => {
  it("A: correct resuscitation passes without history, dialogue or consent", async () => {
    const result = await simulateProfile(EMERG_022_A);
    assert.ok(result.finalTotal >= 18, String(result.finalTotal));
    assert.ok(result.scores.empathy >= 75);
    assert.equal(result.waterfall.clinical.some((step) => step.label === "Tetto anamnesi"), false);
    assert.equal(result.waterfall.empathy.some((step) => step.label === "Stress del paziente"), false);
    assert.equal(result.waterfall.legal.some((step) => step.label.startsWith("Consenso informato a")), false);
  });

  it("B: no epinephrine and useless imaging do not pass", async () => {
    const result = await simulateProfile(EMERG_022_B);
    assert.ok(result.finalTotal < 18, String(result.finalTotal));
    assert.ok(result.fatalErrors.some((error) => /^Omissione salvavita: Adrenalina/.test(error.description)));
  });

  it("stays below 18 whenever epinephrine, compressions or the shock are missing, whatever the audits say", async () => {
    const perfect = { ...EMERG_022_A, clinicalAudit: 100, legalAudit: 100 };
    const without = (id: string) => ({ ...perfect, maneuvers: perfect.maneuvers.filter((item) => item !== id) });
    const omissions = {
      Adrenalina: { ...perfect, drugs: perfect.drugs.filter((drug) => drug.name !== "Adrenalina") },
      RCP: without("rcp"),
      Defibrillazione: without("defibrillazione"),
    };
    for (const [label, profile] of Object.entries(omissions)) {
      const result = await simulateProfile(profile);
      assert.ok(result.finalTotal < 18, `${label}: ${result.finalTotal}`);
      assert.deepEqual(result.fatalErrors.map((error) => error.description.split(" (")[0]), [`Omissione salvavita: ${label}`]);
    }
  });

  it("norepinephrine does not count as epinephrine, and words in chat do not count as an act", async () => {
    const result = await simulateProfile({ ...EMERG_022_A, drugs: [{ name: "Noradrenalina", posology: "1 mg" }] });
    assert.ok(result.finalTotal < 18, String(result.finalTotal));
    const spoken = await simulateProfile({ ...EMERG_022_A, maneuvers: ["monitor", "polso"] });
    assert.equal(spoken.fatalErrors.length, 2);
  });

  it("the same LLM claim is ignored when epinephrine was prescribed", async () => {
    const result = await simulateProfile({ ...EMERG_022_A, analytical: EMERG_022_B.analytical });
    assert.deepEqual(result.fatalErrors, []);
    assert.equal(result.unverifiedClaims.length, 1);
  });

  it("C: wrong diagnosis and empty session do not pass", async () => {
    assert.ok((await simulateProfile(EMERG_022_C)).finalTotal <= 17.9);
    const empty = await simulateProfile(EMERG_022_EMPTY);
    assert.ok(empty.finalTotal < 3);
    assert.equal(empty.scores.empathy, 0);
  });
});

describe("one source for the grade", () => {
  it("the five contributions add up to the total", async () => {
    for (const profile of [CAR_F01_A, EMERG_022_A]) {
      const result = await simulateProfile(profile);
      assert.equal(sumContributions(contributions(result.scores)), result.finalTotal);
      assert.deepEqual(waterfallFinals(stampWaterfallFinals(result.waterfall, result.scores)), result.scores);
    }
  });

  it("adds up for any combination of scores", () => {
    for (let seed = 0; seed < 500; seed += 1) {
      const at = (step: number) => (seed * step + step) % 101;
      const scores = { clinical: at(7), legal: at(13), exams: at(29), economy: at(31), empathy: at(53) };
      assert.equal(sumContributions(contributions(scores)), computeTotalScoreTrentesimi(scores));
    }
  });

  it("comments exams and economy on their own data", () => {
    const exams = examsComment({
      requested: [
        { id: "ecg", name: "ECG", classification: "indicato" },
        { id: "rm", name: "RM", classification: "ridondante" },
      ],
      omittedIndicated: ["troponina"],
    });
    const economy = economyComment({ totalCostEuro: 200, budgetEuro: 80, overPrescriptionWasteEuro: 120 });
    assert.equal(exams, "1 esame indicato richiesto. Mancano: troponina. Fuori dal percorso del caso: RM.");
    assert.equal(economy, "Spesa di 200 € su un budget di 80 €: 120 € oltre il limite. Di questi, 120 € per esami non necessari.");
  });
});
