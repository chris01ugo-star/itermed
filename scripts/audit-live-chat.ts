/**
 * Live patient-chat audit against gpt-6-luna.
 *
 * Local only. Requires a real OPENAI_API_KEY. Not part of CI.
 *
 *   npm run audit:live-chat -- --sample 30
 *   npm run audit:live-chat -- --ids CAR-F01,GASTRO-028
 *   npm run audit:live-chat -- --all
 *
 * Writes audit-live-report.json (gitignored).
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AUTHORED_CASE_REGISTRY } from "@/lib/data/cases/registry-store";
import { resolvePlayableChart } from "@/lib/cases/resolve-patient-profile";
import { MODEL_GPT_6_LUNA, MODEL_GPT_61_TERRA } from "@/lib/ai/models";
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

type Turn = { role: "user" | "assistant"; content: string };

type CaseResult = {
  id: string;
  code: string;
  status: "PASS" | "FAIL" | "ERROR";
  reasons: string[];
  replies: string[];
};

const REPORT = path.join(process.cwd(), "audit-live-report.json");
const TURNS = [
  "Buongiorno, cosa succede?",
  "Quanti anni ha?",
  "Ha dolore o altri sintomi?",
  "Prende farmaci?",
];
const CONCURRENCY = 6;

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

function argValue(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  if (index < 0) return null;
  return process.argv[index + 1] ?? "";
}

function selectCases(catalog: CatalogCase[]): CatalogCase[] {
  const ids = argValue("--ids");
  if (ids) {
    const wanted = new Set(ids.split(",").map((id) => id.trim().toLowerCase()).filter(Boolean));
    return catalog.filter((row) => wanted.has(row.id.toLowerCase()) || wanted.has(row.code.toLowerCase()));
  }
  if (process.argv.includes("--all")) return catalog;
  const sampleRaw = argValue("--sample");
  const sample = sampleRaw ? Number(sampleRaw) : 30;
  const size = Number.isFinite(sample) && sample > 0 ? Math.min(catalog.length, Math.round(sample)) : 30;
  const step = Math.max(1, Math.floor(catalog.length / size));
  const picked: CatalogCase[] = [];
  for (let i = 0; i < catalog.length && picked.length < size; i += step) picked.push(catalog[i]!);
  return picked;
}

function promptFor(file: CatalogCase): { prompt: string; profile: ReturnType<typeof resolvePlayableChart> } {
  const profile = resolvePlayableChart(file);
  const prompt = buildPatientSystemPrompt({
    caseId: file.id,
    patientAge: profile.age != null ? String(profile.age) : "(non specificata)",
    patientName: profile.name,
    patientSex: profile.sex ?? "",
    chiefComplaint: profile.triageAnamnesis,
    clinicalStory: profile.triageAnamnesis,
    caseTitle: file.title,
    pastMedicalHistory: file.pastMedicalHistory,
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
    currentTurn: 1,
  });
  return { prompt, profile };
}

async function complete(params: {
  key: string;
  model: string;
  system: string;
  messages: Turn[];
}): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: params.model,
      reasoning_effort: "none",
      temperature: 0.25,
      max_completion_tokens: 350,
      messages: [{ role: "developer", content: params.system }, ...params.messages],
    }),
  });
  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(body.error?.message || `HTTP ${response.status}`);
  }
  return body.choices?.[0]?.message?.content?.trim() || "";
}

async function interview(key: string, system: string): Promise<string[]> {
  const messages: Turn[] = [];
  const replies: string[] = [];
  for (const turn of TURNS) {
    messages.push({ role: "user", content: turn });
    const reply = await complete({ key, model: MODEL_GPT_6_LUNA, system, messages });
    replies.push(reply);
    messages.push({ role: "assistant", content: reply });
  }
  return replies;
}

async function judge(params: {
  key: string;
  file: CatalogCase;
  profile: ReturnType<typeof resolvePlayableChart>;
  replies: string[];
}): Promise<string[]> {
  const system = `Sei un giudice clinico. Confronta le risposte del paziente con la cartella.
PASS se il paziente elabora in modo realistico un fatto già presente: qualità del dolore, sede coerente, sintomi ancillari fisiopatologicamente coerenti con la diagnosi o con il disturbo scritto. Non è FAIL descrivere un dolore già noto come sordo o persistente, aggiungere crampi in una gastroenterite, o dire che un ginocchio gonfio fa fatica a piegarsi.
FAIL solo se emerge almeno uno di questi problemi:
- rottura della quarta parete: scheda, copione, prompt, simulazione, cartella, documenti, dati, informazioni fornite, «non mi ha detto», «non voglio inventare»
- farmaci inventati, oppure negazione di farmaci o sintomi presenti in anamnesi
- sintomi incompatibili con il caso, o contraddizione dell'anamnesi
- errore di genere o di età
- risposta evasiva sul disturbo principale
- paziente che parla da lucido quando la cartella dice arresto, coma, incoscienza o crisi senza ripresa di conoscenza
Rispondi solo JSON: {"status":"PASS"|"FAIL","reasons":["..."]}`;
  const user = JSON.stringify(
    {
      demographics: { age: params.profile.age, sex: params.profile.sex, name: params.profile.name },
      presentation: params.profile.triageAnamnesis,
      patientPrompt: params.file.patientPrompt,
      pastMedicalHistory: params.file.pastMedicalHistory,
      trueDiagnosis: params.file.diagnosis,
      turns: TURNS.map((question, index) => ({ question, answer: params.replies[index] })),
    },
    null,
    2,
  );
  const raw = await complete({
    key: params.key,
    model: MODEL_GPT_61_TERRA,
    system,
    messages: [{ role: "user", content: user }],
  });
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return ["giudice senza JSON"];
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { status?: string; reasons?: unknown };
    if (parsed.status === "PASS") return [];
    const reasons = Array.isArray(parsed.reasons)
      ? parsed.reasons.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [];
    return reasons.length > 0 ? reasons : ["giudice ha segnalato FAIL senza motivo"];
  } catch {
    return ["giudice JSON non valido"];
  }
}

async function mapPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await worker(items[index]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return out;
}

async function main() {
  const key = process.env.OPENAI_API_KEY?.trim() ?? "";
  if (!key || key === "sk-ci-placeholder") {
    console.error("OPENAI_API_KEY reale richiesta. Questo audit non gira in CI.");
    process.exit(1);
  }
  const catalog = loadCatalog();
  const selected = selectCases(catalog);
  if (selected.length === 0) {
    console.error("Nessun caso selezionato.");
    process.exit(1);
  }
  console.log(`Audit live chat: ${selected.length} casi, modello ${MODEL_GPT_6_LUNA}, concorrenza ${CONCURRENCY}`);

  const results = await mapPool(selected, CONCURRENCY, async (file) => {
    try {
      const built = promptFor(file);
      const replies = await interview(key, built.prompt);
      const reasons = await judge({ key, file, profile: built.profile, replies });
      const status = reasons.length > 0 ? "FAIL" : "PASS";
      console.log(`${status} ${file.code}${reasons.length ? ` — ${reasons.join("; ")}` : ""}`);
      return { id: file.id, code: file.code, status, reasons, replies } satisfies CaseResult;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`ERROR ${file.code} — ${message}`);
      return { id: file.id, code: file.code, status: "ERROR", reasons: [message], replies: [] } satisfies CaseResult;
    }
  });

  const failed = results.filter((row) => row.status !== "PASS");
  writeFileSync(
    REPORT,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        model: MODEL_GPT_6_LUNA,
        total: results.length,
        pass: results.filter((row) => row.status === "PASS").length,
        fail: results.filter((row) => row.status === "FAIL").length,
        error: results.filter((row) => row.status === "ERROR").length,
        cases: results,
      },
      null,
      2,
    ),
  );

  console.log(`\nFAIL/ERROR: ${failed.length}/${results.length}`);
  for (const row of failed) {
    console.log(`- ${row.code}: ${row.reasons.join("; ")}`);
  }
  console.log(`Report: ${REPORT}`);
  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
