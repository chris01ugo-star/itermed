/** Errori fatali, consenso, base legale, posologia e tempi: solo fatti del registro. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { PHYSICAL_EXAM_ACTION_IDS, examIdSatisfies, isPerformableAction } from "@/lib/exam-aliases";
import { getCaseById } from "@/lib/data/cases/registry";
import { mentionsAffirmatively } from "@/lib/clinical/negation";
import { resolveCommunicationProfile } from "@/lib/services/case-communication-profile";
import { assessFatalErrors } from "@/lib/services/evaluation-killer-switch";
import { evaluateTherapyAppropriateness } from "@/lib/services/evaluation-medications";
import { classifyIncongruentExamPenalty } from "@/lib/services/exam-incongruence-penalty";
import { writtenReportForEvaluation } from "@/lib/services/evaluation-scoring";
import { computeEscAhaClinicalAccuracy } from "@/lib/services/evaluation-clinical-esc";
import { assessInformedConsent } from "@/lib/services/informed-consent-policy";
import { boundedLegalAdjustment } from "@/lib/services/legal-deterministic-base";
import { posologyIsAccepted } from "@/lib/services/posology-match";
import { buildActionTimings } from "@/lib/services/simulation-grading";
import { emptyAnalytical } from "@/lib/services/testing/simulate-profile";
import { detectMilestonesFromTurn } from "@/lib/simulator/milestone-tracker";

const VERBAL = resolveCommunicationProfile({ title: "Dolore toracico" });
const ARREST = resolveCommunicationProfile({ patientPrompt: "Sei in arresto cardiaco, senza polso." });

const missedEcg = {
  criticalActions: [{ description: "ECG a 12 derivazioni", criticalLevel: "HIGH", performed: false, feedback: "Omesso" }],
} as unknown as Parameters<typeof emptyAnalytical>[0];
const ecgCase = { mandatoryExams: [{ examId: "ecg", name: "ECG 12 derivazioni" }], inappropriateExams: [] };

describe("fatal errors proposed by the LLM", () => {
  it("drops an omission that the register disproves", () => {
    const result = assessFatalErrors(emptyAnalytical(missedEcg), { ...ecgCase, executedActionIds: ["ecg"] });
    assert.deepEqual(result.fatalErrors, []);
    assert.equal(result.comments.length, 1);
  });

  it("confirms the same omission when the exam is missing", () => {
    const result = assessFatalErrors(emptyAnalytical(missedEcg), { ...ecgCase, executedActionIds: ["emocromo"] });
    assert.match(result.fatalErrors[0]?.description ?? "", /^Omissione salvavita: ECG/);
  });

  it("never blames the student for an action the simulator does not offer", () => {
    const result = assessFatalErrors(
      emptyAnalytical({
        criticalActions: [{ description: "Intubazione con videolaringoscopio", criticalLevel: "HIGH", performed: false, feedback: "" }],
      } as unknown as Parameters<typeof emptyAnalytical>[0]),
      { mandatoryExams: [{ examId: "videolaringoscopio", name: "Intubazione con videolaringoscopio" }], executedActionIds: ["ecg"] },
    );
    assert.equal(isPerformableAction("videolaringoscopio"), false);
    assert.deepEqual(result.fatalErrors, []);
  });

  it("drops a commission or a prescription that never happened", () => {
    const result = assessFatalErrors(
      emptyAnalytical({
        fatalErrors: [{ description: "Somministrata fibrinolisi con alteplase", rationale: "" }],
        inappropriateActions: [
          { description: "Coronarografia", performed: true, penaltyWeight: 80, feedback: "", evidenceCitation: "" },
        ],
      } as unknown as Parameters<typeof emptyAnalytical>[0]),
      {
        mandatoryExams: [],
        inappropriateExams: [{ examId: "coronarografia", name: "Coronarografia", isFatal: true }],
        executedActionIds: ["ecg"],
        prescribedMedications: [],
      },
    );
    assert.deepEqual(result.fatalErrors, []);
    assert.equal(result.comments.length, 2);
  });
});

describe("negated sentences", () => {
  it("does not read a denied risk as a fatal exam", () => {
    const allowed = classifyIncongruentExamPenalty({
      name: "Angio-TC con contrasto",
      description: "Nessuna insufficienza renale: contrasto ammesso.",
    });
    const denied = classifyIncongruentExamPenalty({
      name: "Angio-TC con contrasto",
      description: "Contrasto in paziente con insufficienza renale grave.",
    });
    assert.notEqual(allowed.triggersKillerSwitch, true);
    assert.equal(denied.triggersKillerSwitch, true);
  });

  it("does not count a refused drug as given", () => {
    assert.equal(mentionsAffirmatively("Non somministro adrenalina adesso.", "adrenalina"), false);
    assert.equal(mentionsAffirmatively("Somministro adrenalina 1 mg.", "adrenalina"), true);
  });
});

describe("informed consent", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 8, minute));
  const form = (minute: number) => ({ milestoneKey: "consenso_informato", source: "user_action", detectedAt: at(minute) });
  const cath = (minute: number) => ({
    milestoneKey: "richiesto_esame_coronarografia",
    source: "exam_request",
    evidence: "coronarografia — Coronarografia",
    detectedAt: at(minute),
  });

  it("does not accept words in chat", () => {
    const chat = detectMilestonesFromTurn({ userMessage: "Mi dà il consenso informato alla procedura?" });
    assert.equal(chat.some((item) => item.milestoneKey === "consenso_informato"), false);
    const forged = { milestoneKey: "consenso_informato", source: "chat_pattern", detectedAt: at(1) };
    const result = assessInformedConsent({ milestones: [forged, cath(5)], executedExamIds: ["coronarografia"], communication: VERBAL });
    assert.equal(result.status, "MISSING");
  });

  it("needs the form before the invasive procedure", () => {
    const status = (formMinute: number) =>
      assessInformedConsent({
        milestones: [form(formMinute), cath(5)],
        executedExamIds: ["coronarografia"],
        communication: VERBAL,
      }).status;
    assert.equal(status(2), "VALID");
    assert.equal(status(9), "LATE");
  });

  it("exempts a patient in cardiac arrest", () => {
    const result = assessInformedConsent({ milestones: [cath(5)], executedExamIds: ["coronarografia"], communication: ARREST });
    assert.equal(result.status, "EXEMPT");
  });

  it("does not ask for the form when nothing invasive was done", () => {
    const result = assessInformedConsent({ milestones: [], executedExamIds: ["ecg"], communication: VERBAL });
    assert.equal(result.status, "NOT_REQUIRED");
  });
});

describe("patient able to speak", () => {
  it("reads arrest, coma and mutism from the authored cases", async () => {
    const expected = {
      "EMERG-022": "ARREST",
      "EMERG-020": "ARREST",
      "EMERG-023": "ARREST",
      "EMERG-016": "UNCONSCIOUS",
      "EMERG-024": "UNCONSCIOUS",
      "NEURO-025": "UNCONSCIOUS",
      "PSIC-010": "NON_VERBAL",
      "EMERG-006": "VERBAL",
      "EMERG-018": "VERBAL",
      "car-f01": "VERBAL",
    };
    for (const [id, state] of Object.entries(expected)) {
      const clinicalCase = await getCaseById(id);
      assert.ok(clinicalCase, id);
      assert.equal(resolveCommunicationProfile(clinicalCase).state, state, id);
    }
  });
});

describe("legal audit margin", () => {
  it("moves the verified base by at most 15 and never across the pass line", () => {
    assert.equal(boundedLegalAdjustment(100, 0), -15);
    assert.equal(boundedLegalAdjustment(45, 0), -5);
    assert.equal(boundedLegalAdjustment(30, 100), 9);
    assert.equal(boundedLegalAdjustment(80, null), 0);
  });
});

describe("drug matching", () => {
  it("compares the dose, not the wording", () => {
    assert.equal(posologyIsAccepted("300 mg per os", ["300 mg os"]), true);
    assert.equal(posologyIsAccepted("0,3 g os", ["300 mg os"]), true);
    assert.equal(posologyIsAccepted("75 mg os", ["300 mg os"]), false);
  });

  it("does not take norepinephrine for epinephrine", () => {
    const matrix = { therapyMatrix: { indicated: [{ id: "adr", label: "Adrenalina", aliases: ["adrenalina"] }] } };
    const met = (name: string) =>
      evaluateTherapyAppropriateness({
        baselineExamFindings: matrix,
        prescriptions: [{ id: "x", commercialName: name, activeIngredient: name, posology: "1 mg" }],
      }).indicatedMet;
    assert.equal(met("Adrenalina"), 1);
    assert.equal(met("Noradrenalina"), 0);
  });
});

describe("exam aliases", () => {
  it("accepts the catalog exam for the id written in the case, one way only", () => {
    assert.equal(examIdSatisfies("troponina-hs", "troponina"), true);
    assert.equal(examIdSatisfies("tc", "tc-cranio"), true);
    assert.equal(examIdSatisfies("tc-cranio", "tc"), false);
    assert.equal(examIdSatisfies("ecg", "ecocardio"), false);
  });

  it("lists exactly the maneuvers offered by the physical exam tab", () => {
    const source = readFileSync("components/simulator/PhysicalExamTab.tsx", "utf8");
    const offered = [...source.matchAll(/\{ id: "([a-z-]+)", label:/g)].map((match) => match[1]);
    assert.deepEqual([...PHYSICAL_EXAM_ACTION_IDS].sort(), [...new Set(offered)].sort());
  });
});

describe("written report", () => {
  it("accepts separators, repeated characters and short valid text", () => {
    assert.equal(writtenReportForEvaluation("Diagnosi: STEMI anteriore ......... ricovero in UTIC").invalid, false);
    assert.equal(writtenReportForEvaluation("STEMI anteriore").invalid, false);
  });

  it("still rejects filler", () => {
    for (const text of ["", "aaaaaaaaaaaaaaaaaaaaaaaa", "....................", "test test test test test test"]) {
      assert.equal(writtenReportForEvaluation(text).invalid, true, JSON.stringify(text));
    }
  });
});

describe("time-critical sequence", () => {
  const start = new Date("2026-12-01T08:00:00Z");

  it("dates each exam from the session start", () => {
    const timings = buildActionTimings({
      milestones: [
        { source: "exam_request", evidence: "ecg — ECG", detectedAt: new Date(start.getTime() + 30 * 60_000) },
        { source: "chat_pattern", evidence: "tc — TC", detectedAt: start },
      ],
      startedAt: start,
      elapsedMinutes: 60,
    });
    assert.deepEqual(timings, { ecg: 30 });
  });

  it("charges a late exam and leaves an undated one alone", () => {
    const score = (minute?: number) =>
      computeEscAhaClinicalAccuracy({
        caseId: "test",
        mandatoryExams: [{ examId: "ecg", name: "ECG", finding: "", mandatory: true, maxLatencyMinutes: 10 }],
        inappropriateExams: [],
        goldStandardPath: ["ecg"],
        executedActionIds: ["ecg"],
        ...(minute == null ? {} : { actionTimings: { ecg: minute } }),
      } as unknown as Parameters<typeof computeEscAhaClinicalAccuracy>[0]).dimensions.diagnosticSequencing.score;
    assert.equal(score(5), score());
    assert.equal(score() - score(30), 15);
  });
});
