import {
  anonymizePatientText,
  anonymizeUnknownStrings,
  patientInitials,
  patientNameForAnonymity,
} from "@/lib/cases/patient-anonymity";
import {
  resolvePlayableChart,
  type ResolvedPatientProfile,
} from "@/lib/cases/resolve-patient-profile";

type CaseNodeContent = { casePrompt?: string };

export type { ResolvedPatientProfile };

/** Generic seed text. It is not a persona and must not block a real script. */
export function isPlaceholderPatientPrompt(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const text = value.trim().toLowerCase();
  return text.startsWith("paziente in simulazione.");
}

/** Trim a patient script. Placeholder and blank values become "". */
export function usablePatientPrompt(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text && !isPlaceholderPatientPrompt(text) ? text : "";
}

/**
 * Keys that encode gold-path, scoring, or evaluation ground truth.
 * Must never appear in a play-session payload (RSC props, JSON APIs, fallback).
 */
export const PLAY_SESSION_FORBIDDEN_KEYS = [
  "goldStandardPath",
  "goldPath",
  "goldPathNarrative",
  "correctSolution",
  "diagnosis",
  "trueDiagnosis",
  "condition",
  "anamnesisQuestions",
  "mandatoryExams",
  "inappropriateExams",
  "legalConformity",
  "escCitations",
  "auditMetrics",
  "patientProfile",
  "ragSources",
  "ragReferences",
  "ragSourceRefs",
  "expectedKeywords",
  "killerRules",
  "therapyMatrix",
  "goldTherapy",
  "outcomeRules",
  "legalCriteria",
  "appropriatenessIndicators",
] as const;

const FORBIDDEN_KEY_SET = new Set<string>(PLAY_SESSION_FORBIDDEN_KEYS);

const STRESS_PROFILE_ALLOWED_KEYS = new Set([
  "initialStress",
  "reactivityType",
  "timeDecayRate",
]);

/** Safely extract the virtual-patient prompt from a CaseNode.content JSON blob. */
export function extractPatientPromptFromNode(content: unknown, fallback: string = ""): string {
  const fromNode =
    content && typeof content === "object" && !Array.isArray(content)
      ? usablePatientPrompt((content as CaseNodeContent).casePrompt)
      : "";
  if (fromNode) return fromNode;
  return usablePatientPrompt(fallback);
}

/** Coerce baselineExamFindings JSON into a plain object (never throws). */
export function asBaselineRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  return raw as Record<string, unknown>;
}

export function extractDemographics(baseline: Record<string, unknown>): {
  age: number | string | null;
  sex: string | null;
  context: string | null;
} {
  const demographics =
    baseline.demographics &&
    typeof baseline.demographics === "object" &&
    !Array.isArray(baseline.demographics)
      ? (baseline.demographics as Record<string, unknown>)
      : {};

  const age = demographics.age;
  const sexRaw =
    typeof demographics.sex === "string"
      ? demographics.sex
      : typeof demographics.gender === "string"
        ? demographics.gender
        : null;
  const context = demographics.context;

  return {
    age: typeof age === "number" || typeof age === "string" ? age : null,
    sex: sexRaw,
    context: typeof context === "string" ? context : null,
  };
}

function sanitizeStressProfileForClient(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of STRESS_PROFILE_ALLOWED_KEYS) {
    if (src[key] !== undefined) out[key] = src[key];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Zero-trust baseline: vitals, demographics, physical findings, exam result library.
 * Strips gold path, scoring checklists, legal keys, and stress milestones that encode expected actions.
 */
export function sanitizeBaselineForClient(raw: unknown, rawNameHint?: string | null): Record<string, unknown> {
  const baseline = asBaselineRecord(raw);
  const demographics =
    baseline.demographics && typeof baseline.demographics === "object" && !Array.isArray(baseline.demographics)
      ? (baseline.demographics as Record<string, unknown>)
      : null;
  const storedName = typeof demographics?.name === "string" ? demographics.name : "";
  const rawName = patientNameForAnonymity(rawNameHint || storedName) || storedName;
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(baseline)) {
    if (FORBIDDEN_KEY_SET.has(key)) continue;
    // `category` on authored baselines is a catalog tag, not a chart field.
    // Drop it so a pathology label cannot ride along into the play session.
    if (key === "category") continue;
    if (key === "demographics" && value && typeof value === "object" && !Array.isArray(value)) {
      const demo = { ...(value as Record<string, unknown>) };
      if (rawName) demo.name = patientInitials(rawName) || rawName;
      out[key] = anonymizeUnknownStrings(demo, rawName);
      continue;
    }
    if (key === "stressProfile") {
      const stress = sanitizeStressProfileForClient(value);
      if (stress) out.stressProfile = stress;
      continue;
    }
    out[key] = anonymizeUnknownStrings(value, rawName);
  }

  return out;
}

/** Recursively lists forbidden evaluation keys found in a client-bound payload. */
export function findPlaySessionEvaluationLeaks(value: unknown, path = "$"): string[] {
  const leaks: string[] = [];
  if (value == null) return leaks;

  if (Array.isArray(value)) {
    value.forEach((item, i) => {
      leaks.push(...findPlaySessionEvaluationLeaks(item, `${path}[${i}]`));
    });
    return leaks;
  }

  if (typeof value !== "object") return leaks;

  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const here = `${path}.${key}`;
    if (FORBIDDEN_KEY_SET.has(key)) {
      leaks.push(here);
      continue;
    }
    leaks.push(...findPlaySessionEvaluationLeaks(nested, here));
  }
  return leaks;
}

/**
 * Play-session DTO sent to SimulatorClient (RSC props) and JSON case APIs.
 * Intentionally omits goldStandardPath, correctSolution, and scoring metadata.
 */
export type SimulatorPlayCasePayload = {
  id: string;
  title: string;
  description: string;
  specialty: string | null;
  difficulty: string;
  estimatedDurationMinutes: number | null;
  patientPrompt: string;
  demographics: {
    age: number | string | null;
    sex: string | null;
    context: string | null;
  };
  baselineExamFindings: Record<string, unknown>;
  timeLimitMinutes: number | null;
  /** Anagraphic and triage text shared with the patient prompt. No gold path. */
  resolvedProfile: Pick<
    ResolvedPatientProfile,
    | "name"
    | "age"
    | "sex"
    | "displayTitle"
    | "triageAnamnesis"
    | "clinicalHistory"
    | "allergiesSummary"
    | "setting"
  >;
};

export type BuildSimulatorCasePayloadInput = {
  id: string;
  title: string;
  description: string;
  specialty: string | null;
  difficulty: string;
  estimatedDurationMinutes: number | null;
  patientPrompt: string;
  baselineExamFindings: unknown;
  timeLimitMinutes?: number | null;
  /**
   * Accepted so callers can pass a Prisma row without leaking it.
   * Never copied onto the returned DTO.
   */
  examLatencies?: unknown;
  goldStandardPath?: unknown;
  patientDeteriorationThreshold?: number | null;
  correctSolution?: unknown;
  /** Narrative fields used only to build the safe profile. Never copied raw if they spoil. */
  pastMedicalHistory?: string | null;
  presentation?: string | null;
  setting?: string | null;
  diagnosis?: string | null;
  condition?: string | null;
};

/**
 * Builds the SimulatorClient play payload.
 * Gold path / correctSolution / scoring keys are stripped even if present on the input row.
 */
export function buildSimulatorCasePayload(
  params: BuildSimulatorCasePayloadInput,
): SimulatorPlayCasePayload {
  const storedDemo = asBaselineRecord(params.baselineExamFindings).demographics;
  const storedName =
    storedDemo && typeof storedDemo === "object" && !Array.isArray(storedDemo)
      ? String((storedDemo as Record<string, unknown>).name ?? "")
      : "";
  const rawName =
    patientNameForAnonymity(
      storedName,
      params.patientPrompt,
      params.presentation,
      params.description,
      params.pastMedicalHistory,
      params.title,
    ) || storedName;
  const baseline = sanitizeBaselineForClient(params.baselineExamFindings, rawName);
  const profile = resolvePlayableChart({
    id: params.id,
    title: params.title,
    description: params.description,
    patientPrompt: usablePatientPrompt(params.patientPrompt),
    pastMedicalHistory: params.pastMedicalHistory,
    presentation: params.presentation,
    setting: params.setting,
    baselineExamFindings: params.baselineExamFindings,
    correctSolution: typeof params.correctSolution === "string" ? params.correctSolution : null,
    diagnosis: params.diagnosis,
    condition: params.condition,
  });
  const demographics = extractDemographics(baseline);

  const payload: SimulatorPlayCasePayload = {
    id: params.id,
    title: profile.displayTitle,
    description: profile.triageAnamnesis,
    specialty: params.specialty ?? null,
    difficulty: params.difficulty,
    estimatedDurationMinutes: params.estimatedDurationMinutes ?? null,
    patientPrompt: anonymizePatientText(usablePatientPrompt(params.patientPrompt), rawName || profile.name),
    demographics: {
      age: profile.age ?? demographics.age,
      sex: profile.sex ?? demographics.sex,
      context: demographics.context,
    },
    baselineExamFindings: baseline,
    timeLimitMinutes: params.timeLimitMinutes ?? null,
    resolvedProfile: {
      name: profile.name,
      age: profile.age,
      sex: profile.sex,
      displayTitle: profile.displayTitle,
      triageAnamnesis: profile.triageAnamnesis,
      clinicalHistory: profile.clinicalHistory,
      allergiesSummary: profile.allergiesSummary,
      setting: profile.setting,
    },
  };

  return payload;
}
