/**
 * Lettura della posologia scritta dallo studente: dose, unità, via, frequenza, modalità.
 *
 * Il ricettario accetta sia le voci del menù (`POSOLOGY_PRESETS`) sia il testo libero,
 * in italiano o in abbreviazioni cliniche internazionali. Questo modulo porta entrambe
 * le forme a una struttura unica, così che il confronto avvenga sul significato
 * ("0,5 g ogni 12 ore" = "500 mg BID") e non sulla stringa.
 *
 * Nessuna valutazione qui: il giudizio clinico è in `posology-range.ts`.
 */

/** Unità canoniche: ogni dose viene riportata a una di queste. */
export type PosologyUnit =
  | "mg"
  | "ui"
  | "meq"
  | "mmol"
  | "ml"
  | "gtt"
  | "puff"
  | "cpr"
  | "fiala"
  | "percent";

export type PosologyRoute =
  | "ev"
  | "im"
  | "sc"
  | "os"
  | "inal"
  | "sl"
  | "topica"
  | "rettale"
  | "transdermica"
  /** Intratecale o intrarachidea: per alcuni farmaci è una via letale. */
  | "intratecale";

export type PosologyMode = "single" | "continuous" | "as_needed";

/** Denominatore di una dose peso-dipendente o a velocità: `mg/kg`, `mcg/kg/min`, `UI/h`. */
export type PosologyPer = {
  /** La dose è riferita al peso corporeo. */
  perKg: boolean;
  /** `h` per una velocità oraria, `min` per una velocità al minuto. */
  perTime: "h" | "min" | null;
  /** La dose è riferita alla superficie corporea (`mg/m2`): non convertibile in dose assoluta. */
  perBsa: boolean;
};

export type ParsedDose = {
  /** Estremo inferiore nell'unità canonica (un valore unico ha min = max). */
  min: number;
  max: number;
  unit: PosologyUnit;
  per: PosologyPer;
};

export type ParsedPosology = {
  dose: ParsedDose | null;
  /** Somministrazioni al giorno, quando la frequenza è scritta. */
  perDay: number | null;
  mode: PosologyMode | null;
  route: PosologyRoute | null;
  /** La posologia descrive un bolo o una spinta rapida in vena. */
  bolus: boolean;
  /** La posologia dichiara il farmaco non diluito, puro o diretto in vena. */
  undiluted: boolean;
  /** Testo normalizzato, utile nei messaggi del report. */
  normalized: string;
};

/** Minuscolo, senza accenti, con la virgola decimale portata a punto. */
export function normalizePosology(value: string | null | undefined): string {
  return (
    (value ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/(\d),(\d)/g, "$1.$2")
      // Separatore delle migliaia all'italiana: "1.000.000 UI" è un milione, non uno.
      .replace(/(\d)\.(?=\d{3}(?:\D|$))/g, "$1")
      .replace(/[()[\];]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Da unità scritta a unità canonica, con il fattore di conversione. */
const UNIT_ALIASES: ReadonlyArray<readonly [RegExp, PosologyUnit, number]> = [
  [/^(?:mcg|µg|μg|ug|gamma|microgramm[oi])$/, "mg", 0.001],
  [/^(?:mg|milligramm[oi])$/, "mg", 1],
  [/^(?:g|gr|gramm[oi])$/, "mg", 1000],
  [/^(?:kg|chilogramm[oi])$/, "mg", 1_000_000],
  [/^(?:ui|u\.?i\.?|iu|u|unita|unit[aà]|un)$/, "ui", 1],
  [/^(?:meq|milliequivalent[ei])$/, "meq", 1],
  [/^(?:mmol|millimol[ei])$/, "mmol", 1],
  [/^(?:ml|cc|millilitr[oi])$/, "ml", 1],
  [/^(?:l|litr[oi])$/, "ml", 1000],
  [/^(?:gtt|gocc[ei]a?|gocce)$/, "gtt", 1],
  [/^(?:puff|spruzz[oi]|erogazion[ei]|inalazion[ei])$/, "puff", 1],
  [
    /^(?:cpr|cp|cps|compress[ae]|capsul[ae]|bustin[ae]|supposta|supposte)$/,
    "cpr",
    1,
  ],
  [
    /^(?:fial[ae]|f|flacon[ei]|flaconcin[oi]|sacca|sacche|siring[ahe])$/,
    "fiala",
    1,
  ],
  [/^%$/, "percent", 1],
];

const UNIT_PATTERN =
  "mcg|µg|μg|ug|gamma|microgrammi|microgrammo|mg|milligrammi|milligrammo|grammi|grammo|gr|g|kg|chilogrammi|" +
  "ui|u\\.i\\.|iu|unita|unità|meq|milliequivalenti|mmol|millimoli|ml|cc|millilitri|litri|litro|l|" +
  "gtt|gocce|goccia|gocce|puff|spruzzi|spruzzo|erogazioni|erogazione|inalazioni|inalazione|" +
  "cpr|cps|cp|compresse|compressa|capsule|capsula|bustine|bustina|supposte|supposta|" +
  "fiale|fiala|flaconi|flacone|flaconcini|flaconcino|sacche|sacca|siringhe|siringa|%";

/**
 * Una dose: valore o intervallo, unità, eventuale denominatore.
 * Esempi riconosciuti: `500 mg`, `0,5 g`, `40-80 mg`, `15 mg/kg`, `0,05-0,1 mg/kg`,
 * `5 mcg/kg/min`, `80 UI/kg`, `10 ml`, `2 puff`, `1 fiala`.
 */
const DOSE_RE = new RegExp(
  String.raw`(\d+(?:\.\d+)?)\s*(?:[-–]|\s+a\s+)?\s*(\d+(?:\.\d+)?)?\s*(` +
    UNIT_PATTERN +
    String.raw`)(?![a-z])((?:\s*\/\s*(?:kg|m2|mq|h|ora|ore|min|minuto|die|giorno))*)`,
  "i",
);

function unitOf(raw: string): readonly [PosologyUnit, number] | null {
  const key = raw.replace(/\s+/g, "");
  const found = UNIT_ALIASES.find(([pattern]) => pattern.test(key));
  return found ? [found[1], found[2]] : null;
}

function readPer(suffix: string): PosologyPer {
  const parts = (
    suffix.match(/\/\s*(kg|m2|mq|h|ora|ore|min|minuto|die|giorno)/g) ?? []
  ).map((part) => part.replace(/[\s/]/g, ""));
  return {
    perKg: parts.includes("kg"),
    perBsa: parts.includes("m2") || parts.includes("mq"),
    perTime: parts.some((part) => part === "min" || part === "minuto")
      ? "min"
      : parts.some((part) => part === "h" || part === "ora" || part === "ore")
        ? "h"
        : null,
  };
}

/** `/die` e `/giorno` non sono una velocità: sono una frequenza, letta da `readPerDay`. */
function readDose(text: string): ParsedDose | null {
  const match = DOSE_RE.exec(text);
  if (!match) return null;
  const unit = unitOf(match[3]!);
  if (!unit) return null;
  const [canonical, factor] = unit;
  const low = Number(match[1]) * factor;
  const high = match[2] ? Number(match[2]) * factor : low;
  return {
    min: Math.min(low, high),
    max: Math.max(low, high),
    unit: canonical,
    per: readPer(match[4] ?? ""),
  };
}

/** Somministrazioni al giorno. `ogni 8 ore` = 3, `BID` = 2, `x2` = 2, `die` = 1. */
export function readPerDay(text: string): number | null {
  const everyHours = /(?:ogni|\bq)\s*(\d+(?:\.\d+)?)\s*(?:h\b|ore|ora)/.exec(
    text,
  );
  if (everyHours) {
    const hours = Number(everyHours[1]);
    if (hours > 0) return round(24 / hours);
  }
  const everyDays = /ogni\s*(\d+)\s*(?:giorni|die)/.exec(text);
  if (everyDays && Number(everyDays[1]) > 0)
    return round(1 / Number(everyDays[1]));
  const times =
    /(\d+)\s*(?:volte|volta|x)\s*(?:\/\s*)?(?:al|a|nelle|in|per)?\s*(?:die|giorno|giornalier[ae]|24\s*(?:h|ore))?/.exec(
      text,
    );
  if (times && /volte|volta|die|giorno|giornalier|24/.test(times[0]))
    return Number(times[1]);
  // "x2", "x 3": moltiplicatore delle somministrazioni, non una dose.
  const compact = /(?:^|\s)x\s*(\d)(?!\d)/.exec(text);
  if (compact) return Number(compact[1]);
  if (/\b(?:bid|b\.i\.d\.)\b|due volte/.test(text)) return 2;
  if (/\b(?:tid|t\.i\.d\.)\b|tre volte/.test(text)) return 3;
  if (/\b(?:qid|q\.i\.d\.)\b|quattro volte/.test(text)) return 4;
  if (/\b(?:od|qd|sid)\b|una volta al|\bq24h?\b/.test(text)) return 1;
  if (/\/\s*die|\bdie\b|al giorno|\bgiornalier/.test(text)) return 1;
  return null;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function readMode(text: string): PosologyMode | null {
  if (/al bisogno|\bprn\b|se necessario|se serve|\bal\s*bis\b/.test(text))
    return "as_needed";
  if (
    /infusione|in continuo|continua|\bev\s*continua|pompa|\/\s*(?:h|ora|min)\b|mg\/kg\/min/.test(
      text,
    )
  ) {
    return "continuous";
  }
  if (
    /dose singola|dose unica|singola dose|una tantum|\bbolo\b|\bstat\b|in acuto|dose di carico|carico/.test(
      text,
    )
  ) {
    return "single";
  }
  return null;
}

export function readRoute(text: string): PosologyRoute | null {
  // L'intratecale va letta prima delle altre: compare accanto alla via endovenosa dello schema.
  if (/intrateca|intrarachid|\bit\s*\(intrateca/.test(text))
    return "intratecale";
  if (/\b(?:ev|iv|e\.v\.|i\.v\.)\b|endoven|intraven|in vena/.test(text))
    return "ev";
  if (/\b(?:im|i\.m\.)\b|intramuscol/.test(text)) return "im";
  if (/\b(?:sc|s\.c\.)\b|sottocut|sotto\s*cute/.test(text)) return "sc";
  if (
    /\b(?:sl|s\.l\.)\b|subling|sotto\s*la\s*lingua|orodispers|orosolubil/.test(
      text,
    )
  )
    return "sl";
  if (/inalator|aerosol|nebulizz|\bspray\b|per inalazione/.test(text))
    return "inal";
  if (/\b(?:os|po|p\.o\.)\b|per os|per bocca|orale|\bbocca\b/.test(text))
    return "os";
  if (/transderm|cerott/.test(text)) return "transdermica";
  if (/rettal|supposta|supposte|clisma|microclism/.test(text)) return "rettale";
  if (/topic|cutane|crema|pomata|unguento|collirio/.test(text)) return "topica";
  return null;
}

/** Bolo o spinta rapida: per alcuni farmaci è la modalità che uccide, non la dose. */
export function readBolus(text: string): boolean {
  return /\bbolo\b|in bolo|\bpush\b|spinta rapida|\bdiretto in vena\b|\bflash\b|\brapido\b|\brapida\b/.test(
    text,
  );
}

/** Farmaco non diluito: concentrazione piena in vena periferica. */
export function readUndiluted(text: string): boolean {
  return /non diluit|senza diluizione|\bpuro\b|\bpura\b|\bconcentrat/.test(
    text,
  );
}

/** Numeri scritti a parole davanti a una forma farmaceutica: "una fiala" vale 1. */
const SPELLED_ONE =
  /\b(?:una|un|uno)\b(?=\s+(?:fiala|fiale|compressa|capsula|bustina|supposta|puff|goccia))/g;

export function parsePosology(
  value: string | null | undefined,
): ParsedPosology {
  const normalized = normalizePosology(value).replace(SPELLED_ONE, "1");
  return {
    dose: readDose(normalized),
    perDay: readPerDay(normalized),
    mode: readMode(normalized),
    route: readRoute(normalized),
    bolus: readBolus(normalized),
    undiluted: readUndiluted(normalized),
    normalized,
  };
}

/** Dose giornaliera totale, quando dose singola e frequenza sono entrambe leggibili. */
export function dailyDose(
  parsed: ParsedPosology,
): { min: number; max: number; unit: PosologyUnit } | null {
  if (!parsed.dose || parsed.perDay == null) return null;
  // Una velocità di infusione non si moltiplica per le somministrazioni.
  if (parsed.dose.per.perTime) return null;
  return {
    min: round(parsed.dose.min * parsed.perDay),
    max: round(parsed.dose.max * parsed.perDay),
    unit: parsed.dose.unit,
  };
}

/** Etichetta leggibile di un'unità canonica, per il report. */
export function unitLabel(unit: PosologyUnit): string {
  switch (unit) {
    case "mg":
      return "mg";
    case "ui":
      return "UI";
    case "meq":
      return "mEq";
    case "mmol":
      return "mmol";
    case "ml":
      return "mL";
    case "gtt":
      return "gocce";
    case "puff":
      return "puff";
    case "cpr":
      return "unità posologiche";
    case "fiala":
      return "fiale";
    case "percent":
      return "%";
  }
}

/** Dose scritta in modo compatto: `500 mg`, `40-80 mg`, `0.5 mg/kg`. */
export function formatDose(
  min: number,
  max: number,
  unit: PosologyUnit,
  per?: Partial<PosologyPer>,
): string {
  const number = (value: number) =>
    (Number.isInteger(value)
      ? String(value)
      : value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")
    ).replace(".", ",");
  const value = min === max ? number(min) : `${number(min)}-${number(max)}`;
  const suffix = `${per?.perKg ? "/kg" : ""}${per?.perBsa ? "/m²" : ""}${per?.perTime ? `/${per.perTime}` : ""}`;
  return `${value} ${unitLabel(unit)}${suffix}`;
}

export const ROUTE_LABELS: Readonly<Record<PosologyRoute, string>> = {
  ev: "endovenosa",
  im: "intramuscolare",
  sc: "sottocutanea",
  os: "orale",
  inal: "inalatoria",
  sl: "sublinguale",
  topica: "topica",
  rettale: "rettale",
  transdermica: "transdermica",
  intratecale: "intratecale",
};

/** Frequenza in parole, per il feedback: 2 → "2 volte al giorno". */
export function frequencyLabel(perDay: number): string {
  if (perDay === 1) return "1 volta al giorno";
  if (perDay < 1) return `1 volta ogni ${Math.round(1 / perDay)} giorni`;
  const hours = 24 / perDay;
  const every = Number.isInteger(hours) ? ` (ogni ${hours} ore)` : "";
  return `${round(perDay)} volte al giorno${every}`;
}
