/**
 *   npx tsx --test lib/simulator/patient-gerd-ipp.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { buildPatientOpeningMessage } from "@/lib/simulator/patient-opening";
import { buildPatientSystemPrompt } from "@/lib/simulator/patient-system-prompt";
import { extractStructuredAnamnesisTruth } from "@/lib/simulator/patientCaseContext";

describe("GASTRO-016 reflux and PPI", () => {
  it("keeps the woman on concrete reflux symptoms and self-started PPI", () => {
    const file = JSON.parse(
      readFileSync(path.join(process.cwd(), "knowledge_base/gastroenterologia/cases/GASTRO-016.json"), "utf8"),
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
      patientProfile?: unknown;
    };
    const profile = resolvePatientProfile(file);
    const truth = extractStructuredAnamnesisTruth({
      sex: profile.sex,
      pastMedicalHistory: file.pastMedicalHistory,
      presentation: file.presentation,
      script: file.patientPrompt,
      description: file.description,
      baselineExamFindings: file.baselineExamFindings,
    });
    const opening = buildPatientOpeningMessage({
      chiefComplaint: profile.triageAnamnesis,
      presentation: file.presentation,
      patientPrompt: file.patientPrompt,
      clinicalStory: profile.triageAnamnesis,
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

    assert.equal(file.id, "GASTRO-016");
    assert.equal(profile.sex, "F");
    assert.equal(profile.age, 50);
    assert.match(profile.triageAnamnesis, /bruciore/i);
    assert.match(profile.triageAnamnesis, /IPP/);
    assert.ok(truth);
    assert.doesNotMatch(truth.homeMedications, /Nessun farmaco domiciliare/);
    assert.match(truth.homeMedications, /IPP|pompa protonica|gastroprotettore/i);
    assert.match(opening, /bruciore|acidit|pompa protonica|gastroprotettore|IPP/i);
    assert.doesNotMatch(opening, /faccio fatica a spiegare/i);
    assert.match(prompt, /Sesso: DONNA\/FEMMINA/);
    assert.match(prompt, /sono venuta/);
    assert.match(prompt, /bruciore alla bocca dello stomaco/i);
    assert.match(prompt, /acidit/i);
    assert.match(prompt, /IPP|pompa protonica|gastroprotettore/i);
    assert.match(prompt, /auto-medic/i);
    assert.doesNotMatch(prompt, /Nessun farmaco domiciliare/);
    assert.doesNotMatch(prompt, /Farmaci di casa: nessun farmaco citato/);
    assert.match(prompt, /Non dire mai «non prendo farmaci»/);
    assert.match(prompt, /faccio fatica a spiegare/);
    assert.doesNotMatch(prompt, /Ho sintomi di reflusso/);
  });
});
