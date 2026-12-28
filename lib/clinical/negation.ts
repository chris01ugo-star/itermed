/** Menzioni e negazioni in italiano clinico, frase per frase. */

const NEGATION =
  /\b(?:non|nessun[ao]?|senza|no|nega|evit\w*|esclu\w*|assenza di|sospend\w*|sospes[oa]|controindicat\w*)\b(?:\s+\S+){0,3}\s*$/;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ \t]+/g, " ");
}

function clauses(text: string): string[] {
  return normalize(text).split(/[.;:,!?\n]+/);
}

/** Vero se `term` compare almeno una volta senza una negazione nelle parole che lo precedono. */
export function mentionsAffirmatively(text: string, term: string): boolean {
  const needle = normalize(term).trim();
  if (!needle) return false;
  return clauses(text).some((clause) => {
    let from = 0;
    for (;;) {
      const at = clause.indexOf(needle, from);
      if (at < 0) return false;
      const startsWord = at === 0 || /[^a-z0-9]/.test(clause[at - 1]!);
      if (startsWord && !NEGATION.test(clause.slice(0, at))) return true;
      from = at + needle.length;
    }
  });
}

/** Toglie "nessuna insufficienza renale", "non controindicato" e simili prima di cercare un rischio. */
export function stripNegatedRisks(text: string): string {
  return normalize(text).replace(
    /\b(?:nessun[ao]?|senza|assenza di|esclus[ao]|nega|non (?:ha|e|c'e|vi e|vi sono|risulta|risultano|presenta|nota)?)\s*(?:\S+\s+){0,2}?(?:insufficienza renale|controindica\w*|allergi\w*)/g,
    " ",
  );
}
