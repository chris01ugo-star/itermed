import type { CaseCommunicationProfile } from "@/lib/services/case-communication-profile";
import type { ConsentAssessment } from "@/lib/services/informed-consent-policy";
import { PILLAR_INSUFFICIENCY_THRESHOLD } from "@/lib/services/evaluation-scoring";

export const LEGAL_PENALTY = {
  consentMissing: 30,
  consentLate: 20,
  hivWithoutConsent: 40,
  dischargeMissing: 25,
  differentialMissing: 20,
  allergiesNotAsked: 10,
  /** Tutte le azioni obbligatorie omesse. In proporzione se sono solo alcune. */
  omissionsMax: 30,
} as const;

/** L'audit LLM sposta la base al massimo di tanto. */
export const LEGAL_LLM_MARGIN = 15;
/** Senza alcun atto documentato non c'è tutela da graduare. */
const NO_ACTIVITY_CEILING = 15;

export type LegalFinding = { id: string; label: string; detail: string; penalty: number };

export type LegalBase = { score: number; findings: LegalFinding[] };

const DIFFERENTIAL_RE =
  /diagnosi differenzial|diagnosi alternativ|\besclu[dst]|\besclusion|\bipotesi\b|in alternativa|\balternativ[ae]\b|meno probabil|\bd\.?d\.?x\b|\bvs\.? /i;

const ALLERGY_RE = /allergi|intolleranz|anafil/i;

/** Righe "=== TITOLO ===" del modulo: il titolo non prova che la sezione sia stata scritta. */
function writtenBody(report: string | null | undefined): string {
  return (report ?? "").replace(/^\s*=+[^=\n]*=+\s*$/gm, "").trim();
}

export function documentsDifferential(params: {
  doctorText: string;
  reportText?: string | null;
  clinicalSummary?: string | null;
}): boolean {
  return DIFFERENTIAL_RE.test(
    [params.doctorText, writtenBody(params.reportText), params.clinicalSummary ?? ""].join("\n"),
  );
}

/** Base della tutela: solo fatti registrati sul server. Ogni malus ha una voce propria. */
export function computeLegalBase(params: {
  consent: ConsentAssessment;
  dischargeValid: boolean;
  chatHistory: ReadonlyArray<{ role: string; content: string }>;
  reportText?: string | null;
  clinicalSummary?: string | null;
  /** Esami, manovre e farmaci che il caso richiede e lo studente può eseguire. */
  requiredCount: number;
  omittedActions: readonly string[];
  prescribedCount: number;
  executedCount: number;
  communication: CaseCommunicationProfile;
}): LegalBase {
  const findings: LegalFinding[] = [];
  const add = (id: string, label: string, detail: string, penalty: number) => {
    if (penalty > 0) findings.push({ id, label, detail, penalty });
  };
  const doctorText = params.chatHistory
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .join("\n");

  if (params.consent.status === "MISSING") {
    if (params.consent.hivTestIds.length > 0) {
      add("hiv", "Test HIV senza consenso", params.consent.rationale, LEGAL_PENALTY.hivWithoutConsent);
    } else {
      add("consent", "Consenso informato assente", params.consent.rationale, LEGAL_PENALTY.consentMissing);
    }
  } else if (params.consent.status === "LATE") {
    add("consent", "Consenso informato tardivo", params.consent.rationale, LEGAL_PENALTY.consentLate);
  }

  if (!params.dischargeValid) {
    add(
      "discharge",
      "Diario di dimissione",
      "Diario assente o più corto di 15 caratteri.",
      LEGAL_PENALTY.dischargeMissing,
    );
  }

  // In arresto o in stato di necessità la terapia non attende il ragionamento scritto.
  if (!params.communication.emergencyNecessity && !documentsDifferential({ ...params, doctorText })) {
    add(
      "differential",
      "Diagnosi differenziale non documentata",
      "Nessuna alternativa discussa o esclusa in chat, nel referto o nel diario.",
      LEGAL_PENALTY.differentialMissing,
    );
  }

  if (
    params.prescribedCount > 0 &&
    !params.communication.emergencyNecessity &&
    !ALLERGY_RE.test(`${doctorText}\n${writtenBody(params.reportText)}`)
  ) {
    add(
      "allergies",
      "Allergie non indagate",
      "Farmaci prescritti senza aver chiesto o documentato le allergie.",
      LEGAL_PENALTY.allergiesNotAsked,
    );
  }

  if (params.requiredCount > 0 && params.omittedActions.length > 0) {
    const share = Math.min(1, params.omittedActions.length / params.requiredCount);
    add(
      "omissions",
      "Omissioni verificate",
      `${params.omittedActions.length} di ${params.requiredCount} azioni obbligatorie assenti dal registro: ${params.omittedActions.slice(0, 5).join(", ")}.`,
      Math.round(LEGAL_PENALTY.omissionsMax * share),
    );
  }

  let score = Math.max(0, 100 - findings.reduce((sum, item) => sum + item.penalty, 0));
  if (params.executedCount === 0 && params.prescribedCount === 0 && score > NO_ACTIVITY_CEILING) {
    add(
      "inactivity",
      "Nessun atto documentato",
      "Nessun esame, manovra o farmaco: non c'è una condotta da tutelare.",
      score - NO_ACTIVITY_CEILING,
    );
    score = NO_ACTIVITY_CEILING;
  }
  return { score, findings };
}

/**
 * Avvicina la base al giudizio LLM, entro ±`margin`.
 * Un giudizio LLM da solo non attraversa la soglia di sbarramento, né in giù né in su:
 * insufficienza e sufficienza dipendono dai fatti verificati.
 */
export function boundedLegalAdjustment(base: number, llmScore: number | null, margin = LEGAL_LLM_MARGIN): number {
  if (llmScore == null || !Number.isFinite(llmScore)) return 0;
  const target = base + Math.max(-margin, Math.min(margin, llmScore - base));
  const bounded =
    base >= PILLAR_INSUFFICIENCY_THRESHOLD
      ? Math.max(PILLAR_INSUFFICIENCY_THRESHOLD, target)
      : Math.min(PILLAR_INSUFFICIENCY_THRESHOLD - 1, target);
  return Math.round(Math.max(0, Math.min(100, bounded)) - base);
}
