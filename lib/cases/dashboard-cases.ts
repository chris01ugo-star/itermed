import "server-only";

import type { ClinicalCaseRow } from "@/components/dashboard/ClinicalCaseCard";
import { getPrassiRegistryCaseRows } from "@/lib/data/cases/registry";
import { fetchFilteredClinicalCases } from "@/lib/dashboard-queries";

/** Casi mostrati in Prassi: catalogo attuale, casi creati dall'utente e casi globali degli admin. */
export async function fetchDashboardCaseRows(userId: string): Promise<ClinicalCaseRow[]> {
  const registry = await getPrassiRegistryCaseRows();
  // Le righe specchio del catalogo sono più di 200: non devono togliere posto ai casi dell'editor.
  const dbCases = await fetchFilteredClinicalCases(userId, {}, registry.length + 200);
  const byId = new Map<string, ClinicalCaseRow>();
  for (const row of dbCases) byId.set(row.id, row);
  for (const row of registry) {
    const existing = byId.get(row.id);
    // Registered catalog titles win over a stale ClinicalCase row.
    byId.set(row.id, existing ? { ...existing, title: row.title } : row);
  }
  return Array.from(byId.values());
}
