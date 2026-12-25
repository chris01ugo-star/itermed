export type ExamLatenciesMap = Record<string, number>;

/**
 * Catalog ids differ from the authored step id:
 * coprocultura is the menu id, coprocoltura the clinical spelling;
 * tc is the single CT order, tc-addome the abdominal study.
 */
const GOLD_STEP_ORDER_ALIASES: Record<string, readonly string[]> = {
  coprocoltura: ["coprocultura"],
  "tc-addome": ["tc"],
  "rm-rachide": ["rm"],
};

/** Normalizes step/exam ids for fuzzy matching (rx_torace ↔ rx-torace). */
export function normalizeStepId(id: string): string {
  return id.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

export function parseExamLatencies(raw: unknown): ExamLatenciesMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const map: ExamLatenciesMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0) {
      map[normalizeStepId(key)] = Math.round(n);
    }
  }
  return map;
}

export function parseGoldStandardPath(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is string => typeof s === "string" && s.trim().length > 0);
}

export function computeElapsedMinutesFromExams(
  requestedExamIds: string[],
  examLatencies: ExamLatenciesMap,
  fallbackMinutes = 5,
): number {
  let total = 0;
  const seen = new Set<string>();

  for (const examId of requestedExamIds) {
    const key = normalizeStepId(examId);
    if (seen.has(key)) continue;
    seen.add(key);

    const direct = examLatencies[key];
    if (direct != null) {
      total += direct;
      continue;
    }

    const fuzzy = Object.entries(examLatencies).find(
      ([k]) => key.includes(k) || k.includes(key),
    );
    total += fuzzy?.[1] ?? fallbackMinutes;
  }

  return total;
}

export function inferCompletedGoldSteps(params: {
  goldStandardPath: string[];
  requestedExamIds: string[];
  clientCompletedSteps?: string[];
  lastUserMessage?: string;
}): string[] {
  const completed = new Set(
    (params.clientCompletedSteps ?? []).map(normalizeStepId),
  );

  const msg = (params.lastUserMessage ?? "").toLowerCase();

  for (const step of params.goldStandardPath) {
    const norm = normalizeStepId(step);
    if (completed.has(norm)) continue;

    if (
      params.requestedExamIds.some((e) => examOrderMatchesGoldStep(normalizeStepId(e), norm))
    ) {
      completed.add(norm);
      continue;
    }

    if (norm.includes("anamnesi") && /fum|anamnes|chied|stor|drog|alcol|sonno|cefalea/i.test(msg)) {
      completed.add(norm);
    }
    if (norm.includes("parametri") && /parametr|pression|saturaz|vital|fc\b|spo2/i.test(msg)) {
      completed.add(norm);
    }
    if (norm === "nihss" && /nihss|scala.{0,12}ictus|punteggio neurolog/i.test(msg)) {
      completed.add(norm);
    }
    if (norm.includes("trombolisi") && /trombol|alteplas|rt-?pa|fibrinolis/i.test(msg)) {
      completed.add(norm);
    }
    if (norm.includes("patente") && /patente|motorizzaz|sospension.{0,20}guid/i.test(msg)) {
      completed.add(norm);
    }
    if (norm.includes("lorazepam") && /lorazepam|benzodiazepin/i.test(msg)) completed.add(norm);
    if (norm.includes("fenitoina") && /fenitoina|fosfenitoina/i.test(msg)) completed.add(norm);
    if (norm.includes("intubazione") && /intub|propofol/i.test(msg)) completed.add(norm);
    if (norm.includes("aciclovir") && /aciclovir|antivirale/i.test(msg)) completed.add(norm);
    if (norm.includes("eparina") && /eparina|enoxaparina|anticoagul/i.test(msg)) completed.add(norm);
    if (norm.includes("carbamazepina") && /carbamazepina|oxcarbazepina/i.test(msg)) completed.add(norm);
    if (norm.includes("levodopa") && /levodopa|l-dopa|madopar|sinemet/i.test(msg)) completed.add(norm);
    if (norm.includes("immunoglobulin") && /immunoglobulin|plasmaferesi/i.test(msg)) completed.add(norm);
    if (norm.includes("antiaggregante") && /aspirina|acetilsalicilico|clopidogrel|antiaggreg/i.test(msg)) completed.add(norm);
    if (norm.includes("triptan") && /triptan|sumatriptan|almotriptan/i.test(msg)) completed.add(norm);
    if (
      (norm.includes("dix") || norm.includes("epley") || norm.includes("hallpike")) &&
      /dix|hallpike|epley|riposizion/i.test(msg)
    ) {
      completed.add(norm);
    }
    if (norm.includes("abcd2") && /abcd/i.test(msg)) completed.add(norm);
    if (norm.includes("piede") && /piede diabet|prevenzione del piede|ispezione dei piedi/i.test(msg)) {
      completed.add(norm);
    }
    if (norm.includes("colloquio") && /prognosi|aspettativa di vita|comunicazione/i.test(msg)) {
      completed.add(norm);
    }
    if (norm.includes("obiettivo") && /auscult|palp|obiettiv|esamin/i.test(msg)) completed.add(norm);
    if (norm.includes("ossigeno") && /ossigen|o2|mascher/i.test(msg)) completed.add(norm);
    if (
      norm.includes("terapia") &&
      /somministr|terapia|farmaco|fluid|prescritt|azione_medica/i.test(msg)
    ) {
      completed.add(norm);
    }
    if (msg.includes("[azione_medica: prescrizione]") && /farmac|prescri|terap/i.test(norm)) {
      completed.add(norm);
    }
    if (infectiousStepMatches(norm, msg) || oncologyStepMatches(norm, msg)) {
      completed.add(norm);
    }
  }

  return Array.from(completed);
}

/** Gold step id → drugs or actions that complete it from chat or a prescription trace. */
const INFECTIOUS_STEP_RULES: ReadonlyArray<{ step: RegExp; message: RegExp }> = [
  { step: /fosfomicina|nitrofurantoina|antibiotico-cistite/, message: /fosfomicin|nitrofurantoin|monuril|furadantin/ },
  { step: /analgesic/, message: /paracetamol|tachipirina|ibuprofen|fans|analgesic/ },
  { step: /idratazione|fluidi/, message: /idrat|reidrat|fisiologic|ringer|fluid|riempiment/ },
  { step: /vancomicina/, message: /vancomic|vancocin/ },
  { step: /artesunat|artemisinin/, message: /artesunat|artemisinin|artemeter|riamet/ },
  { step: /ceftriaxone/, message: /ceftriaxon|rocefin/ },
  { step: /penicillin|cefazolin/, message: /penicillin|benzilpenicillin|cefazolin|amoxicillin/ },
  { step: /doxiciclin/, message: /doxiciclin|bassado/ },
  { step: /desametason/, message: /desametason|dexametason/ },
  { step: /meropenem/, message: /meropenem/ },
  { step: /clindamicin/, message: /clindamicin|dalacin/ },
  { step: /daptomicin/, message: /daptomicin|cubicin/ },
  { step: /piperacillin|tazobactam/, message: /piperacillin|tazobactam|tazocin|piptazo/ },
  { step: /sbrigliamento/, message: /sbrigliament|debridement|chirurgo|sala operatoria/ },
  { step: /rimozione-cvc|rimozione/, message: /rimuov|rimozion|tolgo il cateter|sfilo il cateter|catetere rimosso/ },
  { step: /isolamento/, message: /isolament|camera singola|protettiv/ },
  { step: /notifica-asl/, message: /notific|a\.?s\.?l|profilassi dei contatt/ },
  { step: /consenso-hiv/, message: /consenso.{0,40}hiv|hiv.{0,40}consenso|legge\s*135/ },
];

function infectiousStepMatches(norm: string, msg: string): boolean {
  return INFECTIOUS_STEP_RULES.some((rule) => rule.step.test(norm) && rule.message.test(msg));
}

/**
 * A longer order id satisfies a shorter gold step (`tc-torace` closes `tc`).
 * The reverse does not: generic `tc` must not close both `tc-torace` and `tc-addome`.
 * Explicit aliases cover the historical exceptions.
 */
function examOrderMatchesGoldStep(exam: string, norm: string): boolean {
  if (exam === norm) return true;
  const aliases = GOLD_STEP_ORDER_ALIASES[norm] ?? [];
  if (aliases.some((alias) => normalizeStepId(alias) === exam)) return true;
  return exam.startsWith(`${norm}-`);
}

const ONCOLOGY_STEP_RULES: ReadonlyArray<{ step: RegExp; message: RegExp }> = [
  { step: /esame-cute|esame-linfonod|esame-neurolog/, message: /cute|nevo|nevi|pelle|linfonod|ascell|inguine|dermos|forza|arto|obiettivo/ },
  { step: /ondansetron|antiemet/, message: /ondansetron|granisetron|palonosetron|setrone|antiemet|aprepitant|netupitant/ },
  { step: /metilprednisolon/, message: /metilprednisolon|prednisone|steroide|cortison/ },
  { step: /sospensione-immunoterap/, message: /sospend|stop.{0,30}immun|nivolumab|pembrolizumab|ipilimumab|checkpoint/ },
  { step: /rasburicase/, message: /rasburicase|fasturtec/ },
  { step: /calcio-gluconato/, message: /calcio gluconato|gluconato di calcio|insulina.{0,30}glucos|glucosio.{0,30}insulina/ },
  { step: /zoledron/, message: /zoledron|bisfosfon|acido zoledronic/ },
  { step: /calcitonina-ev/, message: /calcitonina/ },
  { step: /morfina|oppioid/, message: /morfina|fentanyl|ossicodone|idromorfone|oppioid/ },
  { step: /midazolam|sedazione-palliativ/, message: /midazolam|sedazione palliativ|ipnovel/ },
  { step: /radioterapia/, message: /radioterap|stent|decompress/ },
  { step: /colloquio-empatico/, message: /paura|morir|accanto|la ascolto|spavent|non sta morendo|insieme|capisco/ },
  { step: /colloquio-spikes/, message: /spikes|prognosi|aspettativa|progressione|le dico|non possiamo guarir|verit/ },
  { step: /colloquio-familiari/, message: /famigl|figli|marito|moglie|sedazione|accaniment|insieme a voi/ },
  { step: /amoxicillina/, message: /amoxicill|augmentin/ },
  { step: /ciprofloxacina/, message: /ciprofloxac|levofloxac/ },
];

function oncologyStepMatches(norm: string, msg: string): boolean {
  return ONCOLOGY_STEP_RULES.some((rule) => rule.step.test(norm) && rule.message.test(msg));
}

export function isGoldStandardMet(
  goldStandardPath: string[],
  completedSteps: string[],
): boolean {
  // Empty / absent gold path is NOT "met" — otherwise deterioration never fires
  // and incomplete beta cases look clinically complete.
  if (!goldStandardPath.length) return false;
  const done = new Set(completedSteps.map(normalizeStepId));
  return goldStandardPath.every((step) => done.has(normalizeStepId(step)));
}

function latencyForExam(examId: string, examLatencies: ExamLatenciesMap): number | null {
  const key = normalizeStepId(examId);
  const direct = examLatencies[key];
  if (direct != null) return direct;
  const fuzzy = Object.entries(examLatencies).find(([k]) => key.includes(k) || k.includes(key));
  return fuzzy?.[1] ?? null;
}

/** Sum of authored latencies for gold-path exams. Non-exam steps (consenso) add nothing. */
export function sumGoldStandardExamLatencies(
  goldStandardPath: string[],
  examLatencies: ExamLatenciesMap,
): number {
  let total = 0;
  const seen = new Set<string>();
  for (const step of goldStandardPath) {
    const key = normalizeStepId(step);
    if (seen.has(key)) continue;
    seen.add(key);
    const latency = latencyForExam(step, examLatencies);
    if (latency != null) total += latency;
  }
  return total;
}

/**
 * Minutes that can trigger deterioration.
 * Gold-path exam turnaround is physiological workup time, not clinician delay.
 */
export function computeDeteriorationElapsedMinutes(
  requestedExamIds: string[],
  examLatencies: ExamLatenciesMap,
  goldStandardPath: string[],
  fallbackMinutes = 5,
): number {
  const goldKeys = goldStandardPath.map(normalizeStepId);
  const extra = requestedExamIds.filter((examId) => {
    const key = normalizeStepId(examId);
    return !goldKeys.some((gold) => examOrderMatchesGoldStep(key, gold));
  });
  return computeElapsedMinutesFromExams(extra, examLatencies, fallbackMinutes);
}

export type DeteriorationCaseContext = {
  presentation?: string | null;
  description?: string | null;
  patientPrompt?: string | null;
  setting?: string | null;
  physicalExamSummary?: string | null;
  chiefComplaint?: string | null;
};

function deteriorationNarrative(context: DeteriorationCaseContext | undefined): string[] {
  const corpus = [
    context?.presentation,
    context?.description,
    context?.patientPrompt,
    context?.physicalExamSummary,
    context?.chiefComplaint,
    context?.setting,
  ]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" ");

  if (/dispnea|affanno|fiato|iposs|desatur|insufficienza respir/i.test(corpus)) {
    return [
      "- Il respiro diventa più faticoso e le frasi si spezzano, in linea con l'affanno già presente",
      "- I sintomi respiratori e l'ansia aumentano; non inventare un quadro diverso da quello della scheda",
    ];
  }
  if (/palpit|cardiopalmo|battito|fibrill|aritm|tachicard/i.test(corpus)) {
    return [
      "- Il battito irregolare o accelerato si fa più pesante, con debolezza e irrequietezza",
      "- Resta sul cardiopalmo e sull'astenia della scheda; non aggiungere dolore anginoso o edema se non erano già presenti",
    ];
  }
  if (/sincope|sven|lipotim|perdita di coscienza/i.test(corpus)) {
    return [
      "- Ti senti più instabile, con testa vuota e paura di svenire di nuovo",
      "- Resta sul quadro sincopale della scheda; non trasformarlo in insufficienza respiratoria",
    ];
  }
  if (/dolore torac|oppress|petto|angina/i.test(corpus)) {
    return [
      "- Il fastidio o l'oppressione al petto aumenta, insieme all'ansia",
      "- Descrivi solo i sintomi già presenti nella scheda, con intensità maggiore",
    ];
  }
  if (/dolore|algie|colica/i.test(corpus)) {
    return [
      "- Il dolore già descritto diventa più intenso e fatichi a stare fermo",
      "- Non aggiungere sintomi maggiori assenti dalla presentazione",
    ];
  }
  return [
    "- I sintomi con cui ti sei presentato peggiorano in modo coerente con la scheda",
    "- Non introdurre dispnea, dolore toracico o edema se non erano già nel copione",
  ];
}

export function buildDeteriorationInstruction(params: {
  elapsedMinutes: number;
  threshold: number | null | undefined;
  goldStandardMet: boolean;
  goldStandardPath?: string[];
  examLatencies?: ExamLatenciesMap;
  caseContext?: DeteriorationCaseContext;
}): string | null {
  const { elapsedMinutes, threshold, goldStandardMet } = params;
  // A positive authored threshold is the explicit evolutionary-risk flag.
  if (!threshold || threshold <= 0 || goldStandardMet) return null;
  const goldFloor = sumGoldStandardExamLatencies(
    params.goldStandardPath ?? [],
    params.examLatencies ?? {},
  );
  const effectiveThreshold = Math.max(threshold, goldFloor);
  if (elapsedMinutes <= effectiveThreshold) return null;

  const narrative = deteriorationNarrative(params.caseContext).join("\n");
  return `
**DETERIORAMENTO CLINICO ATTIVO (tempo simulato: ${elapsedMinutes} min — soglia ${effectiveThreshold} min superata senza azioni salvavita dal Gold Standard):**
Il paziente sta peggiorando progressivamente. DEVI riflettere questo nelle risposte:
${narrative}
- Pressione e frequenza possono peggiorare solo se coerenti con i sintomi già presenti
- NON rivelare valori numerici dei parametri vitali a meno che il medico non li misuri di nuovo
- Se lo stress era < 90, portalo verso 90+ nelle tue reazioni`.trim();
}
