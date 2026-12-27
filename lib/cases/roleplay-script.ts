import { usablePatientPrompt } from "@/lib/cases/case-payload";

/**
 * Catalog script wins over a stale client or CaseNode copy.
 * A session variant keeps its own prompt only when the session is actually a variant.
 */
export function selectRoleplayScript(input: {
  isVariant?: boolean | null;
  variantPrompt?: string | null;
  catalogPrompt?: string | null;
  clientPrompt?: string | null;
}): string {
  if (input.isVariant) {
    const variant = usablePatientPrompt(input.variantPrompt);
    if (variant) return variant;
  }
  return usablePatientPrompt(input.catalogPrompt) || usablePatientPrompt(input.clientPrompt);
}
