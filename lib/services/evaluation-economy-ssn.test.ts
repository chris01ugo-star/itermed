/**
 * Bilancio SSN: esami + farmaci.
 *
 *   npx tsx --test lib/services/evaluation-economy-ssn.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CaseExamDefinition } from "@/lib/data/cases/types";
import { computeEconomySsnScore } from "@/lib/services/evaluation-economy-ssn";

const ecg: CaseExamDefinition = {
  examId: "ecg",
  name: "ECG",
  level: "I",
  mandatory: true,
  finding: "Ritmo sinusale",
  priceEuro: 80,
};

function drug(id: string, name: string, price: number) {
  return { id, commercialName: name, activeIngredient: name, price };
}

const matrix = {
  therapyMatrix: {
    indicated: [{ id: "furosemide", label: "Furosemide", priceEuro: 4.5 }],
    inappropriate: [{ id: "amoxicillina", label: "Amoxicillina" }],
    contraindicated: [{ id: "verapamil", label: "Verapamil" }],
  },
};

describe("computeEconomySsnScore medications", () => {
  it("keeps exam-only spend when no prescriptions are present", () => {
    const result = computeEconomySsnScore({
      totalCostEuro: 100,
      budgetEuro: 200,
      orderedExams: [{ id: "ecg", name: "ECG", cost: 100 }],
      mandatoryExams: [ecg],
    });
    assert.equal(result.examSpendEuro, 100);
    assert.equal(result.medicationSpendEuro, 0);
    assert.equal(result.actualSpendEuro, 100);
    assert.equal(result.idealSpendEuro, 100);
    assert.equal(result.wasteEuro, 0);
  });

  it("adds an indicated drug to actual and ideal spend", () => {
    const result = computeEconomySsnScore({
      totalCostEuro: 100,
      budgetEuro: 200,
      orderedExams: [{ id: "ecg", name: "ECG", cost: 100 }],
      mandatoryExams: [ecg],
      baselineExamFindings: matrix,
      prescribedMedications: [drug("furosemide", "Furosemide", 12.5)],
    });
    assert.equal(result.examSpendEuro, 100);
    assert.equal(result.medicationSpendEuro, 12.5);
    assert.equal(result.actualSpendEuro, 112.5);
    assert.equal(result.idealSpendEuro, 112.5);
    assert.equal(result.wasteEuro, 0);
    assert.equal(
      result.prescriptions.virtuous.some((item) => item.name.startsWith("Furosemide")),
      true,
    );
  });

  it("counts the full cost of inappropriate and contraindicated drugs as waste", () => {
    const baseline = computeEconomySsnScore({
      totalCostEuro: 100,
      budgetEuro: 200,
      orderedExams: [{ id: "ecg", name: "ECG", cost: 100 }],
      mandatoryExams: [ecg],
      baselineExamFindings: matrix,
    });
    const result = computeEconomySsnScore({
      totalCostEuro: 100,
      budgetEuro: 200,
      orderedExams: [{ id: "ecg", name: "ECG", cost: 100 }],
      mandatoryExams: [ecg],
      baselineExamFindings: matrix,
      prescribedMedications: [drug("amoxicillina", "Amoxicillina/Acido clavulanico", 20), drug("verapamil", "Verapamil", 15)],
    });
    assert.equal(result.actualSpendEuro, 135);
    assert.equal(result.idealSpendEuro, 104.5);
    assert.equal(result.wasteEuro, 35);
    assert.ok(result.score < baseline.score);
    assert.equal(
      result.prescriptions.inappropriate.filter((item) => item.costEuro === 20 || item.costEuro === 15)
        .length,
      2,
    );
  });

  it("raises actual spend for an unclassified drug without counting it as waste", () => {
    const result = computeEconomySsnScore({
      totalCostEuro: 100,
      budgetEuro: 200,
      orderedExams: [{ id: "ecg", name: "ECG", cost: 100 }],
      mandatoryExams: [ecg],
      baselineExamFindings: matrix,
      prescribedMedications: [drug("tachipirina", "Paracetamolo", 8)],
    });
    assert.equal(result.actualSpendEuro, 108);
    assert.equal(result.idealSpendEuro, 104.5);
    assert.equal(result.wasteEuro, 0);
    assert.equal(
      result.prescriptions.inappropriate.some((item) => item.name.startsWith("Paracetamolo")),
      false,
    );
  });

  it("adds the authored price of an omitted indicated drug to ideal spend and omissions", () => {
    const result = computeEconomySsnScore({
      totalCostEuro: 100,
      budgetEuro: 200,
      orderedExams: [{ id: "ecg", name: "ECG", cost: 100 }],
      mandatoryExams: [ecg],
      baselineExamFindings: matrix,
    });
    assert.equal(result.idealSpendEuro, 104.5);
    assert.equal(result.omissionEuro, 4.5);
    assert.equal(
      result.prescriptions.omissions.some((item) => item.name === "Furosemide" && item.costEuro === 4.5),
      true,
    );
  });
});

describe("computeEconomySsnScore invasive procedures", () => {
  const angiography: CaseExamDefinition = {
    examId: "coronarografia",
    name: "Coronarografia",
    level: "II",
    mandatory: true,
    finding: "Occlusione IVA",
    priceEuro: 1800,
  };
  const order = { id: "coronarografia", name: "Coronarografia", cost: 1800 };
  const ecgOrder = { id: "ecg", name: "ECG", cost: 80 };
  const common = { budgetEuro: 200, goldStandardPath: ["ecg", "coronarografia"] };

  it("ignores an indicated costly procedure, performed or omitted", () => {
    const params = { ...common, mandatoryExams: [ecg, angiography], inappropriateExams: [] };
    const done = computeEconomySsnScore({ ...params, totalCostEuro: 1880, orderedExams: [ecgOrder, order] });
    const omitted = computeEconomySsnScore({ ...params, totalCostEuro: 80, orderedExams: [ecgOrder] });
    for (const result of [done, omitted]) {
      assert.equal(result.score, 100);
      assert.equal(result.actualSpendEuro, 80);
      assert.equal(result.idealSpendEuro, 80);
      assert.equal(result.prescriptions.omissions.length, 0);
    }
    assert.equal(done.excludedProcedureEuro, 1800);
    assert.equal(omitted.excludedProcedureEuro, 0);
  });

  it("still counts the same procedure as waste when it is not indicated", () => {
    const result = computeEconomySsnScore({
      ...common,
      goldStandardPath: ["ecg"],
      mandatoryExams: [ecg],
      inappropriateExams: [{ ...angiography, mandatory: false }],
      totalCostEuro: 1880,
      orderedExams: [ecgOrder, order],
    });
    assert.equal(result.wasteEuro, 1800);
    assert.equal(result.actualSpendEuro, 1880);
    assert.ok(result.score < 20);
  });

  it("recognises the procedure when the case names it with an alias", () => {
    const result = computeEconomySsnScore({
      ...common,
      goldStandardPath: [],
      mandatoryExams: [ecg, { ...angiography, examId: "istologia", name: "Istologia", priceEuro: 180 }],
      inappropriateExams: [],
      totalCostEuro: 260,
      orderedExams: [ecgOrder, { id: "biopsia", name: "Biopsia", cost: 180 }],
    });
    assert.equal(result.idealSpendEuro, 80);
    assert.equal(result.score, 100);
  });
});
