import { extractPatientPromptFromNode } from "@/lib/cases/case-payload";
import { isKnowledgeBaseCaseIdShape, normalizeCaseLookupKey } from "@/lib/data/cases/registry-store";

/** Vecchi segnaposto dimostrativi: nessuna sessione si avvia con questi id. */
const LEGACY_DEMO_ID_RE = /^(?:demo|cs-\d{3})$/;

/** Autore tecnico dei seed (`prisma/seed-aequan-cases.ts`): ricrea le demo con un id Prisma. */
export const SEED_AUTHOR_ID = "mock-dev-user-id";

export type ListableCaseRow = {
  id: string;
  title: string;
  description: string;
  isGlobal: boolean;
  createdById: string;
  createdBy: { role: string };
  nodes: { content: unknown }[];
};

/**
 * Regola unica per gli elenchi di casi: si mostra solo ciò che la pagina del caso sa aprire.
 * - casi del catalogo attuale (JSON in `knowledge_base/` e casi autorali);
 * - casi creati dall'utente con l'editor (id generato da Prisma);
 * - casi dell'editor pubblicati come globali da un amministratore, se giocabili.
 *
 * `ClinicalCase` è uno specchio del catalogo: quando un JSON viene ritirato la riga resta attiva,
 * mentre la pagina risponde 404. Anche le varianti di maiuscole dello stesso id sono doppioni.
 * Queste righe sono `isGlobal` e possono avere un admin come autore: l'id si controlla per primo.
 */
export function isListableCaseRow(
  row: ListableCaseRow,
  userId: string,
  catalogIds: ReadonlySet<string>,
): boolean {
  if (catalogIds.has(row.id)) return true;
  const key = normalizeCaseLookupKey(row.id);
  if (isKnowledgeBaseCaseIdShape(key) || LEGACY_DEMO_ID_RE.test(key)) return false;
  if (catalogIds.has(key) || catalogIds.has(key.toUpperCase())) return false;
  return row.createdById === userId || isPublishedByAdmin(row);
}

function isPublishedByAdmin(row: ListableCaseRow): boolean {
  return (
    row.isGlobal &&
    row.createdBy.role === "ADMIN" &&
    row.createdById !== SEED_AUTHOR_ID &&
    row.title.trim().length > 0 &&
    row.description.trim().length > 0 &&
    extractPatientPromptFromNode(row.nodes[0]?.content).length > 0
  );
}
