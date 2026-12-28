import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import { dialogueActionIds, examIdSatisfies, isOrderableExam, isPerformableAction } from "@/lib/exam-aliases";
import { assessFatalErrors } from "@/lib/services/evaluation-killer-switch";
import { emptyAnalytical } from "@/lib/services/testing/simulate-profile";
import { buildUnifiedSimulationTrace, formatUnifiedTraceForPrompt } from "@/lib/services/unified-simulation-trace";
import {
  EMERGENCY_COMMANDS,
  emergencyActionsFromMilestones,
  emergencyMilestoneKey,
  isEmergencyProcedure,
  mergeEmergencyActions,
} from "@/lib/simulator/emergency-commands";
import { emergencyFinding } from "@/lib/simulator/emergency-finding";

const milestones = ["rcp", "defibrillazione", "vie-aeree", "monitor"].map((id) => ({ milestoneKey: emergencyMilestoneKey(id) }));

describe("emergency commands", () => {
  it("offers compressions, shock, airway, monitor and pulse as bedside acts", () => {
    for (const id of ["rcp", "defibrillazione", "vie-aeree", "monitor", "polso"]) {
      assert.ok(EMERGENCY_COMMANDS.some((command) => command.id === id), id);
      assert.equal(isPerformableAction(id), true, id);
      assert.equal(isOrderableExam(id), false, id);
    }
    assert.equal(isEmergencyProcedure("rcp"), true);
    assert.equal(isEmergencyProcedure("polso"), false);
    assert.equal(examIdSatisfies("rcp", "defibrillazione"), false);
  });

  it("recovers from the server log what the browser lost on refresh", () => {
    const other = { milestoneKey: "emergency_inventato" };
    assert.deepEqual(emergencyActionsFromMilestones([...milestones, other]), ["rcp", "defibrillazione", "vie-aeree", "monitor"]);
    const merged = mergeEmergencyActions([{ id: "rcp", name: "RCP", finding: "Reperto del caso." }], milestones);
    assert.deepEqual(merged.map((item) => item.id), ["rcp", "defibrillazione", "vie-aeree", "monitor"]);
    assert.equal(merged[0]!.finding, "Reperto del caso.");
  });

  it("keeps procedures apart from the physical exam in the trace", () => {
    const trace = buildUnifiedSimulationTrace({ chatHistory: [], physicalExams: mergeEmergencyActions([], milestones) });
    assert.deepEqual(trace.physicalExams.map((item) => item.id), ["monitor"]);
    assert.deepEqual(trace.emergencyActions.map((item) => item.id), ["rcp", "defibrillazione", "vie-aeree"]);
    assert.match(formatUnifiedTraceForPrompt(trace), /PROCEDURE DI EMERGENZA[^\n]*\n- RCP/);
  });

  it("reads the finding written in the case", async () => {
    const arrest = (await getCaseRegistry()).find((item) => item.id === "EMERG-022")!;
    const pulse = EMERGENCY_COMMANDS.find((command) => command.id === "polso")!;
    assert.equal(emergencyFinding(pulse, arrest.baselineExamFindings), "Polso centrale assente.");
  });

  it("counts the interview only after a real exchange", () => {
    const turn = (content: string) => ({ role: "user", content });
    assert.deepEqual(dialogueActionIds([turn("Come sta?")]), []);
    assert.deepEqual(dialogueActionIds([turn("Come sta?"), turn("Da quando?"), turn("Capisco.")]), ["colloquio"]);
  });
});

describe("cardiac arrest rules in the catalog", () => {
  it("every arrest case asks for compressions and epinephrine, and never forbids what it asks", async () => {
    const cases = await getCaseRegistry();
    for (const [id, labels] of Object.entries({
      "EMERG-020": ["RCP", "Adrenalina"],
      "EMERG-022": ["RCP", "Defibrillazione", "Adrenalina"],
      "EMERG-023": ["RCP", "Defibrillazione", "Adrenalina"],
    })) {
      const item = cases.find((candidate) => candidate.id === id)!;
      const { fatalErrors } = assessFatalErrors(emptyAnalytical(), {
        baselineExamFindings: item.baselineExamFindings,
        executedActionIds: ["monitor"],
        prescribedMedications: [],
      });
      assert.deepEqual(
        fatalErrors.map((error) => error.description.replace("Omissione salvavita: ", "").split(" (")[0]),
        labels,
        id,
      );
      const matrix = (item.baselineExamFindings as { therapyMatrix: { contraindicated: Array<{ label: string }> } }).therapyMatrix;
      assert.equal(matrix.contraindicated.some((drug) => /adrenalina/i.test(drug.label)), false, id);
    }
  });
});
