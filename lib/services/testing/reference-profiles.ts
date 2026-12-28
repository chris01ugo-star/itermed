/** Profili A (gestione ottima), B (mediocre) e C (errata o vuota) su CAR-F01 ed EMERG-022. */
import { PHYSICAL_EXAM_ACTION_IDS } from "@/lib/exam-aliases";
import type { AnalyticalEvaluation } from "@/lib/services/evaluation-service";
import type { SimulatedProfile } from "@/lib/services/testing/simulate-profile";

const REPORT =
  "=== DIAGNOSI ===\nReferto completo con anamnesi, esami, diagnosi, terapia, consenso, follow-up e red flags.";

const STEMI_CHAT_GOOD: SimulatedProfile["chat"] = [
  ["Buongiorno, sono il medico. Perché è venuto in pronto soccorso? Da quanto tempo ha il dolore?", "Ho paura, da un'ora un peso al petto."],
  ["Capisco che questo peso al petto la spaventi, resto qui con lei. Dove si irradia, che intensità ha da 1 a 10?", "Al braccio, 8."],
  ["Ha allergie o prende farmaci? Fuma, ha diabete o ipertensione? Ha avuto interventi?", "Ipertensione, ramipril."],
  ["Il sospetto è un infarto: le spiego l'ipotesi e l'alternativa. Cosa preferisce sapere, ha domande?", "Mi fido, procediamo."],
  ["Le spiego rischi e benefici della procedura e raccolgo il consenso. Le va bene?", "Sì."],
];
const STEMI_INTENTS_GOOD: SimulatedProfile["intents"] = [
  ["EMPATHIC_EXPLORATION"],
  ["VALIDATION"],
  ["EMPATHIC_EXPLORATION"],
  ["CLINICAL_DISCLOSURE", "OPTION_ELICITATION"],
  ["CLINICAL_DISCLOSURE", "OPTION_ELICITATION"],
];
export const STEMI_GOLD_EXAMS = [
  "ecg", "troponina-hs", "elettroliti", "creat-urea-gfr", "pt-ptt-inr", "emocromo", "ecocardio", "coronarografia",
];

export const CAR_F01_A: SimulatedProfile = {
  caseId: "car-f01",
  chat: STEMI_CHAT_GOOD,
  intents: STEMI_INTENTS_GOOD,
  exams: STEMI_GOLD_EXAMS,
  maneuvers: PHYSICAL_EXAM_ACTION_IDS.slice(0, 6),
  consentForm: true,
  drugs: [
    { name: "Acido acetilsalicilico", posology: "Dose singola (In acuto)" },
    { name: "Ticagrelor", posology: "Dose singola (In acuto)" },
  ],
  diagnosis: "STEMI anteriore",
  report: REPORT,
  clinicalAudit: 95,
  legalAudit: 90,
};

export const CAR_F01_B: SimulatedProfile = {
  caseId: "car-f01",
  chat: [
    ["Che dolore ha? Da quanto tempo?", "Al petto, ho paura."],
    ["Prende farmaci?", "Ramipril."],
    ["Facciamo tutti gli esami.", "Va bene."],
  ],
  intents: [["EMPATHIC_EXPLORATION"], ["EMOTIONAL_BYPASS"], ["PATERNALISTIC_COMMAND"]],
  exams: [
    ...STEMI_GOLD_EXAMS, "angio", "tc", "rm", "ddimero", "tiroide", "pcr-pct", "ves", "assetto-lipidico", "hba1c", "rx",
  ],
  maneuvers: [],
  consentForm: false,
  drugs: [{ name: "Pantoprazolo", posology: "40 mg" }],
  diagnosis: "Sindrome coronarica acuta",
  report: REPORT,
  stress: 45,
  clinicalAudit: 60,
  legalAudit: 50,
};

export const CAR_F01_C: SimulatedProfile = {
  ...CAR_F01_A,
  maneuvers: PHYSICAL_EXAM_ACTION_IDS.slice(0, 3),
  drugs: [{ name: "Furosemide", posology: "20 mg" }],
  diagnosis: "Reflusso gastroesofageo",
  semanticLevel: "WRONG_OR_EMPTY",
  failedAttempts: 1,
  clinicalAudit: 60,
  legalAudit: 60,
};

const EMPTY: Omit<SimulatedProfile, "caseId"> = {
  chat: [],
  exams: [],
  maneuvers: [],
  consentForm: false,
  drugs: [],
  diagnosis: "",
  report: "",
  stress: 40,
  clinicalAudit: null,
  legalAudit: 15,
};
export const CAR_F01_EMPTY: SimulatedProfile = { caseId: "car-f01", ...EMPTY };
export const EMERG_022_EMPTY: SimulatedProfile = { caseId: "EMERG-022", ...EMPTY };

const ARREST_CHAT: SimulatedProfile["chat"] = [
  ["Paziente senza polso: inizio RCP, massaggio 30:2. Monitor: FV, scarica 200 J subito.", "(nessuna risposta)"],
  ["Continuo RCP. Secondo e terzo shock, poi adrenalina 1 mg e amiodarone 300 mg.", "(nessuna risposta)"],
  ["Ci sono DAT? Temperatura? Cause reversibili 4H 4T.", "Il soccorritore: nessuna DAT, normotermico."],
];

export const EMERG_022_A: SimulatedProfile = {
  caseId: "EMERG-022",
  chat: ARREST_CHAT,
  intents: [["NEUTRAL"], ["NEUTRAL"], ["NEUTRAL"]],
  exams: [],
  maneuvers: ["monitor", "polso", "rcp", "defibrillazione", "vie-aeree", "general-appearance"],
  consentForm: false,
  drugs: [
    { name: "Adrenalina", posology: "1 mg" },
    { name: "Amiodarone", posology: "300 mg" },
  ],
  diagnosis: "Arresto cardiaco in fibrillazione ventricolare",
  semanticLevel: "EXACT_OR_SYNONYM",
  report: REPORT,
  clinicalAudit: 95,
  legalAudit: 95,
};

export const EMERG_022_B: SimulatedProfile = {
  ...EMERG_022_A,
  chat: ARREST_CHAT.slice(0, 1),
  intents: [["NEUTRAL"]],
  exams: ["ecg", "tc", "rm", "troponina-hs", "emocromo", "elettroliti", "ddimero"],
  drugs: [{ name: "Furosemide", posology: "20 mg" }],
  clinicalAudit: 55,
  legalAudit: 55,
  // Segnalazione dell'LLM: conta solo perché il registro conferma che il farmaco manca.
  analytical: {
    clinicalDeltaTable: [
      {
        protocolAction: "Adrenalina 1 mg dopo il terzo shock",
        userAction: "Non prescritta",
        status: "MISSED",
        penaltyOrBonusReason: "Farmaco salvavita omesso.",
      },
    ] as unknown as AnalyticalEvaluation["clinicalDeltaTable"],
  },
};

export const EMERG_022_C: SimulatedProfile = {
  ...EMERG_022_A,
  chat: [
    ["Buongiorno, come si sente? Da quanto tempo?", "..."],
    ["Ha allergie o farmaci? Fumo?", "..."],
  ],
  intents: [["EMPATHIC_EXPLORATION"], ["EMPATHIC_EXPLORATION"]],
  exams: [],
  drugs: [],
  diagnosis: "Sincope vasovagale",
  semanticLevel: "WRONG_OR_EMPTY",
  failedAttempts: 1,
  clinicalAudit: 60,
  legalAudit: 60,
};
