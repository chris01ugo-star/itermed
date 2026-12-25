import { Suspense } from "react";
import { config, isUsableDatabase } from "@/lib/config";
import { requireUser } from "@/lib/require-user";
import {
  fetchFilteredClinicalCases,
  fetchMedicalSpecialtyOptionsCached,
} from "@/lib/dashboard-queries";
import { PrassiShell } from "@/components/prassi/PrassiShell";
import type { ClinicalCaseRow } from "@/components/dashboard/ClinicalCaseCard";
import {
  getPrassiRegistryCaseRows,
  getPrassiRegistrySpecialties,
} from "@/lib/data/cases";
import { fetchCaseProgressMap } from "@/lib/billing/case-progress";
import { getUserBillingProfile } from "@/lib/billing/user-billing";
import { hasPaidSaasSubscription } from "@/lib/billing/credit-policy";
import { hasUnlimitedCaseAccess } from "@/lib/billing/unlimited-case-access";

async function mergeRegistryIntoDbCases(
  dbCases: ClinicalCaseRow[],
  userId: string,
): Promise<ClinicalCaseRow[]> {
  const registry = await getPrassiRegistryCaseRows(userId);
  const byId = new Map<string, ClinicalCaseRow>();
  for (const row of dbCases) byId.set(row.id, row);
  for (const row of registry) {
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
      continue;
    }
    // Registered catalog titles win over a stale ClinicalCase row.
    byId.set(row.id, { ...existing, title: row.title });
  }
  return Array.from(byId.values());
}

async function mergeRegistrySpecialties(
  dbSpecialties: { id: string; name: string }[],
): Promise<{ id: string; name: string }[]> {
  const byId = new Map<string, { id: string; name: string }>();
  for (const s of [...(await getPrassiRegistrySpecialties()), ...dbSpecialties]) {
    byId.set(s.id, s);
  }
  return Array.from(byId.values());
}

async function withPlayProgress(
  userId: string,
  cases: ClinicalCaseRow[],
): Promise<ClinicalCaseRow[]> {
  try {
    const progress = await fetchCaseProgressMap(
      userId,
      cases.map((row) => row.id),
    );
    return cases.map((row) => {
      const p = progress[row.id];
      if (!p) return { ...row, playStatus: "todo" as const };
      return {
        ...row,
        playStatus: p.status,
        lastCompletedAt: p.lastCompletedAt,
        lastScore: p.lastScore,
        attempts: p.attempts,
        lastReportId: p.lastReportId,
        resumeSessionId: p.resumeSessionId,
      };
    });
  } catch {
    return cases;
  }
}

export default async function PrassiPage() {
  const user = await requireUser();
  const billingProfile = await getUserBillingProfile(user.id).catch(() => null);
  const requiresPaidPlan = !hasPaidSaasSubscription(billingProfile ?? {});
  const adminBypass = hasUnlimitedCaseAccess(user);
  const hasDatabase = isUsableDatabase(config.DATABASE_URL);

  let cases: ClinicalCaseRow[] = await getPrassiRegistryCaseRows(user.id);
  let specialties = await getPrassiRegistrySpecialties();

  if (hasDatabase) {
    try {
      const [caseRows, specialtyRows] = await Promise.all([
        fetchFilteredClinicalCases(user.id, {}, 200),
        fetchMedicalSpecialtyOptionsCached().catch(() => [] as { id: string; name: string }[]),
      ]);
      cases = await mergeRegistryIntoDbCases(caseRows as ClinicalCaseRow[], user.id);
      specialties = await mergeRegistrySpecialties(specialtyRows);
    } catch {
      cases = await getPrassiRegistryCaseRows(user.id);
    }
    cases = await withPlayProgress(user.id, cases);
  }

  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-100 bg-white p-8 text-sm text-slate-500 shadow-sm">
          Caricamento Casi Clinici…
        </div>
      }
    >
      <PrassiShell
        cases={cases}
        specialties={specialties}
        requiresPaidPlan={requiresPaidPlan}
        adminBypass={adminBypass}
      />
    </Suspense>
  );
}
