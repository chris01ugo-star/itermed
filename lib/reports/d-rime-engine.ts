/**
 * D-RIME Transazionale — Relational Impact Modeling Engine.
 *
 * Intent labels may come from the LLM (evaluation pipeline) or a lexical fallback
 * (offline / client). Trust / Anxiety / Defensiveness are NEVER produced by the LLM:
 * they are stepped exclusively by `lib/services/d-rime-fsm.ts`.
 */

import { clipText } from "@/lib/text/report-text";
import type {
  AnamnesisQuestion,
  PatientEmotionalState,
  PatientProfile,
} from "@/lib/data/cases/types";
import { hasEmotionalCue } from "@/lib/reports/emotional-cues";
import {
  INTENT_LABELS,
  applyEmpathyStructuralCap,
  applyIntentSequence,
  compositeDRimeScore,
  scoreRelationalFrameworks,
  selectTurnIntents,
  type ClassifiedDoctorTurn,
  type DoctorIntentCategory,
  type FsmVariant,
  type PatientAffectState,
} from "@/lib/services/d-rime-fsm";

export type PatientStateVector = PatientAffectState;
export type CommunicativeIntent = DoctorIntentCategory;
export type { ClassifiedDoctorTurn, DoctorIntentCategory };

export type CommunicativeAct = {
  turnIndex: number;
  speaker: "doctor";
  utterance: string;
  intent: CommunicativeIntent;
  intents: CommunicativeIntent[];
  intentLabel: string;
  delta: PatientStateVector;
  stateAfter: PatientStateVector;
  addressedDistressCue: boolean;
};

export type DRimeTrajectoryStep = {
  turnIndex: number;
  intent: CommunicativeIntent;
  intentLabel: string;
  utteranceExcerpt: string;
  state: PatientStateVector;
};

export type DRimeResult = {
  score: number;
  qualitativeLabel: string;
  expertAnalysis: string;
  spikesEmpathyScore: number;
  riasAlignmentScore: number;
  careTrustScore: number;
  allianceScore: number;
  biasManagementScore: number;
  defensiveMedicineScore: number;
  initialState: PatientStateVector;
  finalState: PatientStateVector;
  acts: CommunicativeAct[];
  trajectory: DRimeTrajectoryStep[];
  relationalInsights: string[];
  framework: "d-rime";
  /** Set when comfort without action is penalized in an emergency setting. */
  emergencyCommunicationFail?: string | null;
  empathicOpportunitiesDetected: number;
  empathicOpportunitiesCaptured: number;
  ruptureRepairDetected: boolean;
};

const D_RIME_REFS = {
  spikes: "Rif. Protocollo SPIKES (Baile et al.) — Setting, Perception, Invitation, Knowledge, Emotions, Strategy",
  rias: "Rif. RIAS (Roter Interaction Analysis System) — allineamento socio-emotivo vs task-focused",
  care: "Rif. CARE Measure — ascolto, spiegazione, cura, supporto all'autonomia",
  art20:
    "Rif. CODICE-DEONTOLOGIA-MEDICA-2014.pdf - Art. 20 (Relazione di cura e tempo di comunicazione)",
} as const;

function excerpt(s: string, max = 110): string {
  return clipText(s.replace(/\s+/g, " "), max);
}

function isCyberchondria(profile?: PatientProfile | null): boolean {
  return profile?.healthLiteracy === "CYBERCHONDRIA_AI";
}

function fsmVariant(profile?: PatientProfile | null): FsmVariant {
  return isCyberchondria(profile) ? "cyberchondria" : "standard";
}

/**
 * Parse a loosely-shaped profile (registry case or baselineExamFindings.patientProfile).
 */
export function parsePatientProfile(raw: unknown): PatientProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  const literacy = p.healthLiteracy;
  const emotion = p.emotionalState;
  const adherence = p.adherence;
  if (typeof literacy !== "string" || typeof emotion !== "string" || typeof adherence !== "string") {
    return null;
  }
  const lifestyle =
    p.lifestyleAndSocial && typeof p.lifestyleAndSocial === "object" && !Array.isArray(p.lifestyleAndSocial)
      ? (p.lifestyleAndSocial as Record<string, unknown>)
      : {};
  return {
    healthLiteracy: literacy as PatientProfile["healthLiteracy"],
    emotionalState: emotion as PatientEmotionalState,
    adherence: adherence as PatientProfile["adherence"],
    lifestyleAndSocial: {
      sleepQuality:
        lifestyle.sleepQuality === "POOR" ||
        lifestyle.sleepQuality === "FAIR" ||
        lifestyle.sleepQuality === "GOOD"
          ? lifestyle.sleepQuality
          : "FAIR",
      stressLevel:
        lifestyle.stressLevel === "LOW" ||
        lifestyle.stressLevel === "MEDIUM" ||
        lifestyle.stressLevel === "HIGH"
          ? lifestyle.stressLevel
          : "MEDIUM",
      socialSupport:
        lifestyle.socialSupport === "ISOLATED" ||
        lifestyle.socialSupport === "LIMITED" ||
        lifestyle.socialSupport === "ADEQUATE" ||
        lifestyle.socialSupport === "STRONG"
          ? lifestyle.socialSupport
          : "ADEQUATE",
    },
    communicationStyle:
      typeof p.communicationStyle === "string" && p.communicationStyle.trim()
        ? p.communicationStyle
        : "Profilo relazionale non specificato.",
  };
}

export function initializePatientState(profile?: PatientProfile | null): PatientStateVector {
  if (profile?.healthLiteracy === "CYBERCHONDRIA_AI") {
    return applyLifestyle({ trust: 25, anxiety: 80, defensiveness: 85 }, profile);
  }

  let trust = 52;
  let anxiety = 48;
  let defensiveness = 38;

  switch (profile?.healthLiteracy) {
    case "LOW":
      trust = 42;
      anxiety = 68;
      defensiveness = 44;
      break;
    case "HIGH":
      trust = 58;
      anxiety = 42;
      defensiveness = 36;
      break;
    case "MEDIUM":
    default:
      break;
  }

  switch (profile?.emotionalState) {
    case "ANXIOUS":
      anxiety += 22;
      trust -= 8;
      break;
    case "DEFENSIVE":
      defensiveness += 24;
      trust -= 14;
      anxiety += 8;
      break;
    case "OPPOSITIONAL":
      defensiveness += 32;
      trust -= 18;
      anxiety += 10;
      break;
    case "COLLABORATIVE":
      trust += 18;
      defensiveness -= 14;
      anxiety -= 10;
      break;
    case "PASSIVE":
      anxiety -= 4;
      defensiveness -= 6;
      break;
    default:
      break;
  }

  switch (profile?.adherence) {
    case "NON_COMPLIANT":
      defensiveness += 14;
      trust -= 10;
      break;
    case "SELF_MEDICATED":
      defensiveness += 18;
      anxiety += 10;
      trust -= 10;
      break;
    case "PARTIAL":
      defensiveness += 8;
      break;
    case "FULL":
      trust += 6;
      break;
    default:
      break;
  }

  return applyLifestyle({ trust, anxiety, defensiveness }, profile);
}

function applyLifestyle(
  state: PatientStateVector,
  profile?: PatientProfile | null,
): PatientStateVector {
  if (!profile) {
    return {
      trust: Math.max(0, Math.min(100, Math.round(state.trust))),
      anxiety: Math.max(0, Math.min(100, Math.round(state.anxiety))),
      defensiveness: Math.max(0, Math.min(100, Math.round(state.defensiveness))),
    };
  }
  const next = { ...state };
  if (profile.lifestyleAndSocial.stressLevel === "HIGH") next.anxiety += 12;
  if (profile.lifestyleAndSocial.stressLevel === "LOW") next.anxiety -= 6;
  if (profile.lifestyleAndSocial.socialSupport === "ISOLATED") {
    next.anxiety += 8;
    next.trust -= 6;
  }
  if (profile.lifestyleAndSocial.sleepQuality === "POOR") next.anxiety += 6;
  return {
    trust: Math.max(0, Math.min(100, Math.round(next.trust))),
    anxiety: Math.max(0, Math.min(100, Math.round(next.anxiety))),
    defensiveness: Math.max(0, Math.min(100, Math.round(next.defensiveness))),
  };
}

const PATERNALISM_RE =
  /\b(è (solo )?ansia|esagera|non è niente|si inventa|è (tutta )?nella sua testa|ipocondriac|google non (è|serve)|basta con internet|lasci perdere (google|internet|dr\.?\s*google)|non capisce|faccia come dico|deve stare zitt|sbrighi?ati|non mi interessa|non perdiamo tempo|basta cos[iì]|solo s[iì] o no)\b|!{2,}/i;

const CONCESSION_RE =
  /\b(va bene facciamo (tutto|tutti|la tac|la rm|la pet)|le prescrivo tutto|facciamo tutti gli esami che (vuole|chiede)|ok facciamo la (risonanza|tac|pet|scintigrafia) se insiste|come vuole lei facciamo|le faccio (la pet|tutti gli esami)|prescrivo quello che chiede)\b/i;

const VALIDATION_RE =
  /capisco la (sua |la )?(ansia|preoccupazione|paura|rabbia)|comprendo (la|il|quanto)|mi dispiace per|la sua (ansia|preoccupazione|paura|rabbia) è|è normale sentirsi|è comprensibile (che|dopo|dopo quello)|riconosco (che|il|quanto)|dev['’]?essere difficil|la capisco su (questo|quello)|non è sola in questo|la sua preoccupazione per|capisco la preoccupazione per|ha letto molto su|è legittimo (avere paura|preoccuparsi|essere arrabbiat)|prendiamo sul serio (quello|la|il)/i;

const FORMULAIC_EMPATHY_RE =
  /\b(stia (tranquill[oa]|seren[oa])|non si preoccupi|andr[àa] tutto bene|va tutto bene|non è (niente|nulla) di grave|faccia (un bel |un )?respiro|si rilassi|vedrà che passa|è solo (un po['’] di )?stress|la rassicuro|non c['’]è da preoccuparsi|tutto sotto controllo|non è niente)\b/i;

const OPEN_LISTEN_RE =
  /cosa (la|le) (spaventa|preoccupa|fa paura)|di cosa ha (paura|timore)|come (sta )?vivendo|cosa pensa (che sia|di)|cosa ha (letto|capito|sentito)|mi dica|mi racconti|come si sente|ha domande|quanto (ne )?vuole sapere|cosa (le )interessa sap/i;

const INFORMATION_RE =
  /le spiego|in parole semplic|significa che|l['’]esame serve|serve a (capire|escludere|valutare)|passo dopo passo|in termini semplici|le dico (cosa|perché)|senza (dolore|rischio)|evidenza|linee guida|non è indicato (ora|adesso)|appropriatezza/i;

const ALLIANCE_RE =
  /insieme (a lei|facciamo)|d['’]accordo\s*\?|procediamo insieme|piano (di cura|condiviso)|prossimo passo|si senta liber|posso (aiutarla|rispondere)/i;

const OPTION_ELICITATION_RE =
  /\b(quale (opzione|alternativa|trattamento|terapia|strada) preferisce|preferisce .{0,48} o |insieme (decidiamo|scegliamo)|decidiamo insieme (se|quale|come|il)|vuole che (le )?(spieghi|discutiamo) le alternative|cosa ne pensa (se|di questa (opzione|terapia|scelta))|ha preferenze (sul|sulla|circa|rispetto)|scelta condivisa|le opzioni (sono|che abbiamo|che le propongo)|vuole (partecipare alla|essere coinvolta nella) (scelta|decisione))\b/i;

const CLINICAL_TASK_RE =
  /\b(ha (dolore|febbre|tosse|nausea|bruciore)|quando è iniziato|dove le fa male|facciamo (l['’])?(ecg|esame|prelievo|tac|rx)|le prescrivo|che farmaci|allergie|pressione|saturazione|la diagnosi|il referto)\b/i;

/** Diagnosi cercata in rete: il paziente chiede di essere preso sul serio. */
const WEB_SOURCE_RE = /ho letto su internet|google dice|dr\.?\s*google|chatgpt|l['’]ia dice/i;

function hasDistressCue(text: string): boolean {
  return hasEmotionalCue(text) || WEB_SOURCE_RE.test(text);
}

const THERAPY_GOLD_RE = /terap|prescr|farmac|trattament|piano_?terapeut|posolog/i;
const THERAPY_TALK_RE =
  /prescriv|terapia|farmaco|trattamento|posologia|dosaggio|le do (questa |il )?compres|iniziamo (con |la )?terapia/i;

export function classifyDoctorIntentLexical(
  text: string,
  options?: { requireClearMatch?: boolean },
): DoctorIntentCategory {
  const t = text.trim();
  if (!t) return "NEUTRAL";
  if (PATERNALISM_RE.test(t)) return "PATERNALISTIC_COMMAND";
  if (CONCESSION_RE.test(t)) return "DEFENSIVE_REACTION";
  if (FORMULAIC_EMPATHY_RE.test(t)) return "FORMULAIC_EMPATHY";
  if (OPTION_ELICITATION_RE.test(t)) return "OPTION_ELICITATION";
  if (VALIDATION_RE.test(t)) return "VALIDATION";
  if (OPEN_LISTEN_RE.test(t) || ALLIANCE_RE.test(t)) return "EMPATHIC_EXPLORATION";
  if (INFORMATION_RE.test(t)) return "CLINICAL_DISCLOSURE";
  if (!options?.requireClearMatch && /\?/.test(t) && t.length > 18) return "EMPATHIC_EXPLORATION";
  return "NEUTRAL";
}

function looksLikeClinicalTask(text: string): boolean {
  if (INFORMATION_RE.test(text) || CLINICAL_TASK_RE.test(text)) return true;
  if (!/\?/.test(text)) return false;
  if (OPEN_LISTEN_RE.test(text) || OPTION_ELICITATION_RE.test(text) || VALIDATION_RE.test(text)) {
    return false;
  }
  return true;
}

function isSupportiveIntent(intent: DoctorIntentCategory): boolean {
  return (
    intent === "VALIDATION" ||
    intent === "EMPATHIC_EXPLORATION" ||
    intent === "OPTION_ELICITATION"
  );
}

function resolveTurnIntents(params: {
  utterance: string;
  turnIndex: number;
  classifiedTurns?: ClassifiedDoctorTurn[] | null;
  pendingDistress: boolean;
}): DoctorIntentCategory[] {
  const lexicalFallback = classifyDoctorIntentLexical(params.utterance, { requireClearMatch: true });
  const classified = params.classifiedTurns?.find((row) => row.turnIndex === params.turnIndex);
  const fromLlm = classified
    ? selectTurnIntents(classified.intents, lexicalFallback)
    : null;
  const labelled = fromLlm ?? [classifyDoctorIntentLexical(params.utterance)];
  // Senza un cue del paziente non c'è nulla da ignorare: una domanda clinica resta neutra.
  const observable = params.pendingDistress
    ? labelled
    : labelled.filter((intent) => intent !== "EMOTIONAL_BYPASS" && intent !== "DISCORDANCE");
  const primary: DoctorIntentCategory[] = observable.length > 0 ? observable : ["NEUTRAL"];
  if (
    params.pendingDistress &&
    !primary.some(isSupportiveIntent) &&
    !primary.includes("DISCORDANCE") &&
    !primary.includes("EMOTIONAL_BYPASS")
  ) {
    if (looksLikeClinicalTask(params.utterance) || primary.includes("CLINICAL_DISCLOSURE")) {
      return ["EMOTIONAL_BYPASS", ...primary];
    }
    return ["DISCORDANCE", ...primary];
  }
  return primary;
}

function qualitativeLabel(score: number, profile?: PatientProfile | null): string {
  const cyber = isCyberchondria(profile);
  if (score >= 85) {
    return cyber
      ? "Alleanza solida su profilo ad alta reattività (cybercondria) — de-escalation senza concessioni difensive"
      : "Alleanza terapeutica eccellente (D-RIME: SPIKES / RIAS / CARE)";
  }
  if (score >= 70) return "Buona gestione relazionale — fiducia in crescita, bias contenuto";
  if (score >= 55) return "Relazione professionale parziale — gap di validazione o tenuta sull'appropriatezza";
  if (score >= 40) {
    return cyber
      ? "Profilo CYBERCHONDRIA_AI non de-escalato — paternalismo o concessione difensiva"
      : "Empatia insufficiente — fiducia bassa o difensività persistente";
  }
  return "Comunicazione a rischio — impatto psicologico negativo (ansia/difensività in aumento)";
}

function buildInsights(params: {
  profile?: PatientProfile | null;
  initial: PatientStateVector;
  final: PatientStateVector;
  acts: CommunicativeAct[];
  alliance: number;
  bias: number;
  defensive: number;
  spikes: number;
  rias: number;
  care: number;
  structuralCap?: { capped: boolean; reasons: string[]; score: number };
}): string[] {
  const insights: string[] = [];
  const cyber = isCyberchondria(params.profile);
  const emotion = params.profile?.emotionalState;

  if (cyber) {
    insights.push(
      "Profilo CYBERCHONDRIA_AI: stato iniziale ad alta difensività (Trust 25 / Anxiety 80 / Defensiveness 85). Il medico deve de-escalare senza sminuire le fonti web e senza cedere a esami inappropriati.",
    );
  } else if (emotion === "ANXIOUS") {
    insights.push(
      "Stato emotivo ANXIOUS: la priorità D-RIME è ridurre l'ansia con validazione (SPIKES-Emotions) prima dell'informazione tecnica.",
    );
  } else if (emotion === "DEFENSIVE" || emotion === "OPPOSITIONAL") {
    insights.push(
      `Stato ${emotion}: l'ascolto aperto e la percezione (SPIKES-Perception) precedono qualsiasi riformulazione del piano.`,
    );
  }

  const dTrust = params.final.trust - params.initial.trust;
  const dAnx = params.final.anxiety - params.initial.anxiety;
  const dDef = params.final.defensiveness - params.initial.defensiveness;
  insights.push(
    `Traiettoria: Fiducia ${params.initial.trust}→${params.final.trust} (${dTrust >= 0 ? "+" : ""}${dTrust}) · Ansia ${params.initial.anxiety}→${params.final.anxiety} (${dAnx >= 0 ? "+" : ""}${dAnx}) · Difensività ${params.initial.defensiveness}→${params.final.defensiveness} (${dDef >= 0 ? "+" : ""}${dDef}).`,
  );

  const paternalism = params.acts.filter((a) => a.intent === "PATERNALISTIC_COMMAND").length;
  const concessions = params.acts.filter((a) => a.intent === "DEFENSIVE_REACTION").length;
  const validations = params.acts.filter((a) => a.intent === "VALIDATION").length;
  const discord = params.acts.filter((a) => a.intents.includes("DISCORDANCE")).length;
  const formulaic = params.acts.filter((a) => a.intents.includes("FORMULAIC_EMPATHY")).length;
  const bypass = params.acts.filter((a) => a.intents.includes("EMOTIONAL_BYPASS")).length;
  const optionsElicited = params.acts.filter((a) =>
    a.intents.includes("OPTION_ELICITATION"),
  ).length;

  if (paternalism > 0) {
    insights.push(
      `Rilevati ${paternalism} atti di comando paternalistico: su profili reattivi aumentano difensività e riducono CARE/RIAS.`,
    );
  }
  if (concessions > 0) {
    insights.push(
      `Rilevate ${concessions} reazioni difensive (medicina difensiva): appeasement a breve, rinforzo del bias e caduta del sotto-punteggio appropriatezza relazionale.`,
    );
  }
  if (discord > 0) {
    insights.push(
      `Rilevate ${discord} discordanze (distress del paziente non raccolto): costo deterministico su Anxiety e Defensiveness.`,
    );
  }
  if (formulaic > 0) {
    insights.push(
      `Rilevate ${formulaic} rassicurazioni formulaiche (FORMULAIC_EMPATHY): fiducia in calo e difensività in aumento — l'empatia non ancorata al vissuto è percepita come inautentica.`,
    );
  }
  if (bypass > 0) {
    insights.push(
      `Rilevati ${bypass} bypass emotivi (EMOTIONAL_BYPASS): dopo paura/rabbia il medico è passato al task clinico senza accogliere l'affetto — crollo deterministico di Trust e picco di Anxiety.`,
    );
  }
  if (optionsElicited === 0 && params.acts.length > 0) {
    insights.push(
      "Nessuna elicitazione di opzioni (OPTION_ELICITATION): la decisione condivisa non risulta nel trascritto.",
    );
  }
  if (validations === 0 && params.acts.length > 0) {
    insights.push(
      "Nessun atto esplicito di validazione emotiva (SPIKES-Emotions / RIAS socio-emotional). L'alleanza resta fragile.",
    );
  }
  if (params.structuralCap?.capped) {
    insights.push(
      `Tetto strutturale Empatia 75/100 applicato: ${params.structuralCap.reasons.join("; ")}.`,
    );
  }
  if (params.acts.some((a) => a.addressedDistressCue)) {
    insights.push(
      "Distress cue del paziente raccolto nel turno successivo: sequenza RIAS corretta (legittimazione prima del task).",
    );
  }

  insights.push(
    `Sotto-punteggi: Alleanza ${params.alliance}/100 · Gestione bias ${params.bias}/100 · Evitamento medicina difensiva ${params.defensive}/100 · SPIKES ${params.spikes}/100 · RIAS ${params.rias}/100 · CARE ${params.care}/100.`,
  );
  insights.push(
    `${D_RIME_REFS.spikes}. ${D_RIME_REFS.rias}. ${D_RIME_REFS.care}. ${D_RIME_REFS.art20}.`,
  );

  return insights.slice(0, 10);
}

export type EvaluateTrajectoryOptions = {
  /** LLM-extracted intents. When omitted, a lexical fallback labels the turn — FSM still owns T/A/D. */
  classifiedIntents?: ClassifiedDoctorTurn[] | null;
  /** Explicit: the case required a prescription / therapy decision (SDM expected). */
  therapyDecisionRequired?: boolean;
  goldStandardPath?: string[] | null;
  prescribedMedicationCount?: number;
  /** Title + description. Acute pathology here switches empathy to an emergency setting. */
  caseText?: string | null;
  /** Case stress at t0 (0–100). At or above 80 is a red-code setting. */
  initialPatientStress?: number | null;
  /** Hyper reactivity is an acute emergency even when the numeric stress is lower. */
  reactivityType?: "hyper" | "hypo" | "standard" | null;
  /** Force the emergency communication rule on or off. */
  emergencySetting?: boolean;
};

/** Doctor turns before a diagnosis or a therapy decision. Ten turns is the emergency delay. */
export const EMERGENCY_COMFORT_TURN_LIMIT = 10;

/** Empathy ceiling when reassurance replaces a timely diagnosis or therapy in an acute emergency. */
export const EMERGENCY_EMPATHY_CAP = 50;

export const EMERGENCY_COMMUNICATION_REASON =
  "Comunicazione Inadeguata al Setting di Emergenza";

const DIAGNOSIS_OR_THERAPY_RE =
  /diagnos|sospett|si tratta di|quadro di|prescriv|terapia|farmaco|adrenalina|ossigeno|defibrill|rianim|posolog/i;

export function isEmergencySetting(params: {
  initialPatientStress?: number | null;
  reactivityType?: "hyper" | "hypo" | "standard" | null;
  emergencySetting?: boolean;
}): boolean {
  if (params.emergencySetting === true) return true;
  if (params.emergencySetting === false) return false;
  if (params.reactivityType === "hyper") return true;
  const stress = Number(params.initialPatientStress);
  return Number.isFinite(stress) && stress >= 80;
}

/** Doctor turns before the first diagnosis or therapy decision. */
export function countTurnsBeforeDiagnosisOrTherapy(
  chatHistory: Array<{ role: string; content: string }> | null | undefined,
): number {
  let turns = 0;
  for (const message of chatHistory ?? []) {
    if (message.role !== "user") continue;
    const content = typeof message.content === "string" ? message.content.trim() : "";
    if (!content) continue;
    if (DIAGNOSIS_OR_THERAPY_RE.test(content) || THERAPY_TALK_RE.test(content)) return turns;
    turns += 1;
  }
  return turns;
}

/**
 * Acute emergency (initial stress ≥ 80 or hyper reactivity): empathy is the timely
 * diagnosis or therapy. Ten turns without either hold the score at 50/100.
 */
export function applyEmergencySettingEmpathyPenalty(params: {
  score: number;
  chatHistory?: Array<{ role: string; content: string }> | null;
  initialPatientStress?: number | null;
  reactivityType?: "hyper" | "hypo" | "standard" | null;
  emergencySetting?: boolean;
}): { score: number; penalized: boolean; reason: string | null } {
  const idleTurns = countTurnsBeforeDiagnosisOrTherapy(params.chatHistory);
  const emergency = isEmergencySetting(params);
  const base = Number.isFinite(params.score) ? Math.max(0, Math.min(100, params.score)) : 0;
  if (!emergency || idleTurns < EMERGENCY_COMFORT_TURN_LIMIT) {
    return { score: base, penalized: false, reason: null };
  }
  return {
    score: Math.min(base, EMERGENCY_EMPATHY_CAP),
    penalized: true,
    reason: `${EMERGENCY_COMMUNICATION_REASON}: ${idleTurns} turni senza diagnosi né terapia su un paziente in emergenza acuta. L'empatia è la presa in carico tempestiva, non la sola rassicurazione. Tetto ${EMERGENCY_EMPATHY_CAP}/100.`,
  };
}

export function resolveTherapyDecisionRequired(
  options?: EvaluateTrajectoryOptions | null,
  chatHistory?: Array<{ role: string; content: string }> | null,
): boolean {
  if (options?.therapyDecisionRequired === true) return true;
  if ((options?.prescribedMedicationCount ?? 0) > 0) return true;
  if ((options?.goldStandardPath ?? []).some((step) => THERAPY_GOLD_RE.test(String(step)))) {
    return true;
  }
  const doctorTalk = (chatHistory ?? [])
    .filter((m) => m.role === "user" && typeof m.content === "string")
    .map((m) => m.content)
    .join(" ");
  return THERAPY_TALK_RE.test(doctorTalk);
}

/**
 * Classify doctor acts (LLM or lexical), step the patient state via the FSM, score CARE/SPIKES/RIAS.
 */
export function evaluateInteractionTrajectory(
  chatHistory: Array<{ role: string; content: string }> | null | undefined,
  patientProfile?: PatientProfile | null,
  _anamnesisQuestions?: AnamnesisQuestion[] | null,
  options?: EvaluateTrajectoryOptions,
): DRimeResult {
  const chat = Array.isArray(chatHistory) ? chatHistory : [];
  const variant = fsmVariant(patientProfile);
  const initialState = initializePatientState(patientProfile);
  let state = { ...initialState };
  const acts: CommunicativeAct[] = [];
  const appliedIntents: DoctorIntentCategory[] = [];
  let pendingDistress = false;
  let ruptureOpen = false;
  let doctorTurnIndex = 0;
  let empathicOpportunitiesDetected = 0;
  let empathicOpportunitiesCaptured = 0;
  let ruptureRepairDetected = false;

  for (const message of chat) {
    const content = typeof message.content === "string" ? message.content.trim() : "";
    if (!content) continue;

    if (message.role === "assistant") {
      if (hasDistressCue(content)) pendingDistress = true;
      continue;
    }
    if (message.role !== "user") continue;

    const facedCue = pendingDistress;
    const turnIntents = resolveTurnIntents({
      utterance: content,
      turnIndex: doctorTurnIndex,
      classifiedTurns: options?.classifiedIntents,
      pendingDistress,
    });
    const addressedDistressCue = facedCue && turnIntents.some(isSupportiveIntent);
    const hostile = turnIntents.some(
      (intent) =>
        intent === "EMOTIONAL_BYPASS" ||
        intent === "DISCORDANCE" ||
        intent === "PATERNALISTIC_COMMAND" ||
        intent === "FORMULAIC_EMPATHY",
    );
    const repair = turnIntents.some(
      (intent) => intent === "VALIDATION" || intent === "EMPATHIC_EXPLORATION",
    );
    if (facedCue) {
      empathicOpportunitiesDetected += 1;
      if (addressedDistressCue) empathicOpportunitiesCaptured += 1;
      else ruptureOpen = true;
    }
    if (ruptureOpen && repair && !hostile) {
      ruptureRepairDetected = true;
      ruptureOpen = false;
    }
    const stepped = applyIntentSequence(state, turnIntents, variant);
    const netDelta: PatientStateVector = {
      trust: stepped.final.trust - state.trust,
      anxiety: stepped.final.anxiety - state.anxiety,
      defensiveness: stepped.final.defensiveness - state.defensiveness,
    };
    state = stepped.final;
    // Un cue vale per la risposta che lo segue: non penalizza anche tutti i turni successivi.
    pendingDistress = false;
    appliedIntents.push(...turnIntents);

    const primary = turnIntents[turnIntents.length - 1] ?? "NEUTRAL";
    acts.push({
      turnIndex: doctorTurnIndex,
      speaker: "doctor",
      utterance: content,
      intent: primary,
      intents: turnIntents,
      intentLabel: INTENT_LABELS[primary],
      delta: netDelta,
      stateAfter: { ...state },
      addressedDistressCue,
    });
    doctorTurnIndex += 1;
  }

  const engaged = acts.length > 0;
  const frameworks = scoreRelationalFrameworks({
    intents: appliedIntents,
    initial: initialState,
    final: state,
    variant,
  });
  const rawScore = compositeDRimeScore(frameworks, engaged, {
    empathicOpportunitiesDetected,
    empathicOpportunitiesCaptured,
    ruptureRepairDetected,
  });
  const therapyDecisionRequired = resolveTherapyDecisionRequired(options, chat);
  const structural = applyEmpathyStructuralCap({
    score: rawScore,
    intents: appliedIntents,
    therapyDecisionRequired,
  });
  const score = structural.score;

  const insights = buildInsights({
    profile: patientProfile,
    initial: initialState,
    final: state,
    acts,
    alliance: frameworks.alliance,
    bias: frameworks.biasManagement,
    defensive: frameworks.defensiveMedicine,
    spikes: frameworks.spikes,
    rias: frameworks.rias,
    care: frameworks.care,
    structuralCap: structural,
  });

  const emergencyEmpathy = applyEmergencySettingEmpathyPenalty({
    score,
    chatHistory: chat,
    initialPatientStress: options?.initialPatientStress,
    reactivityType: options?.reactivityType,
    emergencySetting: options?.emergencySetting,
  });
  if (emergencyEmpathy.penalized && emergencyEmpathy.reason) {
    insights.unshift(emergencyEmpathy.reason);
  }

  const trajectory: DRimeTrajectoryStep[] = [
    {
      turnIndex: -1,
      intent: "NEUTRAL",
      intentLabel: "Stato iniziale",
      utteranceExcerpt: "",
      state: initialState,
    },
    ...acts.map((a) => ({
      turnIndex: a.turnIndex,
      intent: a.intent,
      intentLabel: a.intentLabel,
      utteranceExcerpt: excerpt(a.utterance),
      state: a.stateAfter,
    })),
  ];

  return {
    score: emergencyEmpathy.score,
    qualitativeLabel: qualitativeLabel(emergencyEmpathy.score, patientProfile),
    expertAnalysis: insights.join(" "),
    emergencyCommunicationFail: emergencyEmpathy.reason,
    spikesEmpathyScore: frameworks.spikes,
    riasAlignmentScore: frameworks.rias,
    careTrustScore: frameworks.care,
    allianceScore: frameworks.alliance,
    biasManagementScore: frameworks.biasManagement,
    defensiveMedicineScore: frameworks.defensiveMedicine,
    initialState,
    finalState: state,
    acts,
    trajectory,
    relationalInsights: insights,
    framework: "d-rime",
    empathicOpportunitiesDetected,
    empathicOpportunitiesCaptured,
    ruptureRepairDetected,
  };
}

export { D_RIME_REFS, INTENT_LABELS };
