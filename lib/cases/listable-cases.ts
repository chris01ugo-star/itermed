import { isKnowledgeBaseCaseIdShape, normalizeCaseLookupKey } from "@/lib/data/cases/registry-store";

/** Vecchi segnaposto dimostrativi: nessuna sessione si avvia con questi id. */
const LEGACY_DEMO_ID_RE = /^(?:demo|cs-\d{3})$/;

/**
 * Regola unica per gli elenchi di casi: si mostra solo ciò che la pagina del caso sa aprire.
 * - casi del catalogo attuale (JSON in `knowledge_base/` e casi autorali);
 * - casi creati dall'utente con l'editor (id generato da Prisma).
 *
 * `ClinicalCase` è uno specchio del catalogo: quando un JSON viene ritirato la riga resta attiva,
 * mentre la pagina risponde 404. Anche le varianti di maiuscole dello stesso id sono doppioni.
 */
export function isListableCaseRow(
  row: { id: string; createdById: string },
  userId: string,
  catalogIds: ReadonlySet<string>,
): boolean {
  if (catalogIds.has(row.id)) return true;
  if (row.createdById !== userId) return false;
  const key = normalizeCaseLookupKey(row.id);
  if (isKnowledgeBaseCaseIdShape(key) || LEGACY_DEMO_ID_RE.test(key)) return false;
  return !catalogIds.has(key) && !catalogIds.has(key.toUpperCase());
}
