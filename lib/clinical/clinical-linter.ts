/**
 * Linter deterministico di coerenza clinica: confronta le parti di un caso fra loro, senza LLM
 * e senza database. Legge le stesse funzioni del motore di voto, così una regola del linter non
 * può divergere da ciò che lo studente vede e da come viene valutato.
 *
 * Non giudica la correttezza clinica assoluta: trova contraddizioni interne al caso.
 */
import { mentionsAffirmatively } from "@/lib/clinical/negation";
import type { ClinicalCase, TherapyDrugSpec } from "@/lib/data/cases/types";
import {
  canonicalExamId,
  equivalentExamIds,
  isOrderableExam,
  isPerformableAction,
  isPerformedCommand,
} from "@/lib/exam-aliases";
import { EXAM_DEFAULT_VALUES } from "@/lib/exam-default-values";
import { detectAllergyFatalPrescriptions, extractPatientAllergies } from "@/lib/services/evaluation-allergies";
import { computeEconomySsnScore } from "@/lib/services/evaluation-economy-ssn";
import { evaluateTherapyAppropriateness, resolveTherapyMatrix } from "@/lib/services/evaluation-medications";
import { KILLER_RULE_PROCEDURES, proceduresForRule } from "@/lib/services/procedure-evidence";
import { CONTRAINDICATED_PROCEDURES, OPTIONAL_PROCEDURES } from "@/lib/services/procedure-role";
import { optimalConduct, type FormularyDrug } from "@/lib/services/testing/optimal-conduct";
import { findEmergencyCommand } from "@/lib/simulator/emergency-commands";

export const LINT_RULES = {
  allergia_terapia: "Farmaco atteso in conflitto con un'allergia dichiarata",
  allergia_non_strutturata: "Allergia scritta nel testo ma assente dal profilo del paziente",
  vitali_testo: "Parametro vitale diverso da quello scritto nel testo o in un referto",
  vitali_ecg: "Frequenza cardiaca diversa da quella del tracciato",
  vitali_segni: "Segno clinico descritto e parametro vitale incompatibili",
  referto_obiettivita: "Referto ed esame obiettivo incompatibili",
  esame_gia_refertato: "Esame obbligatorio con il risultato già nel testo iniziale",
  referto_senza_risultato: "Esame obbligatorio con la tariffa al posto del risultato",
  budget_insufficiente: "Budget inferiore al costo di esami obbligatori e terapia attesa",
  regola_non_soddisfacibile: "Killer rule senza un comando o un farmaco che la soddisfi",
  regola_contro_terapia: "Killer rule che punisce un farmaco atteso",
  regola_orfana: "Voce di una tabella di procedure senza un caso o un comando",
  volonta_procedura: "Procedura rifiutata dal paziente: testo e tabella non coincidono",
  eccezione_superflua: "Eccezione revisionata che non corrisponde più a nulla",
} as const;

export type LintRule = keyof typeof LINT_RULES;
export type LintIssue = { caseId: string; rule: LintRule; detail: string };

/**
 * Esami il cui risultato compare nel testo, ma che restano obbligatori per un motivo rivisto a mano.
 * Chiave `CASO:esame`. Una voce che non serve più è essa stessa un errore.
 */
export const REVIEWED_REPEAT_EXAMS: Readonly<Record<string, string>> = {
  // Il risultato noto è vecchio, parziale o di un altro metodo: ripeterlo serve.
  "GERIA-004:mmse": "Il punteggio nel testo è di sei mesi fa.",
  "GERIA-017:mmse": "Il copione chiede di confermare il punteggio di ieri.",
  "GERIA-021:mmse": "Il controllo periodico è l'oggetto della visita.",
  "NEURO-024:mmse": "Il punteggio nel testo è grezzo, senza la correzione per età e scolarità.",
  "NEURO-003:tc-encefalo": "Il testo esclude solo il sangue: l'ASPECTS, che decide, è nel referto.",
  "NEURO-011:rm-contrasto": "Il testo riporta una RM senza contrasto.",
  "INF-023:emocromo": "Il testo dà solo i neutrofili.",
  "INTMED-017:glicemia": "Il testo dà la glicemia capillare: serve la conferma su plasma.",
  "INTMED-017:ega": "Il testo dice soltanto «acida»: l'emogas va eseguito per la chetoacidosi.",
  "INTMED-022:potassio": "Il testo dice solo che non è un pericolo di vita, senza un valore.",
  "PNEUMO-020:tc": "Il testo dice solo che il quadro è discusso.",
  "REUMA-005:ves": "Il testo dice solo «alta»: il valore è nel referto.",
  "REUMA-006:uricemia": "Il valore nel testo è dell'anno scorso.",
  "REUMA-006:creat-urea-gfr": "«Nota normale» non ha data né valore: serve prima della colchicina.",
  "EMAT-001:emocromo": "Il testo cita solo la leucocitosi: serve la formula completa.",
  "EMAT-007:emocromo": "Il testo cita solo la pancitopenia, senza valori.",
  "EMAT-009:biopsia": "Il cariotipo è soltanto nel referto.",
  "EMAT-015:emocromo": "Il testo non dà valori: l'emocromo è il controllo del watch and wait.",
  "EMAT-016:emocromo": "Il testo dà solo una soglia di emoglobina.",
  "EMAT-019:emocromo": "Il testo dà solo l'emoglobina.",
  "EMAT-020:emocromo": "Il testo dà solo l'emoglobina.",
  "EMAT-021:emocromo": "Il testo dà solo l'emoglobina: MCV e altre linee sono nel referto.",
  "EMAT-022:emocromo": "Il testo dà solo l'emoglobina: MCV e altre linee sono nel referto.",
  "EMAT-023:emocromo": "Il testo dà solo le piastrine: il conteggio decide la soglia trasfusionale.",
  "EMAT-024:emocromo": "Il testo dà solo le piastrine: nella CID vanno ripetute.",
  // Il risultato c'è, ma togliere l'obbligo lascerebbe il caso senza esami: scelta clinica dell'autore.
  "INTMED-007:tsh": "Unici esami del caso: valore non numerico nel testo.",
  "INTMED-007:ft4": "Unici esami del caso: valore non numerico nel testo.",
  "INTMED-020:calcemia": "Unici esami del caso: valore non numerico nel testo.",
  "INTMED-020:pth": "Unici esami del caso: valore non numerico nel testo.",
  "EMERG-003:ecg": "Unici esami del caso: il dolore toracico richiede il controllo seriato.",
  "EMERG-003:troponina": "Unici esami del caso: il dolore toracico richiede il controllo seriato.",
  "EMERG-015:ecg": "Il tracciato va ripetuto durante la somministrazione di calcio.",
  "ONCO-007:creatinina": "La dose di zoledronato si aggiusta sulla clearance.",
};

type Vitals = {
  hr: number | null;
  spo2: number | null;
  temp: number | null;
  rr: number | null;
  sys: number | null;
  dia: number | null;
};
type Passage = { where: string; text: string };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const number = (value: unknown): number | null => {
  const parsed = typeof value === "number" ? value : parseFloat(text(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};

function readVitals(item: ClinicalCase): Vitals {
  const vitals = record(record(item.baselineExamFindings).vitals);
  const pressure = /(\d{1,3})\s*\/\s*(\d{1,3})/.exec(text(vitals.bloodPressure));
  return {
    hr: number(vitals.heartRate),
    spo2: number(vitals.spo2),
    temp: number(vitals.temperature),
    rr: number(vitals.respiratoryRate),
    sys: pressure ? Number(pressure[1]) : null,
    dia: pressure ? Number(pressure[2]) : null,
  };
}

/** Ciò che lo studente legge prima di chiedere qualunque esame. */
function initialPassages(item: ClinicalCase): Passage[] {
  return (["title", "description", "presentation", "pastMedicalHistory"] as const).flatMap((where) => {
    const value = text(record(item)[where]);
    return value ? [{ where, text: value }] : [];
  });
}

function examFindings(item: ClinicalCase): Array<{ id: string; finding: string }> {
  const values = record(record(record(item.baselineExamFindings).advancedExams).values);
  const rows = [
    ...Object.entries(values).map(([id, entry]) => ({ id, finding: text(record(entry).finding) || text(entry) })),
    ...(item.mandatoryExams ?? []).map((exam) => ({ id: exam.examId, finding: exam.finding ?? "" })),
  ].filter((row) => row.finding);
  return rows.filter((row, index) => rows.findIndex((other) => other.id === row.id && other.finding === row.finding) === index);
}

function bedsidePassages(item: ClinicalCase): Passage[] {
  const baseline = record(item.baselineExamFindings);
  const summary = text(record(item.physicalExam).summary);
  return [
    ...(summary ? [{ where: "esame obiettivo", text: summary }] : []),
    ...["thorax", "abdomen", "neuro", "peripheral", "context"].flatMap((key) =>
      text(baseline[key]) ? [{ where: key, text: text(baseline[key]) }] : [],
    ),
    ...list(baseline.clinicalSigns).map((sign) => ({
      where: "segno clinico",
      text: `${text(record(sign).signName)}: ${text(record(sign).result)}`,
    })),
  ];
}

const sentences = (value: string): string[] => value.split(/(?<=[.;!?])\s+/).filter(Boolean);
const excerpt = (value: string): string => (value.length > 130 ? `${value.slice(0, 127)}…` : value);

/* ------------------------------------------------------------------ allergie */

/**
 * Cross-reattività per catena laterale. Le aminopenicilline condividono la catena con le
 * aminocefalosporine, non con ceftriaxone, cefotaxime e cefepime, che restano ammessi.
 */
const CROSS_REACTIVE: ReadonlyArray<{ allergy: RegExp; drugs: readonly string[] }> = [
  { allergy: /penicillin|ampicillin|amoxicillin/i, drugs: ["cefalexina", "cefaclor", "cefadroxil"] },
  { allergy: /aspirin|acetilsalicilic|\bfans\b/i, drugs: ["ibuprofene", "ketorolac", "diclofenac", "ketoprofene", "naprossene", "nimesulide", "indometacina"] },
];

function lintAllergies(item: ClinicalCase, add: (rule: LintRule, detail: string) => void) {
  const baseline = item.baselineExamFindings;
  const allergies = extractPatientAllergies(baseline);
  const options = (resolveTherapyMatrix(baseline)?.indicated ?? []).flatMap((slot) => slot.options);
  for (const option of options) {
    const names = [option.label, ...(option.aliases ?? [])];
    const hit = detectAllergyFatalPrescriptions({
      baselineExamFindings: baseline,
      prescriptions: names.map((name) => ({ id: option.id, commercialName: name, activeIngredient: name })),
    })[0];
    const cross = CROSS_REACTIVE.find(
      (row) =>
        allergies.some((allergy) => row.allergy.test(allergy)) &&
        names.some((name) => row.drugs.some((drug) => name.toLowerCase().includes(drug))),
    );
    if (hit || cross) add("allergia_terapia", `${option.label} con allergia a ${allergies.join(", ")}`);
  }
  if (allergies.length > 0) return;
  const passages = [...initialPassages(item), { where: "patientPrompt", text: item.patientPrompt ?? "" }];
  for (const { where, text: body } of passages) {
    const found = /allergi(?:c[oa]|a(?: nota)?) (?:al?l?[aeo']?|ai|agli|alle) ?[a-zà-ù-]+/i.exec(body)?.[0];
    if (found && mentionsAffirmatively(body, found)) add("allergia_non_strutturata", `${where}: «${found}»`);
  }
}

/* ------------------------------------------------------------ parametri vitali */

/** Frasi che parlano di un altro momento, di un bersaglio o di una soglia, non del valore all'ingresso. */
const OTHER_MOMENT =
  /in piedi|braccio|\bSx\b|bersaglio|obiettivo|tenere|minim[ao]|massim[ao]|soglia|\bieri\b|\bfa\b|a casa|sopra|sotto|se resta|media|non trattata|flussi|dopo stabilizzazione/i;

const TOLERANCE = { hr: 10, spo2: 2, temp: 0.4, pressure: 10 } as const;

function lintWrittenVitals(item: ClinicalCase, vitals: Vitals, add: (rule: LintRule, detail: string) => void) {
  const passages = [
    ...initialPassages(item),
    { where: "patientPrompt", text: item.patientPrompt ?? "" },
    ...bedsidePassages(item),
    ...examFindings(item).filter((row) => !isRhythmExam(row.id)).map((row) => ({ where: `referto ${row.id}`, text: row.finding })),
  ];
  const seen = new Set<string>();
  const check = (where: string, label: string, written: number, expected: number | null, tolerance: number, unit: string) => {
    const key = `${label}:${written}`;
    if (expected == null || Math.abs(written - expected) <= tolerance || seen.has(key)) return;
    seen.add(key);
    add("vitali_testo", `${label} ${written}${unit} in ${where}, ${expected}${unit} nei parametri`);
  };
  for (const { where, text: body } of passages) {
    for (const sentence of sentences(body)) {
      if (OTHER_MOMENT.test(sentence)) continue;
      for (const m of sentence.matchAll(/(?:\bFC|frequenza cardiaca|frequenza ventricolare|tachicardic[oa] a|tachicardia a|bradicardia a)[^.;,\d]{0,18}(\d{2,3})(?![\d/])/gi)) {
        check(where, "FC", Number(m[1]), vitals.hr, TOLERANCE.hr, " bpm");
      }
      for (const m of sentence.matchAll(/(?:SpO2|SaO2|saturazione|satura)[^.;,\d]{0,28}(\d{2,3})(?!\d)/gi)) {
        const value = Number(m[1]);
        if (value >= 50 && value <= 100) check(where, "SpO2", value, vitals.spo2, TOLERANCE.spo2, "%");
      }
      for (const m of sentence.matchAll(/(?:temperatura|febbre|\bT\b|\bTC\b)[^.;,\d]{0,18}(3[3-9](?:[.,]\d)?|4[01](?:[.,]\d)?)(?![\d/])/gi)) {
        check(where, "Temperatura", number(m[1])!, vitals.temp, TOLERANCE.temp, " °C");
      }
      for (const m of sentence.matchAll(/(?<![\d/])(\d{2,3})\/(\d{2,3})(?![\d/])\s*(mmHg)?/g)) {
        const [sys, dia] = [Number(m[1]), Number(m[2])];
        const named = Boolean(m[3]) || /\bPA\b|pression/i.test(sentence.slice(0, m.index));
        if (!named || sys < 60 || sys > 260 || dia < 30 || dia >= sys) continue;
        check(where, "PA sistolica", sys, vitals.sys, TOLERANCE.pressure, " mmHg");
        check(where, "PA diastolica", dia, vitals.dia, TOLERANCE.pressure, " mmHg");
      }
    }
  }
}

function isRhythmExam(id: string): boolean {
  return ["ecg", "monitor"].includes(canonicalExamId(id));
}

function lintRhythm(item: ClinicalCase, vitals: Vitals, add: (rule: LintRule, detail: string) => void) {
  if (vitals.hr == null) return;
  const inArrest = vitals.sys === 0 || vitals.sys == null;
  for (const { id, finding } of examFindings(item)) {
    if (!isRhythmExam(id) || inArrest) continue;
    // I tratti non sostenuti hanno una frequenza propria: conta quella di base. Le onde P di un blocco non sono il polso.
    const clauses = finding.split(/[;.:]\s|, /).filter((clause) => !/\brun\b|onde P|extrasistol/i.test(clause));
    for (const clause of clauses) {
      const rate = /(\d{2,3})\s*(?:bpm|battiti|\/min)|(?:frequenza|fibrillazione atriale a|scappamento a)[^\d]{0,14}(\d{2,3})(?!\s*(?:ms|mm|%|ore))/i.exec(clause);
      const value = rate ? Number(rate[1] ?? rate[2]) : null;
      if (value != null && Math.abs(value - vitals.hr) > TOLERANCE.hr) {
        add("vitali_ecg", `${id}: ${value} bpm nel tracciato, ${vitals.hr} bpm nei parametri`);
      }
    }
  }
}

/** Segno affermato nel testo → parametro che lo smentisce. */
const SIGNS: ReadonlyArray<{ terms: readonly string[]; denies: (v: Vitals) => string | null }> = [
  { terms: ["tachicardia", "tachicardico", "tachicardica"], denies: (v) => (v.hr != null && v.hr < 95 ? `FC ${v.hr}` : null) },
  { terms: ["bradicardia", "bradicardico", "bradicardica"], denies: (v) => (v.hr != null && v.hr > 60 ? `FC ${v.hr}` : null) },
  { terms: ["febbrile", "con febbre", "ha febbre", "febbre da"], denies: (v) => (v.temp != null && v.temp < 37.5 ? `temperatura ${v.temp}` : null) },
  { terms: ["apiretico", "apiretica", "afebbrile"], denies: (v) => (v.temp != null && v.temp >= 37.8 ? `temperatura ${v.temp}` : null) },
  { terms: ["ipoteso", "ipotesa", "in shock"], denies: (v) => (v.sys != null && v.sys >= 105 ? `PA sistolica ${v.sys}` : null) },
  { terms: ["normoteso", "normotesa"], denies: (v) => (v.sys != null && (v.sys < 95 || v.sys > 145) ? `PA sistolica ${v.sys}` : null) },
  { terms: ["cianotico", "cianotica", "cianosi", "ipossico", "ipossica", "desaturato", "desaturata"], denies: (v) => (v.spo2 != null && v.spo2 >= 95 ? `SpO2 ${v.spo2}` : null) },
  { terms: ["tachipnoico", "tachipnoica", "polipnoico", "polipnoica"], denies: (v) => (v.rr != null && v.rr <= 18 ? `FR ${v.rr}` : null) },
  { terms: ["eupnoico", "eupnoica"], denies: (v) => (v.rr != null && v.rr > 22 ? `FR ${v.rr}` : null) },
];

/** Il quadro è riferito al passato o a un rischio, non al momento della visita. */
const PAST_OR_RISK = /giorni di|dopo giorni|in passato|episodi|storia di|famil|rischio|può|puo'|possibile|sfebbrat|poca febbre|niente|\bse\b|quando/i;

/** «Nessuna articolazione isolata, calda e febbrile»: la negazione regge tutto l'elenco. */
function deniedByNoun(sentence: string, term: string): boolean {
  const index = sentence.toLowerCase().indexOf(term);
  return /\bnessun[ao]?\b[^.;:]*$/i.test(sentence.slice(0, index));
}

function lintSigns(item: ClinicalCase, vitals: Vitals, add: (rule: LintRule, detail: string) => void) {
  const passages = [
    ...initialPassages(item),
    ...bedsidePassages(item),
    ...examFindings(item).filter((row) => isRhythmExam(row.id)).map((row) => ({ where: `referto ${row.id}`, text: row.finding })),
  ];
  for (const { terms, denies } of SIGNS) {
    const denied = denies(vitals);
    if (!denied) continue;
    for (const { where, text: body } of passages) {
      const sentence = sentences(body).find(
        (part) =>
          !PAST_OR_RISK.test(part) &&
          terms.some((term) => mentionsAffirmatively(part, term) && !deniedByNoun(part, term)),
      );
      if (sentence) add("vitali_segni", `${where}: «${excerpt(sentence)}» con ${denied}`);
    }
  }
}

/** Ittero visibile da circa 3 mg/dL di bilirubina totale. */
function lintJaundice(item: ClinicalCase, add: (rule: LintRule, detail: string) => void) {
  const total = examFindings(item)
    .map((row) => /bilirubina totale\s*(\d+(?:[.,]\d+)?)\s*mg/i.exec(row.finding)?.[1])
    .find(Boolean);
  const value = number(total);
  if (value == null) return;
  const denied = bedsidePassages(item).find(({ text: body }) => /(?:non|nessun|senza|niente)\s+(?:\S+\s+)?itter/i.test(body));
  if (value >= 3 && denied) add("referto_obiettivita", `bilirubina totale ${total} mg/dL ed esame obiettivo senza ittero`);
}

/* ------------------------------------------------------- esami già refertati */

/** Come il testo nomina l'esame o la grandezza che misura. */
const EXAM_WORDS: ReadonlyArray<{ id: RegExp; words: RegExp }> = [
  { id: /biops|istolog/, words: /biops|istolog|blasti midollari/i },
  { id: /^(tc|tac)\b/, words: /\b(?:TC|TAC)\b/ },
  { id: /^rm\b/, words: /\bRMN?\b|risonanza/i },
  { id: /^rx\b/, words: /\bRX\b|radiografi|\blastra\b/i },
  { id: /^(eco|ecografia|ecocardio|fe)\b/, words: /\beco\b|ecografi|ecocardio|frazione di eiezione/i },
  { id: /doppler/, words: /doppler|stenosi/i },
  { id: /egds/, words: /EGDS|gastroscopi/i },
  { id: /colonscopia/, words: /colonscopi/i },
  { id: /^ecg$/, words: /\bECG\b|elettrocardiogramma|onde T/i },
  { id: /emocromo/, words: /emocromo|emoglobina|\bHb\b|piastrine|leucocit|neutrofili|linfocitosi/i },
  { id: /^pcr/, words: /\bPCR\b|procalcitonina/i },
  { id: /emocolture/, words: /emocoltur/i },
  { id: /urinocoltura/, words: /urinocoltura/i },
  { id: /^(ega|emogas)$/, words: /\bEGA\b|emogas|\bpH\b/i },
  { id: /lattati/, words: /lattat/i },
  { id: /troponina/, words: /troponina/i },
  { id: /elettroliti|potass/, words: /elettroliti|potassi/i },
  { id: /^calc(io|emia)$/, words: /calcemia|\bcalcio\b/i },
  { id: /^pth$/, words: /\bPTH\b/ },
  { id: /creat/, words: /creatinina|e?GFR/i },
  { id: /^(tsh|tiroide)$/, words: /\bTSH\b/ },
  { id: /^(ft4|tiroide)$/, words: /\bFT4\b/ },
  { id: /spirometria/, words: /spirometri|FEV1/i },
  { id: /polisonnografia/, words: /polisonnografi|\bAHI\b/i },
  { id: /^(ngs|ngs-panel|pannello|braf|brca|ras|her2)$/, words: /\bNGS\b|BRCA|EGFR|BRAF|\bRAS\b/ },
  { id: /^mmse$/, words: /MMSE/ },
  { id: /^ves$/, words: /\bVES\b/ },
  { id: /uricemia/, words: /uricemia/i },
  { id: /^psa$/, words: /\bPSA\b/ },
  { id: /glicemia/, words: /glicemia/i },
  { id: /^hba1c$/, words: /HbA1c|glicata/i },
  { id: /densitometria|^moc$/, words: /\bMOC\b|densitometri|T-score/i },
];

/** L'esame è chiesto, proposto, negato o soltanto normato: la frase non ne riporta il risultato. */
const NOT_A_RESULT =
  /\bchied|\bvogli|\bvuol|propon|raccomand|\bNota \d|prima di|\bserv[eo]|\bmanca|nessun[ao]? (?:referto|test|biopsia|ecocardio|ECG|numero|valore|precedente)|non (?:è|e|sono|c'e|c'è) (?:stat|descritt|dichiarat|nota|fissat|in cartella|un caso)|nessuno ha ancora|il caso non|criteri|una volta|obbligatori|richiest|accetta (?:di|il)|si esegu|si fa\b|percorso|ultimo|indicazione tipica|non indicata|Se le si|Se gli si|chi aspetta|si mostra dispost|saltare|può essere/i;
/** Il testo riporta un esito: verbo di risultato, aggettivo, oppure un numero uguale a quello del referto. */
const RESULT_WORDS =
  /\bmostra|\bgi[aà]\b|\balt[oaie]\b|\bbass[oaie]\b|sotto|sopra|normal|elevat|\blesioni|sopraslivell|fibrillazione|bronchiectasie|suggerisce|segni di|ombra|nel limite|\bsalita\b|leucocitosi|linfocitosi|pancitopenia|in discesa|quadro/i;

function numbersIn(value: string): Set<string> {
  return new Set((value.match(/\d+(?:[.,]\d+)?/g) ?? []).map((item) => item.replace(".", ",")));
}

/** Frase iniziale che contiene già il risultato dell'esame, oppure `null`. */
export function initialResultSentence(item: ClinicalCase, examId: string, finding: string): string | null {
  const id = canonicalExamId(examId);
  const words = EXAM_WORDS.filter((row) => row.id.test(id)).map((row) => row.words);
  if (words.length === 0) return null;
  const reported = numbersIn(finding);
  for (const { text: body } of initialPassages(item)) {
    for (const sentence of sentences(body)) {
      if (!words.some((word) => word.test(sentence))) continue;
      const sameNumber = [...numbersIn(sentence)].some((value) => value.length >= 2 && reported.has(value));
      if (NOT_A_RESULT.test(sentence) && !sameNumber) continue;
      if (sameNumber || RESULT_WORDS.test(sentence)) return sentence;
    }
  }
  return null;
}

function lintRepeatedExams(item: ClinicalCase, usedExceptions: Set<string>, add: (rule: LintRule, detail: string) => void) {
  // In Medicina di laboratorio il valore sul banco è la materia del caso: l'atto è validarlo.
  if (item.specialty === "medicina_laboratorio") return;
  const seen = new Set<string>();
  for (const exam of item.mandatoryExams ?? []) {
    // Rivalutare un segno al letto è sempre lecito: conta solo ciò che si ordina e si paga.
    if (!isOrderableExam(exam.examId) || seen.has(exam.examId)) continue;
    seen.add(exam.examId);
    const sentence = initialResultSentence(item, exam.examId, exam.finding ?? "");
    if (!sentence) continue;
    const key = `${item.id}:${exam.examId}`;
    if (REVIEWED_REPEAT_EXAMS[key]) usedExceptions.add(key);
    else add("esame_gia_refertato", `${exam.examId}: «${excerpt(sentence)}»`);
  }
}

/** Il referto è la voce di listino: lo studente ordina l'esame e legge un prezzo. */
const TARIFF_ONLY = /^DL LB\b|tariff[ae] SSN/i;

function lintTariffReports(item: ClinicalCase, add: (rule: LintRule, detail: string) => void) {
  const ids = (item.mandatoryExams ?? []).filter((exam) => TARIFF_ONLY.test(exam.finding ?? "")).map((exam) => exam.examId);
  for (const id of new Set(ids)) add("referto_senza_risultato", `${id}: nessun valore nel referto`);
}

/* --------------------------------------------------------------------- budget */

type PricedDrug = FormularyDrug & { price: number };

/** Spesa della condotta ottimale secondo il motore di Economia, con le voci «Fuori bilancio» già escluse. */
export function goldPathSpend(item: ClinicalCase, formulary: readonly PricedDrug[]) {
  const conduct = optimalConduct(item, formulary);
  const orderedExams = conduct.exams.map((id) => ({ id, name: id, cost: EXAM_DEFAULT_VALUES[id]?.price ?? 0 }));
  const prescribedMedications = conduct.drugs.map((drug, index) => {
    const entry = formulary.find((row) => row.commercialName === drug.name && row.dosageForm === drug.dosageForm)!;
    return { ...entry, id: `rx-${index}` };
  });
  const budget = Number(record(item.baselineExamFindings).examBudgetEuro) || item.examBudgetEuro || 0;
  const economy = computeEconomySsnScore({
    caseId: item.id,
    totalCostEuro: orderedExams.reduce((sum, exam) => sum + exam.cost, 0),
    budgetEuro: budget,
    orderedExams,
    goldStandardPath: item.goldStandardPath,
    mandatoryExams: item.mandatoryExams,
    inappropriateExams: item.inappropriateExams,
    baselineExamFindings: item.baselineExamFindings,
    prescribedMedications,
  });
  return { budget, spend: Math.max(economy.actualSpendEuro, economy.idealSpendEuro) };
}

function lintBudget(item: ClinicalCase, formulary: readonly PricedDrug[], add: (rule: LintRule, detail: string) => void) {
  const { budget, spend } = goldPathSpend(item, formulary);
  if (spend > budget) add("budget_insufficiente", `budget ${budget} €, condotta attesa ${spend.toFixed(2)} €`);
}

/* --------------------------------------------------- killer rules e procedure */

function aliasGroups(raw: unknown): string[][] {
  return list(raw)
    .map((entry) => (Array.isArray(entry) ? entry : [entry]).filter((alias): alias is string => typeof alias === "string"))
    .filter((group) => group.length > 0);
}

const toSpec = (name: string): TherapyDrugSpec => ({ id: name, label: name, aliases: [name] });

function inFormulary(name: string, formulary: readonly FormularyDrug[]): boolean {
  const needle = name.trim().toLowerCase();
  return formulary.some((drug) =>
    `${drug.commercialName} ${drug.activeIngredient}`.toLowerCase().split(/[^a-zà-ù0-9]+/).some((word) => word.startsWith(needle)) ||
    `${drug.commercialName} ${drug.activeIngredient}`.toLowerCase().includes(needle),
  );
}

function lintKillerRules(item: ClinicalCase, formulary: readonly FormularyDrug[], add: (rule: LintRule, detail: string) => void) {
  const baseline = item.baselineExamFindings;
  const rules = record(record(baseline).killerRules);
  const indicated = resolveTherapyMatrix(baseline)?.indicated ?? [];

  // «Fab antidigossina» contiene «digossina», ma è il suo antidoto.
  const isAntidote = (label: string, alias: string) => new RegExp(`anti[-_ ]?${alias}`, "i").test(label);
  for (const aliases of aliasGroups(rules.fatalIfPrescribed)) {
    if (!aliases.some((alias) => inFormulary(alias, formulary))) {
      add("regola_non_soddisfacibile", `fatalIfPrescribed «${aliases[0]}»: farmaco assente dal ricettario`);
    }
    for (const slot of indicated) {
      const punished = slot.options.every((option) =>
        aliases.some(
          (alias) =>
            !isAntidote(option.label, alias) &&
            [option.label, ...(option.aliases ?? [])].some((name) => name.toLowerCase().includes(alias.toLowerCase())),
        ),
      );
      if (punished) add("regola_contro_terapia", `«${aliases[0]}» è letale e atteso (${slot.label})`);
    }
  }
  for (const aliases of aliasGroups(rules.fatalIfOmitted)) {
    const commands = proceduresForRule(aliases[0]!) ?? [];
    const byCommand = commands.some(isPerformedCommand);
    const byExam = (item.mandatoryExams ?? []).some(
      (exam) => isPerformableAction(exam.examId) && aliases.some((alias) => canonicalExamId(exam.examId).includes(canonicalExamId(alias))),
    ) || aliases.some((alias) => equivalentExamIds(alias).some(isPerformedCommand));
    const byDrug = aliases.some((alias) => alias.length >= 4 && inFormulary(alias, formulary));
    if (!byCommand && !byExam && !byDrug) {
      add("regola_non_soddisfacibile", `fatalIfOmitted «${aliases[0]}»: nessun comando, esame o farmaco la soddisfa`);
    }
  }
  for (const raw of list(rules.requiredActs)) {
    const act = record(raw);
    const actions = list(act.actions).map(text).filter(Boolean);
    const drugs = list(act.drugs).map(text).filter(Boolean);
    for (const id of actions.filter((action) => !isPerformedCommand(action))) {
      add("regola_non_soddisfacibile", `requiredActs «${text(act.label)}»: comando inesistente «${id}»`);
    }
    for (const name of drugs.filter((drug) => !inFormulary(drug, formulary))) {
      add("regola_non_soddisfacibile", `requiredActs «${text(act.label)}»: farmaco inesistente «${name}»`);
    }
    if (actions.length + drugs.length === 0) add("regola_non_soddisfacibile", `requiredActs «${text(act.label)}» senza comandi né farmaci`);
  }
  for (const exam of [...(item.mandatoryExams ?? []), ...(item.inappropriateExams ?? [])]) {
    if (exam.isFatal && !isPerformableAction(exam.examId)) {
      add("regola_non_soddisfacibile", `isFatal su «${exam.examId}», che non ha un comando`);
    }
  }
  // Un farmaco critico deve esistere nel ricettario, altrimenti la regola non può scattare.
  for (const target of resolveTherapyMatrix(baseline)?.contraindicated ?? []) {
    if (!target.critical) continue;
    const only = { therapyMatrix: { indicated: [toSpec(target.label)] } };
    const known =
      [target.label, ...target.aliases].some((alias) => inFormulary(alias, formulary)) ||
      evaluateTherapyAppropriateness({ baselineExamFindings: only, prescriptions: formulary }).omitted.length === 0;
    if (!known) add("regola_non_soddisfacibile", `farmaco critico «${target.label}» assente dal ricettario`);
  }
}

const REFUSAL = String.raw`(?:\bno|niente|rifiut\w*|non (?:vuole|voglio)|esclud\w*)\b[^.]{0,60}\b`;
const REFUSED_INTUBATION = new RegExp(`${REFUSAL}intubazione\\b`, "i");
const REFUSED_TUBE = new RegExp(`${REFUSAL}(?:intubazione|tubo)\\b`, "i");
/** Qui «il tubo» è un sondino, una PEG o un drenaggio pleurico. */
const OTHER_TUBE = /\bPEG\b|sondino|drenaggio/i;

function lintRefusals(item: ClinicalCase, add: (rule: LintRule, detail: string) => void) {
  const listed = CONTRAINDICATED_PROCEDURES[item.id]?.intubazione;
  const history = initialPassages(item)
    .filter(({ where }) => where !== "title")
    .flatMap(({ text: body }) => sentences(body));
  const pattern = history.some((sentence) => OTHER_TUBE.test(sentence)) ? REFUSED_INTUBATION : REFUSED_TUBE;
  const refused = history.find((sentence) => pattern.test(sentence));
  if (listed && !refused) add("volonta_procedura", "intubazione controindicata per volontà del paziente, ma il testo iniziale non lo dice");
  if (!listed && refused) add("volonta_procedura", `il testo rifiuta l'intubazione, ma la procedura non è controindicata: «${excerpt(refused)}»`);
}

function lintTables(cases: readonly ClinicalCase[], add: (issue: LintIssue) => void) {
  const ids = new Set(cases.map((item) => item.id));
  const orphan = (caseId: string, detail: string) => add({ caseId, rule: "regola_orfana", detail });
  const labels = new Set(
    cases.flatMap((item) =>
      aliasGroups(record(record(item.baselineExamFindings).killerRules).fatalIfOmitted).map((group) => group[0]!.trim().toLowerCase()),
    ),
  );
  for (const [label, commands] of Object.entries(KILLER_RULE_PROCEDURES)) {
    if (!labels.has(label)) orphan("*", `KILLER_RULE_PROCEDURES «${label}» non è usata da nessun caso`);
    for (const id of commands.filter((command) => !isPerformedCommand(command))) orphan("*", `«${label}» punta a «${id}», che non è un comando`);
  }
  const tables = { OPTIONAL_PROCEDURES, CONTRAINDICATED_PROCEDURES };
  for (const [name, table] of Object.entries(tables)) {
    for (const [caseId, value] of Object.entries(table)) {
      if (!ids.has(caseId)) orphan(caseId, `${name}: caso inesistente`);
      const commands: readonly string[] = Array.isArray(value) ? value : Object.keys(value);
      for (const id of commands.filter((command) => !findEmergencyCommand(command))) orphan(caseId, `${name}: comando inesistente «${id}»`);
    }
  }
}

/* --------------------------------------------------------------------- ingresso */

export function lintClinicalCatalog(cases: readonly ClinicalCase[], formulary: readonly PricedDrug[]): LintIssue[] {
  const issues: LintIssue[] = [];
  const usedExceptions = new Set<string>();
  for (const item of cases) {
    const add = (rule: LintRule, detail: string) => issues.push({ caseId: item.id, rule, detail });
    const vitals = readVitals(item);
    lintAllergies(item, add);
    lintWrittenVitals(item, vitals, add);
    lintRhythm(item, vitals, add);
    lintSigns(item, vitals, add);
    lintJaundice(item, add);
    lintRepeatedExams(item, usedExceptions, add);
    lintTariffReports(item, add);
    lintBudget(item, formulary, add);
    lintKillerRules(item, formulary, add);
    lintRefusals(item, add);
  }
  lintTables(cases, (issue) => issues.push(issue));
  const known = new Set(cases.map((item) => item.id));
  for (const key of Object.keys(REVIEWED_REPEAT_EXAMS)) {
    const caseId = key.split(":")[0]!;
    if (known.has(caseId) && !usedExceptions.has(key)) issues.push({ caseId, rule: "eccezione_superflua", detail: key });
  }
  return issues;
}
