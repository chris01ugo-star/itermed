/**
 * Patient-facing labels must stay initials only.
 *
 *   npx tsx --test lib/cases/patient-anonymity.test.ts
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { buildSimulatorCasePayload } from "@/lib/cases/case-payload";
import {
  anonymousPatientHeader,
  exposesFullPatientName,
  patientInitials,
} from "@/lib/cases/patient-anonymity";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { buildPatientSystemPrompt } from "@/lib/simulator/patient-system-prompt";

const INITIALS = /^[A-ZÀ-Ý]\.(?:[A-ZÀ-Ý]\.)*$/;

function caseFiles(): string[] {
  const root = path.join(process.cwd(), "knowledge_base");
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".json") && full.includes(`${path.sep}cases${path.sep}`)) out.push(full);
    }
  };
  walk(root);
  return out;
}

describe("patient anonymity", () => {
  it("formats initials and the chart header", () => {
    assert.equal(patientInitials("Chiara Romano"), "C.R.");
    assert.equal(patientInitials("Paola N."), "P.N.");
    assert.equal(patientInitials("Giovanni"), "G.");
    assert.equal(
      anonymousPatientHeader({ initials: "G.R.", sex: "M", age: 64 }),
      "Paziente G.R. — Uomo, 64 anni",
    );
  });

  it("keeps knowledge-base demographics and play payloads on initials", () => {
    const files = caseFiles();
    assert.ok(files.length > 100, `catalogo troppo piccolo: ${files.length}`);
    for (const file of files) {
      const data = JSON.parse(readFileSync(file, "utf8")) as {
        id: string;
        title: string;
        description: string;
        patientPrompt?: string;
        presentation?: string;
        pastMedicalHistory?: string;
        baselineExamFindings?: { demographics?: { name?: string; age?: number; sex?: string } };
      };
      const stored = data.baselineExamFindings?.demographics?.name;
      if (stored) {
        assert.match(stored, INITIALS, `${data.id} demographics.name=${stored}`);
      }
      const profile = resolvePatientProfile(data);
      assert.match(profile.name, INITIALS, `${data.id} profile ${profile.name}`);
      const payload = buildSimulatorCasePayload({
        id: data.id,
        title: data.title,
        description: data.description,
        specialty: null,
        difficulty: "MEDIUM",
        estimatedDurationMinutes: 30,
        patientPrompt: data.patientPrompt ?? "",
        pastMedicalHistory: data.pastMedicalHistory,
        presentation: data.presentation,
        baselineExamFindings: data.baselineExamFindings ?? {},
      });
      assert.equal(exposesFullPatientName(payload.resolvedProfile.name), false, data.id);
      assert.match(payload.resolvedProfile.name, INITIALS, data.id);
      assert.doesNotMatch(payload.patientPrompt, /\bSei\s+[A-ZÀ-Ý][a-zà-ÿ'-]{2,}\b/, data.id);
      assert.doesNotMatch(
        `${payload.description}\n${payload.patientPrompt}`,
        /\b(?:Mi chiamo|Sono)\s+[A-ZÀ-Ý][a-zà-ÿ'-]{2,}\b/,
        data.id,
      );
      const visible = [
        data.description,
        data.presentation ?? "",
        data.patientPrompt ?? "",
        data.pastMedicalHistory ?? "",
        payload.description,
        payload.patientPrompt,
        payload.resolvedProfile.triageAnamnesis,
        payload.resolvedProfile.clinicalHistory,
        JSON.stringify(payload.baselineExamFindings),
      ].join("\n");
      const namedAge = visible.match(/(?:^|\n)([A-ZÀ-Ý][a-zà-ÿ'-]{2,}),\s*\d{1,3}\s*anni\b/);
      assert.equal(
        Boolean(namedAge && !/^(Uomo|Donna|Paziente|Ragazzo|Ragazza)$/.test(namedAge[1] ?? "")),
        false,
        `${data.id} keeps a full name before age: ${namedAge?.[1] ?? ""}`,
      );
      const namedLead = visible.match(/(?:^|\n)([A-ZÀ-Ý][a-zà-ÿ'-]{2,})\s+(?:si presenta|riferisce|è un|è una)\b/);
      assert.equal(
        Boolean(namedLead && !/^(Uomo|Donna|Paziente|Ragazzo|Ragazza)$/.test(namedLead[1] ?? "")),
        false,
        `${data.id} keeps a full name in the narrative: ${namedLead?.[1] ?? ""}`,
      );
    }
  });

  it("tells the patient model to answer with initials only", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "64",
      patientName: "Giovanni Rossi",
      patientSex: "M",
      chiefComplaint: "Palpitazioni",
      clinicalStory: "Giovanni Rossi, 64 anni, palpitazioni.",
      vitalSigns: "{}",
      patientStress: 10,
      trueDiagnosis: "nascosta",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: "Mi chiamo Giovanni Rossi e ho 64 anni.",
    });
    assert.match(prompt, /Nome: G\.R\./);
    assert.match(prompt, /rispondi solo con queste iniziali/);
    assert.doesNotMatch(prompt, /Giovanni|Rossi/);

    const stale = buildPatientSystemPrompt({
      patientAge: "40",
      patientName: "P.",
      patientSex: "M",
      chiefComplaint: "Trauma",
      clinicalStory: "Paolo, 40 anni, trauma toracico.",
      vitalSigns: "{}",
      patientStress: 10,
      trueDiagnosis: "nascosta",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: "Il soccorritore dice: Paolo ha 40 anni.",
      presentation: "Paolo, 40 anni, trauma toracico.",
    });
    assert.match(stale, /Nome: P\./);
    assert.doesNotMatch(stale, /\bPaolo\b/);
  });
});
