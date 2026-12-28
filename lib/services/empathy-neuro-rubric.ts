/**
 * Rubrica neuro-psicologica dell'empatia clinica.
 * Quattro assi osservabili e la dinamica turno-per-turno.
 * Il coaching cita solo frasi realmente presenti nel colloquio.
 */

import { cueKind, emotionalCueSentence, hasEmotionalCue } from "@/lib/reports/emotional-cues";
import { clipText } from "@/lib/text/report-text";

export const EMPATHY_NEURO_AXES = [
  "Mentalizzazione e empatia cognitiva (mPFC/TPJ, modello ICE)",
  "Risonanza affettiva e regolazione (insula/dACC, affect labeling)",
  "Alleanza e agenzia condivisa (CARE, SPIKES, L. 219/2017 art. 1)",
  "Dinamica Suchman e rupture-repair (Safran e Muran)",
] as const;

export const EMPATHY_NEURO_PROMPT_APPENDIX = `
TASSONOMIA NEURO-PSICOLOGICA (da applicare alle etichette, senza inventare punteggi):
1. Mentalizzazione (mPFC/TPJ): ICE di Leventhal — idee, preoccupazioni, aspettative — e registro senza gergo opaco. Esempio buono: "Che idea si è fatto di questo dolore?".
2. Risonanza affettiva (insula anteriore/dACC): affect labeling di Lieberman. La validazione autentica nomina l'emozione del paziente. L'equanimità clinica resta presente senza fondersi. La rassicurazione formulaica ("stia tranquillo", "andrà tutto bene") aumenta l'allarme: è FORMULAIC_EMPATHY, non VALIDATION.
3. Alleanza (CARE, SPIKES, Self-Determination Theory, teach-back, L. 219/2017 art. 1): spiegare, poi chiedere cosa ha capito, e decidere insieme. Esempio: "Le ripeto con parole mie: vuole restare in osservazione, non andare subito a casa. Ho capito bene?".
4. Suchman: un cue emotivo del paziente chiede un continuer ("mi dica di questa paura"), non un terminator che cambia argomento. Safran e Muran: dopo una fase tecnica o una rottura, il ritorno sul vissuto è rupture-repair e va premiato.
5. URGENZA: una domanda anamnestica rapida in pronto soccorso NON è EMOTIONAL_BYPASS se il paziente non ha appena espresso un cue emotivo ignorato.
`;

const FORMULAIC_RE = /\b(stia tranquillo|stai tranquillo|andrà tutto bene|andra tutto bene|non si preoccupi|va tutto bene)\b/i;
const VALIDATION_RE = /\b(capisco|la paura|vedo che|è comprensibile|e comprensibile|deve essere stato|questo la)\b/i;

export type EmpathyCoaching = {
  strengths: string[];
  missed: string[];
  /** Frasi alternative, una per occasione mancata e mai ripetute. */
  suggestions: string[];
  trajectory: string;
  text: string;
};

function clipQuote(text: string, max = 120): string {
  return clipText(text.replace(/\s+/g, " "), max);
}

/** Risposte possibili per emozione. L'ordine evita di ripetere la stessa frase su turni diversi. */
const CONTINUERS: Record<ReturnType<typeof cueKind>, readonly string[]> = {
  fear: [
    "Capisco che questo la spaventi. Che cosa teme di più in questo momento?",
    "È comprensibile avere paura con un dolore così. Le dico subito cosa stiamo facendo e perché.",
  ],
  anger: [
    "Vedo quanto la fa arrabbiare, e voglio capire. Che cosa è andato storto prima di arrivare qui?",
    "Ha ragione a pretendere una spiegazione: ripartiamo da quello che le è successo.",
  ],
  loneliness: [
    "Affrontarlo da soli è pesante. C'è qualcuno che vuole che avvisiamo?",
    "Non deve affrontarlo senza aiuto: resto qui e le spiego ogni passaggio.",
  ],
  sadness: [
    "Si prenda un momento. Se le va, mi dica che cosa le pesa di più.",
    "Vedo quanto le costa parlarne. Possiamo fermarci un attimo.",
  ],
  distress: [
    "Vedo che sta soffrendo. Mi dica che cosa è più difficile da sopportare adesso.",
    "Sono qui con lei: le tolgo il dolore e intanto le spiego cosa facciamo.",
  ],
};

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 8);
}

export function buildEmpathyNeuroCoaching(
  chat: Array<{ role: string; content: string }> | null | undefined,
): EmpathyCoaching {
  const turns = Array.isArray(chat) ? chat : [];
  const strengths: string[] = [];
  const missed: string[] = [];
  let cues = 0;
  let captured = 0;
  let repairs = 0;
  let ruptureOpen = false;
  const suggestions: string[] = [];
  /** Un suggerimento per turno, mai ripetuto. */
  const suggest = (cue: string) => {
    const pool = [...CONTINUERS[cueKind(cue)], ...CONTINUERS.distress];
    const phrase = pool.find((candidate) => !suggestions.includes(candidate));
    if (phrase) suggestions.push(phrase);
  };

  for (let index = 0; index < turns.length; index += 1) {
    const turn = turns[index];
    const content = typeof turn?.content === "string" ? turn.content.trim() : "";
    if (!content) continue;
    if (turn.role !== "assistant" || !hasEmotionalCue(content)) continue;
    const cue = emotionalCueSentence(content);
    cues += 1;
    const next = turns.slice(index + 1).find((item) => item.role === "user" && item.content?.trim());
    const reply = next?.content?.trim() ?? "";
    if (!reply) {
      missed.push(`Il paziente ha detto «${clipQuote(cue)}» e il colloquio si è chiuso senza una risposta.`);
      ruptureOpen = true;
      continue;
    }
    if (FORMULAIC_RE.test(reply)) {
      missed.push(`Dopo «${clipQuote(cue, 80)}» la risposta «${clipQuote(reply, 80)}» rassicura senza ascoltare.`);
      suggest(cue);
      ruptureOpen = true;
      continue;
    }
    if (VALIDATION_RE.test(reply) || hasEmotionalCue(reply)) {
      captured += 1;
      if (strengths.length < 2) {
        const quote = sentences(reply)[0] ?? reply;
        strengths.push(`«${clipQuote(quote)}»: hai nominato il vissuto del paziente prima di proseguire.`);
      }
      if (ruptureOpen) repairs += 1;
      ruptureOpen = false;
      continue;
    }
    missed.push(`Dopo «${clipQuote(cue, 80)}» la risposta resta sul compito clinico.`);
    suggest(cue);
    ruptureOpen = true;
  }

  const doctorLines = turns
    .filter((turn) => turn.role === "user" && turn.content?.trim())
    .map((turn) => turn.content.trim());
  if (strengths.length === 0) {
    const anchored = doctorLines.find((line) => VALIDATION_RE.test(line) && !FORMULAIC_RE.test(line));
    if (anchored) {
      strengths.push(
        `«${clipQuote(sentences(anchored)[0] ?? anchored)}»: parole vicine al paziente, senza gergo.`,
      );
    }
  }

  const trajectory =
    doctorLines.length === 0
      ? "Nessuna frase del medico: la relazione non è osservabile."
      : cues === 0
        ? "Il paziente non ha espresso emozioni esplicite: le domande cliniche mirate sono adeguate."
        : repairs > 0
          ? "Dopo una fase tecnica sei tornato sul vissuto del paziente: la relazione si è ricomposta."
          : captured > 0
            ? "Hai accolto almeno un'emozione prima di tornare alle domande cliniche."
            : "Le emozioni espresse dal paziente non hanno ricevuto risposta.";

  const text = [
    strengths.length ? `Punti di forza: ${strengths.join(" ")}` : "",
    missed.length ? `Opportunità: ${missed.slice(0, 2).join(" ")}` : "",
    suggestions.length ? `Potevi dire: ${suggestions.slice(0, 2).map((phrase) => `«${phrase}»`).join(" oppure ")}` : "",
    trajectory,
  ]
    .filter(Boolean)
    .join(" ");

  return { strengths, missed, suggestions, trajectory, text };
}

export function mergeEmpathyCoaching(params: {
  neuro: EmpathyCoaching | string;
  ragFeedback?: string | null;
  empathyChunksPresent?: boolean;
}): string {
  const neuroText = typeof params.neuro === "string" ? params.neuro.trim() : params.neuro.text.trim();
  const rag = params.ragFeedback?.trim() ?? "";
  if (!neuroText) return rag;
  if (!params.empathyChunksPresent || !rag) return neuroText;
  return `${neuroText} ${rag}`;
}
