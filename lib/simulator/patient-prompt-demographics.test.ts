/**
 *   npx tsx --test lib/simulator/patient-prompt-demographics.test.ts
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { AUTHORED_CASE_REGISTRY } from "@/lib/data/cases/registry-store";
import { CAR_M01 } from "@/lib/data/cases/cardiologia/car-m01";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { buildPatientSystemPrompt } from "@/lib/simulator/patient-system-prompt";
import type { ClinicalCase } from "@/lib/data/cases/types";

type CatalogCase = {
  id: string;
  code: string;
  title: string;
  description: string;
  patientPrompt?: string | null;
  pastMedicalHistory?: string | null;
  presentation?: string | null;
  setting?: string | null;
  diagnosis?: string | null;
  condition?: string | null;
  baselineExamFindings?: unknown;
};

function walkJson(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const absolute = path.join(dir, name);
    if (statSync(absolute).isDirectory()) walkJson(absolute, out);
    else if (name.endsWith(".json") && name !== "matrix.json") {
      const rel = absolute.replace(/\\/g, "/");
      if (rel.includes("/cases/") || rel.includes("/tutorials/")) out.push(absolute);
    }
  }
  return out;
}

function fromAuthored(clinical: ClinicalCase): CatalogCase {
  return {
    id: clinical.id,
    code: clinical.code,
    title: clinical.title,
    description: clinical.description,
    patientPrompt: clinical.patientPrompt,
    pastMedicalHistory: clinical.pastMedicalHistory,
    presentation: clinical.presentation,
    setting: clinical.setting,
    diagnosis: clinical.diagnosis,
    condition: clinical.condition,
    baselineExamFindings: clinical.baselineExamFindings,
  };
}

function loadCatalog(): CatalogCase[] {
  const cases: CatalogCase[] = [];
  const seen = new Set<string>();
  for (const authored of AUTHORED_CASE_REGISTRY) {
    const mapped = fromAuthored(authored);
    cases.push(mapped);
    seen.add(mapped.id.toLowerCase());
    seen.add(mapped.code.toLowerCase());
  }
  for (const file of walkJson(path.join(process.cwd(), "knowledge_base"))) {
    const raw = JSON.parse(readFileSync(file, "utf8")) as CatalogCase;
    const id = String(raw.id || raw.code || path.basename(file, ".json"));
    const code = String(raw.code || id);
    if (seen.has(id.toLowerCase()) || seen.has(code.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    cases.push({ ...raw, id, code });
  }
  return cases;
}

function chatPrompt(file: CatalogCase): { age: number | null; sex: string | null; prompt: string; setting: string } {
  const profile = resolvePatientProfile(file);
  const prompt = buildPatientSystemPrompt({
    caseId: file.id,
    patientAge: profile.age != null ? String(profile.age) : "(non specificata)",
    patientName: profile.name,
    patientSex: profile.sex ?? "",
    chiefComplaint: profile.triageAnamnesis,
    clinicalStory: profile.triageAnamnesis,
    caseTitle: file.title,
    pastMedicalHistory: profile.clinicalHistory,
    presentation: file.presentation || profile.triageAnamnesis,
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
    knownAllergies: profile.allergies,
    baselineExamFindings: file.baselineExamFindings,
  });
  return { age: profile.age, sex: profile.sex, prompt, setting: profile.setting };
}

function identityBlock(prompt: string): string {
  const start = prompt.indexOf("IDENTITÀ E DATI ANAGRAFICI");
  const end = prompt.indexOf("SCHEDA PERSONA & VOCE DEL PAZIENTE");
  assert.ok(start >= 0, "identity block missing");
  assert.ok(end > start, "identity block is not before the persona card");
  return prompt.slice(start, end);
}

describe("patient prompt demographics", () => {
  it("puts chart age, sex, and the anagraphic answer rule in CAR-M01, CARDIO-008, and a pediatric or geriatric case", () => {
    const cardio = JSON.parse(
      readFileSync(path.join(process.cwd(), "knowledge_base/cardiologia/cases/CARDIO-008.json"), "utf8"),
    ) as CatalogCase;
    const pediatric = JSON.parse(
      readFileSync(path.join(process.cwd(), "knowledge_base/medicina_urgenza/cases/EMERG-019.json"), "utf8"),
    ) as CatalogCase;
    const geriatric = JSON.parse(
      readFileSync(path.join(process.cwd(), "knowledge_base/geriatria/cases/GERIA-001.json"), "utf8"),
    ) as CatalogCase;

    const samples = [
      { file: fromAuthored(CAR_M01), age: 66, sex: /DONNA\/FEMMINA/, lucid: true },
      { file: cardio, age: 64, sex: /UOMO\/MASCHIO/, lucid: true },
      { file: pediatric, age: 6, sex: /UOMO\/MASCHIO/, lucid: false },
      { file: geriatric, age: 82, sex: /UOMO\/MASCHIO/, lucid: false },
    ];

    for (const sample of samples) {
      const built = chatPrompt(sample.file);
      const block = identityBlock(built.prompt);
      assert.equal(built.age, sample.age, sample.file.code);
      assert.match(block, new RegExp(`Età: ${sample.age} anni`));
      assert.match(block, sample.sex);
      assert.match(block, /Identificativo:/);
      assert.match(block, /Setting di presentazione:/);
      assert.match(block, /Motivo di accesso:/);
      assert.doesNotMatch(built.prompt, /undefined/);
      assert.match(built.prompt, /IDENTITÀ E DATI ANAGRAFICI/);
      if (sample.lucid) {
        assert.match(block, /Conosci sempre la tua età/);
        assert.match(block, /Non rispondere mai «non lo so»/);
        assert.match(block, new RegExp(`Ho ${sample.age} anni`));
      } else {
        assert.match(block, /Eccezione clinica di questo caso/);
      }
    }
  });

  it("keeps the chart age in the chat prompt for every catalog case that has one", () => {
    const catalog = loadCatalog();
    assert.equal(catalog.length, 327);
    const missingChartAge: string[] = [];
    const missingPromptAge: string[] = [];
    for (const file of catalog) {
      const built = chatPrompt(file);
      const block = identityBlock(built.prompt);
      assert.match(block, /IDENTITÀ E DATI ANAGRAFICI/);
      assert.doesNotMatch(built.prompt, /\bundefined\b/);
      assert.doesNotMatch(block, /Età: undefined|Età: NaN|Età: null/);
      if (built.age == null) {
        missingChartAge.push(file.code);
        assert.match(block, /Età: non indicata in cartella/);
        continue;
      }
      if (!block.includes(`Età: ${built.age} anni`)) missingPromptAge.push(file.code);
      assert.match(block, /Sesso:/);
      assert.match(block, /Conosci sempre la tua età|Eccezione clinica di questo caso/);
    }
    assert.deepEqual(missingPromptAge, []);
    assert.equal(catalog.length - missingChartAge.length + missingChartAge.length, 327);
  });

  it("recovers the chart age when the caller passes a blank age", () => {
    const prompt = buildPatientSystemPrompt({
      caseId: "CARDIO-008",
      patientAge: "(non specificata)",
      patientSex: "M",
      chiefComplaint: "Palpitazioni",
      clinicalStory: "Uomo di 64 anni in Guardia Medica per palpitazioni.",
      caseTitle: "Uomo di 64 anni con palpitazioni e affanno",
      sourceDescription: "Uomo di 64 anni in Guardia Medica per palpitazioni improvvise.",
      presentation: "G. si presenta alla Guardia Medica.",
      setting: "GUARDIA_MEDICA",
      vitalSigns: "{}",
      patientStress: 10,
      trueDiagnosis: "",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      baselineExamFindings: { demographics: { name: "G.", age: 64, sex: "M" } },
    });
    const block = identityBlock(prompt);
    assert.match(block, /Età: 64 anni/);
    assert.match(block, /Ho 64 anni/);
    assert.doesNotMatch(block, /non indicata/);
  });
});
