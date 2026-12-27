/**
 * Patient identity shown to the student and to the patient model.
 * Full given names and surnames never leave this module as a display label.
 */

const INITIALS_RE = /^[A-ZÀ-Ý]\.(?:[A-ZÀ-Ý]\.)*$/;

export function isAnonymousInitials(value: string | null | undefined): boolean {
  return INITIALS_RE.test((value ?? "").trim());
}

/** `Chiara Romano` → `C.R.`, `Paola N.` → `P.N.`, `Giovanni` → `G.` */
export function patientInitials(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text || text === "(non indicato)") return "";
  if (isAnonymousInitials(text)) return text;
  const parts = text
    .replace(/[.]/g, " ")
    .split(/\s+/)
    .map((part) => part.replace(/[^A-Za-zÀ-ÿ'-]/g, ""))
    .filter((part) => part.length > 0);
  if (parts.length === 0) return "";
  return parts.map((part) => `${part[0]!.toUpperCase()}.`).join("");
}

export function anonymousPatientHeader(input: {
  initials?: string | null;
  sex?: string | null;
  age?: number | null;
}): string {
  const initials = patientInitials(input.initials) || (input.initials ?? "").trim();
  const who = initials ? `Paziente ${initials}` : "Paziente";
  const sex = (input.sex ?? "").trim().toUpperCase();
  const sexLabel = sex === "F" || sex === "DONNA" || sex === "FEMMINA" ? "Donna" : sex === "M" || sex === "UOMO" || sex === "MASCHIO" ? "Uomo" : null;
  const ageLabel =
    typeof input.age === "number" && Number.isFinite(input.age) ? `${Math.round(input.age)} anni` : null;
  const tail = [sexLabel, ageLabel].filter(Boolean).join(", ");
  return tail ? `${who} — ${tail}` : who;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Tokens of a stored patient name that must not remain visible. */
export function patientNameTokens(raw: string | null | undefined): string[] {
  const text = (raw ?? "").trim();
  if (!text || isAnonymousInitials(text)) return [];
  const full = text.replace(/\s+/g, " ");
  const parts = full
    .replace(/[.]/g, " ")
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
  return [...new Set([full, ...parts])].sort((a, b) => b.length - a.length);
}

export function anonymizePatientText(
  text: string | null | undefined,
  rawName: string | null | undefined,
): string {
  const source = text ?? "";
  if (!source) return source;
  const initials = patientInitials(rawName);
  if (!initials) return source;
  let out = source;
  for (const token of patientNameTokens(rawName)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(token)}(?![\\p{L}\\p{N}])`, "gu");
    out = out.replace(pattern, initials);
  }
  return out;
}

export function anonymizeUnknownStrings(value: unknown, rawName: string | null | undefined): unknown {
  if (!rawName || isAnonymousInitials(rawName)) return value;
  if (typeof value === "string") return anonymizePatientText(value, rawName);
  if (Array.isArray(value)) return value.map((item) => anonymizeUnknownStrings(item, rawName));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = anonymizeUnknownStrings(nested, rawName);
    }
    return out;
  }
  return value;
}

const NARRATIVE_STOP = new Set([
  "uomo",
  "donna",
  "paziente",
  "signora",
  "signore",
  "ragazzo",
  "ragazza",
]);

/**
 * Given name still written in case prose when demographics only store initials.
 * `Luca si presenta`, `Paolo, 40 anni`, `mi chiamo Nadia`, `figlia di Elena`.
 */
export function extractNarrativePatientName(...texts: Array<string | null | undefined>): string | null {
  const blob = texts.map((text) => text?.trim() ?? "").filter(Boolean).join("\n");
  if (!blob) return null;
  const patterns = [
    /\bmi chiamo\s+([A-ZÀ-Ý][a-zà-ÿ'-]{2,24})/i,
    /\bsono\s+(?:la\s+signora|il\s+signor[e]?)\s+([A-ZÀ-Ý][a-zà-ÿ'-]{2,24})/i,
    /\b(?:figlia|figlio|moglie|marito|padre|madre|fratello|sorella)\s+di\s+([A-ZÀ-Ý][a-zà-ÿ'-]{2,24})/i,
    /\b(?:dice|dicono):\s*([A-ZÀ-Ý][a-zà-ÿ'-]{2,24})\s+ha\b/,
    /(?:^|\n)([A-ZÀ-Ý][a-zà-ÿ'-]{2,24}),\s*\d{1,3}\s*anni\b/,
    /(?:^|\n)([A-ZÀ-Ý][a-zà-ÿ'-]{2,24})\s+(?:si presenta|riferisce|è un|è una|presenta|appare)\b/,
    /\bsono\s+([A-ZÀ-Ý][a-zà-ÿ'-]{2,24})\b/,
    /\bsei\s+([A-ZÀ-Ý][a-zà-ÿ'-]{2,24})\b/i,
  ];
  for (const pattern of patterns) {
    const match = blob.match(pattern);
    const token = match?.[1]?.replace(/[,.:;]+$/g, "") ?? "";
    if (!token || NARRATIVE_STOP.has(token.toLowerCase())) continue;
    if (isAnonymousInitials(token)) continue;
    // The `i` flag would otherwise treat ordinary words such as "settimane" as a name.
    if (token[0] !== token[0]?.toUpperCase()) continue;
    return token;
  }
  return null;
}

/** Name to strip from visible prose: stored full name, otherwise a name still in the narrative. */
export function patientNameForAnonymity(
  storedName: string | null | undefined,
  ...texts: Array<string | null | undefined>
): string | null {
  const stored = (storedName ?? "").trim();
  if (stored && stored !== "(non indicato)" && !isAnonymousInitials(stored)) return stored;
  return extractNarrativePatientName(...texts);
}

/** True when a visible label still contains a full given name or surname. */
export function exposesFullPatientName(value: string | null | undefined, rawName?: string | null): boolean {
  const text = (value ?? "").trim();
  if (!text) return false;
  if (rawName && !isAnonymousInitials(rawName)) {
    return patientNameTokens(rawName).some((token) => {
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(token)}(?![\\p{L}\\p{N}])`, "u");
      return pattern.test(text);
    });
  }
  return /\b[A-ZÀ-Ý][a-zà-ÿ'-]{2,}\s+[A-ZÀ-Ý][a-zà-ÿ'-]{2,}\b/.test(text);
}
