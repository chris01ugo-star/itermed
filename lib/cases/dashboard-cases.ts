import "server-only";

import type { ClinicalCaseRow } from "@/components/dashboard/ClinicalCaseCard";
import { getPrassiRegistryCaseRows } from "@/lib/data/cases/registry";
import { fetchFilteredClinicalCases } from "@/lib/dashboard-queries";

/** Casi mostrati in Prassi: catalogo attuale più i casi creati dall'utente. */
export async function fetchDashboardCaseRows(userId: string): Promise<ClinicalCaseRow[]> {
  const [dbCases, registry] = await Promise.all([
    fetchFilteredClinicalCases(userId, {}, 200),
    getPrassiRegistryCaseRows(),
  ]);
  const byId = new Map<string, ClinicalCaseRow>();
  for (const row of dbCases) byId.set(row.id, row);
  for (const row of registry) {
    const existing = byId.get(row.id);
    // Registered catalog titles win over a stale ClinicalCase row.
    byId.set(row.id, existing ? { ...existing, title: row.title } : row);
  }
  return Array.from(byId.values());
}
