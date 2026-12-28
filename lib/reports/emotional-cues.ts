/** Riconosce le espressioni emotive del paziente. Un'informazione clinica o sociale non è un cue. */

/** "Non ho paura", "nessuna ansia", "non sono preoccupato". */
const NEGATED_EMOTION =
  /(?:^|[^\p{L}])(?:non|nessun[ao]?|né|senza)\s+(?:(?:ho|sono|mi|sento|provo|avevo|ero|particolarmente|molto|affatto|più|in|di|particolar[ei]|alcuna?)\s+){0,4}(?:paur|ansi|preoccup|spavent|agitat|angosc|piang|arrabbiat|terror)\p{L}*/giu;

/** "Prendo un ansiolitico", "soffro di ansia dal 2010": anamnesi, non un vissuto del momento. */
const ANXIETY_HISTORY =
  /\p{L}*ansiolitic\p{L}*|(?:soffr\p{L}*|soffert\p{L}*|disturb\p{L}*|diagnosi|farmac\p{L}*|curat\p{L}*)\s+(?:di\s+|d['’]\s*|per\s+l['’]\s*)?ansia/giu;

const EMOTIONAL_CUE = new RegExp(
  [
    "paur(?:a|os)",
    "spavent",
    "terror",
    "angosc",
    "ansi(?:a|os)",
    "preoccup",
    "sono\\s+(?:\\p{L}+\\s+)?agitat",
    "mi\\s+agit",
    "piang",
    "non\\s+ce\\s+la\\s+faccio",
    "sto\\s+malissimo",
    "(?:sto|sto\\s+per|voglio|vado\\s+a)\\s+mori(?:re|rò)|(?:morirò|muoio)",
    // Solitudine come vissuto: "bevo solo occasionalmente" non lo è.
    "(?:mi\\s+sento|sono|mi\\s+hanno\\s+lasciat[oa])\\s+(?:(?:da|così|tanto|molto|completamente)\\s+)?sol[oa](?=\\s*(?:[.,;!?…]|$|e\\s|al\\s+mondo|con\\s+quest))",
    "abbandonat",
    "(?:è|sarà|sia|qualcosa\\s+di|una\\s+cosa)\\s+(?:molto\\s+|così\\s+)?grave\\s*(?:\\?|,\\s*(?:dottor|vero))",
    "arrabbiat|rabbia|indignat|furios",
    "mi\\s+aiuti|aiuto\\s*!",
  ].join("|"),
  "iu",
);

export function hasEmotionalCue(text: string | null | undefined): boolean {
  if (!text) return false;
  const present = text.replace(NEGATED_EMOTION, " ").replace(ANXIETY_HISTORY, " ");
  return EMOTIONAL_CUE.test(present);
}

/** Frase del paziente che contiene il cue, per citarla senza il resto della risposta. */
export function emotionalCueSentence(text: string): string {
  const parts = text.split(/(?<=[.!?…])\s+/).map((part) => part.trim());
  return parts.find((part) => hasEmotionalCue(part)) ?? text.trim();
}

/** Emozione prevalente, per proporre una risposta adatta al turno. */
export function cueKind(text: string): "fear" | "anger" | "loneliness" | "sadness" | "distress" {
  if (/arrabbiat|rabbia|indignat|furios/i.test(text)) return "anger";
  if (/\bsol[oa]\b|abbandonat/i.test(text)) return "loneliness";
  if (/piang/i.test(text)) return "sadness";
  if (/paur|spavent|terror|angosc|ansi|preoccup|mori|muoio|grave/i.test(text)) return "fear";
  return "distress";
}
