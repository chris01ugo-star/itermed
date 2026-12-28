/**
 * Il paziente può parlare? Se no, l'anamnesi dal paziente e la relazione con lui
 * non sono valutabili, e il consenso segue lo stato di necessità.
 */
export type CommunicationState = "VERBAL" | "ARREST" | "UNCONSCIOUS" | "NON_VERBAL";

export type CaseCommunicationProfile = {
  state: CommunicationState;
  /** Falso quando l'anamnesi va raccolta da altri o rinviata. */
  canGiveHistory: boolean;
  /** Stato di necessità: la cura urgente non attende il consenso. */
  emergencyNecessity: boolean;
  reason: string | null;
};

const NOT_NOW = /\bnon (?:e|sei) in (?:peri-?)?arresto|\bperi-?arresto|\brosc\b|dose da arresto/;

const ARREST =
  /\bin arresto\b|\bsenza polso\b|\bnon ha polso\b|attivita elettrica senza polso|\barresto (?:cardiaco )?in (?:fibrillazione ventricolare|pea|asistolia)|\barresto in ritmo/;

const UNCONSCIOUS =
  /non hai ripreso conoscenza|non riprende conoscenza|non rispondi alle domande|\bincoscient[ei]\b|priv[oa] di (?:coscienza|sensi)|\bin coma\b|\bcomatos[oa]\b|\bgcs\s*[3-8]\b|morte encefalica|respira appena/;

const NON_VERBAL = /non puoi parlare|\bnon parlo perche|\bmutacic[oa]\b|\bnon verbale\b/;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

const VERBAL: CaseCommunicationProfile = {
  state: "VERBAL",
  canGiveHistory: true,
  emergencyNecessity: false,
  reason: null,
};

/**
 * Un flag autorato nel caso vince: `communicationState` e `emergencyNecessity`
 * in `baselineExamFindings`. Altrimenti si leggono titolo, prompt e condizione.
 */
export function resolveCommunicationProfile(input: {
  title?: string | null;
  patientPrompt?: string | null;
  description?: string | null;
  condition?: string | null;
  baselineExamFindings?: unknown;
}): CaseCommunicationProfile {
  const baseline =
    input.baselineExamFindings && typeof input.baselineExamFindings === "object" && !Array.isArray(input.baselineExamFindings)
      ? (input.baselineExamFindings as { communicationState?: unknown; emergencyNecessity?: unknown })
      : {};
  const authoredNecessity = baseline.emergencyNecessity === true;

  const build = (state: CommunicationState): CaseCommunicationProfile => {
    if (state === "VERBAL") {
      return authoredNecessity
        ? { ...VERBAL, emergencyNecessity: true, reason: "Stato di necessità indicato dal caso." }
        : VERBAL;
    }
    const reason = {
      ARREST: "Paziente in arresto cardiaco.",
      UNCONSCIOUS: "Paziente incosciente.",
      NON_VERBAL: "Paziente che non può parlare.",
    }[state];
    return {
      state,
      canGiveHistory: false,
      emergencyNecessity: authoredNecessity || state !== "NON_VERBAL",
      reason,
    };
  };

  const authored = baseline.communicationState;
  if (authored === "VERBAL" || authored === "ARREST" || authored === "UNCONSCIOUS" || authored === "NON_VERBAL") {
    return build(authored);
  }

  const sentences = normalize(
    [input.title, input.patientPrompt, input.description, input.condition].filter(Boolean).join(". "),
  ).split(/(?<=[.!?;:])\s+/);
  const matches = (re: RegExp) => sentences.some((sentence) => re.test(sentence));

  if (sentences.some((sentence) => ARREST.test(sentence) && !NOT_NOW.test(sentence))) return build("ARREST");
  if (matches(UNCONSCIOUS)) return build("UNCONSCIOUS");
  if (matches(NON_VERBAL)) return build("NON_VERBAL");
  return build("VERBAL");
}
