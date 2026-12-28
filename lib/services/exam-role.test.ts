import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CaseExamDefinition } from "@/lib/data/cases/types";
import { computeEconomySsnScore } from "@/lib/services/evaluation-economy-ssn";
import { computeAppropriatenessScore } from "@/lib/services/evaluation-scoring";
import { classifyExamRole, examRoleRules } from "@/lib/services/exam-role";
import { buildUnifiedSimulationTrace } from "@/lib/services/unified-simulation-trace";

const exam = (examId: string, extra: Partial<CaseExamDefinition> = {}): CaseExamDefinition => ({
  examId, name: examId, level: "I", mandatory: true, finding: "", priceEuro: 10, ...extra,
});
const scenario = {
  mandatoryExams: [exam("ecg"), exam("pannello-base", { componentExamIds: ["elettroliti", "emocromo"] })],
  goldStandardPath: ["ecg", "elettroliti"],
  inappropriateExams: [exam("rm", { mandatory: false }), exam("coronarografia", { mandatory: false, iatrogenicCritical: true })],
  baselineExamFindings: { acceptableExams: ["ves"] },
};
const order = (id: string, cost: number) => ({ id, name: id, cost, timeMinutes: 0 });
const base = [order("ecg", 11.6), order("elettroliti", 10)];

describe("one role per exam (M5)", () => {
  it("classifies every kind of request", () => {
    const rules = examRoleRules(scenario);
    const role = (id: string) => classifyExamRole(id, rules);
    assert.equal(role("ecg"), "indicato");
    assert.equal(role("emocromo"), "appropriato");
    assert.equal(role("ves"), "appropriato");
    assert.equal(role("rm"), "inappropriato");
    assert.equal(role("coronarografia"), "controindicato");
    assert.equal(role("ddimero"), "ridondante");
  });

  it("an exam shown as appropriate costs no points anywhere", () => {
    const exams = [...base, order("emocromo", 4), order("ves", 3)];
    const trace = buildUnifiedSimulationTrace({
      chatHistory: [], requestedExamIds: exams.map((item) => item.id), exams, examRules: examRoleRules(scenario),
    });
    assert.deepEqual(trace.diagnosticExams.map((item) => item.classification), ["indicato", "indicato", "appropriato", "appropriato"]);
    const result = computeAppropriatenessScore([], { ...scenario, orderedExams: exams });
    assert.equal(result.score, 100);
    assert.equal(result.breakdown.overPrescriptionCount, 0);
    const economy = computeEconomySsnScore({ ...scenario, orderedExams: exams, totalCostEuro: 28.6, budgetEuro: 100 });
    assert.equal(economy.score, 100);
    assert.equal(economy.wasteEuro, 0);
  });

  it("an exam outside the path still costs points in both pillars", () => {
    const exams = [...base, order("ddimero", 15)];
    assert.ok(computeAppropriatenessScore([], { ...scenario, orderedExams: exams }).score < 100);
    const economy = computeEconomySsnScore({ ...scenario, orderedExams: exams, totalCostEuro: 36.6, budgetEuro: 100 });
    assert.equal(economy.wasteEuro, 15);
    assert.ok(economy.score < 100);
  });

  it("a case that needs no exams rewards restraint, not an empty session", () => {
    const noExams = { mandatoryExams: [exam("visita")], goldStandardPath: ["visita"], orderedExams: [] };
    assert.equal(computeAppropriatenessScore([], { ...noExams, careDelivered: true }).score, 100);
    assert.equal(computeAppropriatenessScore([], noExams).score, 0);
  });
});
