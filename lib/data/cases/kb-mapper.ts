/**
 * Maps a Zod-validated knowledge-base case into the engine `ClinicalCase` contract.
 * Prisma JSONB must be parsed with `knowledgeBaseCaseSchema.safeParse` before mapping.
 */

import { z } from "zod";
import {
  KbEscCitationSchema,
  PatientProfileSchema,
  knowledgeBaseCaseSchema,
  type KnowledgeBaseCase,
} from "@/lib/cases/knowledge-base-case-schema";
import { KnowledgeBaseCaseValidationError } from "@/lib/errors";
import type {
  CaseExamDefinition,
  ClinicalCase,
  PhysicalExamDistrict,
  PrassiDifficultyLabel,
} from "@/lib/data/cases/types";
import { derivePhysicalExamFromSummary } from "@/lib/clinical/physical-exam-from-summary";
import { usablePatientPrompt } from "@/lib/cases/case-payload";
import { withPosologyRanges } from "@/lib/medications/posology-ranges";
import { readSecondarySpecialties } from "@/lib/services/specialty-scope";

const DIFFICULTY_LABEL: Record<ClinicalCase["difficulty"], PrassiDifficultyLabel> = {
  EASY: "facile",
  MEDIUM: "medio",
  HARD: "difficile",
};

const RagSourcesColumnSchema = z.array(KbEscCitationSchema);

export type KnowledgeBaseCaseRowInput = {
  id: string;
  caseData: unknown;
  patientProfile?: unknown;
  ragSources?: unknown;
};

function zodIssueList(error: z.ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join(".") : "root",
    message: issue.message,
  }));
}

function isPopulatedJson(value: unknown): boolean {
  if (value == null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

/**
 * Runtime-validate Prisma JSONB columns. Throws {@link KnowledgeBaseCaseValidationError}
 * instead of coercing corrupt payloads into the simulation engine.
 */
export function parseKnowledgeBaseCaseRow(row: KnowledgeBaseCaseRowInput): KnowledgeBaseCase {
  const parsed = knowledgeBaseCaseSchema.safeParse(row.caseData);
  if (!parsed.success) {
    throw new KnowledgeBaseCaseValidationError(row.id, "caseData", zodIssueList(parsed.error));
  }

  const kb = parsed.data;
  if (kb.id !== row.id) {
    throw new KnowledgeBaseCaseValidationError(row.id, "caseData.id", [
      { path: "id", message: `caseData.id (${kb.id}) does not match row.id (${row.id})` },
    ]);
  }

  if (isPopulatedJson(row.patientProfile)) {
    const profile = PatientProfileSchema.safeParse(row.patientProfile);
    if (!profile.success) {
      throw new KnowledgeBaseCaseValidationError(
        row.id,
        "patientProfile",
        zodIssueList(profile.error),
      );
    }
  }

  if (isPopulatedJson(row.ragSources)) {
    const rag = RagSourcesColumnSchema.safeParse(row.ragSources);
    if (!rag.success) {
      throw new KnowledgeBaseCaseValidationError(row.id, "ragSources", zodIssueList(rag.error));
    }
  }

  return kb;
}

function toMandatoryExam(row: KnowledgeBaseCase["mandatoryExams"][number]): CaseExamDefinition {
  return {
    examId: row.examId,
    name: row.name?.trim() || row.examId,
    level: "I",
    mandatory: true,
    finding: row.finding,
    priceEuro: row.priceEuro ?? 0,
    isFatal: row.isFatal === true ? true : undefined,
    componentExamIds: row.componentExamIds,
  };
}

function toInappropriateExam(
  row: KnowledgeBaseCase["inappropriateExams"][number],
): CaseExamDefinition {
  return {
    examId: row.examId,
    name: row.name?.trim() || row.examId,
    level: "III",
    mandatory: false,
    finding: row.finding,
    priceEuro: row.priceEuro ?? 0,
    inappropriate: true,
    inappropriatePenaltyPercent: 25,
    wasteRationale: row.wasteRationale,
    isFatal: row.isFatal === true ? true : undefined,
  };
}

type AuthoredValues = NonNullable<NonNullable<KnowledgeBaseCase["baselineExamFindings"]["advancedExams"]>["values"]>;

/**
 * Il simulatore legge i referti da `advancedExams.values`. Un reperto scritto solo in
 * `mandatoryExams` altrimenti andrebbe perso, e lo studente vedrebbe un esame normale.
 */
function authoredExamValues(kb: KnowledgeBaseCase): AuthoredValues {
  const baseline: Record<string, unknown> = kb.baselineExamFindings;
  const values: AuthoredValues = { ...(kb.baselineExamFindings.advancedExams?.values ?? {}) };
  for (const exam of kb.mandatoryExams) {
    if (values[exam.examId] || baseline[exam.examId]) continue;
    values[exam.examId] = { finding: exam.finding, isAbnormal: exam.isAbnormal };
  }
  return values;
}

/**
 * Pure mapper: `kb` must already be Zod-validated (`parseKnowledgeBaseCaseRow`).
 * Builds a `ClinicalCase` field-by-field — no `as ClinicalCase` / `as any`.
 */
export function knowledgeBaseCaseToClinicalCase(kb: KnowledgeBaseCase): ClinicalCase {
  const budget =
    typeof kb.baselineExamFindings.examBudgetEuro === "number"
      ? kb.baselineExamFindings.examBudgetEuro
      : 350;
  const mandatoryExams = kb.mandatoryExams.map(toMandatoryExam);
  const inappropriateExams = kb.inappropriateExams.map(toInappropriateExam);
  const physicalSummary = kb.physicalExam.summary;
  const derivedPhysical = derivePhysicalExamFromSummary({
    summary: physicalSummary,
    killipClass: kb.physicalExam.killipClass,
    heartRate:
      typeof kb.baselineExamFindings.vitals?.heartRate === "number"
        ? kb.baselineExamFindings.vitals.heartRate
        : null,
    context: `${kb.title} ${kb.description} ${kb.presentation}`,
  });
  const districts: PhysicalExamDistrict[] = [
    { district: "generale", finding: derivedPhysical.generale },
    { district: "cardiovascolare", finding: derivedPhysical.cardiovascolare },
    { district: "torace_polmonare", finding: derivedPhysical.torace },
    { district: "addome", finding: derivedPhysical.addomePalpation },
  ];
  const patientPrompt = usablePatientPrompt(kb.patientPrompt) || kb.presentation;
  const correctSolution = kb.correctSolution?.trim() || kb.diagnosis;
  const secondarySpecialties = readSecondarySpecialties(kb);

  const mapped = {
    code: kb.code,
    id: kb.id,
    title: kb.title,
    description: kb.description,
    setting: kb.setting,
    condition: kb.condition,
    presentation: kb.presentation,
    redHerrings: kb.redHerrings,
    category: "prassi-clinica" as const,
    specialty: kb.specialty,
    specialtyLabel: kb.specialtyLabel,
    ...(secondarySpecialties.length > 0 ? { secondarySpecialties } : {}),
    medicalSpecialtyKey: kb.specialty,
    difficulty: kb.difficulty,
    difficultyLabel: DIFFICULTY_LABEL[kb.difficulty],
    estimatedTimeMinutes: kb.timeLimitMinutes,
    estimatedDurationMinutes: kb.timeLimitMinutes,
    timeLimitMinutes: kb.timeLimitMinutes,
    patientDeteriorationThreshold: kb.patientDeteriorationThreshold,
    ...(kb.patientProfile ? { patientProfile: kb.patientProfile } : {}),
    patientPrompt,
    pastMedicalHistory: kb.pastMedicalHistory,
    correctSolution,
    diagnosis: kb.diagnosis,
    goldStandardPath: kb.goldStandardPath,
    examLatencies: kb.examLatencies,
    anamnesisQuestions: kb.anamnesisQuestions,
    physicalExam: {
      killipClass: kb.physicalExam.killipClass ?? "I",
      summary: physicalSummary,
      districts,
    },
    mandatoryExams,
    inappropriateExams,
    examBudgetEuro: budget,
    legalConformity: {
      statusWhenMet: "CONFORME" as const,
      statusWhenUnmet: "NON_CONFORME" as const,
      criteria: kb.auditMetrics.gelliBiancoShield.legalCriteria.map((description, index) => ({
        id: `legal_${kb.id}_${index + 1}`,
        description,
        requiredMilestoneKeys: [] as string[],
      })),
      ragReferences: kb.escCitations.map((citation) => ({
        sourceRef: citation.source,
        documentPath: citation.source,
        relevance: citation.quote,
      })),
    },
    // Intervalli posologici del caso, iniettati qui: unico punto di passaggio dei casi KB.
    baselineExamFindings: withPosologyRanges(kb.id, {
      ...kb.baselineExamFindings,
      advancedExams: { ...(kb.baselineExamFindings.advancedExams ?? {}), values: authoredExamValues(kb) },
      examBudgetEuro: budget,
      anamnesisQuestions: kb.anamnesisQuestions,
      physicalExam: {
        killipClass: kb.physicalExam.killipClass ?? "I",
        summary: physicalSummary,
        finding: physicalSummary,
        districts,
      },
      thorax: {
        cardiacAuscultation: derivedPhysical.cardiovascolare,
        lungAuscultation: derivedPhysical.torace,
      },
      abdomen: {
        inspection: derivedPhysical.addomeInspection,
        palpation: derivedPhysical.addomePalpation,
        percussion: derivedPhysical.addomePercussion,
      },
      mandatoryExams,
      inappropriateExams,
    }),
  } satisfies ClinicalCase;

  return mapped;
}

/** Parse Prisma JSONB then map — the only supported path from DB → simulation engine. */
export function clinicalCaseFromKnowledgeBaseRow(row: KnowledgeBaseCaseRowInput): ClinicalCase {
  return knowledgeBaseCaseToClinicalCase(parseKnowledgeBaseCaseRow(row));
}
