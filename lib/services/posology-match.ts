/** Confronto di posologie sul significato: dose, frequenza, modalità, via. */

export type ParsedPosology = {
  dose: { min: number; max: number; unit: string } | null;
  perDay: number | null;
  mode: "single" | "continuous" | "as_needed" | null;
  route: "ev" | "im" | "sc" | "os" | "inal" | "sl" | null;
};

export function normalizePosology(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[()[\];]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const UNIT_ALIASES: Array<[RegExp, string, number]> = [
  [/^(?:mcg|µg|μg|ug|microgramm[oi])$/, "mg", 0.001],
  [/^(?:mg|milligramm[oi])$/, "mg", 1],
  [/^(?:g|gr|gramm[oi])$/, "mg", 1000],
  [/^(?:ui|u\.i\.|unita)$/, "ui", 1],
  [/^(?:ml|cc)$/, "ml", 1],
  [/^(?:fial[ae]|f)$/, "fiala", 1],
  [/^(?:cpr|cp|compress[ae]|capsul[ae]|cps)$/, "cpr", 1],
  [/^(?:gtt|gocc[ei]a?|gocce)$/, "gtt", 1],
  [/^(?:puff|spruzz[oi])$/, "puff", 1],
];

const DOSE_RE =
  /(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*(mcg|µg|μg|ug|microgramm[oi]|mg|milligramm[oi]|grammi?o?|gr|g|ui|u\.i\.|unita|ml|cc|fial[ae]|compress[ae]|capsul[ae]|cpr|cps|cp|gtt|gocc[ei]a?|puff|spruzz[oi])(?![a-z])(\s*\/\s*(?:kg|h|ora|min))*/;

function readDose(text: string): ParsedPosology["dose"] {
  const match = DOSE_RE.exec(text);
  if (!match) return null;
  const entry = UNIT_ALIASES.find(([re]) => re.test(match[3]!));
  if (!entry) return null;
  const [, unit, factor] = entry;
  const min = Number(match[1]) * factor;
  const max = match[2] ? Number(match[2]) * factor : min;
  // "mg/kg" e "mg" non sono la stessa dose.
  const per = (match[0].match(/\/\s*(kg|h|ora|min)/g) ?? [])
    .map((part) => part.replace(/[\s/]/g, "").replace("ora", "h"))
    .join("/");
  return { min, max, unit: per ? `${unit}/${per}` : unit };
}

function readPerDay(text: string): number | null {
  const every = /(?:ogni|q)\s*(\d+)\s*(?:h|ore|ora)\b/.exec(text);
  if (every) return 24 / Number(every[1]);
  const times = /(\d+)\s*(?:volte|x)\s*(?:\/|al|a|die|di)?\s*(?:di|die|giorno)?/.exec(text);
  if (times && /volte|die|giorno|\bdi\b/.test(times[0])) return Number(times[1]);
  if (/\b(?:bid|b\.i\.d\.)(?=\s|$)|due volte/.test(text)) return 2;
  if (/\b(?:tid|t\.i\.d\.)(?=\s|$)|tre volte/.test(text)) return 3;
  if (/\bqid\b|quattro volte/.test(text)) return 4;
  if (/\/\s*die|\bdie\b|al giorno|una volta al/.test(text)) return 1;
  return null;
}

function readMode(text: string): ParsedPosology["mode"] {
  if (/al bisogno|\bprn\b|se necessario/.test(text)) return "as_needed";
  if (/infusione|in continuo|continua/.test(text)) return "continuous";
  if (/dose singola|dose unica|singola dose|una tantum|\bbolo\b|\bstat\b/.test(text)) return "single";
  return null;
}

function readRoute(text: string): ParsedPosology["route"] {
  if (/\b(?:ev|iv|e\.v\.|i\.v\.)(?=\s|$)|endoven|intraven/.test(text)) return "ev";
  if (/\bim\b|intramuscol/.test(text)) return "im";
  if (/\bsc\b|sottocut/.test(text)) return "sc";
  if (/\bsl\b|subling/.test(text)) return "sl";
  if (/\b(?:os|po)\b|orale/.test(text)) return "os";
  if (/inalator|aerosol/.test(text)) return "inal";
  return null;
}

export function parsePosology(value: string): ParsedPosology {
  const text = normalizePosology(value).replace(/\b(?:una|un|uno)\b(?=\s+(?:fiala|compressa|capsula|puff))/g, "1");
  return { dose: readDose(text), perDay: readPerDay(text), mode: readMode(text), route: readRoute(text) };
}

/** Ogni elemento scritto nella posologia attesa deve esserci e coincidere. La via può mancare. */
function satisfies(prescribed: ParsedPosology, expected: ParsedPosology): boolean {
  if (!expected.dose && expected.perDay == null && !expected.mode) return false;
  if (expected.dose) {
    if (!prescribed.dose || prescribed.dose.unit !== expected.dose.unit) return false;
    const slack = expected.dose.max * 0.001;
    if (prescribed.dose.min < expected.dose.min - slack || prescribed.dose.max > expected.dose.max + slack) return false;
  }
  if (expected.perDay != null && prescribed.perDay !== expected.perDay) return false;
  if (expected.perDay == null && prescribed.perDay != null && expected.mode) return false;
  if (expected.mode && prescribed.mode !== expected.mode) return false;
  if (!expected.mode && prescribed.mode === "continuous") return false;
  return !(expected.route && prescribed.route && expected.route !== prescribed.route);
}

/** Senza elenco, qualunque posologia è accettata. */
export function posologyIsAccepted(
  prescribed: string | null | undefined,
  validDosages: readonly string[] | null | undefined,
): boolean {
  if (!validDosages || validDosages.length === 0) return true;
  const text = normalizePosology(prescribed);
  if (!text) return false;
  if (validDosages.some((dose) => normalizePosology(dose) === text)) return true;
  const parsed = parsePosology(text);
  return validDosages.some((dose) => satisfies(parsed, parsePosology(dose)));
}
