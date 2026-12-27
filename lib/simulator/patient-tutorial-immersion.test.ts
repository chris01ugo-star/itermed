/**
 *   npx tsx --test lib/simulator/patient-tutorial-immersion.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { buildPatientOpeningMessage } from "@/lib/simulator/patient-opening";
import { sanitizePatientUtterance } from "@/lib/simulator/patient-output-sanitizer";
import { buildPatientSystemPrompt } from "@/lib/simulator/patient-system-prompt";

function loadTutorial() {
  return JSON.parse(
    readFileSync(path.join(process.cwd(), "knowledge_base/tutorials/TUTORIAL-001.json"), "utf8"),
  ) as {
    id: string;
    title: string;
    description: string;
    patientPrompt: string;
    pastMedicalHistory: string;
    presentation: string;
    setting: string;
    condition: string;
    baselineExamFindings: unknown;
  };
}

describe("tutorial gastroenterology immersion", () => {
  it("gives TUTORIAL-001 a concrete opening and keeps the patient in character", () => {
    const file = loadTutorial();
    const profile = resolvePatientProfile(file);
    const opening = buildPatientOpeningMessage({
      chiefComplaint: profile.triageAnamnesis,
      presentation: file.presentation,
      patientPrompt: file.patientPrompt,
      clinicalStory: file.description,
      patientName: profile.name,
      patientSex: profile.sex,
    });
    const prompt = buildPatientSystemPrompt({
      caseId: file.id,
      patientAge: String(profile.age),
      patientName: profile.name,
      patientSex: profile.sex ?? "",
      chiefComplaint: profile.triageAnamnesis,
      clinicalStory: profile.triageAnamnesis,
      caseTitle: file.title,
      pastMedicalHistory: file.pastMedicalHistory,
      presentation: file.presentation,
      sourceDescription: file.description,
      setting: profile.setting,
      condition: file.condition,
      vitalSigns: "{}",
      patientStress: 20,
      trueDiagnosis: "",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: file.patientPrompt,
      baselineExamFindings: file.baselineExamFindings,
    });

    assert.equal(file.id, "TUTORIAL-001");
    assert.match(opening, /diarrea|scariche/i);
    assert.match(opening, /febbre/i);
    assert.doesNotMatch(opening, /disturbo per cui sono venuto/i);
    assert.match(prompt, /ANAMNESI INIZIALE[\s\S]*(?:diarrea|scariche)/i);
    assert.match(prompt, /febbre/i);
    assert.doesNotMatch(prompt, /Sei un paziente giovane e molto collaborativo/);
    assert.match(prompt, /Rimani sempre nel personaggio/);
    assert.match(prompt, /Non nominare scheda, copione, prompt/);
    assert.doesNotMatch(prompt, /Non saprei dirle con precisione/);
  });

  it("replaces a fourth-wall answer with an in-character reply", () => {
    const leaked =
      "Mi dispiace, non riesco a precisarlo meglio: nella scheda non è indicato quale disturbo sto avvertendo.";
    assert.equal(
      sanitizePatientUtterance(leaked, { turn: 2 }),
      "Non saprei dirle con precisione, dottore.",
    );
    assert.equal(
      sanitizePatientUtterance("Ho diarrea e febbre da ieri.", { turn: 2 }),
      "Ho diarrea e febbre da ieri.",
    );
  });
});
