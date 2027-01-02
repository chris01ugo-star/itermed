import type { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { visibleCasesWhere } from "@/lib/access-queries";
import { isListableCaseRow } from "@/lib/cases/listable-cases";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import { prisma } from "@/lib/prisma";
import { extractCanonicalVitalsJson } from "@/lib/clinical/case-vitals";
import {
  type CaseDifficulty,
  type CaseFilterParams,
  DIFFICULTY_LABELS,
  displaySpecialtyName,
  parseCaseDifficulty,
} from "@/lib/dashboard-case-utils";

export type { CaseDifficulty, CaseFilterParams };
export { DIFFICULTY_LABELS, displaySpecialtyName, parseCaseDifficulty };

const DB_LOOKUP_TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`[dashboard-queries] ${label} timed out after ${ms}ms`)),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function filteredCasesWhere(
  userId: string,
  filters?: CaseFilterParams,
): Prisma.ClinicalCaseWhereInput {
  const specialtyNameFilter = filters?.specialtyName?.trim();

  return {
    ...visibleCasesWhere(userId),
    ...(filters?.specialtyId ? { medicalSpecialtyId: filters.specialtyId } : {}),
    ...(specialtyNameFilter
      ? {
          OR: [
            {
              medicalSpecialty: {
                name: { equals: specialtyNameFilter, mode: "insensitive" },
              },
            },
            { specialty: { equals: specialtyNameFilter, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(filters?.difficulty ? { difficulty: filters.difficulty } : {}),
  };
}

/**
 * Loads visible clinical cases with MedicalSpecialty relation for dashboard views.
 * Withdrawn catalog rows can still be active in PostgreSQL: they never reach a list.
 */
export async function fetchFilteredClinicalCases(
  userId: string,
  filters?: CaseFilterParams,
  take = 50,
) {
  const catalogIds = new Set((await getCaseRegistry()).map((item) => item.id));
  const rows = await withTimeout(
    prisma.clinicalCase.findMany({
      where: {
        AND: [
          filteredCasesWhere(userId, filters),
          {
            OR: [
              { id: { in: [...catalogIds] } },
              { createdById: userId },
              { isGlobal: true, createdBy: { role: "ADMIN" } },
            ],
          },
        ],
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        description: true,
        difficulty: true,
        specialty: true,
        isGlobal: true,
        createdById: true,
        createdBy: { select: { role: true } },
        nodes: { orderBy: { order: "asc" }, take: 1, select: { content: true } },
        baselineExamFindings: true,
        medicalSpecialty: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      take,
    }),
    DB_LOOKUP_TIMEOUT_MS,
    "clinicalCase.findMany",
  );

  return rows.filter((row) => isListableCaseRow(row, userId, catalogIds)).map((row) => {
    const baseline = row.baselineExamFindings as
      | { demographics?: { sex?: string | null; age?: number | string | null } }
      | null
      | undefined;
    const sex = baseline?.demographics?.sex ?? null;
    const ageNum = Number(baseline?.demographics?.age);
    const age =
      Number.isFinite(ageNum) && ageNum >= 1 && ageNum <= 120 ? Math.round(ageNum) : null;
    const canonical = extractCanonicalVitalsJson(
      row.baselineExamFindings as Record<string, unknown> | null,
    );
    const vitals = canonical
      ? {
          heartRate: canonical.heartRate,
          bloodPressure: canonical.bloodPressure,
          spo2: canonical.spo2,
          temperature: canonical.temperature,
          respiratoryRate: canonical.respiratoryRate,
        }
      : null;
    // Campi elencati uno a uno: descrizione e copione del paziente non devono arrivare al browser.
    return {
      id: row.id,
      title: row.title,
      difficulty: row.difficulty,
      specialty: row.specialty,
      isGlobal: row.isGlobal,
      createdById: row.createdById,
      medicalSpecialty: row.medicalSpecialty,
      sex,
      age,
      vitals,
    };
  });
}

/** All medical specialties for dynamic filter badges. */
export async function fetchMedicalSpecialtyOptions() {
  return withTimeout(
    prisma.medicalSpecialty.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    DB_LOOKUP_TIMEOUT_MS,
    "medicalSpecialty.findMany",
  );
}

/**
 * Shared specialty list — cached across requests (not user-specific).
 * Revalidates every 5 minutes to keep Prassi filters snappy under load.
 */
export const fetchMedicalSpecialtyOptionsCached = unstable_cache(
  async () => fetchMedicalSpecialtyOptions(),
  ["medical-specialty-options-v1"],
  { revalidate: 300, tags: ["medical-specialties"] },
);
