/**
 * Giudizio della posologia su intervallo clinico, non su stringa esatta.
 *
 * Il caso dichiara l'intervallo accettato (`doseRange` in `TherapyDrugSpec`): dose singola
 * minima e massima, via attesa, frequenza attesa, eventuale soglia di sovradosaggio.
 * Qui si confronta la posologia scritta dallo studente con quell'intervallo e si restituisce
 * un esito con il credito sul match e il motivo didattico, nella forma causa-effetto.
 *
 * Il punteggio resta deterministico: nessuna AI entra in questa decisione.
 */
import {
  dailyDose,
  formatDose,
  frequencyLabel,
  parsePosology,
  ROUTE_LABELS,
  unitLabel,
  type ParsedPosology,
  type PosologyMode,
  type PosologyRoute,
  type PosologyUnit,
} from "@/lib/services/posology-parse";

/** Peso di riferimento dell'adulto quando il copione non lo dichiara. */
export const ADULT_WEIGHT_RANGE_KG = { min: 60, max: 80 } as const;

/**
 * Superficie corporea di riferimento dell'adulto, per le dosi antiblastiche in mg/m².
 * Nessun caso dichiara altezza e peso insieme, quindi una dose scritta in valore assoluto
 * è accettata su tutta la banda, come avviene per il peso.
 */
export const ADULT_BSA_RANGE_M2 = { min: 1.6, max: 2 } as const;

/**
 * Intervallo posologico di una voce della matrice terapeutica.
 * Si scrive nel caso, in `baselineExamFindings.therapyMatrix`, accanto al farmaco.
 */
export type PosologyRangeSpec = {
  /** Unità della dose singola attesa. */
  unit: PosologyUnit;
  /**
   * Dose singola accettata, estremi compresi.
   * Assenti in una riga di sola sicurezza: il caso non fissa la dose, ma vieta
   * una via, un bolo o una frequenza che renderebbero pericoloso qualunque valore.
   */
  min?: number;
  max?: number;
  /**
   * Dose singola oltre la quale la somministrazione è pericolosa.
   * Se assente vale `max × 3`: un errore di fattore 10 resta sempre un sovradosaggio.
   */
  maxSafe?: number;
  /** Il range è riferito al kg di peso corporeo (`mg/kg`, `UI/kg`). */
  perKg?: boolean;
  /** Il range è riferito alla superficie corporea (`mg/m²`). */
  perBsa?: boolean;
  /** Il range è una velocità di infusione (`mcg/kg/min`, `mg/h`). */
  perTime?: "h" | "min";
  /** Dose giornaliera totale accettata, quando il copione la vincola. */
  dailyMin?: number;
  dailyMax?: number;
  /** Dose giornaliera oltre la quale la terapia è pericolosa. */
  dailyMaxSafe?: number;
  /** Vie accettate. Una via diversa, ma non pericolosa, è un'imprecisione. */
  routes?: PosologyRoute[];
  /** Vie che rendono pericolosa una dose altrimenti corretta. */
  dangerousRoutes?: PosologyRoute[];
  /**
   * Il bolo o la spinta rapida sono pericolosi di per sé, a qualunque dose:
   * il potassio in bolo, la vancomicina spinta in vena, il vasopressore non diluito.
   */
  dangerousBolus?: boolean;
  /** La somministrazione non diluita è pericolosa, a qualunque dose. */
  dangerousUndiluted?: boolean;
  /**
   * Frequenza, in somministrazioni al giorno, da cui lo schema diventa pericoloso:
   * per il metotrexato antinfiammatorio, settimanale, basta una dose al giorno.
   */
  dangerousPerDayFrom?: number;
  /** Somministrazioni al giorno accettate. */
  perDay?: number[];
  /** Modalità accettate: bolo, infusione continua, al bisogno. */
  modes?: PosologyMode[];
  /** Fonte documentale dell'intervallo, citata nel report. */
  source: string;
  /** Nota del copione: compare nel feedback quando la dose non è accettata. */
  rationale?: string;
  /**
   * Schemi alternativi dello stesso farmaco nello stesso caso: carico e mantenimento,
   * bolo e infusione. Si valuta quello che premia di più la posologia scritta, così
   * una prescrizione corretta non viene punita per aver scelto l'altro schema.
   */
  alternatives?: PosologyRangeSpec[];
};

export type PosologyStatus =
  /** Dose, via e frequenza coerenti con il range. */
  | "accepted"
  /**
   * Posologia assente dalla riga di terapia. Non è un errore di dose: il ricettario
   * non lascia firmare una prescrizione senza posologia, quindi il campo è vuoto solo
   * nelle sessioni salvate prima del controllo. Compare nel report, non nel punteggio.
   */
  | "missing"
  /** Dose non leggibile: nessun numero e nessuna unità riconoscibile. */
  | "unreadable"
  /** Dose sotto il range: terapia inefficace. */
  | "underdosed"
  /** Dose nel range ma via o frequenza imprecise. */
  | "imprecise"
  /** Dose sopra il range ma sotto la soglia di pericolo. */
  | "overdosed"
  /** Sovradosaggio pericoloso o via pericolosa: red flag. */
  | "dangerous";

export type PosologyVerdict = {
  status: PosologyStatus;
  /** Credito sul match del farmaco: 1 pieno, 0,5 parziale, 0 nullo. */
  credit: number;
  /** Vero per il sovradosaggio pericoloso e per la via pericolosa. */
  redFlag: boolean;
  /** Riscontro didattico con il nesso causa-effetto. Vuoto quando la dose è accettata. */
  feedback: string;
  /** Intervallo atteso, in forma leggibile, per il report. */
  expected: string;
  /** Fonte documentale dell'intervallo. */
  source: string;
};

/** Oltre questo fattore sul massimo, la dose non è più un'imprecisione. */
const DANGEROUS_FACTOR = 3;
/** Tolleranza sugli arrotondamenti di lettura (0,1%). */
const SLACK = 0.001;

function clampCredit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function isRangeSpec(value: unknown): value is PosologyRangeSpec {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const hasDose = typeof row.min === "number" && typeof row.max === "number";
  const safetyOnly = row.min == null && row.max == null;
  return (
    typeof row.unit === "string" &&
    typeof row.source === "string" &&
    (hasDose || safetyOnly)
  );
}

/** Legge un `doseRange` scritto nel caso, scartando le forme non valide. */
export function readPosologyRange(value: unknown): PosologyRangeSpec | null {
  if (!isRangeSpec(value)) return null;
  if (
    value.min != null &&
    value.max != null &&
    (!(value.min > 0) || !(value.max >= value.min))
  )
    return null;
  return value;
}

/** Il caso vincola la dose, oppure detta solo le regole di sicurezza. */
function hasDoseRange(
  range: PosologyRangeSpec,
): range is PosologyRangeSpec & { min: number; max: number } {
  return range.min != null && range.max != null;
}

function safeCeiling(range: PosologyRangeSpec & { max: number }): number {
  return range.maxSafe ?? range.max * DANGEROUS_FACTOR;
}

function dailySafeCeiling(range: PosologyRangeSpec): number | null {
  if (range.dailyMaxSafe != null) return range.dailyMaxSafe;
  if (range.dailyMax != null) return range.dailyMax * DANGEROUS_FACTOR;
  return null;
}

function expectedLabel(range: PosologyRangeSpec): string {
  const dose = hasDoseRange(range)
    ? formatDose(range.min, range.max, range.unit, {
        perKg: range.perKg,
        perBsa: range.perBsa,
        perTime: range.perTime ?? null,
      })
    : "dose non vincolata dal caso";
  const route = range.routes?.length
    ? ` per via ${range.routes.map((item) => ROUTE_LABELS[item]).join(" o ")}`
    : "";
  const frequency = range.perDay?.length
    ? `, ${range.perDay.map((item) => frequencyLabel(item)).join(" o ")}`
    : range.modes?.includes("continuous")
      ? ", in infusione continua"
      : "";
  const daily =
    range.dailyMax != null
      ? ` (massimo giornaliero ${formatDose(range.dailyMin ?? range.dailyMax, range.dailyMax, range.unit, { perKg: range.perKg })})`
      : "";
  const own = `${dose}${route}${frequency}${daily}`;
  if (!range.alternatives?.length) return own;
  return [own, ...range.alternatives.map((item) => expectedLabel(item))].join(
    "; oppure ",
  );
}

/**
 * Dose singola prescritta, riportata all'unità del range.
 * Una dose peso-dipendente scritta come `mg/kg` resta tale; una dose assoluta viene
 * confrontata con il range moltiplicato per la banda di peso del paziente.
 */
type Comparable = {
  min: number;
  max: number;
  label: string;
  perKgDeclared: boolean;
  perBsaDeclared: boolean;
};

function comparableDose(
  parsed: ParsedPosology,
  range: PosologyRangeSpec,
): Comparable | null {
  const dose = parsed.dose;
  if (!dose || dose.unit !== range.unit) return null;
  // Peso e superficie corporea sono basi diverse: non si convertono l'una nell'altra.
  if (dose.per.perKg && dose.per.perBsa) return null;
  if (dose.per.perKg && range.perBsa) return null;
  if (dose.per.perBsa && range.perKg) return null;
  return {
    min: dose.min,
    max: dose.max,
    label: formatDose(dose.min, dose.max, dose.unit, dose.per),
    perKgDeclared: dose.per.perKg,
    perBsaDeclared: dose.per.perBsa,
  };
}

/**
 * Range riportato alla scala della dose prescritta: assoluta, per kg o per m².
 * Quando le due basi non coincidono si apre alla banda dell'adulto, perché il caso
 * non dichiara peso e superficie corporea.
 */
function scaledRange(
  range: PosologyRangeSpec & { min: number; max: number },
  prescribed: { perKg: boolean; perBsa: boolean },
  weightKg?: number | null,
): { min: number; max: number; safe: number; weightNote: string } {
  const safe = safeCeiling(range);
  const rangePerKg = Boolean(range.perKg);
  const rangePerBsa = Boolean(range.perBsa);
  if (rangePerKg === prescribed.perKg && rangePerBsa === prescribed.perBsa) {
    return { min: range.min, max: range.max, safe, weightNote: "" };
  }

  const band =
    rangePerKg || prescribed.perKg ? ADULT_WEIGHT_RANGE_KG : ADULT_BSA_RANGE_M2;
  const declared = rangePerKg || prescribed.perKg ? (weightKg ?? null) : null;
  const low = declared ?? band.min;
  const high = declared ?? band.max;
  const note =
    rangePerKg || prescribed.perKg
      ? declared
        ? ` per un peso di ${declared} kg`
        : ` per un adulto di ${ADULT_WEIGHT_RANGE_KG.min}-${ADULT_WEIGHT_RANGE_KG.max} kg`
      : ` per una superficie corporea di ${String(ADULT_BSA_RANGE_M2.min).replace(".", ",")}-${String(
          ADULT_BSA_RANGE_M2.max,
        ).replace(".", ",")} m²`;

  // Range per unità di taglia, dose assoluta: il range si apre alla banda.
  if (rangePerKg || rangePerBsa) {
    return {
      min: range.min * low,
      max: range.max * high,
      safe: safe * high,
      weightNote: note,
    };
  }
  // Range assoluto, dose scritta per unità di taglia: il range si riporta alla banda.
  return {
    min: range.min / high,
    max: range.max / low,
    safe: safe / low,
    weightNote: note,
  };
}

function routeVerdict(
  parsed: ParsedPosology,
  range: PosologyRangeSpec,
  declaredRoute?: PosologyRoute | null,
): { dangerous: boolean; imprecise: boolean; note: string } {
  const route = parsed.route ?? declaredRoute ?? null;
  if (!route) return { dangerous: false, imprecise: false, note: "" };
  if (range.dangerousRoutes?.includes(route)) {
    return {
      dangerous: true,
      imprecise: false,
      note: `La via ${ROUTE_LABELS[route]} è pericolosa per questo farmaco in questo scenario`,
    };
  }
  if (range.routes?.length && !range.routes.includes(route)) {
    return {
      dangerous: false,
      imprecise: true,
      note: `la via ${ROUTE_LABELS[route]} non è quella attesa (${range.routes.map((item) => ROUTE_LABELS[item]).join(" o ")})`,
    };
  }
  return { dangerous: false, imprecise: false, note: "" };
}

function frequencyVerdict(
  parsed: ParsedPosology,
  range: PosologyRangeSpec,
): { imprecise: boolean; note: string } {
  if (!range.perDay?.length || parsed.perDay == null)
    return { imprecise: false, note: "" };
  if (range.perDay.some((value) => Math.abs(value - parsed.perDay!) < 0.01))
    return { imprecise: false, note: "" };
  return {
    imprecise: true,
    note: `la frequenza di ${frequencyLabel(parsed.perDay)} non coincide con lo schema atteso (${range.perDay
      .map((value) => frequencyLabel(value))
      .join(" o ")})`,
  };
}

function modeVerdict(
  parsed: ParsedPosology,
  range: PosologyRangeSpec,
): { imprecise: boolean; note: string } {
  if (!range.modes?.length || !parsed.mode)
    return { imprecise: false, note: "" };
  if (range.modes.includes(parsed.mode)) return { imprecise: false, note: "" };
  const labels: Record<PosologyMode, string> = {
    single: "dose singola",
    continuous: "infusione continua",
    as_needed: "al bisogno",
  };
  return {
    imprecise: true,
    note: `la modalità «${labels[parsed.mode]}» non è quella prevista (${range.modes.map((item) => labels[item]).join(" o ")})`,
  };
}

/** Dose giornaliera totale, quando il copione la vincola e la frequenza è leggibile. */
function dailyVerdict(
  parsed: ParsedPosology,
  range: PosologyRangeSpec,
): { dangerous: boolean; excessive: boolean; note: string } {
  const daily = dailyDose(parsed);
  if (
    !daily ||
    daily.unit !== range.unit ||
    range.dailyMax == null ||
    range.perKg
  ) {
    return { dangerous: false, excessive: false, note: "" };
  }
  const safe = dailySafeCeiling(range);
  if (safe != null && daily.min > safe * (1 + SLACK)) {
    return {
      dangerous: true,
      excessive: true,
      note: `La dose giornaliera totale di ${formatDose(daily.min, daily.max, daily.unit)} supera la soglia di sicurezza di ${formatDose(safe, safe, range.unit)}`,
    };
  }
  if (daily.min > range.dailyMax * (1 + SLACK)) {
    return {
      dangerous: false,
      excessive: true,
      note: `la dose giornaliera totale di ${formatDose(daily.min, daily.max, daily.unit)} eccede il massimo di ${formatDose(range.dailyMax, range.dailyMax, range.unit)}`,
    };
  }
  if (range.dailyMin != null && daily.max < range.dailyMin * (1 - SLACK)) {
    return {
      dangerous: false,
      excessive: false,
      note: `la dose giornaliera totale di ${formatDose(daily.min, daily.max, daily.unit)} resta sotto il minimo efficace di ${formatDose(range.dailyMin, range.dailyMin, range.unit)}`,
    };
  }
  return { dangerous: false, excessive: false, note: "" };
}

/**
 * Modalità pericolose a qualunque dose: il bolo del potassio, la vancomicina spinta
 * in vena, il vasopressore non diluito, lo schema giornaliero di un farmaco settimanale.
 */
function administrationVerdict(
  parsed: ParsedPosology,
  range: PosologyRangeSpec,
): string | null {
  if (
    range.dangerousBolus &&
    (parsed.bolus ||
      (range.modes?.includes("continuous") && parsed.mode === "single"))
  ) {
    return "la somministrazione in bolo o in spinta rapida è pericolosa per questo farmaco, a qualunque dose: la concentrazione di picco raggiunta in circolo provoca il danno prima che la dose totale conti.";
  }
  if (range.dangerousUndiluted && parsed.undiluted) {
    return "la somministrazione non diluita è pericolosa per questo farmaco: la concentrazione piena in vena lede l'endotelio e, per i vasoattivi, provoca ischemia nel territorio infuso.";
  }
  if (
    range.dangerousPerDayFrom != null &&
    parsed.perDay != null &&
    parsed.perDay >= range.dangerousPerDayFrom - SLACK
  ) {
    return `la frequenza di ${frequencyLabel(parsed.perDay)} trasforma uno schema settimanale in uno schema giornaliero: è l'errore di prescrizione che la nota informativa segnala come fatale.`;
  }
  return null;
}

export type PosologyEvaluationContext = {
  /** Peso del paziente dichiarato dal caso, in kg. */
  patientWeightKg?: number | null;
  /** Via registrata dal ricettario, quando la posologia non la ripete. */
  route?: PosologyRoute | null;
  /** Nome del farmaco, per il testo del riscontro. */
  drugLabel?: string;
};

/**
 * Dose puntuale: il caso cita un solo valore e non un intervallo clinico.
 * Finché l'intervallo non è validato, una dose adulta ancora plausibile non deve
 * essere penalizzata solo perché non coincide con il numero del copione.
 */
export function isPointDose(range: PosologyRangeSpec): boolean {
  return hasDoseRange(range) && range.min === range.max;
}

/**
 * Esito della posologia rispetto al range clinico del caso.
 * Credito pieno dentro il range, metà per sottodosaggio o imprecisione,
 * nullo con red flag per il sovradosaggio pericoloso e per la via pericolosa.
 *
 * Sulle righe a dose puntuale la penalità di metà credito è sospesa: resta il
 * riscontro didattico nel referto, mentre la red flag per sovradosaggio oltre la
 * soglia di sicurezza e per via pericolosa continua a scattare.
 */
export function evaluatePosologyRange(
  prescribed: string | null | undefined,
  range: PosologyRangeSpec,
  context: PosologyEvaluationContext = {},
): PosologyVerdict {
  const verdict = bestOfSchemes(prescribed, range, context);
  if (verdict.redFlag || verdict.credit >= 1 || !isPointDose(range))
    return verdict;
  return {
    ...verdict,
    credit: 1,
    feedback: verdict.feedback
      ? `${verdict.feedback} Il caso cita una dose puntuale e non un intervallo validato: lo scostamento è segnalato senza penalità.`
      : verdict.feedback,
  };
}

/**
 * Schemi alternativi: si tiene il verdetto migliore, ma una red flag di sicurezza
 * (via, bolo, frequenza pericolosa) non si cancella scegliendo un altro schema.
 */
function bestOfSchemes(
  prescribed: string | null | undefined,
  range: PosologyRangeSpec,
  context: PosologyEvaluationContext,
): PosologyVerdict {
  const own = judgeAgainstRange(prescribed, range, context);
  if (!range.alternatives?.length) return own;
  const verdicts = [
    own,
    ...range.alternatives.map((item) =>
      judgeAgainstRange(
        prescribed,
        { ...item, source: item.source || range.source },
        context,
      ),
    ),
  ];
  if (
    verdicts.some(
      (item) =>
        item.redFlag && item.status === "dangerous" && isSafetyRule(item),
    )
  ) {
    return verdicts.find((item) => item.redFlag && isSafetyRule(item)) ?? own;
  }
  const best = verdicts.reduce(
    (acc, item) => (item.credit > acc.credit ? item : acc),
    verdicts[0]!,
  );
  return { ...best, expected: own.expected };
}

/** Red flag dovuta a una regola di sicurezza e non alla sola dose. */
function isSafetyRule(verdict: PosologyVerdict): boolean {
  return /via|bolo|non diluit|frequenza/i.test(verdict.feedback);
}

function judgeAgainstRange(
  prescribed: string | null | undefined,
  range: PosologyRangeSpec,
  context: PosologyEvaluationContext = {},
): PosologyVerdict {
  const expected = expectedLabel(range);
  const base = { expected, source: range.source };
  const drug = context.drugLabel ? `${context.drugLabel}: ` : "";
  const because = range.rationale ? ` ${range.rationale}` : "";

  const parsed = parsePosology(prescribed);
  if (!parsed.normalized) {
    return {
      ...base,
      status: "missing",
      credit: 1,
      redFlag: false,
      feedback: `${drug}posologia non registrata sulla riga di terapia: la dose non è verificabile. Atteso: ${expected}.`,
    };
  }

  const route = routeVerdict(parsed, range, context.route);
  if (route.dangerous) {
    return {
      ...base,
      status: "dangerous",
      credit: 0,
      redFlag: true,
      feedback: `${drug}${route.note}: la somministrazione per questa via espone a un danno immediato, indipendentemente dalla dose.${because} Atteso: ${expected}.`,
    };
  }

  const administration = administrationVerdict(parsed, range);
  if (administration) {
    return {
      ...base,
      status: "dangerous",
      credit: 0,
      redFlag: true,
      feedback: `${drug}${administration}${because} Atteso: ${expected}.`,
    };
  }

  if (!hasDoseRange(range)) {
    // Riga di sola sicurezza: il caso non fissa la dose, quindi la dose non si giudica.
    const notes = [
      route.note,
      frequencyVerdict(parsed, range).note,
      modeVerdict(parsed, range).note,
    ].filter(Boolean);
    if (notes.length === 0)
      return {
        ...base,
        status: "accepted",
        credit: 1,
        redFlag: false,
        feedback: "",
      };
    return {
      ...base,
      status: "imprecise",
      credit: 0.5,
      redFlag: false,
      feedback: `${drug}${notes.join("; ")}: lo schema di somministrazione non corrisponde a quello indicato dal caso e modifica l'esposizione al farmaco.${because} Atteso: ${expected}.`,
    };
  }

  const comparable = comparableDose(parsed, range);
  if (!comparable) {
    // Dose assente, in un'altra unità o riferita alla superficie corporea: la dose non si giudica,
    // ma via, frequenza e modalità restano verificabili.
    const notes = [
      route.note,
      frequencyVerdict(parsed, range).note,
      modeVerdict(parsed, range).note,
    ].filter(Boolean);
    if (notes.length === 0) {
      return {
        ...base,
        status: "unreadable",
        credit: 1,
        redFlag: false,
        feedback: "",
      };
    }
    return {
      ...base,
      status: "imprecise",
      credit: 0.5,
      redFlag: false,
      feedback: `${drug}${notes.join("; ")}: lo schema di somministrazione non corrisponde a quello indicato dal caso e modifica l'esposizione al farmaco.${because} Atteso: ${expected}.`,
    };
  }

  const scaled = scaledRange(
    range,
    { perKg: comparable.perKgDeclared, perBsa: comparable.perBsaDeclared },
    context.patientWeightKg,
  );
  const daily = dailyVerdict(parsed, range);

  if (comparable.min > scaled.safe * (1 + SLACK) || daily.dangerous) {
    const factor = comparable.min / scaled.max;
    const magnitude =
      factor >= 9.5
        ? ` di un fattore ${Math.round(factor)}`
        : factor >= 2
          ? ` di circa ${factor.toFixed(1).replace(".", ",")} volte`
          : "";
    return {
      ...base,
      status: "dangerous",
      credit: 0,
      redFlag: true,
      feedback: daily.dangerous
        ? `${drug}${daily.note}: l'accumulo nelle 24 ore porta il paziente in sovradosaggio.${because} Atteso: ${expected}.`
        : `${drug}dose di ${comparable.label} contro un massimo di ${formatDose(scaled.max, scaled.max, range.unit, { perKg: comparable.perKgDeclared })}${scaled.weightNote}: sovradosaggio${magnitude}, con rischio di tossicità acuta.${because} Atteso: ${expected}.`,
    };
  }

  if (comparable.min > scaled.max * (1 + SLACK) || daily.excessive) {
    return {
      ...base,
      status: "overdosed",
      credit: 0.5,
      redFlag: false,
      feedback: daily.excessive
        ? `${drug}${daily.note}: la quota giornaliera eccede l'indicazione del caso.${because} Atteso: ${expected}.`
        : `${drug}dose di ${comparable.label} sopra il massimo di ${formatDose(scaled.max, scaled.max, range.unit, { perKg: comparable.perKgDeclared })}${scaled.weightNote}: l'eccesso aumenta gli effetti avversi senza aggiungere efficacia.${because} Atteso: ${expected}.`,
    };
  }

  if (comparable.max < scaled.min * (1 - SLACK)) {
    return {
      ...base,
      status: "underdosed",
      credit: 0.5,
      redFlag: false,
      feedback: `${drug}dose di ${comparable.label} sotto il minimo di ${formatDose(scaled.min, scaled.min, range.unit, { perKg: comparable.perKgDeclared })}${scaled.weightNote}: la concentrazione raggiunta resta sotto la soglia terapeutica e l'effetto atteso non si ottiene.${because} Atteso: ${expected}.`,
    };
  }

  const notes = [
    route.note,
    frequencyVerdict(parsed, range).note,
    modeVerdict(parsed, range).note,
    daily.note,
  ].filter(Boolean);
  if (notes.length > 0) {
    return {
      ...base,
      status: "imprecise",
      credit: 0.5,
      redFlag: false,
      feedback: `${drug}dose corretta (${comparable.label}), ma ${notes.join("; ")}: lo schema modifica l'esposizione al farmaco rispetto a quello indicato dal caso.${because} Atteso: ${expected}.`,
    };
  }

  return {
    ...base,
    status: "accepted",
    credit: 1,
    redFlag: false,
    feedback: "",
  };
}

/** Credito sul match del farmaco, già limitato a [0, 1]. */
export function posologyCredit(verdict: PosologyVerdict): number {
  return clampCredit(verdict.credit);
}

/** Etichetta sintetica dell'esito, per le tabelle del report. */
export function statusLabel(status: PosologyStatus): string {
  switch (status) {
    case "accepted":
      return "Posologia corretta";
    case "missing":
      return "Posologia assente";
    case "unreadable":
      return "Posologia non giudicata";
    case "underdosed":
      return "Sottodosaggio";
    case "imprecise":
      return "Schema impreciso";
    case "overdosed":
      return "Dose eccedente";
    case "dangerous":
      return "Sovradosaggio pericoloso";
  }
}

export { unitLabel };
