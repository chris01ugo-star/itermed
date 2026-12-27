/**
 *   npx tsx --test lib/simulator/patient-gastro-anamnesis.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { buildPatientOpeningMessage } from "@/lib/simulator/patient-opening";
import { buildPatientSystemPrompt } from "@/lib/simulator/patient-system-prompt";

describe("GASTRO-002 anamnesis and gender", () => {
  it("keeps the 74-year-old woman on hematemesis, melena, and feminine agreement", () => {
    const file = JSON.parse(
      readFileSync(path.join(process.cwd(), "knowledge_base/gastroenterologia/cases/GASTRO-002.json"), "utf8"),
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
      physicalExam?: { summary?: string };
    };
    const profile = resolvePatientProfile(file);
    const opening = buildPatientOpeningMessage({
      chiefComplaint: profile.triageAnamnesis,
      presentation: file.presentation,
      patientPrompt: file.patientPrompt,
      clinicalStory: profile.triageAnamnesis,
      physicalExamSummary: file.physicalExam?.summary,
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
      physicalExamSummary: file.physicalExam?.summary,
    });

    assert.equal(file.id, "GASTRO-002");
    assert.equal(profile.sex, "F");
    assert.equal(profile.age, 74);
    assert.match(profile.triageAnamnesis, /vomitato sangue/);
    assert.match(profile.triageAnamnesis, /feci scure/);
    assert.match(profile.triageAnamnesis, /artrosi/);
    assert.match(opening, /vomitato sangue/);
    assert.match(opening, /feci scure/);
    assert.doesNotMatch(opening, /diarrea/i);
    assert.doesNotMatch(opening, /\b(venuto|preoccupato|stanco)\b/);
    assert.match(prompt, /Sesso: DONNA\/FEMMINA/);
    assert.match(prompt, /sono venuta/);
    assert.match(prompt, /sono preoccupata/);
    assert.match(prompt, /FATTI GIÀ NOTI AL TRIAGE \/ ANAMNESI INIZIALE/);
    assert.match(prompt, /ha vomitato sangue e ha feci scure/);
    assert.match(prompt, /farmaci per l'artrosi/);
    assert.match(prompt, /Non negare e non contraddire/);
    assert.doesNotMatch(prompt, /per esempio diarrea/);
    assert.doesNotMatch(prompt, /\bdiarrea\b/i);
    assert.doesNotMatch(prompt, /Sei lucido e orientato/);
    assert.doesNotMatch(prompt, /ti sei presentato\b/);
  });
});
