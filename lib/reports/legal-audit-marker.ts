/**
 * Marker persisted in uncoveredAreas when the LLM call fails (timeout, rete, Zod).
 * Separato dal servizio: lo legge anche la pagina del report, che gira nel browser.
 */
export const LEGAL_AUDIT_TECHNICAL_MARKER = "TECHNICAL_UNAVAILABLE";
