import { flattenCatalogExams } from "@/lib/exam-catalog-structure";
import { EMERGENCY_COMMAND_IDS } from "@/lib/simulator/emergency-commands";

/**
 * Raccolta di informazioni parlando con il paziente o con chi lo accompagna. Il comando è la
 * chat: `dialogueActionIds` lo registra quando il medico ha davvero fatto domande.
 */
export const DIALOGUE_ACTION_ID = "colloquio";

/**
 * Tabella unica degli alias: id scritto nel caso → id che lo studente può davvero eseguire
 * (catalogo esami o manovre dell'esame obiettivo). Confronto esatto dopo la normalizzazione
 * dei separatori, mai per sottostringa. Basta uno degli id elencati.
 *
 * Qui entrano solo equivalenze cliniche vere. Un'azione senza comando nel simulatore
 * resta fuori e viene segnalata da `scripts/audit-catalog-readiness.ts`.
 */
export const EXAM_ACTION_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // Laboratorio
  troponina: ["troponina-hs"],
  tnt: ["troponina-hs"],
  creatinina: ["creat-urea-gfr"],
  tsh: ["tiroide"],
  ft3: ["tiroide"],
  ft4: ["tiroide"],
  abtpo: ["anti-tpo-tg"],
  abtg: ["anti-tpo-tg"],
  potassio: ["elettroliti"],
  potassiemia: ["elettroliti"],
  sodiemia: ["elettroliti"],
  calcio: ["elettroliti"],
  calcemia: ["elettroliti"],
  pt: ["pt-ptt-inr"],
  inr: ["pt-ptt-inr"],
  pcr: ["pcr-pct"],
  transaminasi: ["enzimi-epatici"],
  ldl: ["assetto-lipidico"],
  trigliceridi: ["assetto-lipidico"],
  "vitamina-d": ["vitamine"],
  vitd: ["vitamine"],
  b12: ["vitamine"],
  emogas: ["ega"],
  emocoltura: ["emocolture"],
  coprocoltura: ["coprocultura"],
  "tossine-feci": ["cdiff"],
  "stick-urine": ["urine-sed"],
  hiv: ["hiv-ag-ab", "hiv-hcv-hbv"],
  striscio: ["goccia-spessa"],
  tossicologico: ["tox-screen"],
  "tox-screen": ["tossicologico"],
  ngs: ["ngs-panel"],
  pannello: ["ngs-panel"],
  ras: ["ngs-panel"],
  braf: ["ngs-panel"],
  brca: ["ngs-panel"],
  her2: ["biopsia", "ngs-panel"],
  "hbv-dna": ["pannello-virale"],
  "hcv-rna": ["pannello-virale"],
  "covid-molecolare": ["tamponi"],
  "ittero-fotometrico": ["indici-siero"],
  "trombo-screening": ["antitrombina"],
  "neutrofili-ascite": ["liquidi"],
  paracentesi: ["liquidi"],
  "azione-25oh": ["vitamine"],
  // Criteri letti su un esame
  imdc: ["emocromo"],
  carico: ["ldh"],
  volume: ["tc", "scintigrafia"],
  "classe-rischio-prostata": ["psa"],
  // Diagnostica strumentale
  "tc-cranio": ["tc", "tc-encefalo"],
  "tc-encefalo": ["tc", "tc-cranio"],
  perfusione: ["tc", "angio"],
  "tc-torace": ["tc"],
  "tc-addome": ["tc"],
  "rm-encefalo": ["rm"],
  "rm-lombare": ["rm-rachide"],
  "rm-contrasto": ["rm", "rm-encefalo"],
  "angio-tc": ["angio"],
  eco: ["ecografia"],
  "ecografia-addome": ["ecografia"],
  "ecografia-renale": ["ecografia"],
  "ecografia-reni": ["ecografia"],
  "ecografia-tiroide": ["ecografia"],
  "doppler-carotide": ["ecocolordoppler"],
  "eco-doppler-portale": ["ecocolordoppler"],
  ecocardiogramma: ["ecocardio"],
  fe: ["ecocardio"],
  "eco-bedside": ["fast", "ecocardio"],
  "pet-total": ["pet-tc"],
  istologia: ["biopsia"],
  fibrosi: ["ecografia", "biopsia"],
  "peak-flow": ["spirometria"],
  // Manovre dell'esame obiettivo
  pressione: ["blood-pressure"],
  "pa-monitor": ["blood-pressure"],
  polso: ["cardiovascular"],
  respiro: ["lung-auscultation"],
  auscultazione: ["lung-auscultation", "cardiac-auscultation"],
  pupille: ["pupils"],
  "esame-neurologico": ["neuro-deficits"],
  nihss: ["neuro-deficits"],
  "forza-riflessi": ["neuro-deficits"],
  "visita-neurologica": ["neuro-deficits"],
  "visita-motoria": ["neuro-deficits"],
  "visita-sm": ["neuro-deficits"],
  "esame-schiena": ["neuro-deficits"],
  "esame-trauma": ["neuro-deficits", "gcs"],
  cam: ["gcs", "mmse"],
  presupposti: ["gcs"],
  collo: ["neuro-deficits", "general-appearance"],
  visita: ["general-appearance"],
  "visita-caviglia": ["general-appearance"],
  "visita-braccio": ["skin-mucosa", "general-appearance"],
  "visita-epatologica": ["abdomen-palpation"],
  passi: ["general-appearance"],
  bacino: ["general-appearance"],
  abcde: ["general-appearance", "monitor"],
  ferita: ["skin-mucosa"],
  emorragia: ["skin-mucosa"],
  "azione-cute": ["skin-mucosa"],
  "azione-ortostatismo": ["blood-pressure"],
  iadl: ["valutazione-geriatrica"],
  // Rilevazioni dal pannello "Emergenza"
  monitor: ["ecg"],
  saturazione: ["monitor"],
  temperatura: ["monitor"],
  rosc: ["polso", "monitor"],
  "stima-perdita": ["blood-pressure", "monitor"],
  // Informazioni raccolte parlando
  storia: [DIALOGUE_ACTION_ID],
  "storia-allarmi": [DIALOGUE_ACTION_ID],
  "storia-due": [DIALOGUE_ACTION_ID],
  "diario-cefalea": [DIALOGUE_ACTION_ID],
  "diario-crisi": [DIALOGUE_ACTION_ID],
  "diario-sonno": [DIALOGUE_ACTION_ID],
  "piano-farmaco": [DIALOGUE_ACTION_ID],
  certificazione: [DIALOGUE_ACTION_ID],
  eta: [DIALOGUE_ACTION_ID],
  dolore: [DIALOGUE_ACTION_ID],
  "dolore-anca": [DIALOGUE_ACTION_ID],
  dat: [DIALOGUE_ACTION_ID],
  farmaco: [DIALOGUE_ACTION_ID],
  farmaci: [DIALOGUE_ACTION_ID],
  schema: [DIALOGUE_ACTION_ID],
  grado: [DIALOGUE_ACTION_ID],
  rischio: [DIALOGUE_ACTION_ID],
  "ibuprofene-stop": [DIALOGUE_ACTION_ID],
  identificazione: [DIALOGUE_ACTION_ID],
  "valutazione-nota-96": [DIALOGUE_ACTION_ID],
  "verifica-richiesta": [DIALOGUE_ACTION_ID],
  // Azioni con più nomi
  consenso: ["consenso-informato", "informed-consent"],
  "consenso-hiv": ["consenso-informato", "informed-consent"],
  "consenso-informato": ["informed-consent"],
  "informed-consent": ["consenso-informato"],
};

/** Accenti, spazi e underscore non cambiano l'id. */
export function canonicalExamId(id: string): string {
  return id
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** L'id stesso, poi gli id equivalenti. */
export function equivalentExamIds(id: string): string[] {
  const canonical = canonicalExamId(id);
  if (!canonical) return [];
  // Ogni caso nomina la propria anamnesi ("anamnesi-cadute"): il comando è uno solo.
  if (canonical.startsWith("anamnesi-")) return [canonical, DIALOGUE_ACTION_ID];
  return [canonical, ...(EXAM_ACTION_ALIASES[canonical] ?? [])];
}

/** `executed` soddisfa `required`? Direzione unica: un esame generico non ne prova uno diverso. */
export function examIdSatisfies(executed: string, required: string): boolean {
  const candidate = canonicalExamId(executed);
  return candidate.length > 0 && equivalentExamIds(required).includes(candidate);
}

/** Id di catalogo che coprono più esami diversi: da soli non provano un esame controindicato preciso. */
const GENERIC_CATALOG_IDS = new Set([
  "tc", "rm", "angio", "ecografia", "ecocolordoppler", "biopsia", "tiroide", "elettroliti", "vitamine",
  "pt-ptt-inr", "creat-urea-gfr", "enzimi-epatici", "assetto-lipidico", "hiv-hcv-hbv", "ecg", "ecocardio",
]);

/** Come `examIdSatisfies`, ma per gli esami da evitare: un pannello generico non basta ad accusare. */
export function examIdMatchesExactly(executed: string, flagged: string): boolean {
  const candidate = canonicalExamId(executed);
  if (!candidate) return false;
  if (candidate === canonicalExamId(flagged)) return true;
  return examIdSatisfies(executed, flagged) && !GENERIC_CATALOG_IDS.has(candidate);
}

/** Manovre offerte dalla scheda "Esame obiettivo". Un test le confronta con `PhysicalExamTab`. */
export const PHYSICAL_EXAM_ACTION_IDS = [
  "blood-pressure", "general-appearance", "skin-mucosa", "cardiovascular", "cardiac-auscultation",
  "lung-auscultation", "abdomen-inspection", "abdomen-palpation", "abdomen-percussion",
  "pupils", "gcs", "neuro-deficits",
] as const;

const ORDERABLE_IDS = new Set(flattenCatalogExams().map((exam) => canonicalExamId(exam.id)));

const PERFORMABLE_IDS = new Set<string>([
  ...ORDERABLE_IDS,
  ...PHYSICAL_EXAM_ACTION_IDS,
  ...EMERGENCY_COMMAND_IDS,
  DIALOGUE_ACTION_ID,
  "informed-consent",
  "consenso-informato",
]);

/** Lo studente ha un comando per questa azione? Se no, la sua assenza non è una colpa. */
export function isPerformableAction(id: string): boolean {
  return equivalentExamIds(id).some((candidate) => PERFORMABLE_IDS.has(candidate));
}

/** Voci del caso coperte da un comando: `troponina-hs` legge anche il reperto scritto come `troponina`. */
export function idsCoveredBy(commandId: string, caseIds: readonly string[]): string[] {
  const command = canonicalExamId(commandId);
  return caseIds.filter((id) => canonicalExamId(id) !== command && equivalentExamIds(id).includes(command));
}

/** L'id è di un comando vero, non solo un nome che la tabella degli alias porta a un comando. */
export function isPerformedCommand(id: string): boolean {
  return PERFORMABLE_IDS.has(canonicalExamId(id));
}

/** Manovre e procedure al letto: non sono esami da prescrivere. */
export const BEDSIDE_ACTION_IDS: readonly string[] = [...PHYSICAL_EXAM_ACTION_IDS, ...EMERGENCY_COMMAND_IDS];

const BEDSIDE_IDS = new Set<string>([...PHYSICAL_EXAM_ACTION_IDS, ...EMERGENCY_COMMAND_IDS, DIALOGUE_ACTION_ID]);

/**
 * L'esame va richiesto dal catalogo? Manovre, comandi di emergenza e colloquio no,
 * e nemmeno le voci che una manovra soddisfa da sola (`cam` con la GCS).
 */
export function isOrderableExam(id: string): boolean {
  const options = equivalentExamIds(id);
  return !options.some((option) => BEDSIDE_IDS.has(option)) && options.some((option) => ORDERABLE_IDS.has(option));
}

/** Il colloquio risulta svolto con almeno tre interventi del medico, di cui due con una domanda. */
export function dialogueActionIds(chatHistory: ReadonlyArray<{ role: string; content: string }>): string[] {
  const turns = chatHistory.filter(
    (turn) => turn.role === "user" && turn.content.trim() && !turn.content.trim().startsWith("["),
  );
  const questions = turns.filter((turn) => turn.content.includes("?"));
  return turns.length >= 3 && questions.length >= 2 ? [DIALOGUE_ACTION_ID] : [];
}

/**
 * Azioni su cui lo studente può essere giudicato. Se il caso non ne ha nemmeno una,
 * restano tutte: è una lacuna del caso, segnalata da `scripts/audit-catalog-readiness.ts`.
 */
export function assessableItems<T>(items: readonly T[], canDo: (item: T) => boolean): T[] {
  const possible = items.filter(canDo);
  return possible.length > 0 ? possible : [...items];
}
