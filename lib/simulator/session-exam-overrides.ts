import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lockCaseSessionForUpdate } from "@/lib/simulator/case-session-lock";
import { readGeneratedExamReport, type StoredExamReport } from "@/lib/simulator/exam-report";

/**
 * `CaseSession.examOverrides` contiene due cose diverse:
 *  - lo stato clinico della variante (vitali, torace, addome…), riscritto a ogni esito o imprevisto;
 *  - i referti degli esami già generati, che il report finale e gli audit rileggono.
 * Ogni scrittura passa da qui: lo stato si sostituisce, i referti restano.
 */
const CLINICAL_STATE_KEYS = new Set([
  "vitals",
  "thorax",
  "abdomen",
  "neuro",
  "physicalExam",
  "peripheral",
  "notes",
  "clinicalSigns",
  "advancedExams",
  "allergies",
  "patient",
]);

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function examReportStorageKey(examId: string): string {
  return CLINICAL_STATE_KEYS.has(examId) ? `report:${examId}` : examId;
}

/** Referti generati presenti in `examOverrides`, con la chiave di salvataggio. */
export function generatedReportsFrom(overrides: unknown): Record<string, StoredExamReport> {
  const reports: Record<string, StoredExamReport> = {};
  for (const [key, value] of Object.entries(asRecord(overrides))) {
    const report = readGeneratedExamReport(value);
    if (report) reports[key] = report;
  }
  return reports;
}

/** Nuovo stato clinico, stessi referti. */
export function replaceClinicalState(current: unknown, clinicalState: unknown): Record<string, unknown> {
  return { ...asRecord(clinicalState), ...generatedReportsFrom(current) };
}

/** Salva la variante decisa da un esito o da un imprevisto senza perdere i referti. */
export async function saveSessionVariant(params: {
  sessionId: string;
  variantPrompt: string;
  /** Assente: `examOverrides` non cambia. */
  clinicalState?: unknown;
  currentTargetCondition?: string;
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockCaseSessionForUpdate(tx, params.sessionId);
    const row = params.clinicalState
      ? await tx.caseSession.findUnique({
          where: { id: params.sessionId },
          select: { examOverrides: true },
        })
      : null;
    await tx.caseSession.update({
      where: { id: params.sessionId },
      data: {
        isVariant: true,
        variantPrompt: params.variantPrompt,
        ...(params.currentTargetCondition ? { currentTargetCondition: params.currentTargetCondition } : {}),
        ...(params.clinicalState
          ? {
              examOverrides: replaceClinicalState(
                row?.examOverrides,
                params.clinicalState,
              ) as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
  });
}

/** Salva un referto. Il primo generato per un esame vince; due esami in parallelo restano entrambi. */
export async function persistGeneratedReport(
  sessionId: string,
  examId: string,
  report: StoredExamReport,
): Promise<StoredExamReport> {
  const key = examReportStorageKey(examId);
  return prisma.$transaction(async (tx) => {
    await lockCaseSessionForUpdate(tx, sessionId);
    const row = await tx.caseSession.findUnique({
      where: { id: sessionId },
      select: { examOverrides: true },
    });
    if (!row) return report;
    const current = asRecord(row.examOverrides);
    const existing = readGeneratedExamReport(current[key]);
    if (existing) return existing;
    await tx.caseSession.update({
      where: { id: sessionId },
      data: { examOverrides: { ...current, [key]: report } as Prisma.InputJsonValue },
    });
    return report;
  });
}
