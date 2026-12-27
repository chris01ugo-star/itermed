import { usablePatientPrompt } from "@/lib/cases/case-payload";
import { patientSafeProse } from "@/lib/cases/resolve-patient-profile";
import { resolvePatientGrammaticalGender } from "@/lib/simulator/patient-grammatical-gender";

/**
 * Unfilled bracket slots the patient must never say.
 * Same shape the production bug emitted: `[sintomi attuali]`, `[nome]`, `[età]`.
 */
export const PATIENT_PLACEHOLDER_SOURCE = "\\[[A-Za-zÀ-ÿ0-9_ \\t/-]{3,40}\\]";

const PLACEHOLDER = new RegExp(PATIENT_PLACEHOLDER_SOURCE, "g");
const SYMPTOM =
  /\b(dolore|male|fa male|brucia|bruci\w*|febbre|febbr\w*|fiato|affanno|affann\w*|dispnea|sangue|sanguin\w*|emorrag\w*|gonfi\w*|nausea|vomit\w*|tosse|catarro|vertigin\w*|sven\w*|confus\w*|debole|debolezza|stanc\w*|prurit\w*|eruzion\w*|diarrea|diarroic\w*|scariche|stitichezz\w*|palpit\w*|petto|addome|testa|cefalea|nuca|brivid\w*|freddo|caldo|vista|velo|rigid\w*|formicol\w*|intorpid\w*|urina|peso|pallid\w*|luce|mamma|collo|dimentic\w*|smemor\w*|memoria|tubo|coagulo|provetta|campione|catetere|ittero|edema|zopp\w*|frattur\w*|convuls\w*|allucin\w*|delir\w*|insonni\w*|triste\w*|suicid\w*|agitaz\w*|ansia|piang\w*)\b/i;
const DIRECTOR_LINE =
  /^(roleplay\b|registro:|sei [A-ZÀ-Ÿ]\.|sei un paziente\b|sei una paziente\b|rispondi in prima persona\b)/i;
const INSTRUCTION =
  /\b(roleplay|registro:|non dire tu|non nominare|esempio:|se chiedono|se insistono|se ti |se propongono|se lasciano|se passano|se arriva|rispondi come|senza diagnosi|prima persona|massimo quattro|non fare discorsi|non fai discorsi|frasi di |poi ti perdi|la madre parla|va prefissata|non proporre)\b/i;
const REACTION =
  /\b(se\s+(mi|il medico|propone|chiede|date|danno|offre|parla|vuole)|non\s+voglio|rifiut\w*|accett\w*\s+se)\b/i;
const EMPTY_FACT =
  /motivo di accesso da raccogliere|sintomi da inquadrare|non specificat|usa il copione|^\(non\b|^\(nessun/i;

const STAGE_TO_PROSE: Array<[RegExp, string]> = [
  [/\[\s*batte i denti\s*\]/gi, "mi battono i denti"],
  [/\[\s*brividi\s*\]/gi, "ho i brividi"],
  [/\[\s*geme\s*\]/gi, ""],
  [/\[\s*urla\s*\]/gi, ""],
  [/\[\s*stringe i pugni\s*\]/gi, ""],
  [/\[\s*tiene il ginocchio\s*\]/gi, "mi tengo il ginocchio"],
  [/\[\s*si tocca la tempia\s*\]/gi, "mi fa male la tempia"],
  [/\[\s*mostra il polpastrello\s*\]/gi, ""],
  [/\[\s*mostra il metotrexato\s*\]/gi, ""],
];

export type PatientOpeningInput = {
  chiefComplaint?: string | null;
  presentation?: string | null;
  patientPrompt?: string | null;
  clinicalStory?: string | null;
  physicalExamSummary?: string | null;
  patientName?: string | null;
  patientSex?: string | null;
};

function tidy(value: string): string {
  return value.replace(/\s+/g, " ").replace(/\s+([,.;!?])/g, "$1").trim();
}

function placeholderPattern(): RegExp {
  return new RegExp(PLACEHOLDER.source, "g");
}

export function hasPatientPlaceholder(text: string | null | undefined): boolean {
  if (!text) return false;
  return new RegExp(PLACEHOLDER.source).test(text);
}

/** Turns stage directions into words, then deletes every remaining bracket slot. */
export function scrubPatientBrackets(text: string | null | undefined): string {
  let value = text ?? "";
  for (const [pattern, replacement] of STAGE_TO_PROSE) {
    value = value.replace(pattern, replacement);
  }
  value = value.replace(placeholderPattern(), " ");
  return tidy(value);
}

function sentencesOf(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((part) => tidy(part.replace(/^«+|»+$/g, "")))
    .filter((part) => part.length >= 8);
}

function quotedLines(text: string): string[] {
  const out: string[] = [];
  const pattern = /«([^»]+)»/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 56), match.index);
    if (/\bse\s+(?:mi\s+)?(?:propone|proponi|propongono|offri|offre)\b/i.test(before)) continue;
    const line = scrubPatientBrackets(match[1] ?? "");
    if (line.length >= 8 && !INSTRUCTION.test(line) && !EMPTY_FACT.test(line)) out.push(line);
  }
  return out;
}

function asLivedClause(sentence: string, sex: "M" | "F" | null): string {
  let text = scrubPatientBrackets(sentence)
    .replace(/^(?:uomo|donna|paziente|signore|signora)\b[^.]{0,48},\s*/i, "")
    .replace(/\bfebbre assente\b/gi, "non ho febbre")
    .replace(/\bniente emorragia maggiore\b/gi, "non ho un sanguinamento importante")
    .replace(/\bniente sanguinamento maggiore\b/gi, "non ho un sanguinamento importante")
    .replace(/\b(?:il|la)\s+paziente\s+ha\b/gi, "ho")
    .replace(/\briferisce di avere\b/gi, "ho")
    .replace(/\briferisce di\b/gi, "")
    .replace(/\briferisce\b/gi, "")
    .replace(/\blamenta\b/gi, "ho")
    .replace(/\bhai\b/gi, "ho")
    .replace(/\bdimentichi\b/gi, "dimentico")
    .replace(/\bti fa male\b/gi, "mi fa male")
    .replace(/\bti senti\b/gi, "mi sento")
    .replace(/\bfai fatica\b/gi, "faccio fatica")
    .replace(/[«»]/g, "");
  if (!/\b(io|ho|mi|sono|sento|sto)\b/i.test(text) && /\bha\b/i.test(text)) {
    text = text.replace(/\bha\b/i, "ho");
  }
  if (sex === "F") {
    text = text
      .replace(/\bsono pallido\b/gi, "sono pallida")
      .replace(/\bsono venuto\b/gi, "sono venuta")
      .replace(/\bsono preoccupato\b/gi, "sono preoccupata")
      .replace(/\bsono stanco\b/gi, "sono stanca")
      .replace(/\bstanco\b/gi, "stanca");
  }
  if (sex === "M") {
    text = text
      .replace(/\bsono pallida\b/gi, "sono pallido")
      .replace(/\bsono venuta\b/gi, "sono venuto")
      .replace(/\bsono preoccupata\b/gi, "sono preoccupato")
      .replace(/\bsono stanca\b/gi, "sono stanco");
  }
  text = text.replace(/(?<!sono )\bpallida\b/gi, sex === "M" ? "sono pallido" : "sono pallida");
  return tidy(text).replace(/[.…]+$/g, "");
}

function scoreSentence(sentence: string, quoted: boolean): number {
  if (EMPTY_FACT.test(sentence)) return -5;
  if (!quoted && (INSTRUCTION.test(sentence) || REACTION.test(sentence) || DIRECTOR_LINE.test(sentence))) return -5;
  let score = quoted ? 5 : 0;
  if (/\b(ho|mi|sono|sento|sto)\b/i.test(sentence)) score += 2;
  if (SYMPTOM.test(sentence)) score += 3;
  if (sentence.length < 12) score -= 2;
  if (/\bsto bene\b/i.test(sentence)) score += 3;
  return score;
}

function finishOpening(body: string): string {
  const cleaned = scrubPatientBrackets(body)
    .replace(/^buongiorno[.,]?\s*/i, "")
    .replace(/non sto bene, e per questo sono venut[oa] qui\.?/gi, "")
    .trim();
  if (cleaned.length < 8 || hasPatientPlaceholder(cleaned) || /sintomi attuali/i.test(cleaned)) {
    return "";
  }
  return cleaned.length > 280 ? `${cleaned.slice(0, 279).trim()}…` : cleaned;
}

/**
 * First-person opening from the case's own complaint.
 * Never returns a square-bracket slot.
 */
export function buildPatientOpeningMessage(input: PatientOpeningInput): string {
  const sex = resolvePatientGrammaticalGender(input.patientSex);
  const sources = [
    usablePatientPrompt(input.patientPrompt),
    input.presentation,
    input.chiefComplaint,
    input.clinicalStory,
    input.physicalExamSummary,
  ];
  const ranked: Array<{ score: number; text: string }> = [];
  for (const source of sources) {
    const safe = patientSafeProse(source);
    if (!safe) continue;
    for (const quote of quotedLines(safe)) {
      const lived = asLivedClause(quote, sex);
      if (lived.length < 8) continue;
      if (lived.length < 16 && !SYMPTOM.test(lived)) continue;
      const score = scoreSentence(lived, true);
      if (score >= 3) ranked.push({ score, text: lived });
    }
    for (const sentence of sentencesOf(safe)) {
      const lived = asLivedClause(sentence, sex);
      if (lived.length < 8) continue;
      const score = scoreSentence(lived, false);
      if (score >= 3) ranked.push({ score, text: lived });
    }
    if (ranked.length > 0) break;
  }
  if (ranked.length === 0) {
    for (const source of sources) {
      const safe = patientSafeProse(source);
      for (const sentence of [...quotedLines(safe), ...sentencesOf(safe)]) {
        const lived = asLivedClause(sentence, sex);
        if (lived.length < 8 || EMPTY_FACT.test(lived) || DIRECTOR_LINE.test(lived)) continue;
        if (lived.length < 12 && !/\b(ho|sono|sto|mi)\b/i.test(lived) && !SYMPTOM.test(lived)) continue;
        if (INSTRUCTION.test(sentence) || REACTION.test(sentence)) continue;
        ranked.push({ score: SYMPTOM.test(lived) ? 2 : 1, text: lived });
      }
      if (ranked.length > 0) break;
    }
  }
  ranked.sort((a, b) => b.score - a.score);
  const unique: string[] = [];
  for (const row of ranked) {
    if (unique.some((item) => item.toLowerCase() === row.text.toLowerCase())) continue;
    unique.push(row.text);
    if (unique.length >= 2) break;
  }
  const opening = finishOpening(unique.join(". "));
  const triage = `${input.chiefComplaint ?? ""} ${input.presentation ?? ""}`;
  const missing = CARDINAL_SYMPTOMS.filter(
    (item) => item.pattern.test(triage) && !item.negated?.test(triage) && !item.pattern.test(opening) && !item.spoken?.test(opening),
  );
  if (missing.length === 0) return opening;
  const lived = asLivedClause(patientSafeProse(input.chiefComplaint) || patientSafeProse(input.presentation), sex);
  if (!lived || lived.length < 12 || /raccomandazione|proposta|collega/i.test(lived)) return opening;
  return finishOpening([opening, lived].filter(Boolean).join(". "));
}

const CARDINAL_SYMPTOMS: Array<{ pattern: RegExp; spoken?: RegExp; negated?: RegExp }> = [
  { pattern: /vomit\w*.{0,24}sangue|sangue.{0,24}vomit|ematemesi/i },
  { pattern: /feci scure|melena/i },
  { pattern: /diarrea|scariche diarro/i },
  {
    pattern: /dolore (?:toracico|al petto|dietro lo sterno)|peso dietro lo sterno/i,
    spoken: /dolore da infarto|dolore al petto|peso dietro lo sterno/i,
    negated: /non dolore toracico|dolore toracico assente|senza dolore toracico/i,
  },
  { pattern: /dispnea|affanno|fiato|fatica a respir|difficolt[aà] a respir/i },
  { pattern: /febbre/i },
  { pattern: /sincope|svenut|svenimento/i },
];

/** Lived complaint extracted from a director script, without stage directions. */
export function extractLivedComplaint(script: string | null | undefined): string {
  const safe = patientSafeProse(usablePatientPrompt(script));
  if (!safe) return "";
  const kept = sentencesOf(safe).filter((sentence) => {
    if (EMPTY_FACT.test(sentence) || INSTRUCTION.test(sentence) || REACTION.test(sentence)) return false;
    if (DIRECTOR_LINE.test(sentence) && !SYMPTOM.test(sentence)) return false;
    return sentence.length >= 12 || SYMPTOM.test(sentence);
  });
  if (kept.length > 0) return kept.slice(0, 3).join(" ");
  const quotes = quotedLines(safe).filter((line) => line.length >= 16 || SYMPTOM.test(line));
  return quotes.slice(0, 2).join(". ");
}
