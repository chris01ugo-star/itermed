import { Suspense } from "react";
import { config, isUsableDatabase } from "@/lib/config";
import { requireUser } from "@/lib/require-user";
import { fetchDashboardCaseRows } from "@/lib/cases/dashboard-cases";
import { fetchMedicalSpecialtyOptionsCached } from "@/lib/dashboard-queries";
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

  let cases: ClinicalCaseRow[] = await getPrassiRegistryCaseRows();
  let specialties = await getPrassiRegistrySpecialties();

  if (hasDatabase) {
    try {
      const [caseRows, specialtyRows] = await Promise.all([
        fetchDashboardCaseRows(user.id),
        fetchMedicalSpecialtyOptionsCached().catch(() => [] as { id: string; name: string }[]),
      ]);
      cases = caseRows;
      specialties = await mergeRegistrySpecialties(specialtyRows);
    } catch {
      cases = await getPrassiRegistryCaseRows();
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
