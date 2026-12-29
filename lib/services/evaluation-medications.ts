import type { TherapyDrugSpec, TherapyMatrix } from "@/lib/data/cases/types";
import {
  dciForBrand,
  expandMedicationSearchText,
  visibleMedicationName,
} from "@/lib/medications/dci";
import { posologyIsAccepted } from "@/lib/services/posology-match";
import {
  evaluatePosologyRange,
  readPosologyRange,
  statusLabel,
  type PosologyRangeSpec,
  type PosologyStatus,
  type PosologyVerdict,
} from "@/lib/services/posology-range";
import { readRoute } from "@/lib/services/posology-parse";
import type { SessionPrescription } from "@/lib/simulator/prescription-trace";

/**
 * Quota della terapia sul pilastro clinico, solo se il caso ha una matrice terapeutica.
 * Clinica = matrice delle raccomandazioni × (1 − 0,20) + appropriatezza terapeutica × 0,20.
 */
export const THERAPY_SHARE_OF_CLINICAL = 0.2;

/** Over-treatment: farmaco elencato come non indicato. */
export const INAPPROPRIATE_MEDICATION_PENALTY = 25;

/** Controindicazione non letale. Non attiva il killer switch. */
export const CONTRAINDICATED_MEDICATION_PENALTY = 40;

/**
 * Farmaco indicato con posologia fuori da `validDosages`.
 * Il match conta metà copertura, non come omissione.
 */
export const WRONG_DOSAGE_SLOT_CREDIT = 0.5;

/** Ogni farmaco controindicato pesa sull'intero pilastro clinico, non solo sulla quota terapia. */
export const CONTRAINDICATED_CLINICAL_PENALTY = 40;

/**
 * Sovradosaggio pericoloso o via pericolosa su un farmaco per il resto indicato
 * (`doseRange.maxSafe` superato, errore di fattore 10, via vietata dal caso).
 * Il match non vale nulla e la terapia perde questi punti: è un errore di prescrizione,
 * non un'omissione. Non attiva da solo il killer switch, riservato ai controindicati
 * marcati `critical` nel caso.
 */
export const DANGEROUS_DOSAGE_PENALTY = 40;

export {
  normalizePosology,
  posologyIsAccepted,
} from "@/lib/services/posology-match";
export {
  evaluatePosologyRange,
  statusLabel as posologyStatusLabel,
} from "@/lib/services/posology-range";
export type {
  PosologyRangeSpec,
  PosologyStatus,
  PosologyVerdict,
} from "@/lib/services/posology-range";

const SOURCE_REF = "Rif. Gold therapy / prontuario del caso";

export type TherapyMatch = {
  id: string;
  label: string;
  matchedPrescription?: string;
  /** Motivo del divieto scritto nel caso. */
  rationale?: string;
  /** Posologia scritta sul ricettario, se il farmaco è stato prescritto. */
  prescribedPosology?: string;
  /** Posologie accettate dal caso. Presenti quando il dosaggio è stato giudicato. */
  validDosages?: string[];
  /** Esito del confronto con l'intervallo clinico, quando il caso lo dichiara. */
  posologyStatus?: PosologyStatus;
  /** Etichetta dell'esito: «Sottodosaggio», «Sovradosaggio pericoloso», … */
  posologyStatusLabel?: string;
  /** Riscontro didattico con il nesso dose-effetto. */
  posologyFeedback?: string;
  /** Intervallo atteso, in forma leggibile. */
  expectedPosology?: string;
  /** Fonte documentale dell'intervallo. */
  posologySource?: string;
};

export type TherapyEvaluation = {
  applicable: boolean;
  /** 0 se la matrice manca; altrimenti THERAPY_SHARE_OF_CLINICAL. */
  weight: number;
  /** 0–100, prima del blend col punteggio esami/procedure. */
  score: number;
  /** Match con farmaco e posologia corretti (o posologia non giudicata). */
  indicatedMet: number;
  indicatedExpected: number;
  correct: TherapyMatch[];
  /**
   * Farmaco giusto con posologia non accettata: fuori da `validDosages`, oppure
   * sottodosata, eccedente o con schema impreciso rispetto a `doseRange`.
   * Credito 0,5 sul match.
   */
  wrongDosage: TherapyMatch[];
  /**
   * Farmaco giusto con sovradosaggio pericoloso o via pericolosa.
   * Credito 0 sul match e penalità dedicata: è la red flag della posologia.
   */
  dangerousDosage: TherapyMatch[];
  omitted: TherapyMatch[];
  inappropriate: TherapyMatch[];
  contraindicated: TherapyMatch[];
  /** Controindicati marcati `critical` nel caso: attivano lo sbarramento clinico. */
  criticalContraindicated: TherapyMatch[];
  /**
   * Copertura = (pieni + 0,5 × posologie errate) / indicati attesi × 100.
   * Senza indicati la copertura parte da 100.
   * Terapia = copertura − 25 × inappropriati − 40 × controindicati
   * − 40 × posologie pericolose, clamp [0, 100].
   * Senza `doseRange` né `validDosages` la posologia non riduce il match.
   */
  formula: string;
  summary: string;
};

type DrugTarget = TherapyDrugSpec;

type IndicatedSlot = {
  id: string;
  label: string;
  mode: "required" | "anyOf";
  options: DrugTarget[];
};

type ParsedTherapy = {
  indicated: IndicatedSlot[];
  optional: DrugTarget[];
  inappropriate: DrugTarget[];
  contraindicated: DrugTarget[];
};

type PrescriptionLike = Pick<
  SessionPrescription,
  "id" | "commercialName" | "activeIngredient"
> & {
  posology?: string;
  dosageForm?: string;
  category?: string;
  /** Via registrata dal ricettario, quando la posologia non la ripete. */
  route?: string;
};

const STOPWORDS = new Set([
  "ev",
  "iv",
  "im",
  "mg",
  "die",
  "bid",
  "tid",
  "q8h",
  "entro",
  "min",
  "piu",
  "se",
  "senza",
  "alte",
  "dosi",
  "urgente",
  "infusione",
  "tentabile",
  "orale",
  "endovenosa",
  "immediata",
  "monitoraggio",
  "continuo",
  "pronte",
  "indicazione",
  "tassativa",
  "nota",
  "aifa",
  "per",
  "con",
  "del",
  "della",
]);

/** Stem che identificano un farmaco dentro gli slug legacy di goldTherapy. */
const KNOWN_STEMS = [
  "furosemide",
  "torasemide",
  "nitroglicerina",
  "isosorbide",
  "metoprololo",
  "esmololo",
  "diltiazem",
  "verapamil",
  "amiodarone",
  "digossina",
  "atropina",
  "adrenalina",
  "noradrenalina",
  "isoproterenolo",
  "insulina",
  "patiromer",
  "colchicina",
  "ibuprofene",
  "aspirina",
  "acetilsalicilico",
  "clavulanico",
  "pantoprazolo",
  "omeprazolo",
  "lansoprazolo",
  "esomeprazolo",
  "apixaban",
  "rivaroxaban",
  "dabigatran",
  "edoxaban",
  "bisoprololo",
  "carvedilolo",
  "atenololo",
  "propranololo",
  "nebivololo",
  "sotalolo",
  "ramipril",
  "enalapril",
  "spironolattone",
  "amlodipina",
  "clopidogrel",
  "ticagrelor",
  "enoxaparina",
  "eparina",
  "amoxicillina",
  "ceftriaxone",
  "azitromicina",
  "ciprofloxacina",
  "morfina",
  "fentanyl",
  "fentanil",
  "ketorolac",
  "paracetamolo",
  "desametasone",
  "idrocortisone",
  "dopamina",
  "lidocaina",
  "adenosina",
  "flecainide",
  "propafenone",
  "warfarin",
  "acenocumarolo",
  "gluconato",
  "ketoprofene",
  "naprossene",
  "diclofenac",
  "nimesulide",
  "fisiologica",
] as const;

const KNOWN_STEM_SET = new Set<string>(KNOWN_STEMS);

const CLASS_ALIASES: Record<string, string[]> = {
  "beta bloccanti": [
    "metoprololo",
    "bisoprololo",
    "atenololo",
    "carvedilolo",
    "propranololo",
    "esmololo",
    "nebivololo",
    "sotalolo",
  ],
  betabloccanti: [
    "metoprololo",
    "bisoprololo",
    "atenololo",
    "carvedilolo",
    "propranololo",
    "esmololo",
    "nebivololo",
    "sotalolo",
  ],
  doac: ["apixaban", "rivaroxaban", "dabigatran", "edoxaban"],
  fans: ["ibuprofene", "ketoprofene", "naprossene", "diclofenac", "nimesulide"],
  diuretici: ["furosemide", "torasemide"],
  nitrati: ["nitroglicerina", "isosorbide"],
  antibiotici: [
    "amoxicillina",
    "ceftriaxone",
    "azitromicina",
    "ciprofloxacina",
  ],
  fisiologica: ["sodio cloruro", "ringer"],
  ipp: ["pantoprazolo", "omeprazolo", "lansoprazolo", "esomeprazolo"],
};

const ASA_ALIASES = ["asa", "aspirina", "acetilsalicilico", "cardioaspirin"];

const NON_DRUG =
  /monitoraggio|pacing|pmk|cardioversion|pericardiocentes|posizione|consenso|sforz|placche|utic|studio|disposizione|ossigeno|cpap|nimv|boussignac|peep|imaging|coronarograf|\becg\b|\btc\b|\btac\b/;

const STOP_ACTION = /^(sospensione|sospeso|evitare|evita|non|no)[_\s]/;

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeTherapyText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isShortToken(token: string): boolean {
  return (
    token === "asa" || token === "doac" || token === "fans" || token === "ipp"
  );
}

function meaningfulTokens(raw: string): string[] {
  const tokens = normalizeTherapyText(raw).split(" ").filter(Boolean);
  const kept: string[] = [];
  for (const token of tokens) {
    if (STOPWORDS.has(token)) continue;
    if (isShortToken(token) || KNOWN_STEM_SET.has(token) || token.length >= 6) {
      kept.push(token);
    }
  }
  return kept;
}

function classAliasesFor(text: string): string[] {
  const norm = normalizeTherapyText(text);
  const extra: string[] = [];
  for (const [key, aliases] of Object.entries(CLASS_ALIASES)) {
    if (norm === key || norm.includes(key)) extra.push(...aliases);
  }
  if (
    /(^|\s)asa(\s|$)/.test(norm) ||
    norm.includes("acetilsalicilico") ||
    norm.includes("aspirina")
  ) {
    extra.push(...ASA_ALIASES);
  }
  if (norm.includes("protezione gastrica")) extra.push(...CLASS_ALIASES.ipp);
  return extra;
}

function looksLikeDrug(raw: string): boolean {
  const norm = normalizeTherapyText(raw);
  if (!norm) return false;
  if (classAliasesFor(norm).length > 0) return true;
  if (
    meaningfulTokens(norm).some(
      (token) => KNOWN_STEM_SET.has(token) || isShortToken(token),
    )
  ) {
    return true;
  }
  if (NON_DRUG.test(norm)) return false;
  return false;
}

function specFromText(raw: string, idHint?: string): DrugTarget | null {
  const label = raw.trim();
  if (!label || !looksLikeDrug(label)) return null;
  const stems = [
    ...new Set([
      ...meaningfulTokens(label).filter(
        (t) => KNOWN_STEM_SET.has(t) || isShortToken(t),
      ),
      ...classAliasesFor(label),
    ]),
  ];
  if (stems.length === 0) return null;
  const id =
    idHint?.trim() ||
    stems[0] ||
    normalizeTherapyText(label).replace(/\s+/g, "_");
  return { id, label, aliases: stems };
}

function slotFromString(raw: string, index: number): IndicatedSlot | null {
  const text = raw.trim();
  if (!text || STOP_ACTION.test(text)) return null;
  const anyOf = /\s+o\s+|_o_/i.test(text);
  if (anyOf) {
    const parts = text
      .split(/\s+o\s+|_o_/i)
      .map((part) => part.trim())
      .filter(Boolean);
    const options = parts
      .map((part, partIndex) => specFromText(part, `opt_${index}_${partIndex}`))
      .filter((spec): spec is DrugTarget => spec != null);
    if (options.length === 0) {
      const whole = specFromText(text, `ind_${index}`);
      if (!whole) return null;
      return {
        id: whole.id,
        label: whole.label,
        mode: "required",
        options: [whole],
      };
    }
    return {
      id: `any_${index}`,
      label: text,
      mode: "anyOf",
      options,
    };
  }
  const spec = specFromText(text, `ind_${index}`);
  if (!spec) return null;
  return { id: spec.id, label: spec.label, mode: "required", options: [spec] };
}

function contraindicatedFromStopAction(raw: string): DrugTarget | null {
  if (!STOP_ACTION.test(raw.trim())) return null;
  const rest = raw.trim().replace(STOP_ACTION, "");
  return specFromText(rest, undefined);
}

function asDrugSpec(value: unknown): DrugTarget | null {
  if (typeof value === "string") return specFromText(value);
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id.trim() : "";
  const label =
    typeof row.label === "string" && row.label.trim() ? row.label.trim() : id;
  const aliases = Array.isArray(row.aliases)
    ? row.aliases.filter(
        (alias): alias is string =>
          typeof alias === "string" && alias.trim().length > 0,
      )
    : [];
  if (!id && !label) return null;
  const spec = specFromText(
    aliases.length > 0 ? `${label} ${aliases.join(" ")}` : label,
    id || undefined,
  );
  const validDosages = readValidDosages(row);
  const doseRange = readPosologyRange(row.doseRange);
  const priceEuro = readPriceEuro(row);
  const dosageForms = Array.isArray(row.dosageForms)
    ? row.dosageForms.filter(
        (form): form is string =>
          typeof form === "string" && form.trim().length > 0,
      )
    : [];
  const priced = {
    ...(doseRange ? { doseRange } : {}),
    ...(priceEuro != null ? { priceEuro } : {}),
    ...(row.critical === true ? { critical: true } : {}),
    ...(row.exact === true ? { exact: true } : {}),
    ...(dosageForms.length > 0 ? { dosageForms } : {}),
    ...(typeof row.rationale === "string" && row.rationale.trim()
      ? { rationale: row.rationale.trim() }
      : {}),
  };
  if (spec) {
    return {
      id: id || spec.id,
      label: label || spec.label,
      aliases: [
        ...new Set([
          ...spec.aliases,
          ...aliases
            .map((alias) => normalizeTherapyText(alias))
            .filter(Boolean),
        ]),
      ],
      ...(validDosages ? { validDosages } : {}),
      ...priced,
    };
  }
  if (!id || !label) return null;
  return {
    id,
    label,
    aliases: aliases.length > 0 ? aliases : [id, label],
    ...(validDosages ? { validDosages } : {}),
    ...priced,
  };
}

function readPriceEuro(row: Record<string, unknown>): number | undefined {
  const n =
    typeof row.priceEuro === "number" ? row.priceEuro : Number(row.priceEuro);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

function readValidDosages(row: Record<string, unknown>): string[] | undefined {
  if (!Array.isArray(row.validDosages)) return undefined;
  const list = row.validDosages
    .filter(
      (item): item is string =>
        typeof item === "string" && item.trim().length > 0,
    )
    .map((item) => item.trim());
  return list.length > 0 ? list : undefined;
}

function parseCanonical(matrix: TherapyMatrix): ParsedTherapy {
  const indicated: IndicatedSlot[] = [];
  matrix.indicated.forEach((slot, index) => {
    if ("anyOf" in slot) {
      const options = slot.anyOf
        .map(asDrugSpec)
        .filter((spec): spec is DrugTarget => spec != null);
      if (options.length === 0) return;
      indicated.push({
        id: `any_${index}`,
        label:
          slot.label?.trim() ||
          options.map((option) => option.label).join(" o "),
        mode: "anyOf",
        options,
      });
      return;
    }
    const spec = asDrugSpec(slot);
    if (!spec) return;
    indicated.push({
      id: spec.id,
      label: spec.label,
      mode: "required",
      options: [spec],
    });
  });
  return {
    indicated,
    optional: (matrix.optional ?? [])
      .map(asDrugSpec)
      .filter((spec): spec is DrugTarget => spec != null),
    inappropriate: (matrix.inappropriate ?? [])
      .map(asDrugSpec)
      .filter((spec): spec is DrugTarget => spec != null),
    contraindicated: (matrix.contraindicated ?? [])
      .map(asDrugSpec)
      .filter((spec): spec is DrugTarget => spec != null),
  };
}

function pushLegacyList(target: DrugTarget[], value: unknown) {
  const rows = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? [value]
      : [];
  for (const row of rows) {
    if (typeof row !== "string") {
      const spec = asDrugSpec(row);
      if (spec) target.push(spec);
      continue;
    }
    const stopped = contraindicatedFromStopAction(row);
    if (stopped) {
      target.push(stopped);
      continue;
    }
    const spec = specFromText(row);
    if (spec) target.push(spec);
  }
}

function parseLegacyGoldTherapy(raw: Record<string, unknown>): ParsedTherapy {
  const indicated: IndicatedSlot[] = [];
  const inappropriate: DrugTarget[] = [];
  const contraindicated: DrugTarget[] = [];

  const indicatedKeys = [
    "immediate",
    "ifUnstable",
    "ifMoreStable",
    "anticoagulation",
  ] as const;
  for (const key of indicatedKeys) {
    const value = raw[key];
    const rows = Array.isArray(value)
      ? value
      : typeof value === "string"
        ? [value]
        : [];
    rows.forEach((row) => {
      if (typeof row !== "string") return;
      const stopped = contraindicatedFromStopAction(row);
      if (stopped) {
        contraindicated.push(stopped);
        return;
      }
      const slot = slotFromString(row, indicated.length);
      if (slot) indicated.push(slot);
    });
  }

  if (Array.isArray(raw.rateControl)) {
    const options = raw.rateControl
      .filter((row): row is string => typeof row === "string")
      .map((row, index) => specFromText(row, `rate_${index}`))
      .filter((spec): spec is DrugTarget => spec != null);
    if (options.length > 0) {
      indicated.push({
        id: "rate_control",
        label: "Controllo della frequenza",
        mode: "anyOf",
        options,
      });
    }
  }

  pushLegacyList(contraindicated, raw.contraindicated);
  pushLegacyList(contraindicated, raw.contraindicatedAcute);
  pushLegacyList(inappropriate, raw.inappropriate);
  pushLegacyList(inappropriate, raw.notIndicated);

  return { indicated, optional: [], inappropriate, contraindicated };
}

function isCanonicalMatrix(value: unknown): value is TherapyMatrix {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Array.isArray((value as TherapyMatrix).indicated);
}

export function resolveTherapyMatrix(baseline: unknown): ParsedTherapy | null {
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline))
    return null;
  const record = baseline as Record<string, unknown>;
  const canonical = record.therapyMatrix;
  const legacy = record.goldTherapy;
  const parsed = isCanonicalMatrix(canonical)
    ? parseCanonical(canonical)
    : legacy && typeof legacy === "object" && !Array.isArray(legacy)
      ? parseLegacyGoldTherapy(legacy as Record<string, unknown>)
      : null;
  if (!parsed) return null;
  if (
    parsed.indicated.length === 0 &&
    parsed.inappropriate.length === 0 &&
    parsed.contraindicated.length === 0
  ) {
    return null;
  }
  return parsed;
}

function prescriptionHaystack(rx: PrescriptionLike): string {
  return normalizeTherapyText(
    `${rx.id} ${expandMedicationSearchText(rx.commercialName, rx.activeIngredient)} ${rx.dosageForm ?? ""} ${rx.category ?? ""}`,
  );
}

function prescriptionLabel(rx: PrescriptionLike): string {
  return visibleMedicationName(rx.commercialName, rx.activeIngredient);
}

function needlesFor(target: DrugTarget): string[] {
  const bag = new Set<string>();
  for (const raw of [target.id, target.label, ...target.aliases]) {
    const norm = normalizeTherapyText(raw);
    if (!norm) continue;
    if (isShortToken(norm) || norm.length >= 4) bag.add(norm);
    for (const token of meaningfulTokens(norm)) {
      if (KNOWN_STEM_SET.has(token) || isShortToken(token)) bag.add(token);
    }
    for (const alias of classAliasesFor(norm)) bag.add(alias);
    const mapped = dciForBrand(raw);
    if (mapped) {
      const mappedNorm = normalizeTherapyText(mapped);
      if (mappedNorm) bag.add(mappedNorm);
      for (const token of meaningfulTokens(mappedNorm)) {
        if (KNOWN_STEM_SET.has(token) || isShortToken(token)) bag.add(token);
      }
    }
  }
  return [...bag];
}

function includesTerm(haystack: string, needle: string): boolean {
  // Inizio di parola: "adrenalina" non deve riconoscere la noradrenalina.
  if (needle.length >= 5) {
    // Il metilprednisolone vale come prednisolone nelle terapie steroidee sistemiche.
    if (needle === "prednisolone" && haystack.includes("metilprednisolone"))
      return true;
    return ` ${haystack}`.includes(` ${needle}`);
  }
  return new RegExp(`(?:^|\\s)${needle}(?:\\s|$)`).test(haystack);
}

/** Le condizioni che il nome da solo non esprime: formulazione, molecola singola, associazione completa. */
function presentationMatches(
  rx: PrescriptionLike,
  target: DrugTarget,
): boolean {
  if (target.dosageForms?.length && rx.dosageForm) {
    const form = normalizeTherapyText(rx.dosageForm);
    if (
      !target.dosageForms.some((wanted) =>
        form.startsWith(normalizeTherapyText(wanted)),
      )
    )
      return false;
  }
  const ingredient = normalizeTherapyText(
    visibleMedicationName(rx.commercialName, rx.activeIngredient),
  );
  if (target.exact && ingredient !== normalizeTherapyText(target.label))
    return false;
  // "Amoxicillina/Acido clavulanico" chiede l'associazione: l'amoxicillina da sola non basta.
  const label = normalizeTherapyText(target.label);
  const isCombination =
    target.label.includes("/") &&
    target.aliases.some((alias) => normalizeTherapyText(alias) === label);
  if (
    isCombination &&
    target.label
      .split("/")
      .some((part) => normalizeTherapyText(part) === ingredient)
  )
    return false;
  return true;
}

function prescriptionMatches(
  rx: PrescriptionLike,
  target: DrugTarget,
): boolean {
  if (!presentationMatches(rx, target)) return false;
  const hay = prescriptionHaystack(rx);
  const needles = needlesFor(target);
  const antidote =
    needles.some((needle) => /fab|antidig|digibind|anticorpo/.test(needle)) &&
    needles.some((needle) => needle.includes("digoss"));
  if (antidote) return /fab|antidig|digibind|anticorpo/.test(hay);
  return needles.some((needle) => includesTerm(hay, needle));
}

export type MedicationEconomyRole =
  "indicated" | "inappropriate" | "contraindicated" | "neutral";

export type MedicationEconomyLine = {
  id: string;
  name: string;
  costEuro: number;
  role: MedicationEconomyRole;
};

type PricedPrescription = PrescriptionLike & { price?: number };

function safeMedicationEuro(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function medicationName(rx: PricedPrescription): string {
  return visibleMedicationName(rx.commercialName, rx.activeIngredient) || rx.id;
}

/** Da questo prezzo un farmaco coprirebbe da solo ogni altra voce del bilancio. */
export const HIGH_COST_MEDICATION_EURO = 200;

function isHighCost(euro: number): boolean {
  return euro >= HIGH_COST_MEDICATION_EURO;
}

/**
 * Spesa farmaci per il bilancio SSN.
 * I farmaci da 200 € in su restano fuori da spesa, ideale e omissioni, come le procedure
 * invasive: la loro indicazione pesa in Clinica. Se sono da evitare, contano per intero.
 * Ideale = costo dei farmaci `indicated` (prezzo del pack prescritto, altrimenti `priceEuro`).
 * Inappropriate e contraindicated entrano per intero nello spreco.
 */
export function summarizeMedicationEconomics(params: {
  baselineExamFindings?: unknown;
  prescriptions?: PricedPrescription[] | null;
}): {
  hasTherapyMatrix: boolean;
  medicationSpendEuro: number;
  /** Farmaci ad alto costo prescritti e non da evitare, fuori dal bilancio (€). */
  excludedMedicationEuro: number;
  idealMedicationEuro: number;
  lines: MedicationEconomyLine[];
  omittedIndicated: MedicationEconomyLine[];
} {
  const prescriptions = Array.isArray(params.prescriptions)
    ? params.prescriptions
    : [];
  const matrix = resolveTherapyMatrix(params.baselineExamFindings);

  const roleOf = (rx: PricedPrescription): MedicationEconomyRole => {
    if (!matrix) return "neutral";
    const indicated = matrix.indicated.some((slot) =>
      slot.options.some((option) => prescriptionMatches(rx, option)),
    );
    if (
      matrix.contraindicated.some(
        (target) =>
          (target.critical || !indicated) && prescriptionMatches(rx, target),
      )
    ) {
      return "contraindicated";
    }
    if (matrix.inappropriate.some((target) => prescriptionMatches(rx, target)))
      return "inappropriate";
    return indicated ? "indicated" : "neutral";
  };

  const allLines = prescriptions.map((rx) => ({
    id: rx.id,
    name: medicationName(rx),
    costEuro: safeMedicationEuro(rx.price),
    role: roleOf(rx),
  }));
  const isExcluded = (line: MedicationEconomyLine) =>
    isHighCost(line.costEuro) &&
    (line.role === "indicated" || line.role === "neutral");
  const total = (rows: MedicationEconomyLine[]) =>
    rows.reduce((sum, line) => sum + line.costEuro, 0);
  const lines = allLines.filter((line) => !isExcluded(line));
  const medicationSpendEuro = total(lines);
  const excludedMedicationEuro = total(allLines.filter(isExcluded));
  if (!matrix) {
    return {
      hasTherapyMatrix: false,
      medicationSpendEuro,
      excludedMedicationEuro,
      idealMedicationEuro: 0,
      lines,
      omittedIndicated: [],
    };
  }

  const used = new Set<string>();
  // Come per gli esami ragionevoli ma non obbligatori: spesa giustificata, non scostamento.
  let idealMedicationEuro = total(
    lines.filter((line, index) => {
      const rx = prescriptions.find((item) => item.id === line.id);
      return (
        line.role === "neutral" &&
        lines.findIndex((other) => other.id === line.id) === index &&
        rx != null &&
        matrix.optional.some((target) => prescriptionMatches(rx, target))
      );
    }),
  );
  const omittedIndicated: MedicationEconomyLine[] = [];

  matrix.indicated.forEach((slot, index) => {
    const hit = prescriptions.find(
      (rx) =>
        roleOf(rx) === "indicated" &&
        !used.has(rx.id) &&
        slot.options.some((option) => prescriptionMatches(rx, option)),
    );
    if (hit) {
      used.add(hit.id);
      const paid = safeMedicationEuro(hit.price);
      if (!isHighCost(paid)) idealMedicationEuro += paid;
      return;
    }
    const authored = slot.options
      .map((option) => safeMedicationEuro(option.priceEuro))
      .filter((price) => price > 0);
    if (authored.length === 0) return;
    const costEuro = Math.min(...authored);
    if (isHighCost(costEuro)) return;
    idealMedicationEuro += costEuro;
    omittedIndicated.push({
      id: slot.id || `indicated_${index}`,
      name: slot.label,
      costEuro,
      role: "indicated",
    });
  });

  return {
    hasTherapyMatrix: true,
    medicationSpendEuro,
    excludedMedicationEuro,
    idealMedicationEuro,
    lines,
    omittedIndicated,
  };
}

function firstMatch(
  prescriptions: readonly PrescriptionLike[],
  targets: DrugTarget[],
): PrescriptionLike | null {
  for (const rx of prescriptions) {
    if (targets.some((target) => prescriptionMatches(rx, target))) return rx;
  }
  return null;
}

/** Dati del caso che servono a giudicare la posologia, oltre alla matrice. */
type TherapyContext = {
  /** Peso del paziente dichiarato dal copione, in kg. Assente in quasi tutti i casi. */
  patientWeightKg: number | null;
};

/**
 * Peso del paziente, se il copione lo dichiara (`weightKg`, anche dentro `patient` o `vitals`).
 * Quando manca, le dosi peso-dipendenti sono accettate sulla banda dell'adulto medio
 * (`ADULT_WEIGHT_RANGE_KG`): un caso che non dà il peso non può diventare una trappola.
 */
export function readTherapyContext(baseline: unknown): TherapyContext {
  return { patientWeightKg: readPatientWeightKg(baseline) };
}

function readPatientWeightKg(baseline: unknown): number | null {
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline))
    return null;
  const root = baseline as Record<string, unknown>;
  const nested = [root, root.patient, root.vitals, root.demographics].filter(
    (value): value is Record<string, unknown> =>
      Boolean(value) && typeof value === "object" && !Array.isArray(value),
  );
  for (const row of nested) {
    for (const key of ["weightKg", "pesoKg", "weight", "peso"]) {
      const raw = row[key];
      const value =
        typeof raw === "number"
          ? raw
          : typeof raw === "string"
            ? Number(raw.replace(",", "."))
            : NaN;
      if (Number.isFinite(value) && value >= 20 && value <= 300) return value;
    }
  }
  return null;
}

type SlotHit = {
  rx: PrescriptionLike;
  option: DrugTarget;
  /** 1 posologia accettata, 0,5 fuori schema, 0 pericolosa. */
  credit: number;
  verdict: PosologyVerdict | null;
};

/**
 * Posologia del farmaco prescritto rispetto a quanto il caso dichiara.
 * Con `doseRange` il giudizio è numerico sull'intervallo clinico; senza, resta il
 * confronto con `validDosages`; senza entrambi la dose non viene giudicata.
 */
function judgePosology(
  rx: PrescriptionLike,
  option: DrugTarget,
  context: TherapyContext,
): { credit: number; verdict: PosologyVerdict | null } {
  const range: PosologyRangeSpec | undefined = option.doseRange;
  if (range) {
    const verdict = evaluatePosologyRange(rx.posology, range, {
      patientWeightKg: context.patientWeightKg,
      // La via registrata dal ricettario ("endovenosa", "orale") vale quando la posologia non la ripete.
      route: rx.route ? readRoute(normalizeTherapyText(rx.route)) : null,
      drugLabel:
        visibleMedicationName(rx.commercialName, rx.activeIngredient) ||
        option.label,
    });
    return { credit: verdict.credit, verdict };
  }
  return {
    credit: posologyIsAccepted(rx.posology, option.validDosages)
      ? 1
      : WRONG_DOSAGE_SLOT_CREDIT,
    verdict: null,
  };
}

/** Tra più prescrizioni che soddisfano lo stesso slot vince quella con il credito più alto. */
function matchIndicatedSlot(
  prescriptions: readonly PrescriptionLike[],
  slot: IndicatedSlot,
  context: TherapyContext,
): SlotHit | null {
  let best: SlotHit | null = null;
  for (const rx of prescriptions) {
    for (const option of slot.options) {
      if (!prescriptionMatches(rx, option)) continue;
      const judged = judgePosology(rx, option, context);
      const hit: SlotHit = {
        rx,
        option,
        credit: judged.credit,
        verdict: judged.verdict,
      };
      if (judged.credit >= 1) return hit;
      if (!best || judged.credit > best.credit) best = hit;
    }
  }
  return best;
}

function emptyEvaluation(): TherapyEvaluation {
  return {
    applicable: false,
    weight: 0,
    score: 0,
    indicatedMet: 0,
    indicatedExpected: 0,
    correct: [],
    wrongDosage: [],
    dangerousDosage: [],
    omitted: [],
    inappropriate: [],
    contraindicated: [],
    criticalContraindicated: [],
    formula:
      "Nessuna matrice terapeutica: il pilastro clinico resta la sola matrice delle raccomandazioni.",
    summary:
      "Terapia non valutata: il caso non definisce farmaci indicati o controindicati.",
  };
}

/**
 * Appropriatezza terapeutica 0–100.
 * Copertura = (match pieni + 0,5 × posologie fuori schema) / indicati attesi.
 * Poi −25 per ogni farmaco inappropriato, −40 per ogni controindicato non letale
 * e −40 per ogni posologia pericolosa su un farmaco indicato.
 */
export function evaluateTherapyAppropriateness(params: {
  baselineExamFindings?: unknown;
  prescriptions?: readonly PrescriptionLike[] | null;
}): TherapyEvaluation {
  const matrix = resolveTherapyMatrix(params.baselineExamFindings);
  if (!matrix) return emptyEvaluation();

  const context = readTherapyContext(params.baselineExamFindings);
  const prescriptions = Array.isArray(params.prescriptions)
    ? params.prescriptions
    : [];
  const correct: TherapyMatch[] = [];
  const wrongDosage: TherapyMatch[] = [];
  const dangerousDosage: TherapyMatch[] = [];
  const omitted: TherapyMatch[] = [];

  for (const slot of matrix.indicated) {
    const hit = matchIndicatedSlot(prescriptions, slot, context);
    if (!hit) {
      omitted.push({ id: slot.id, label: slot.label });
      continue;
    }
    const verdict = hit.verdict;
    const row: TherapyMatch = {
      id: slot.id,
      label: slot.label,
      matchedPrescription: prescriptionLabel(hit.rx),
      prescribedPosology: hit.rx.posology?.trim() || undefined,
      ...(hit.option.validDosages?.length
        ? { validDosages: hit.option.validDosages }
        : {}),
      ...(verdict
        ? {
            posologyStatus: verdict.status,
            posologyStatusLabel: statusLabel(verdict.status),
            expectedPosology: verdict.expected,
            posologySource: verdict.source,
            ...(verdict.feedback ? { posologyFeedback: verdict.feedback } : {}),
          }
        : {}),
    };
    if (verdict?.redFlag) dangerousDosage.push(row);
    else if (hit.credit >= 1) correct.push(row);
    else wrongDosage.push(row);
  }

  // Farmaci facoltativi: la dose non si giudica, ma una via o una modalità pericolosa sì.
  // Il potassio in bolo e la vancomicina spinta in vena restano errori gravi anche quando
  // il caso non li attende.
  for (const target of matrix.optional) {
    const range = target.doseRange;
    if (!range) continue;
    const hit = firstMatch(prescriptions, [target]);
    if (!hit) continue;
    const verdict = evaluatePosologyRange(hit.posology, range, {
      patientWeightKg: context.patientWeightKg,
      route: readRoute(hit.route ?? ""),
      drugLabel: target.label,
    });
    if (!verdict.redFlag) continue;
    dangerousDosage.push({
      id: target.id,
      label: target.label,
      matchedPrescription: prescriptionLabel(hit),
      prescribedPosology: hit.posology?.trim() || undefined,
      posologyStatus: verdict.status,
      posologyStatusLabel: statusLabel(verdict.status),
      expectedPosology: verdict.expected,
      posologySource: verdict.source,
      ...(verdict.feedback ? { posologyFeedback: verdict.feedback } : {}),
    });
  }

  const inappropriate: TherapyMatch[] = [];
  for (const target of matrix.inappropriate) {
    const hit = firstMatch(prescriptions, [target]);
    if (!hit) continue;
    inappropriate.push({
      id: target.id,
      label: target.label,
      matchedPrescription: prescriptionLabel(hit),
    });
  }

  // Lo stesso farmaco indicato e controindicato: la controindicazione riguarda il momento
  // ("prima del primo shock"), e la ricetta da sola non lo prova.
  const indicatedOptions = matrix.indicated.flatMap((slot) => slot.options);
  const judgeable = prescriptions.filter(
    (rx) => !indicatedOptions.some((option) => prescriptionMatches(rx, option)),
  );
  const contraindicated: TherapyMatch[] = [];
  const criticalContraindicated: TherapyMatch[] = [];
  for (const target of matrix.contraindicated) {
    const hit = firstMatch(target.critical ? prescriptions : judgeable, [
      target,
    ]);
    if (!hit) continue;
    const row = {
      id: target.id,
      label: target.label,
      matchedPrescription: prescriptionLabel(hit),
      ...(target.rationale ? { rationale: target.rationale } : {}),
    };
    contraindicated.push(row);
    if (target.critical) criticalContraindicated.push(row);
  }

  const indicatedExpected = matrix.indicated.length;
  const indicatedMet = correct.length;
  const coverageCredit =
    indicatedMet + wrongDosage.length * WRONG_DOSAGE_SLOT_CREDIT;
  const coverage =
    indicatedExpected === 0 ? 100 : (coverageCredit / indicatedExpected) * 100;
  const penalty =
    inappropriate.length * INAPPROPRIATE_MEDICATION_PENALTY +
    contraindicated.length * CONTRAINDICATED_MEDICATION_PENALTY +
    dangerousDosage.length * DANGEROUS_DOSAGE_PENALTY;
  const score = clampScore(coverage - penalty);

  const formula =
    `Terapia = copertura (pieni ${indicatedMet} + ${WRONG_DOSAGE_SLOT_CREDIT}×${wrongDosage.length} posologie errate` +
    ` su ${indicatedExpected || 0}) ${Math.round(coverage)}/100` +
    ` − ${INAPPROPRIATE_MEDICATION_PENALTY}×${inappropriate.length} inappropriati` +
    ` − ${CONTRAINDICATED_MEDICATION_PENALTY}×${contraindicated.length} controindicati` +
    ` − ${DANGEROUS_DOSAGE_PENALTY}×${dangerousDosage.length} posologie pericolose = ${score}/100. ` +
    (contraindicated.length > 0
      ? `In più −${CONTRAINDICATED_CLINICAL_PENALTY} sull'intera clinica per ogni farmaco controindicato. `
      : "") +
    `Con doseRange la dose è giudicata sull'intervallo clinico; senza doseRange né validDosages non è giudicata. ` +
    `Clinica = matrice × ${((1 - THERAPY_SHARE_OF_CLINICAL) * 100).toFixed(0)}% + terapia × ${(THERAPY_SHARE_OF_CLINICAL * 100).toFixed(0)}%.`;

  const summary =
    `Terapia ${score}/100 (peso ${(THERAPY_SHARE_OF_CLINICAL * 100).toFixed(0)}% della clinica): ` +
    `indicati ${indicatedMet}/${indicatedExpected}` +
    (wrongDosage.length > 0
      ? ` · posologia fuori schema: ${wrongDosage
          .map(
            (item) =>
              `${item.matchedPrescription || item.label}${item.posologyStatusLabel ? ` (${item.posologyStatusLabel.toLowerCase()})` : ""}`,
          )
          .join("; ")}`
      : "") +
    (dangerousDosage.length > 0
      ? ` · posologia pericolosa: ${dangerousDosage.map((item) => item.matchedPrescription || item.label).join("; ")}`
      : "") +
    (omitted.length > 0
      ? ` · omessi: ${omitted
          .map((item) => item.label)
          .slice(0, 4)
          .join("; ")}`
      : "") +
    (inappropriate.length > 0
      ? ` · non indicati: ${inappropriate.map((item) => item.matchedPrescription).join("; ")}`
      : "") +
    (contraindicated.length > 0
      ? ` · controindicati: ${contraindicated.map((item) => item.matchedPrescription).join("; ")}`
      : "");

  return {
    applicable: true,
    weight: THERAPY_SHARE_OF_CLINICAL,
    score,
    indicatedMet,
    indicatedExpected,
    correct,
    wrongDosage,
    dangerousDosage,
    omitted,
    inappropriate,
    contraindicated,
    criticalContraindicated,
    formula,
    summary,
  };
}

/** Blend sul punteggio clinico. Il danno iatrogeno non viene rialzato dalla terapia. */
export function blendClinicalScoreWithTherapy(
  examScore: number,
  therapyScore: number,
  options?: { iatrogenicCritical?: boolean; applicable?: boolean },
): number {
  if (options?.applicable === false || options?.iatrogenicCritical) {
    return clampScore(examScore);
  }
  const examWeight = 1 - THERAPY_SHARE_OF_CLINICAL;
  return clampScore(
    examScore * examWeight + therapyScore * THERAPY_SHARE_OF_CLINICAL,
  );
}

export function applyTherapyToClinicalScore(params: {
  examScore: number;
  iatrogenicCritical?: boolean;
  baselineExamFindings?: unknown;
  prescriptions?: readonly PrescriptionLike[] | null;
}): {
  score: number;
  /** Prima del malus per farmaci controindicati. */
  baseScore: number;
  therapy: TherapyEvaluation | null;
  motivation: {
    id: string;
    type: "positive" | "negative" | "neutral";
    text: string;
    sourceRef: string;
    scoreImpact: number;
  } | null;
} {
  const therapy = evaluateTherapyAppropriateness({
    baselineExamFindings: params.baselineExamFindings,
    prescriptions: params.prescriptions,
  });
  if (!therapy.applicable) {
    const examOnly = clampScore(params.examScore);
    return {
      score: examOnly,
      baseScore: examOnly,
      therapy: null,
      motivation: null,
    };
  }
  const blended = blendClinicalScoreWithTherapy(
    params.examScore,
    therapy.score,
    {
      applicable: true,
      iatrogenicCritical: params.iatrogenicCritical,
    },
  );
  const score = clampScore(
    blended - therapy.contraindicated.length * CONTRAINDICATED_CLINICAL_PENALTY,
  );
  const published: TherapyEvaluation = params.iatrogenicCritical
    ? {
        ...therapy,
        summary: `${therapy.summary} Il danno iatrogeno azzera comunque il pilastro clinico.`,
      }
    : therapy;
  return {
    score,
    baseScore: blended,
    therapy: published,
    motivation: therapyMotivation({
      examScore: params.examScore,
      blendedScore: score,
      therapy: published,
    }),
  };
}

export function therapyMotivation(params: {
  examScore: number;
  blendedScore: number;
  therapy: TherapyEvaluation;
}): {
  id: string;
  type: "positive" | "negative" | "neutral";
  text: string;
  sourceRef: string;
  scoreImpact: number;
} | null {
  if (!params.therapy.applicable) return null;
  return {
    id: "clin_therapy",
    type: params.therapy.score >= 70 ? "positive" : "negative",
    text: params.therapy.summary,
    sourceRef: SOURCE_REF,
    scoreImpact: params.blendedScore - clampScore(params.examScore),
  };
}
