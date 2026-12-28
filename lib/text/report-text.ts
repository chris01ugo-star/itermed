/**
 * Testo dei report. Funzioni pure, usate sia dal server sia dalla schermata.
 * Nessun testo mostrato allo studente si interrompe a metà parola.
 */

const ENTITIES: Record<string, string> = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** `&lt;90'` diventa `<90'`. Ripete il passaggio per i testi codificati due volte. */
export function decodeHtmlEntities(text: string): string {
  let current = text;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = current.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
      if (body[0] !== "#") return ENTITIES[body.toLowerCase()] ?? match;
      const code = /^#x/i.test(body) ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    });
    if (next === current) return next;
    current = next;
  }
  return current;
}

/** Abbreviazioni il cui punto non chiude la frase. */
const ABBREVIATION = /(?:^|[\s([«"'])(?:art|artt|n|nn|l|d|lgs|c|co|p|pp|cfr|es|ecc|sig|dott|dr|prof|sez|lett|cap|vs|ca|max|min|tab|fig|h|die|cpr|fl)\.$/i;

/** Divide in frasi senza spezzare "art. 5", "L. 219/2017" o i decimali. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    let buffer = "";
    for (const piece of line.trim().split(/(?<=[.!?…][»"')\]]?)\s+/)) {
      buffer = buffer ? `${buffer} ${piece}` : piece;
      if (ABBREVIATION.test(buffer)) continue;
      out.push(buffer);
      buffer = "";
    }
    if (buffer) out.push(buffer);
  }
  return out.map((sentence) => sentence.trim()).filter(Boolean);
}

/**
 * Accorcia un testo senza tagliare una parola: prima alla fine di una frase,
 * altrimenti all'ultima parola intera, con i puntini.
 */
export function clipText(value: unknown, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length <= max) return text;
  let kept = "";
  for (const sentence of splitSentences(text)) {
    const next = kept ? `${kept} ${sentence}` : sentence;
    if (next.length > max) break;
    kept = next;
  }
  if (kept.length >= max * 0.5) return kept;
  const head = text.slice(0, max - 1);
  const space = head.search(/\s\S*$/);
  const whole = space > 0 ? head.slice(0, space) : head;
  return `${whole.replace(/[\s,;:([«–—-]+$/u, "")}…`;
}

/** Toglie le frasi che soddisfano il filtro e lascia intatte le altre. */
export function dropSentences(text: string | null | undefined, shouldDrop: (sentence: string) => boolean): string {
  return splitSentences(text ?? "")
    .filter((sentence) => !shouldDrop(sentence))
    .join(" ");
}

/** Scuse sul materiale recuperato: riguardano il sistema, non lo studente. */
const RETRIEVAL_META =
  /\bestratt[oi]\b|\bframment[oi]\b|\bcorpus\b|\bchunk\b|\bRAG\b|riferimenti bibliografici|solo bibliografi|contesto (?:fornito|documentale|disponibile|recuperato)|(?:nel|dal) contesto\b.{0,40}\b(?:estratt|document|linee guida|framework)|(?:document[oi]|font[ei]|materiale|linee guida|testi?) (?:fornit[oiae]|recuperat[oiae]|disponibil[ei]|a disposizione)|giustificazione ancorata/i;

export function isRetrievalMeta(sentence: string): boolean {
  return RETRIEVAL_META.test(sentence);
}

export function stripRetrievalMeta(text: string | null | undefined): string {
  return dropSentences(text, isRetrievalMeta);
}

/** Calcoli del motore: "100 − 20 con tetto a 20", "punteggio massimo", "penalità previste". */
const SCORING_JARGON =
  /\d+\s*[−–-]\s*\d+\s*(?:=|con\b)|\btetto\b|\b(?:punteggio|score|voto|pilastro)\b|penalit[àa]|\d+\s*punti\b|\bdecurtazion|(?:efficiency|accuracy|compliance)score|\bmax\s*\d|sbarramento/i;

export function stripScoringJargon(text: string | null | undefined): string {
  return dropSentences(text, (sentence) => SCORING_JARGON.test(sentence));
}

/** "costo non fornito nel catalogo": nota tecnica, tolta anche se è solo una parte della frase. */
const MISSING_PRICE =
  /\s*[;,(–—-]?\s*(?:(?:il|la|con)\s+)?(?:cost[oi]|prezz[oi]|tariff[ae])\s+(?:\p{L}+\s+)?non\s+(?:è\s+)?(?:fornit|disponibil|present|indicat|riportat|specificat)[^.;)]*\)?/giu;

export function stripMissingPrice(text: string | null | undefined): string {
  return (text ?? "")
    .replace(MISSING_PRICE, "")
    .replace(/^\s*[.;,]\s*/, "")
    .trim();
}

/** Una o due frasi intere per la tabella dei pilastri. */
export function shortSummary(text: string | null | undefined, max = 240): string {
  const sentences = splitSentences(stripRetrievalMeta(stripScoringJargon(text)));
  const first = sentences[0] ?? "";
  if (!first) return "";
  const two = sentences[1] ? `${first} ${sentences[1]}` : first;
  return two.length <= max ? two : clipText(first, max);
}
