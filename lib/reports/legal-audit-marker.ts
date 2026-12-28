/**
 * Marker persisted in uncoveredAreas when the LLM call fails (timeout, rete, Zod).
 * Separato dal servizio: lo legge anche la pagina del report, che gira nel browser.
 */
export const LEGAL_AUDIT_TECHNICAL_MARKER = "TECHNICAL_UNAVAILABLE";

/** Testo unico per la perizia non completata. Vale anche per i report salvati prima di questa versione. */
export const LEGAL_AUDIT_UNAVAILABLE_TEXT =
  "La perizia medico-legale non è stata completata per un problema tecnico. Non è un giudizio sulla tua condotta: la Tutela non ha un voto finché la valutazione non viene ripetuta.";
