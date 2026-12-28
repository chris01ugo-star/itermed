import { flattenCatalogExams } from "@/lib/exam-catalog-structure";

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
  // Diagnostica strumentale
  "tc-cranio": ["tc", "tc-encefalo"],
  "tc-encefalo": ["tc", "tc-cranio"],
  "tc-torace": ["tc"],
  "tc-addome": ["tc"],
  "rm-encefalo": ["rm"],
  "rm-lombare": ["rm-rachide"],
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
  monitor: ["ecg"],
  // Azioni con più nomi
  consenso: ["consenso-informato", "informed-consent"],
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
  "informed-consent",
  "consenso-informato",
]);

/** Lo studente ha un comando per questa azione? Se no, la sua assenza non è una colpa. */
export function isPerformableAction(id: string): boolean {
  return equivalentExamIds(id).some((candidate) => PERFORMABLE_IDS.has(candidate));
}

/** L'esame si può richiedere dal catalogo? Le manovre dell'esame obiettivo no. */
export function isOrderableExam(id: string): boolean {
  return equivalentExamIds(id).some((candidate) => ORDERABLE_IDS.has(candidate));
}

/**
 * Azioni su cui lo studente può essere giudicato. Se il caso non ne ha nemmeno una,
 * restano tutte: è una lacuna del caso, segnalata da `scripts/audit-catalog-readiness.ts`.
 */
export function assessableItems<T>(items: readonly T[], canDo: (item: T) => boolean): T[] {
  const possible = items.filter(canDo);
  return possible.length > 0 ? possible : [...items];
}
