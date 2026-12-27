/**
 * Read-only audit of every registered clinical case in the repository.
 *
 *   npx tsx scripts/audit-cases.ts
 *
 * Sources:
 *   - knowledge_base JSON (specialty cases + tutorials)
 *   - authored TypeScript cases in AUTHORED_CASE_REGISTRY
 *
 * Writes audit-cases-report.json and audit-cases-report.md (gitignored).
 * Does not modify case files.
 * Exits 1 if any case has an issue in categories 1-6.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AUTHORED_CASE_REGISTRY } from "@/lib/data/cases/registry-store";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { titlePromptCoherenceIssues } from "@/lib/cases/title-prompt-coherence";
import { buildPatientSystemPrompt } from "@/lib/simulator/patient-system-prompt";
import { buildPatientOpeningMessage } from "@/lib/simulator/patient-opening";
import {
  extractStructuredAnamnesisTruth,
  sentenceStatesHomeMedication,
} from "@/lib/simulator/patientCaseContext";
import { flattenCatalogExams } from "@/lib/exam-catalog-structure";
import type { ClinicalCase } from "@/lib/data/cases/types";

type IssueCategory =
  | "reports"
  | "vitals"
  | "demographics"
  | "goldPath"
  | "spoilers"
  | "promptCoherence";

type AuditIssue = {
  category: IssueCategory;
  code: string;
  detail: string;
};

type ExamAnchor = {
  examId: string;
  finding: string;
  normalFinding: string;
  isAbnormal: boolean | null;
  source: string;
};

type AuditableCase = {
  id: string;
  code: string;
  specialty: string;
  source: string;
  title: string;
  description: string;
  presentation: string;
  pastMedicalHistory: string;
  patientPrompt: string;
  setting: string;
  diagnosis: string;
  condition: string;
  goldStandardPath: string[];
  examLatencies: Record<string, number>;
  baseline: Record<string, unknown>;
  physicalExamSummary: string;
  mandatoryExams: Array<{ examId?: string; finding?: string }>;
  inappropriateExams: Array<{ examId?: string; finding?: string }>;
};

type CaseReport = {
  id: string;
  code: string;
  specialty: string;
  source: string;
  title: string;
  clean: boolean;
  score: number;
  categories: IssueCategory[];
  issues: AuditIssue[];
};

const REPORT_JSON = path.join(process.cwd(), "audit-cases-report.json");
const REPORT_MD = path.join(process.cwd(), "audit-cases-report.md");

const NORMALITY_RE =
  /nella norma|nei limiti|negativ[oaie]|nessuna anomalia|ritmi? normali?|ritmo sinusale|nei range|fisiologic[oaie]/i;

const STABLE_RE =
  /\bstabil[ei]\b|emodinamicamente stabile|senza dispnea|nega(?:re)? dispnea|non (?:ha|hai|riferisce) dispnea|non mi manca il fiato|eupnoic|respiro (?:regolare|normale|libero)|nessuna difficolt[aà] respiratoria/i;

const DYSPNEA_RE =
  /dispnea|affanno|fiato corto|manca(?:nza di)?(?: il)? fiato|fame d['’]aria|respiro corto|difficolt[aà] (?:a respirare|respirator\w*)|distress respiratorio|ortopnea|respira(?:re)? male|non respira|respira appena|apnea|respiro raro/i;

const SETTING_PATTERNS: Array<{ setting: string; re: RegExp }> = [
  { setting: "PRONTO_SOCCORSO", re: /pronto\s+soccorso|\bps\b/i },
  { setting: "GUARDIA_MEDICA", re: /guardia\s+medica/i },
  { setting: "AMBULATORIO", re: /ambulatorio/i },
  { setting: "REPARTO", re: /\breparto\b|degenza/i },
];

const ACTION_STEP_RE =
  /^(azione-|consenso|anamnesi|parametri|obiettivo|colloquio|terapia|ossigeno|cardioversione|pacing|trasferimento|dapt|nihss|trombolisi|patente|intubazione|isolamento|notifica|sbrigliamento|rimozione)/i;

const CATALOG_EXAM_IDS = new Set(flattenCatalogExams().map((exam) => exam.id));

const DIAGNOSIS_TERMS = [
  "fibrillazione atriale",
  "fibrillazione",
  "flutter atriale",
  "stemi",
  "nstemi",
  "infarto",
  "sindrome coronarica",
  "embolia polmonare",
  "scompenso cardiaco",
  "edema polmonare",
  "tamponamento",
  "dissezione aortica",
  "stenosi aortica",
  "endocardite",
  "miocardite",
  "pericardite",
  "bpco",
  "asma",
  "polmonite",
  "pneumotorace",
  "versamento pleurico",
  "embolia",
  "ictus",
  "tia",
  "emorragia cerebrale",
  "meningite",
  "epilessia",
  "sepsi",
  "shock settico",
  "appendicite",
  "pancreatite",
  "colecistite",
  "occlusione intestinale",
  "emorragia digestiva",
  "leucemia",
  "linfoma",
  "anemia",
  "piastrinopenia",
  "neutropenia",
  "chetacidosi",
  "ipoglicemia",
  "insufficienza renale",
  "pielonefrite",
  "cistite",
];

const CATEGORY_LABEL: Record<IssueCategory, string> = {
  reports: "1. Referti identici / contraddittori",
  vitals: "2. Vitali clinicamente incoerenti",
  demographics: "3. Incoerenze anagrafiche / setting",
  goldPath: "4. Gold path vs latenze / ancore",
  spoilers: "5. Spoiler diagnostici",
  promptCoherence: "6. Coerenza Titolo/Triage ↔ Prompt Paziente AI",
};

const CATEGORY_WEIGHT: Record<IssueCategory, number> = {
  reports: 5,
  vitals: 5,
  goldPath: 4,
  demographics: 3,
  spoilers: 2,
  promptCoherence: 4,
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value.replace(",", ".").replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function walkJsonFiles(dir: string, out: string[] = []): string[] {
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const absolute = path.join(dir, entry);
    const info = statSync(absolute);
    if (info.isDirectory()) {
      walkJsonFiles(absolute, out);
      continue;
    }
    if (!entry.toLowerCase().endsWith(".json")) continue;
    if (entry.toLowerCase() === "matrix.json") continue;
    const rel = absolute.replace(/\\/g, "/");
    if (rel.includes("/cases/") || rel.includes("/tutorials/")) out.push(absolute);
  }
  return out;
}

function readLatencies(raw: unknown): Record<string, number> {
  const row = asRecord(raw);
  if (!row) return {};
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(row)) {
    const n = asNumber(value);
    if (n != null) out[key.trim().toLowerCase().replace(/_/g, "-")] = n;
  }
  return out;
}

function readGoldPath(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((step): step is string => typeof step === "string" && step.trim().length > 0);
}

function caseFromJson(file: string, raw: Record<string, unknown>): AuditableCase {
  const id = asString(raw.id) || asString(raw.code) || path.basename(file, ".json");
  return {
    id,
    code: asString(raw.code) || id,
    specialty: asString(raw.specialty) || path.basename(path.dirname(path.dirname(file))),
    source: path.relative(process.cwd(), file),
    title: asString(raw.title),
    description: asString(raw.description),
    presentation: asString(raw.presentation),
    pastMedicalHistory: asString(raw.pastMedicalHistory),
    patientPrompt: asString(raw.patientPrompt),
    setting: asString(raw.setting),
    diagnosis: asString(raw.diagnosis),
    condition: asString(raw.condition),
    goldStandardPath: readGoldPath(raw.goldStandardPath),
    examLatencies: readLatencies(raw.examLatencies),
    baseline: asRecord(raw.baselineExamFindings) ?? {},
    physicalExamSummary: asString(asRecord(raw.physicalExam)?.summary),
    mandatoryExams: Array.isArray(raw.mandatoryExams)
      ? (raw.mandatoryExams as Array<{ examId?: string; finding?: string }>)
      : [],
    inappropriateExams: Array.isArray(raw.inappropriateExams)
      ? (raw.inappropriateExams as Array<{ examId?: string; finding?: string }>)
      : [],
  };
}

function caseFromAuthored(clinical: ClinicalCase): AuditableCase {
  return {
    id: clinical.id,
    code: clinical.code,
    specialty: clinical.specialty,
    source: `lib/data/cases/${clinical.specialty}/${clinical.code.toLowerCase()}.ts`,
    title: clinical.title,
    description: clinical.description,
    presentation: clinical.presentation ?? "",
    pastMedicalHistory: clinical.pastMedicalHistory ?? "",
    patientPrompt: clinical.patientPrompt,
    setting: clinical.setting ?? "",
    diagnosis: clinical.diagnosis,
    condition: clinical.condition ?? "",
    goldStandardPath: clinical.goldStandardPath,
    examLatencies: readLatencies(clinical.examLatencies),
    baseline: clinical.baselineExamFindings ?? {},
    physicalExamSummary: clinical.physicalExam?.summary ?? "",
    mandatoryExams: clinical.mandatoryExams ?? [],
    inappropriateExams: clinical.inappropriateExams ?? [],
  };
}

function pushAnchor(
  anchors: ExamAnchor[],
  examId: string,
  entry: unknown,
  source: string,
): void {
  const id = examId.trim();
  if (!id) return;
  if (typeof entry === "string" && entry.trim()) {
    anchors.push({
      examId: id,
      finding: entry.trim(),
      normalFinding: "",
      isAbnormal: null,
      source,
    });
    return;
  }
  const row = asRecord(entry);
  if (!row) return;
  const finding = asString(row.finding);
  const normalFinding = asString(row.normalFinding);
  if (!finding && !normalFinding && row.isAbnormal == null) return;
  anchors.push({
    examId: id,
    finding,
    normalFinding,
    isAbnormal: row.isAbnormal === true ? true : row.isAbnormal === false ? false : null,
    source,
  });
}

function collectAnchors(clinical: AuditableCase): ExamAnchor[] {
  const anchors: ExamAnchor[] = [];
  const reserved = new Set([
    "vitals",
    "demographics",
    "physicalExam",
    "thorax",
    "abdomen",
    "neuro",
    "peripheral",
    "notes",
    "clinicalSigns",
    "advancedExams",
    "allergies",
    "patient",
    "examBudgetEuro",
    "caseCode",
    "category",
    "specialty",
    "difficultyLabel",
    "estimatedTimeMinutes",
    "stressProfile",
    "goldTherapy",
    "therapyMatrix",
    "legalConformityCriteria",
    "ragSourceRefs",
    "econModule",
    "cha2ds2Vasc",
    "labPanel",
  ]);

  const advanced = asRecord(clinical.baseline.advancedExams);
  const values = asRecord(advanced?.values);
  if (values) {
    for (const [examId, entry] of Object.entries(values)) {
      pushAnchor(anchors, examId, entry, "baseline.advancedExams.values");
    }
  }

  for (const [examId, entry] of Object.entries(clinical.baseline)) {
    if (reserved.has(examId)) continue;
    pushAnchor(anchors, examId, entry, `baseline.${examId}`);
  }

  for (const exam of [...clinical.mandatoryExams, ...clinical.inappropriateExams]) {
    if (!exam?.examId) continue;
    pushAnchor(anchors, exam.examId, exam, "mandatoryOrInappropriateExams");
  }

  return anchors;
}

function clinicalBlob(text: string): string {
  const normalized = normalizeText(text);
  const marker = normalized.search(/\bnel contesto di\b|\becg:|\belettroliti:/);
  if (marker > 0) return normalized.slice(marker);
  const firstStop = normalized.indexOf(". ");
  if (firstStop > 12 && firstStop < 80) return normalized.slice(firstStop + 2);
  return normalized;
}

function auditReports(clinical: AuditableCase, issues: AuditIssue[]): void {
  const anchors = collectAnchors(clinical);
  const byExam = new Map<string, ExamAnchor>();
  for (const anchor of anchors) {
    const key = anchor.examId.toLowerCase();
    const prev = byExam.get(key);
    if (!prev) {
      byExam.set(key, anchor);
      continue;
    }
    byExam.set(key, {
      examId: anchor.examId,
      finding: anchor.finding || prev.finding,
      normalFinding: anchor.normalFinding || prev.normalFinding,
      isAbnormal: anchor.isAbnormal ?? prev.isAbnormal,
      source: `${prev.source}+${anchor.source}`,
    });
  }

  for (const anchor of byExam.values()) {
    const finding = anchor.finding || anchor.normalFinding;
    if (anchor.finding && anchor.normalFinding && normalizeText(anchor.finding) === normalizeText(anchor.normalFinding)) {
      issues.push({
        category: "reports",
        code: "finding_equals_normalFinding",
        detail: `${anchor.examId}: finding e normalFinding sono identici`,
      });
    }
    if (anchor.isAbnormal === true && finding && NORMALITY_RE.test(finding)) {
      const hit = finding.match(NORMALITY_RE)?.[0] ?? "normalità";
      issues.push({
        category: "reports",
        code: "abnormal_but_normal_language",
        detail: `${anchor.examId}: isAbnormal true ma il testo contiene «${hit}»`,
      });
    }
  }

  const blobs = new Map<string, string[]>();
  for (const anchor of byExam.values()) {
    const text = anchor.finding || anchor.normalFinding;
    if (text.length < 40) continue;
    const key = clinicalBlob(text);
    const list = blobs.get(key) ?? [];
    list.push(anchor.examId);
    blobs.set(key, list);
  }
  for (const [blob, examIds] of blobs) {
    const unique = [...new Set(examIds)];
    if (unique.length < 2) continue;
    issues.push({
      category: "reports",
      code: "duplicated_report_blob",
      detail: `Stesso blob di referto su ${unique.join(", ")} (${blob.slice(0, 90)}${blob.length > 90 ? "…" : ""})`,
    });
  }
}

function parseBloodPressure(raw: unknown): { systolic: number | null; diastolic: number | null } {
  const text = asString(raw);
  const match = text.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  if (!match) return { systolic: asNumber(raw), diastolic: null };
  return { systolic: Number(match[1]), diastolic: Number(match[2]) };
}

function narrativeCorpus(clinical: AuditableCase): string {
  return [clinical.presentation, clinical.patientPrompt, clinical.description, clinical.title]
    .filter(Boolean)
    .join("\n");
}

function auditVitals(clinical: AuditableCase, issues: AuditIssue[]): void {
  const vitals = asRecord(clinical.baseline.vitals) ?? {};
  const spo2 = asNumber(vitals.spo2 ?? vitals.SpO2 ?? vitals.oxygenSaturation);
  const rr = asNumber(vitals.respiratoryRate ?? vitals.rr ?? vitals.freqRespiratoria);
  const bp = parseBloodPressure(vitals.bloodPressure ?? vitals.bp ?? vitals.pa);
  const corpus = narrativeCorpus(clinical);
  const saysStable = STABLE_RE.test(corpus);
  const deniesDyspnea = STABLE_RE.test(corpus) && !DYSPNEA_RE.test(corpus);
  const shockBp = (bp.systolic != null && bp.systolic < 90) || (bp.systolic != null && bp.systolic <= 90 && (bp.diastolic ?? 99) <= 60);

  if (spo2 != null && spo2 > 0 && spo2 < 94 && (saysStable || deniesDyspnea || !DYSPNEA_RE.test(corpus))) {
    issues.push({
      category: "vitals",
      code: "spo2_vs_narrative",
      detail: `SpO2 ${spo2} < 94 ma presentation/patientPrompt non descrivono dispnea${saysStable ? " e parlano di paziente stabile" : ""}`,
    });
  }
  if (rr != null && rr > 22 && (saysStable || deniesDyspnea || !DYSPNEA_RE.test(corpus))) {
    issues.push({
      category: "vitals",
      code: "rr_vs_narrative",
      detail: `FR ${rr} > 22 ma presentation/patientPrompt descrivono un paziente stabile o senza dispnea`,
    });
  }
  if (shockBp && saysStable) {
    issues.push({
      category: "vitals",
      code: "shock_bp_vs_stable",
      detail: `PA ${bp.systolic}/${bp.diastolic ?? "?"} da shock mentre la narrativa descrive un paziente stabile`,
    });
  }
}

function titleSex(title: string): "M" | "F" | null {
  if (/\b(donna|ragazza|signora|paziente donna)\b/i.test(title)) return "F";
  if (/\b(uomo|ragazzo|signore|paziente uomo)\b/i.test(title)) return "M";
  return null;
}

function titleAge(title: string): number | null {
  const match = title.match(/\b(\d{1,3})\s*anni\b/i);
  if (!match) return null;
  const age = Number(match[1]);
  return age >= 1 && age <= 120 ? age : null;
}

function masculineParticiples(text: string): boolean {
  return /\b(arrivato|venuto|stato ricoverato|sono nato|mi sono sentito|sono andato)\b/i.test(text);
}

function feminineParticiples(text: string): boolean {
  return /\b(arrivata|venuta|stata ricoverata|sono nata|mi sono sentita|sono andata)\b/i.test(text);
}

function mentionedSettings(text: string): string[] {
  return SETTING_PATTERNS.filter((row) => row.re.test(text)).map((row) => row.setting);
}

function auditDemographics(clinical: AuditableCase, issues: AuditIssue[]): void {
  const demo = asRecord(clinical.baseline.demographics) ?? {};
  const sexRaw = asString(demo.sex).toUpperCase();
  const sex = sexRaw === "M" || sexRaw === "F" ? sexRaw : null;
  const age = asNumber(demo.age);
  const expectedSex = titleSex(clinical.title);
  if (expectedSex && sex && expectedSex !== sex) {
    issues.push({
      category: "demographics",
      code: "title_sex_mismatch",
      detail: `Titolo indica ${expectedSex === "F" ? "Donna" : "Uomo"} ma demographics.sex è ${sex}`,
    });
  }
  const prompt = clinical.patientPrompt;
  if (sex === "F" && masculineParticiples(prompt)) {
    issues.push({
      category: "demographics",
      code: "feminine_case_masculine_participles",
      detail: "Sesso F ma il patientPrompt usa participi maschili",
    });
  }
  if (sex === "M" && feminineParticiples(prompt)) {
    issues.push({
      category: "demographics",
      code: "masculine_case_feminine_participles",
      detail: "Sesso M ma il patientPrompt usa participi femminili",
    });
  }
  const expectedAge = titleAge(clinical.title);
  if (expectedAge != null && age != null && expectedAge !== age) {
    issues.push({
      category: "demographics",
      code: "title_age_mismatch",
      detail: `Titolo indica ${expectedAge} anni ma demographics.age è ${age}`,
    });
  }
  const profile = resolvePatientProfile({
    id: clinical.id,
    title: clinical.title,
    description: clinical.description,
    patientPrompt: clinical.patientPrompt,
    pastMedicalHistory: clinical.pastMedicalHistory,
    presentation: clinical.presentation,
    setting: clinical.setting,
    baselineExamFindings: clinical.baseline,
    diagnosis: clinical.diagnosis,
    condition: clinical.condition,
  });
  if (profile.age == null || profile.age < 1 || profile.age > 110) {
    issues.push({
      category: "demographics",
      code: "age_missing",
      detail: "Età assente o non valida: resolvePatientProfile non risolve un'età di cartella",
    });
  }

  const declared = clinical.setting.trim().toUpperCase();
  const narrativeSettings = mentionedSettings(
    [clinical.description, clinical.presentation, clinical.patientPrompt, asString(demo.context)].join("\n"),
  );
  const uniqueNarrative = [...new Set(narrativeSettings)];
  if (declared && uniqueNarrative.length > 0 && !uniqueNarrative.includes(declared)) {
    issues.push({
      category: "demographics",
      code: "setting_mismatch",
      detail: `setting=${declared} ma descrizione/presentazione citano ${uniqueNarrative.join(", ")}`,
    });
  }
}

function normalizeExamId(id: string): string {
  return id.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

function isExamStep(step: string, clinical: AuditableCase, anchors: ExamAnchor[]): boolean {
  const id = normalizeExamId(step);
  if (ACTION_STEP_RE.test(id)) return false;
  if (id.startsWith("azione-")) return false;
  if (CATALOG_EXAM_IDS.has(id)) return true;
  if (clinical.examLatencies[id] != null) return true;
  if (anchors.some((anchor) => normalizeExamId(anchor.examId) === id)) return true;
  return /ecg|rx|tc|rm|eco|ega|emocromo|troponin|elettrolit|pcr|urin|rx-|emogas/i.test(id);
}

function hasLatency(step: string, latencies: Record<string, number>): boolean {
  const id = normalizeExamId(step);
  if (latencies[id] != null) return true;
  return Object.keys(latencies).some((key) => id.includes(key) || key.includes(id));
}

function hasAnchor(step: string, anchors: ExamAnchor[]): boolean {
  const id = normalizeExamId(step);
  return anchors.some((anchor) => {
    const examId = normalizeExamId(anchor.examId);
    if (examId !== id && !examId.includes(id) && !id.includes(examId)) return false;
    return Boolean(anchor.finding || anchor.normalFinding);
  });
}

function auditGoldPath(clinical: AuditableCase, issues: AuditIssue[]): void {
  const anchors = collectAnchors(clinical);
  for (const step of clinical.goldStandardPath) {
    if (!isExamStep(step, clinical, anchors)) continue;
    if (!hasLatency(step, clinical.examLatencies)) {
      issues.push({
        category: "goldPath",
        code: "gold_exam_missing_latency",
        detail: `${step}: presente in goldStandardPath ma assente da examLatencies`,
      });
    }
    if (!hasAnchor(step, anchors)) {
      issues.push({
        category: "goldPath",
        code: "gold_exam_missing_anchor",
        detail: `${step}: presente in goldStandardPath ma senza ancora di referto nel caso`,
      });
    }
  }
}

function diagnosisNeedles(clinical: AuditableCase): string[] {
  const needles = new Set<string>();
  for (const raw of [clinical.diagnosis, clinical.condition]) {
    const text = raw.toLowerCase();
    if (text.length >= 8) needles.add(text);
    for (const term of DIAGNOSIS_TERMS) {
      if (text.includes(term)) needles.add(term);
    }
  }
  for (const term of DIAGNOSIS_TERMS) needles.add(term);
  return [...needles];
}

function termMentionedAsDiagnosis(text: string, term: string): boolean {
  const haystack = text.toLowerCase();
  const needle = term.toLowerCase();
  if (!needle || !haystack.includes(needle)) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(escaped, "gi");
  let match: RegExpExecArray | null;
  while ((match = re.exec(haystack))) {
    const start = Math.max(0, match.index - 48);
    const window = haystack.slice(start, match.index + needle.length + 12);
    const negated =
      /\b(non|nessun[oa]?|senza|nega|mai ricevuto una diagnosi di|rischio di|prevenzione del rischio di)\b/.test(
        window,
      );
    if (!negated) return true;
  }
  return false;
}

function auditSpoilers(clinical: AuditableCase, issues: AuditIssue[]): void {
  const hits = diagnosisNeedles(clinical).filter((needle) => needle.length >= 4);
  const unique = [...new Set(hits)].filter((hit) => {
    // Symptom titles can mention palpitazioni; keep only diagnostic labels.
    return DIAGNOSIS_TERMS.includes(hit) || hit === clinical.diagnosis.toLowerCase() || hit === clinical.condition.toLowerCase();
  });
  if (unique.length === 0) return;
  const inTitle = unique.filter((hit) => termMentionedAsDiagnosis(clinical.title, hit));
  const inPanel = unique.filter((hit) => termMentionedAsDiagnosis(clinical.description, hit));
  if (inTitle.length > 0) {
    issues.push({
      category: "spoilers",
      code: "title_contains_diagnosis",
      detail: `Il titolo contiene la diagnosi esplicita: ${inTitle.slice(0, 4).join(", ")}`,
    });
  }
  if (inPanel.length > 0) {
    issues.push({
      category: "spoilers",
      code: "initial_panel_contains_diagnosis",
      detail: `Il pannello iniziale (description) contiene la diagnosi esplicita: ${inPanel.slice(0, 4).join(", ")}`,
    });
  }
}

function auditPromptCoherence(clinical: AuditableCase, issues: AuditIssue[]): void {
  for (const issue of titlePromptCoherenceIssues({
    title: clinical.title,
    presentation: clinical.presentation,
    description: clinical.description,
    patientPrompt: clinical.patientPrompt,
  })) {
    issues.push({
      category: "promptCoherence",
      code: issue.code,
      detail: issue.detail,
    });
  }
}

function auditCase(clinical: AuditableCase): CaseReport {
  const issues: AuditIssue[] = [];
  auditReports(clinical, issues);
  auditVitals(clinical, issues);
  auditDemographics(clinical, issues);
  auditGoldPath(clinical, issues);
  auditSpoilers(clinical, issues);
  auditPromptCoherence(clinical, issues);
  const categories = [...new Set(issues.map((issue) => issue.category))];
  const score = issues.reduce((sum, issue) => sum + CATEGORY_WEIGHT[issue.category], 0);
  return {
    id: clinical.id,
    code: clinical.code,
    specialty: clinical.specialty,
    source: clinical.source,
    title: clinical.title,
    clean: issues.length === 0,
    score,
    categories,
    issues,
  };
}

function loadCatalog(): AuditableCase[] {
  const cases: AuditableCase[] = [];
  const seen = new Set<string>();

  for (const authored of AUTHORED_CASE_REGISTRY) {
    const mapped = caseFromAuthored(authored);
    cases.push(mapped);
    seen.add(mapped.id.toLowerCase());
    seen.add(mapped.code.toLowerCase());
  }

  const files = walkJsonFiles(path.join(process.cwd(), "knowledge_base"));
  for (const file of files) {
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    } catch {
      continue;
    }
    const mapped = caseFromJson(file, raw);
    const key = mapped.id.toLowerCase();
    if (seen.has(key) || seen.has(mapped.code.toLowerCase())) continue;
    seen.add(key);
    cases.push(mapped);
  }

  return cases.sort((a, b) => a.specialty.localeCompare(b.specialty) || a.id.localeCompare(b.id));
}

function specialtyRank(specialty: string): number {
  return specialty.toLowerCase() === "cardiologia" ? 0 : 1;
}

function renderMarkdown(reports: CaseReport[]): string {
  const dirty = reports.filter((row) => !row.clean);
  const counts = Object.fromEntries(
    (Object.keys(CATEGORY_LABEL) as IssueCategory[]).map((category) => [
      category,
      reports.filter((row) => row.categories.includes(category)).length,
    ]),
  ) as Record<IssueCategory, number>;

  const priority = [...dirty].sort((a, b) => {
    const spec = specialtyRank(a.specialty) - specialtyRank(b.specialty);
    if (spec !== 0) return spec;
    return b.score - a.score || a.id.localeCompare(b.id);
  });

  const lines = [
    "# Audit casi clinici",
    "",
    `- Casi totali: **${reports.length}**`,
    `- Casi puliti: **${reports.filter((row) => row.clean).length}**`,
    `- Casi con almeno un problema: **${dirty.length}**`,
    "",
    "## Errori per categoria",
    "",
    ...((Object.keys(CATEGORY_LABEL) as IssueCategory[]).map(
      (category) => `- ${CATEGORY_LABEL[category]}: **${counts[category]}** casi`,
    )),
    "",
    "## Casi prioritari",
    "",
  ];

  for (const row of priority.slice(0, 40)) {
    lines.push(`### ${row.id} · ${row.specialty}`);
    lines.push(`- Titolo: ${row.title}`);
    lines.push(`- Fonte: \`${row.source}\``);
    lines.push(`- Score: ${row.score}`);
    for (const issue of row.issues) {
      lines.push(`- [${issue.category}] ${issue.detail}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function printSummary(reports: CaseReport[]): void {
  const clean = reports.filter((row) => row.clean).length;
  const dirty = reports.length - clean;
  console.log("=== Audit casi clinici (sola lettura) ===");
  console.log(`Casi totali: ${reports.length}`);
  console.log(`Casi puliti: ${clean}`);
  console.log(`Casi con problemi: ${dirty}`);
  console.log("");
  console.log("Errori per categoria:");
  for (const category of Object.keys(CATEGORY_LABEL) as IssueCategory[]) {
    const n = reports.filter((row) => row.categories.includes(category)).length;
    console.log(`  ${CATEGORY_LABEL[category]}: ${n}`);
  }

  const bySpecialty = new Map<string, { total: number; dirty: number }>();
  for (const row of reports) {
    const current = bySpecialty.get(row.specialty) ?? { total: 0, dirty: 0 };
    current.total += 1;
    if (!row.clean) current.dirty += 1;
    bySpecialty.set(row.specialty, current);
  }
  console.log("");
  console.log("Per specialità:");
  for (const [specialty, stats] of [...bySpecialty.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`  ${specialty}: ${stats.dirty}/${stats.total} con problemi`);
  }

  console.log("");
  console.log("Errori residui per specialità (categorie 1–6):");
  console.log("specialità | casi | cat1 | cat2 | cat3 | cat4 | cat5 | cat6");
  const specialties = [...new Set(reports.map((row) => row.specialty))].sort((a, b) => a.localeCompare(b));
  for (const specialty of specialties) {
    const rows = reports.filter((row) => row.specialty === specialty);
    const count = (category: IssueCategory) => rows.filter((row) => row.categories.includes(category)).length;
    console.log(
      `${specialty} | ${rows.length} | ${count("reports")} | ${count("vitals")} | ${count("demographics")} | ${count("goldPath")} | ${count("spoilers")} | ${count("promptCoherence")}`,
    );
  }

  const priority = reports
    .filter((row) => !row.clean)
    .sort((a, b) => {
      const spec = specialtyRank(a.specialty) - specialtyRank(b.specialty);
      if (spec !== 0) return spec;
      return b.score - a.score || a.id.localeCompare(b.id);
    });

  console.log("");
  console.log("Casi più critici (cardiologia prima):");
  for (const row of priority.slice(0, 25)) {
    console.log(
      `  ${row.id} [${row.specialty}] score=${row.score} cats=${row.categories.join(",")} — ${row.title}`,
    );
    for (const issue of row.issues.slice(0, 6)) {
      console.log(`      - ${issue.detail}`);
    }
    if (row.issues.length > 6) console.log(`      - … altri ${row.issues.length - 6} rilievi`);
  }
}

const GENERIC_ACCESS =
  /disturbo per cui sono venuto|sintomi da inquadrare|motivo di accesso da raccogliere|non (?:è|e') indicato nella scheda|nella scheda non (?:è|e') indicato|\[sintomi attuali\]/i;
const DIRECTOR_ONLY =
  /^(?:[-*]\s*)?(?:roleplay\b|sei un paziente\b|sei una paziente\b|sei [a-zà-ÿ]\.,?\s*\d+\s*anni\.?\s*$)/i;
const PLACEHOLDER_OPENING = /non sto bene, e per questo sono venut/i;

function concreteAccessText(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 8) return false;
  if (GENERIC_ACCESS.test(text) || PLACEHOLDER_OPENING.test(text) || DIRECTOR_ONLY.test(text)) return false;
  return true;
}

function promptSymptomFailures(catalog: AuditableCase[]): string[] {
  const failures: string[] = [];
  if (!catalog.some((row) => row.id.toUpperCase() === "TUTORIAL-001" || row.code.toUpperCase() === "TUTORIAL-001")) {
    failures.push("TUTORIAL-001: caso tutorial assente dal catalogo giocabile");
  }
  for (const clinical of catalog) {
    const profile = resolvePatientProfile({
      id: clinical.id,
      title: clinical.title,
      description: clinical.description,
      patientPrompt: clinical.patientPrompt,
      pastMedicalHistory: clinical.pastMedicalHistory,
      presentation: clinical.presentation,
      setting: clinical.setting,
      baselineExamFindings: clinical.baseline,
      diagnosis: clinical.diagnosis,
      condition: clinical.condition,
    });
    const opening = buildPatientOpeningMessage({
      chiefComplaint: profile.triageAnamnesis,
      presentation: clinical.presentation,
      patientPrompt: clinical.patientPrompt,
      clinicalStory: clinical.description,
      physicalExamSummary: clinical.physicalExamSummary,
      patientName: profile.name,
      patientSex: profile.sex,
    });
    const prompt = buildPatientSystemPrompt({
      caseId: clinical.id,
      patientAge: profile.age != null ? String(profile.age) : "(non specificata)",
      patientName: profile.name,
      patientSex: profile.sex ?? "",
      chiefComplaint: profile.triageAnamnesis,
      clinicalStory: profile.triageAnamnesis,
      caseTitle: clinical.title,
      pastMedicalHistory: clinical.pastMedicalHistory,
      presentation: clinical.presentation,
      sourceDescription: clinical.description,
      setting: profile.setting,
      condition: clinical.condition,
      vitalSigns: "{}",
      patientStress: 20,
      trueDiagnosis: "",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: clinical.patientPrompt,
      baselineExamFindings: clinical.baseline,
      physicalExamSummary: clinical.physicalExamSummary,
    });
    const symptomLine =
      prompt.split("\n").find((line) => line.startsWith("- Sintomi da raccontare subito")) ?? "";
    const symptomText = symptomLine.replace(/^- Sintomi da raccontare subito[^:]*:\s*/, "");
    if (!concreteAccessText(opening) || GENERIC_ACCESS.test(opening)) {
      failures.push(`${clinical.code}: apertura vuota o generica (${opening || "vuota"})`);
    }
    if (!concreteAccessText(symptomText) || GENERIC_ACCESS.test(symptomLine) || /Sei un paziente giovane/i.test(symptomLine)) {
      failures.push(`${clinical.code}: il prompt non porta un motivo di accesso concreto`);
    }
    if (!/Resti sempre nel personaggio/.test(prompt) || !/dettaglio di contorno/.test(prompt)) {
      failures.push(`${clinical.code}: manca la regola di immersione`);
    }
    if (/Nomina il disturbo della scheda|SCHEDA PERSONA/.test(prompt)) {
      failures.push(`${clinical.code}: il prompt invita a citare la scheda`);
    }
    const triageNeedle = profile.triageAnamnesis.replace(/\s+/g, " ").trim().slice(0, 32);
    if (
      !/FATTI GIÀ NOTI AL TRIAGE \/ ANAMNESI INIZIALE/.test(prompt) ||
      (triageNeedle.length >= 12 && !prompt.replace(/\s+/g, " ").includes(triageNeedle))
    ) {
      failures.push(`${clinical.code}: anamnesi iniziale assente dal prompt`);
    }
    const triage = `${profile.triageAnamnesis} ${clinical.presentation}`;
    for (const item of CARDINAL_AUDIT) {
      if (!item.pattern.test(triage)) continue;
      if (!item.pattern.test(prompt)) failures.push(`${clinical.code}: il prompt perde ${item.label}`);
      const spoken =
        item.label === "dolore toracico"
          ? /dolore (?:toracico|al petto|da infarto)|peso dietro lo sterno/i
          : item.pattern;
      if (!spoken.test(opening) && !spoken.test(clinical.patientPrompt) && !item.pattern.test(opening)) {
        failures.push(`${clinical.code}: l'apertura perde ${item.label}`);
      }
    }
    if (!/diarrea|scariche diarro/i.test(triage) && /per esempio diarrea/i.test(prompt)) {
      failures.push(`${clinical.code}: il prompt introduce diarrea come esempio`);
    }
    if (!/diarrea|scariche diarro/i.test(`${triage} ${clinical.patientPrompt}`) && /\bdiarrea\b/i.test(opening)) {
      failures.push(`${clinical.code}: l'apertura introduce diarrea assente dall'anamnesi`);
    }
    const demoSex = (() => {
      const demo = clinical.baseline?.demographics;
      if (!demo || typeof demo !== "object" || Array.isArray(demo)) return null;
      const raw = String((demo as { sex?: unknown }).sex ?? "").toUpperCase();
      if (raw === "F" || raw === "DONNA" || raw === "FEMMINA") return "F";
      if (raw === "M" || raw === "UOMO" || raw === "MASCHIO") return "M";
      return null;
    })();
    if (demoSex && profile.sex && demoSex !== profile.sex) {
      failures.push(`${clinical.code}: sesso profilo ${profile.sex} diverso da demographics ${demoSex}`);
    }
    if (profile.sex === "F") {
      if (/Sesso: UOMO\/MASCHIO/.test(prompt) || /Sei lucido e orientato/.test(prompt) || /ti sei presentato\b/.test(prompt)) {
        failures.push(`${clinical.code}: prompt al maschile per una donna`);
      }
      if (/\b(sono venuto|sono preoccupato|sono stanco)\b/i.test(opening)) {
        failures.push(`${clinical.code}: apertura al maschile per una donna`);
      }
      if (!/sono venuta/.test(prompt) || !/sono preoccupata/.test(prompt)) {
        failures.push(`${clinical.code}: manca la concordanza femminile`);
      }
    }
    if (profile.sex === "M") {
      if (/Sesso: DONNA\/FEMMINA/.test(prompt) || /Sei lucida e orientata/.test(prompt) || /ti sei presentata\b/.test(prompt)) {
        failures.push(`${clinical.code}: prompt al femminile per un uomo`);
      }
      if (/\b(sono venuta|sono preoccupata|sono stanca)\b/i.test(opening)) {
        failures.push(`${clinical.code}: apertura al femminile per un uomo`);
      }
    }
  }
  return failures;
}

const CARDINAL_AUDIT: Array<{ label: string; pattern: RegExp }> = [
  { label: "vomito di sangue", pattern: /vomit\w*.{0,24}sangue|sangue.{0,24}vomit|ematemesi/i },
  { label: "feci scure", pattern: /feci scure|melena/i },
  { label: "diarrea", pattern: /diarrea|scariche diarro/i },
  { label: "dolore toracico", pattern: /(?<!non )dolore (?:toracico|al petto)|peso dietro lo sterno/i },
  { label: "dispnea", pattern: /dispnea|affanno|fiato|fatica a respir|difficolt[aà] a respir/i },
  { label: "febbre", pattern: /febbre/i },
  { label: "sincope", pattern: /sincope|svenut|svenimento/i },
];

function promptMedicationFailures(catalog: AuditableCase[]): string[] {
  const failures: string[] = [];
  for (const clinical of catalog) {
    const profile = resolvePatientProfile({
      id: clinical.id,
      title: clinical.title,
      description: clinical.description,
      patientPrompt: clinical.patientPrompt,
      pastMedicalHistory: clinical.pastMedicalHistory,
      presentation: clinical.presentation,
      setting: clinical.setting,
      baselineExamFindings: clinical.baseline,
      diagnosis: clinical.diagnosis,
      condition: clinical.condition,
    });
    const corpus = [clinical.presentation, clinical.patientPrompt, clinical.pastMedicalHistory, clinical.description]
      .filter(Boolean)
      .join("\n");
    const cited = corpus
      .split(/\n+|(?<=[.!?])\s+/)
      .map((part) => part.replace(/\s+/g, " ").trim())
      .filter((part) => part.length >= 8 && sentenceStatesHomeMedication(part));
    if (cited.length === 0) continue;
    const truth = profile.sex
      ? extractStructuredAnamnesisTruth({
          sex: profile.sex,
          pastMedicalHistory: clinical.pastMedicalHistory,
          presentation: clinical.presentation,
          script: clinical.patientPrompt,
          description: clinical.description,
          baselineExamFindings: clinical.baseline,
        })
      : null;
    const prompt = buildPatientSystemPrompt({
      caseId: clinical.id,
      patientAge: profile.age != null ? String(profile.age) : "(non specificata)",
      patientName: profile.name,
      patientSex: profile.sex ?? "",
      chiefComplaint: profile.triageAnamnesis,
      clinicalStory: profile.triageAnamnesis,
      caseTitle: clinical.title,
      pastMedicalHistory: clinical.pastMedicalHistory,
      presentation: clinical.presentation,
      sourceDescription: clinical.description,
      setting: profile.setting,
      condition: clinical.condition,
      vitalSigns: "{}",
      patientStress: 20,
      trueDiagnosis: "",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: clinical.patientPrompt,
      baselineExamFindings: clinical.baseline,
      physicalExamSummary: clinical.physicalExamSummary,
    });
    if (!profile.sex) {
      if (cited.some((sentence) => !prompt.toLowerCase().includes(sentence.toLowerCase().slice(0, 24)))) {
        failures.push(`${clinical.code}: terapia citata nel testo ma assente dal prompt`);
      }
      continue;
    }
    if (!truth || /Nessun farmaco domiciliare/i.test(truth.homeMedications)) {
      failures.push(`${clinical.code}: terapia citata nel testo ma assente dai farmaci strutturati`);
      continue;
    }
    if (/Nessun farmaco domiciliare/i.test(prompt) || /Farmaci di casa: nessun farmaco citato/i.test(prompt)) {
      failures.push(`${clinical.code}: il prompt nega una terapia citata in cartella`);
    }
  }
  return failures;
}

function promptAgeFailures(catalog: AuditableCase[]): string[] {
  const failures: string[] = [];
  for (const clinical of catalog) {
    const profile = resolvePatientProfile({
      id: clinical.id,
      title: clinical.title,
      description: clinical.description,
      patientPrompt: clinical.patientPrompt,
      pastMedicalHistory: clinical.pastMedicalHistory,
      presentation: clinical.presentation,
      setting: clinical.setting,
      baselineExamFindings: clinical.baseline,
      diagnosis: clinical.diagnosis,
      condition: clinical.condition,
    });
    const prompt = buildPatientSystemPrompt({
      caseId: clinical.id,
      patientAge: profile.age != null ? String(profile.age) : "(non specificata)",
      patientName: profile.name,
      patientSex: profile.sex ?? "",
      chiefComplaint: profile.triageAnamnesis,
      clinicalStory: profile.triageAnamnesis,
      caseTitle: clinical.title,
      pastMedicalHistory: clinical.pastMedicalHistory,
      presentation: clinical.presentation,
      sourceDescription: clinical.description,
      setting: profile.setting,
      condition: clinical.condition,
      vitalSigns: "{}",
      patientStress: 20,
      trueDiagnosis: "",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: clinical.patientPrompt,
      baselineExamFindings: clinical.baseline,
    });
    if (!prompt.includes("IDENTITÀ E DATI ANAGRAFICI")) {
      failures.push(`${clinical.code}: blocco identità assente`);
      continue;
    }
    if (/\bundefined\b/.test(prompt) || /Età: (undefined|NaN|null)/.test(prompt)) {
      failures.push(`${clinical.code}: età undefined nel prompt`);
      continue;
    }
    if (profile.age == null) {
      failures.push(`${clinical.code}: età assente dal profilo di cartella`);
      continue;
    }
    if (!prompt.includes(`Età: ${profile.age} anni`) || prompt.includes("Età: non indicata in cartella")) {
      failures.push(`${clinical.code}: età cartella ${profile.age} assente dal prompt`);
    }
  }
  return failures;
}

function main(): void {
  const catalog = loadCatalog();
  if (catalog.length < 327) {
    console.error(`Audit fallito: catalogo giocabile incompleto (${catalog.length} casi).`);
    process.exit(1);
  }
  const reports = catalog.map(auditCase);
  const payload = {
    generatedAt: new Date().toISOString(),
    totals: {
      cases: reports.length,
      clean: reports.filter((row) => row.clean).length,
      dirty: reports.filter((row) => !row.clean).length,
      byCategory: Object.fromEntries(
        (Object.keys(CATEGORY_LABEL) as IssueCategory[]).map((category) => [
          category,
          reports.filter((row) => row.categories.includes(category)).length,
        ]),
      ),
    },
    cases: reports,
  };
  writeFileSync(REPORT_JSON, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  writeFileSync(REPORT_MD, `${renderMarkdown(reports)}\n`, "utf8");
  printSummary(reports);
  console.log("");
  console.log(`Report JSON: ${REPORT_JSON}`);
  console.log(`Report MD:   ${REPORT_MD}`);
  if (payload.totals.dirty > 0) {
    console.error(`Audit fallito: ${payload.totals.dirty} casi con errori nelle categorie 1-6.`);
    process.exit(1);
  }
  const ageFailures = promptAgeFailures(catalog);
  const withAge = catalog.filter((clinical) => {
    const profile = resolvePatientProfile({
      id: clinical.id,
      title: clinical.title,
      description: clinical.description,
      patientPrompt: clinical.patientPrompt,
      pastMedicalHistory: clinical.pastMedicalHistory,
      presentation: clinical.presentation,
      setting: clinical.setting,
      baselineExamFindings: clinical.baseline,
    });
    return profile.age != null;
  }).length;
  console.log(
    `Prompt anagrafico: ${withAge}/${catalog.length} casi con età in cartella, ${ageFailures.length} prompt incoerenti.`,
  );
  if (ageFailures.length > 0) {
    for (const failure of ageFailures.slice(0, 20)) console.error(`  ${failure}`);
    process.exit(1);
  }
  const medicationFailures = promptMedicationFailures(catalog);
  console.log(
    `Prompt farmaci: ${catalog.length - new Set(medicationFailures.map((row) => row.split(":")[0])).size}/${catalog.length} casi allineati, ${medicationFailures.length} rilievi.`,
  );
  if (medicationFailures.length > 0) {
    for (const failure of medicationFailures.slice(0, 30)) console.error(`  ${failure}`);
    process.exit(1);
  }
  const symptomFailures = promptSymptomFailures(catalog);
  console.log(
    `Prompt sintomi: ${catalog.length - new Set(symptomFailures.map((row) => row.split(":")[0])).size}/${catalog.length} casi con motivo di accesso concreto, ${symptomFailures.length} rilievi.`,
  );
  if (symptomFailures.length > 0) {
    for (const failure of symptomFailures.slice(0, 30)) console.error(`  ${failure}`);
    process.exit(1);
  }
}

main();
