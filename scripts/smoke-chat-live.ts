/**
 * Manual live check of the patient chat engine.
 * Run only when OPENAI_API_KEY is set. Not part of CI.
 *
 *   npx tsx scripts/smoke-chat-live.ts
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { AUTHORED_CASE_REGISTRY } from "@/lib/data/cases/registry-store";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { generatePatientResponse } from "@/lib/simulator/generatePatientResponse";

const CASE_IDS = ["TUTORIAL-001", "GASTRO-002", "CARDIO-008", "CAR-M01", "GASTRO-016"] as const;
const TURNS = ["Buongiorno, cosa succede?", "Quanti anni ha?", "Prende farmaci?"];

type SmokeCase = {
  id: string;
  title: string;
  description: string;
  patientPrompt: string;
  pastMedicalHistory: string;
  presentation: string;
  setting: string;
  condition?: string;
  baselineExamFindings?: unknown;
  patientProfile?: unknown;
  physicalExam?: { summary?: string };
};

function loadCase(id: string): SmokeCase {
  const authored = AUTHORED_CASE_REGISTRY.find((row) => row.id === id || row.code === id);
  if (authored) return authored as SmokeCase;
  const candidates = [
    path.join(process.cwd(), "knowledge_base/tutorials", `${id}.json`),
    path.join(process.cwd(), "knowledge_base/gastroenterologia/cases", `${id}.json`),
    path.join(process.cwd(), "knowledge_base/cardiologia/cases", `${id}.json`),
  ];
  for (const file of candidates) {
    try {
      return JSON.parse(readFileSync(file, "utf8")) as SmokeCase;
    } catch {
      continue;
    }
  }
  throw new Error(`Caso ${id} non trovato`);
}

async function speak(caseData: Parameters<typeof generatePatientResponse>[0]["caseData"], messages: Array<{ role: "user" | "assistant"; content: string }>) {
  const stream = await generatePatientResponse({ caseData, messages });
  return (await stream.text).trim();
}

async function main() {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    console.error("OPENAI_API_KEY assente: smoke live non eseguito.");
    process.exit(1);
  }

  for (const id of CASE_IDS) {
    const file = loadCase(id);
    const profile = resolvePatientProfile(file);
    const caseData = {
      caseId: file.id,
      patientAge: profile.age != null ? String(profile.age) : "",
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
      vitalSigns: JSON.stringify(
        file.baselineExamFindings && typeof file.baselineExamFindings === "object"
          ? (file.baselineExamFindings as { vitals?: unknown }).vitals ?? {}
          : {},
      ),
      patientStress: 20,
      trueDiagnosis: "",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: file.patientPrompt,
      baselineExamFindings: file.baselineExamFindings,
      physicalExamSummary: file.physicalExam?.summary,
      currentTurn: 1,
    };
    console.log(`\n=== ${id} · ${profile.sex ?? "sesso n/d"} · ${profile.age ?? "età n/d"} ===`);
    const messages: Array<{ role: "user" | "assistant"; content: string }> = [];
    for (const [index, turn] of TURNS.entries()) {
      messages.push({ role: "user", content: turn });
      const reply = await speak({ ...caseData, currentTurn: index + 1 }, messages);
      messages.push({ role: "assistant", content: reply });
      console.log(`Medico: ${turn}`);
      console.log(`Paziente: ${reply}`);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
