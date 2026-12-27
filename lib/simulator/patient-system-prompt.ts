import {
  anonymizePatientText,
  patientInitials,
  patientNameForAnonymity,
} from "@/lib/cases/patient-anonymity";
import { usablePatientPrompt } from "@/lib/cases/case-payload";
import {
  patientLivedProse,
  patientSafeAnamnesisFact,
  patientSafeProse,
  resolvePlayableChart,
  sanitizeCluesForPatient,
} from "@/lib/cases/resolve-patient-profile";
import {
  buildPatientOpeningMessage,
  extractLivedComplaint,
  scrubPatientBrackets,
} from "@/lib/simulator/patient-opening";
import type { PatientProfile } from "@/lib/data/cases/types";
import {
  extractStructuredAnamnesisTruth,
  type AnamnesisFactSource,
  type StructuredAnamnesisTruth,
} from "@/lib/simulator/patientCaseContext";
import {
  patientSexLabel,
  resolvePatientPersona,
  sanitizeGenderSlashes,
} from "@/lib/simulator/patient-grammatical-gender";
import type { StressProfile } from "@/lib/simulator/patient-stress-engine";

export type PatientSimulatorCaseInput = {
  /** Case id, used only to resolve the same anagraphic profile as the chart. */
  caseId?: string | null;
  patientAge: string;
  /** Anagraphic given name when the case states one. */
  patientName?: string | null;
  patientSex: string;
  chiefComplaint: string;
  /**
   * Case description / initial anamnesis, including third-person clinical narrative.
   * The model turns the lived situation into first person and skips guideline notes.
   */
  clinicalStory?: string | null;
  /** Player-facing case title. Used only as the access reason, never as a diagnosis. */
  caseTitle?: string | null;
  vitalSigns: string;
  patientStress: number;
  /** Last stress reason, dynamic tail only. */
  stressReason?: string | null;
  /** Case stress profile. Drives the 80–100 behavioral band. */
  stressReactivity?: StressProfile["reactivityType"] | null;
  /** Structured allergies from baseline (`allergies` / `patient.allergies`). */
  knownAllergies?: string[] | null;
  trueDiagnosis: string;
  abnormalExams: string;
  /** JSON array of `{ signName, result, isPositive }` from baselineExamFindings.clinicalSigns. */
  clinicalSignsJson: string;
  /** Numeric Rating Scale 0–10 from the case baseline, or null if not specified. */
  painNrs: number | null;
  /** Injected when simulation time exceeds deterioration threshold. */
  deteriorationInstruction?: string | null;
  /** Simulated clock. Dynamic — kept at the end of the prompt for cache reuse. */
  elapsedMinutes?: number | null;
  /** Exams already performed this encounter. Dynamic tail only. */
  completedExamLabels?: string[] | null;
  /** Authored patient script (`patientPrompt` / case node). */
  roleplayScript?: string | null;
  /** `REPARTO`, `PRONTO_SOCCORSO`, `AMBULATORIO`, `GUARDIA_MEDICA`. */
  setting?: string | null;
  /** Hidden clinical condition used to embody symptoms. Not a line to recite. */
  condition?: string | null;
  presentation?: string | null;
  pastMedicalHistory?: string | null;
  /** Descrizione grezza del caso, usata solo per la verità anamnestica. */
  sourceDescription?: string | null;
  redHerrings?: string[] | null;
  anamnesisClues?: AnamnesisFactSource[] | null;
  physicalExamSummary?: string | null;
  /** Authored baseline, used for anamnesis truth (allergies and related facts). */
  baselineExamFindings?: unknown;
  patientProfile?: PatientProfile | null;
  /** 1-based clinician turn, including the message being answered. */
  currentTurn?: number | null;
  /** Drug names the patient has already been offered or given. */
  proposedTherapies?: string[] | null;
  /** The clinician already explained informed consent. */
  consentCollected?: boolean | null;
  /** Middle of a long encounter, already said aloud. */
  dialogueMemorySummary?: string | null;
};

const SETTING_LABEL: Record<string, string> = {
  GUARDIA_MEDICA: "Guardia medica",
  PRONTO_SOCCORSO: "Pronto Soccorso",
  AMBULATORIO: "Ambulatorio",
  REPARTO: "Reparto di degenza",
};

const EMOTION_LABEL: Record<string, string> = {
  ANXIOUS: "in ansia",
  DEFENSIVE: "sulla difensiva",
  OPPOSITIONAL: "contrariato",
  COLLABORATIVE: "disposto a collaborare",
  PASSIVE: "spento, parli poco se non ti sollecitano",
};

const LITERACY_LABEL: Record<string, string> = {
  LOW: "capisci solo le parole semplici",
  MEDIUM: "capisci un linguaggio comune, non il gergo da reparto",
  HIGH: "hai una discreta istruzione, ma resti un paziente, non un medico",
  CYBERCHONDRIA_AI: "hai cercato online e sei preoccupato per quello che hai letto",
};

function settingLabel(setting: string | null | undefined): string {
  const key = setting?.trim().toUpperCase() ?? "";
  return SETTING_LABEL[key] ?? (setting?.trim() || "");
}

/** Years from a chart age, a bare number, or a phrase such as "64 anni". */
export function parsePatientAgeYears(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    const n = Math.round(raw);
    return n >= 1 && n <= 110 ? n : null;
  }
  const text = raw?.trim() ?? "";
  if (!text) return null;
  const direct = Number(text);
  if (Number.isFinite(direct) && direct >= 1 && direct <= 110) return Math.round(direct);
  const years = text.match(/\b(\d{1,3})\s*anni\b/i);
  if (!years) return null;
  const n = Number(years[1]);
  return n >= 1 && n <= 110 ? n : null;
}

/** Months, only when the case states an infant age and no year age is known. */
export function parsePatientAgeMonths(raw: string | null | undefined): number | null {
  const match = raw?.match(/\b(\d{1,2})\s*mesi\b/i);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= 36 ? n : null;
}

export function formatPatientAgeLabel(ageYears: number | null, ageMonths: number | null): string {
  if (ageYears != null) return `${ageYears} anni`;
  if (ageMonths != null) return `${ageMonths} mesi`;
  return "non indicata in cartella";
}

const IDENTITY_EXCEPTION_RE =
  /\b(delirium|delirio|disorientat\w*|stato confusionale|coma|arresto cardiaco|non risponde|glasgow\s*(?:e|è|=|:)?\s*(?:[3-9]|1[0-2])|gcs\s*(?:e|è|=|:)?\s*(?:[3-9]|1[0-2]))\b/i;

const CANNOT_SPEAK_RE =
  /\b(arresto cardiaco|ha un arresto|è in arresto|e in arresto|senza polso|non ha ripreso conoscenza|stato epilettico|incosciente|in coma)\b/i;

/** The patient cannot answer when the chart says arrest, coma, or an ongoing seizure without recovery. */
export function caseCannotSpeak(...texts: Array<string | null | undefined>): boolean {
  const corpus = texts.map((text) => text?.trim() ?? "").filter(Boolean).join("\n");
  if (!corpus) return false;
  const withoutNegation = corpus.replace(/\bnon\s+(?:è|e)\s+in\s+arresto\b/gi, " ");
  return CANNOT_SPEAK_RE.test(withoutNegation);
}

/**
 * The patient may fail to state identity only when the case itself says so.
 * A lucid adult still answers from the identity block.
 */
export function caseAllowsIdentityUncertainty(...texts: Array<string | null | undefined>): boolean {
  const corpus = texts.map((text) => text?.trim() ?? "").filter(Boolean).join("\n");
  if (!corpus) return false;
  if (IDENTITY_EXCEPTION_RE.test(corpus)) return true;
  const years = parsePatientAgeYears(corpus);
  if (years != null && years < 4) return true;
  return /\b(neonato|lattante|troppo piccolo)\b/i.test(corpus);
}

export function buildIdentityBlock(input: {
  initials: string;
  ageLabel: string;
  sexLabel: string;
  setting: string;
  accessReason: string;
  allowUncertainty: boolean;
  sex?: "M" | "F" | null;
}): string {
  const lucid =
    input.sex === "F" ? "Sei lucida e orientata" : input.sex === "M" ? "Sei lucido e orientato" : "Conosci il luogo e i dati anagrafici";
  const answerRule = input.allowUncertainty
    ? `Eccezione clinica di questo caso: il quadro indica stato confusionale, delirium, disorientamento, coma, arresto cardiaco, oppure un bambino troppo piccolo per rispondere. Puoi mostrarti confuso o non riuscire a dire età e dati anagrafici. Se un genitore o un accompagnatore è presente, può rispondere lui. Non inventare un'età diversa da quella del blocco.`
    : `${lucid}. Conosci sempre la tua età e i dati anagrafici di questo blocco. Se il medico chiede quanti anni hai, come ti chiami o dove ti trovi, rispondi in modo naturale, per esempio «Ho ${input.ageLabel}». Non rispondere mai «non lo so» a una domanda su età, iniziali, sesso o luogo, se il dato è scritto qui.`;
  return `IDENTITÀ E DATI ANAGRAFICI
Questi dati sono gli stessi della cartella. Non cambiarli e non inventarne altri.
- Identificativo: ${input.initials}
- Età: ${input.ageLabel}
- Sesso: ${input.sexLabel}
- Setting di presentazione: ${input.setting || "il luogo in cui ti trovi"}
- Motivo di accesso: ${input.accessReason || "quello della presentazione"}
${answerRule}`;
}

const DYSPNEA_DENIED =
  /(?:non|senza|nessun[oa]?|assenza di|nega(?:re)?)\s+(?:hai\s+|ha\s+|riferisce\s+)?(?:dispnea|affanno|fiato corto|mancanza di fiato|fame d['’]aria)|dispnea assente|non (?:ha|hai|riferisce) dispnea|respiro (?:regolare|normale|libero)/i;

const DYSPNEA_PRESENT = /dispnea|affanno|fiato corto|manca(?:nza di)?(?: il)? fiato|fame d['’]aria|respiro corto/i;

/** True when the authored script or presentation says this patient is not dyspneic. */
export function caseDeniesDyspnea(...texts: Array<string | null | undefined>): boolean {
  const corpus = texts.map((text) => text?.trim() ?? "").filter(Boolean).join("\n");
  if (!corpus) return false;
  if (DYSPNEA_PRESENT.test(corpus) && !DYSPNEA_DENIED.test(corpus)) return false;
  return DYSPNEA_DENIED.test(corpus);
}

/** Sensations that follow from THIS case's numbers. No disease names. */
function vitalSensations(vitalSigns: string, denyDyspnea: boolean): string[] {
  let vitals: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(vitalSigns) as Record<string, unknown>;
    if (parsed && typeof parsed === "object") vitals = parsed;
  } catch {
    return [];
  }
  const felt: string[] = [];
  const temperature = Number(vitals.temperature);
  if (Number.isFinite(temperature) && temperature >= 37.5) felt.push("ti senti caldo, con malessere");
  if (Number.isFinite(temperature) && temperature > 0 && temperature < 36) felt.push("hai freddo");
  const heartRate = Number(vitals.heartRate);
  if (Number.isFinite(heartRate) && heartRate > 100) felt.push("il cuore ti batte forte");
  if (Number.isFinite(heartRate) && heartRate > 0 && heartRate < 50) felt.push("ti senti il cuore lento");
  const spo2 = Number(vitals.spo2);
  if (!denyDyspnea && Number.isFinite(spo2) && spo2 > 0 && spo2 < 94) felt.push("ti manca il fiato");
  const respiratoryRate = Number(vitals.respiratoryRate);
  if (!denyDyspnea && Number.isFinite(respiratoryRate) && respiratoryRate > 20) {
    felt.push("il respiro è corto: parla con frasi brevi");
  }
  const systolic = Number(String(vitals.bloodPressure ?? "").split("/")[0]);
  if (Number.isFinite(systolic) && systolic >= 160) felt.push("hai la testa pesante");
  if (Number.isFinite(systolic) && systolic > 0 && systolic < 90) felt.push("ti senti vuoto e debole");
  return felt;
}

function profileLine(profile: PatientProfile | null | undefined): string {
  if (!profile) return "";
  const emotion = EMOTION_LABEL[profile.emotionalState] ?? profile.emotionalState;
  const literacy = LITERACY_LABEL[profile.healthLiteracy] ?? profile.healthLiteracy;
  const life = profile.lifestyleAndSocial;
  return [
    `Stato emotivo: ${emotion}.`,
    literacy ? `Come capisci le parole: ${literacy}.` : "",
    profile.communicationStyle?.trim()
      ? `Modo di parlare: ${scrubPatientBrackets(profile.communicationStyle)}`
      : "",
    life
      ? `Sonno ${life.sleepQuality}, stress percepito ${life.stressLevel}, rete sociale ${life.socialSupport}.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function stressBehaviorBlock(
  stress: number,
  reactivity: StressProfile["reactivityType"] | null | undefined,
  reason?: string | null,
): string {
  const level = Math.max(0, Math.min(100, Math.round(stress)));
  const motive = reason?.trim() ? `Motivo stato attuale: ${reason.trim()}` : "";
  let band: string;
  if (level <= 30) {
    band = `FASCIA STRESS ${level}/100 — Calmo / Collaborativo. Rispondi in modo ordinato, fiducioso e completo. Non sei nel panico.`;
  } else if (level <= 55) {
    band = `FASCIA STRESS ${level}/100 — Preoccupato / Vigile. Mostra apprensione normale per i sintomi, chiedi rassicurazioni, ma collabora e rispondi alle domande.`;
  } else if (level <= 79) {
    band = `FASCIA STRESS ${level}/100 — Molto ansioso / teso / sofferente. Frasi più spezzate o urgenti. Esprimi paura o disagio fisico. Puoi chiedere "Dottore ma è grave?". Se il medico è freddo, fatichi a concentrarti e accorci le risposte.`;
  } else if (reactivity === "hypo") {
    band = `FASCIA STRESS ${level}/100 — Crisi (reattività ipo). Sei letargico, confuso o sfinito. Risposte brevissime e affaticate. Reclami aiuto con poche parole. Se trattato male, ti chiudi o rifiuti le cure con un filo di voce.`;
  } else if (reactivity === "hyper") {
    band = `FASCIA STRESS ${level}/100 — Crisi (reattività iper). Sei nel panico o agitato. Frasi rotte, chiedi aiuto subito. Se il medico minimizza o è brusco, alzi la voce o minacci di rifiutare le cure.`;
  } else {
    band = `FASCIA STRESS ${level}/100 — Crisi. Sei sofferente e non riesci a seguire un discorso lungo. Chiedi aiuto immediato. Se trattato male, ti chiudi o rifiuti il prossimo gesto.`;
  }
  return motive ? `${band}\n${motive}` : band;
}

function groundTruthBlock(truth: StructuredAnamnesisTruth): string {
  return `<GROUND_TRUTH_CONSTRAINTS>
Sei una persona reale. Concordi aggettivi e participi con il sesso ${truth.biologicalSex}, in modo naturale, senza formule ripetute a ogni frase. Vietato usare barre /, asterischi o schwa (niente stato/a, operato/a, nat*, -ə).
Non negare interventi, patologie, allergie o sintomi elencati qui. Non inventarne altri.

VERITÀ ANAMNESTICA VINCOLANTE
Non elencare spontaneamente questi fatti se il medico non li chiede, MA se il medico pone una domanda diretta su uno di questi ambiti (es. familiarità, allergie, farmaci, fumo, patologie pregresse), DEVI rispondere in modo 100% fedele ai fatti presenti nella Verità Anamnestica. Non negare MAI un fatto presente nello storico del caso.
- Familiarità: ${truth.familyHistory}
- Patologie pregresse: ${truth.chronicConditionsAndHistory}
- Farmaci domiciliari: ${truth.homeMedications}
- Allergie: ${truth.allergies}
- Abitudini (fumo/alcol/lavoro): ${truth.habits}
- Interventi: ${truth.surgeriesAndProcedures}
</GROUND_TRUTH_CONSTRAINTS>`;
}

function sanitizedClueLines(clues: AnamnesisFactSource[] | null | undefined): string {
  const rows = sanitizeCluesForPatient(clues);
  if (rows.length === 0) return "";
  return rows
    .map(
      (clue) =>
        `- Fatto clinico, da riferire solo se il medico lo chiede, con parole tue: ${clue.reveal}`,
    )
    .join("\n");
}

function voiceRegister(params: {
  age: number | null;
  setting: string;
  complaint: string;
  style?: string | null;
  emotion?: string | null;
  breathless: boolean;
}): string {
  const bits: string[] = [];
  if (params.breathless || params.age != null && params.age >= 65 && /fiato|dispnea|affanno|catarro/i.test(params.complaint)) {
    bits.push("Frasi brevi, affaticate, concrete. Ti fermi a respirare. Parli della fame d'aria e di quello che senti adesso, non di sigle.");
  } else if (/palpit|batte|cuore|petto/i.test(params.complaint)) {
    bits.push("Sei irrequieto. Descrivi il petto e il battito con sensazioni fisiche, e chiedi se è grave quando hai paura.");
  } else if (params.age != null && params.age < 50) {
    bits.push("Linguaggio quotidiano e pratico. Puoi chiedere del lavoro, degli esami e di cosa succede dopo. Zero sigle da laboratorio o da protocollo.");
  } else if (params.age != null && params.age >= 75) {
    bits.push("Parli piano, con frasi semplici. Ripeti il sintomo che ti pesa di più.");
  } else {
    bits.push("Parli come una persona comune, proporzionata alla domanda: breve se stai male, più distesa se sei stabile.");
  }
  if (params.setting) bits.push(`Sei in ${params.setting}.`);
  if (params.emotion) bits.push(`Tono emotivo: ${params.emotion}.`);
  if (params.style?.trim()) bits.push(params.style.trim());
  bits.push("Non aprire ogni turno con la stessa frase. Rispondi a quello che il medico ha appena chiesto.");
  return bits.join(" ");
}

function spokenFact(value: string | null | undefined, emptyLabel: string): string {
  const text = value?.trim() ?? "";
  if (!text || text === "{}" || text.startsWith("(non ") || text.startsWith("(nessun")) {
    return emptyLabel;
  }
  return text;
}

/**
 * Copione lines that tell the patient how to answer a proposal are reactions.
 * They stay out of the opening turn until the doctor actually offers that thing.
 * The match is linguistic (conditionals and refusals), not a list of diseases.
 */
function isConditionalReaction(sentence: string): boolean {
    return /\b(se\s+(mi|il medico|propone|chiede|date|danno|offre|parla|vuole)|non\s+(iniziate|fate|fatelo|aggiunge\w*|portat\w*|date\w*|datemi)|accett\w*|rifiut\w*|non\s+voglio\s+(la|il|lo|l'|un|una)|in cartella|va scritto|prima di (aver|un|una|il|la)|prima del|al posto)\b/i.test(
    sentence,
  );
}

function splitCopione(script: string): { symptoms: string; reactions: string } {
  const parts = script
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const symptoms: string[] = [];
  const reactions: string[] = [];
  for (const part of parts) {
    if (isConditionalReaction(part)) reactions.push(part);
    else symptoms.push(part);
  }
  return { symptoms: symptoms.join(" "), reactions: reactions.join(" ") };
}

/**
 * Short patient prompt. The chart blocks are the source of truth.
 * No synthetic anamnesis and no clinical examples in the template.
 */
export function buildPatientSystemPrompt(ctx: PatientSimulatorCaseInput): string {
  const rawScript = usablePatientPrompt(ctx.roleplayScript);
  const rawStory = ctx.clinicalStory?.trim() || ctx.chiefComplaint || "";
  const sourceName = patientNameForAnonymity(
    ctx.patientName,
    rawScript,
    rawStory,
    ctx.presentation,
    ctx.pastMedicalHistory,
    ctx.sourceDescription,
    ctx.chiefComplaint,
    ctx.physicalExamSummary,
  );
  const persona = resolvePatientPersona({
    explicitSex: ctx.patientSex,
    explicitName: patientInitials(ctx.patientName) || (sourceName ? patientInitials(sourceName) : null),
    texts: [rawScript, rawStory, ctx.presentation],
  });
  const sex = persona.gender;
  const clean = (value: string | null | undefined) =>
    scrubPatientBrackets(sex ? sanitizeGenderSlashes(value ?? "", sex) : (value ?? ""));
  const chartProfile = resolvePlayableChart({
    id: ctx.caseId,
    title: ctx.caseTitle,
    description: ctx.sourceDescription ?? ctx.clinicalStory,
    patientPrompt: ctx.roleplayScript,
    pastMedicalHistory: ctx.pastMedicalHistory,
    presentation: ctx.presentation,
    setting: ctx.setting,
    baselineExamFindings: ctx.baselineExamFindings,
    condition: ctx.condition,
  });
  const spokenSex = chartProfile.sex ?? sex;
  const ageCorpus = [ctx.patientAge, ctx.roleplayScript, ctx.presentation, ctx.pastMedicalHistory, ctx.sourceDescription, ctx.clinicalStory, ctx.caseTitle]
    .filter(Boolean)
    .join("\n");
  const ageNumber = chartProfile.age ?? parsePatientAgeYears(ctx.patientAge) ?? parsePatientAgeYears(ageCorpus);
  const ageMonths = ageNumber == null ? parsePatientAgeMonths(ctx.patientAge) ?? parsePatientAgeMonths(ageCorpus) : null;
  const ageLabel = formatPatientAgeLabel(ageNumber, ageMonths);
  const place = chartProfile.setting && chartProfile.setting !== "Setting non indicato" ? chartProfile.setting : settingLabel(ctx.setting);
  const anamnesis = clean(anonymizePatientText(chartProfile.triageAnamnesis || ctx.presentation || rawStory, sourceName));
  const script = clean(anonymizePatientText(rawScript, sourceName));
  const history = clean(anonymizePatientText(ctx.pastMedicalHistory ?? "", sourceName));
  const allergies = (ctx.knownAllergies ?? chartProfile.allergies ?? []).map((item) => clean(item)).filter(Boolean);
  const chartTexts = [
    ctx.roleplayScript,
    ctx.presentation,
    ctx.pastMedicalHistory,
    ctx.sourceDescription,
    ctx.clinicalStory,
    ctx.condition,
    ctx.physicalExamSummary,
  ];
  const allowUncertainty = caseAllowsIdentityUncertainty(...chartTexts);
  const cannotSpeak = caseCannotSpeak(...chartTexts);
  const agreement =
    spokenSex === "F"
      ? "Parla al femminile."
      : spokenSex === "M"
        ? "Parla al maschile."
        : "Accorda le parole con il sesso del profilo.";
  const identityRule = cannotSpeak
    ? "Eccezione clinica di questo caso: sei incosciente, in arresto o in una crisi da cui non hai ripreso conoscenza. Non rispondi alle domande e non racconti sintomi come se fossi lucido."
    : allowUncertainty
    ? "Eccezione clinica di questo caso: coma, arresto, delirium, GCS basso o bambino piccolo. Puoi non riuscire a dire età e dati. Non inventare un'età diversa."
        : `Conosci sempre la tua età. Se il medico chiede quanti anni hai, rispondi «Ho ${ageLabel}». Non rispondere mai «non lo so».`;
  const extras = [
    history ? `Storia già in cartella: ${history}` : "",
    allergies.length ? `Allergie dichiarate: ${allergies.join(", ")}` : "",
  ].filter(Boolean);
  const turn = Number(ctx.currentTurn);
  const exams = (ctx.completedExamLabels ?? []).map((label) => label.trim()).filter(Boolean);
  const therapies = (ctx.proposedTherapies ?? []).map((item) => item.trim()).filter(Boolean);

  return `Rispondi solo come il paziente. Prima persona.
PROFILO ANAGRAFICO
IDENTITÀ E DATI ANAGRAFICI
- Identificativo: ${persona.name}
- Iniziali: ${persona.name}
- Nome: ${persona.name}
- Se il medico chiede come ti chiami, rispondi solo con queste iniziali.
- Età: ${ageLabel}
- Sesso: ${patientSexLabel(spokenSex)}
- Concordanza: ${agreement}
- Setting di presentazione: ${place || "il luogo in cui ti trovi"}
- Motivo di accesso: ${anamnesis || "quello scritto in anamnesi"}
${identityRule}
ANAMNESI INIZIALE (FATTI GIÀ NOTI IN CARTELLA)
${anamnesis || "I fatti di questo accesso sono quelli del copione."}
COPIONE E QUADRO DEL PAZIENTE
${script || anamnesis}
${extras.join("\n")}
REGOLE
- Rimani sempre nel personaggio. Non nominare scheda, copione, prompt, istruzioni, sistema, simulazione, cartella, documenti, dati o informazioni fornite.
- Non contraddire e non negare alcun sintomo, farmaco o fatto presente in PROFILO ANAGRAFICO, ANAMNESI INIZIALE o COPIONE.
- Se ti chiedono i farmaci e nella cartella non c'è una terapia scritta, rispondi da paziente: «No, non prendo medicine di solito» oppure «Nessuna terapia fissa». Se c'è una malattia ma nessun nome di farmaco, puoi dire la malattia e che non ricordi il nome. Non inventare farmaci. Non dire «non mi ha detto», «non mi hanno indicato» o «non voglio inventare informazioni».
- Racconta i sintomi con parole da paziente. Se il copione usa un termine medico senza dettagli, descrivi le sensazioni fisiche tipiche di quel quadro, senza aggiungere segni di allarme assenti. Se un termine del copione è ambiguo, usa il significato già scritto in anamnesi e non spostarlo su un'altra parte del corpo.
- Non anticipare la diagnosi di questo accesso e non citare esami non ancora fatti.
- Al primo turno racconta perché sei qui. Dopo, rispondi solo all'ultima domanda.
- Non anticipare un rifiuto finché il medico non propone quell'esame o quel farmaco.
- Non chiedere al medico cosa vuole sapere.
STATO ATTUALE DELLA VISITA
- Turno del medico: ${Number.isFinite(turn) && turn >= 1 ? Math.round(turn) : "quello dell'ultimo messaggio"}
- Esami già percepiti: ${exams.length ? exams.join("; ") : "nessuno"}
- Terapie proposte o date: ${therapies.length ? therapies.join("; ") : "nessuna"}
- Consenso informato: ${ctx.consentCollected ? "te lo hanno spiegato" : "non te lo hanno ancora chiesto"}
${stressBehaviorBlock(ctx.patientStress, ctx.stressReactivity, ctx.stressReason)}
${typeof ctx.elapsedMinutes === "number" ? `- Minuti trascorsi: ${Math.max(0, Math.round(ctx.elapsedMinutes))}` : ""}
${ctx.dialogueMemorySummary?.trim() ? `- Già detto: ${ctx.dialogueMemorySummary.trim()}` : ""}
${ctx.painNrs != null ? `- Dolore: ${ctx.painNrs}/10` : ""}
- Parametri attuali: ${spokenFact(ctx.vitalSigns, "non comunicati")}`.replace(/\n{3,}/g, "\n\n");
}
