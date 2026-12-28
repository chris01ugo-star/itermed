/** Quali estratti arrivano ai valutatori, e con quale nome di fonte vengono mostrati. */

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

/** Elenchi di riferimenti e indici: nominano l'argomento, ma non contengono raccomandazioni. */
export function isBibliographicChunk(content: string): boolean {
  const text = content.trim();
  if (!text) return true;
  const per1000 = 1000 / Math.max(400, text.length);

  const references =
    count(text, /\bdoi\b|\b10\.\d{4,9}\//gi) +
    count(text, /\bet al\b/gi) +
    // "2021;42:3599–3726": anno, volume e pagine.
    count(text, /\b(?:19|20)\d{2}\s*;\s*\d+/g) +
    // "123. Rossi A, Bianchi B,": voce numerata con cognome e iniziali.
    count(text, /(?:^|\s)\d{1,4}\.\s*\p{Lu}[\p{L}'’-]+\s+\p{Lu}{1,3}\s*[,.]/gu);
  if (references >= 3 && references * per1000 >= 4) return true;

  // Indice: titoli seguiti da puntini e numero di pagina.
  const indexLines = count(text, /(?:\.\s?){4,}\s*\d{1,4}\b/g);
  return indexLines >= 3 && indexLines * per1000 >= 3;
}

type Topic = {
  /** Come compare nel titolo di un documento. */
  document: RegExp;
  /** Come compare nella diagnosi o nel titolo di un caso. */
  condition: RegExp;
  label: string;
};

const TOPICS: readonly Topic[] = [
  {
    label: "Sindromi coronariche acute",
    document: /\bacs\b|acute coronary|coronarich\w* acut|\bstemi\b|infart/i,
    condition: /n?stemi\b|infart|coronar|\bsca\b|angina/i,
  },
  {
    label: "Sindromi coronariche croniche",
    document: /chronic coronary|coronarich\w* cronic/i,
    condition: /n?stemi\b|infart|coronar|\bsca\b|angina|cardiopatia ischemica/i,
  },
  {
    label: "Scompenso cardiaco",
    document: /heart failure|scompenso cardiac|insufficienza cardiac/i,
    condition: /scompenso cardiac|scompenso acut|insufficienza cardiac|edema polmonare|heart failure|shock cardiogen/i,
  },
  {
    label: "Cardiomiopatie",
    document: /cardiomyopath|cardiomiopat/i,
    condition: /cardiomiopat|takotsubo|cardiomyopath/i,
  },
  {
    label: "Fibrillazione atriale",
    document: /atrial fibrillation|fibrillazione atrial/i,
    condition: /fibrillazione atrial|flutter|\bfa\b/i,
  },
  {
    label: "Aritmie ventricolari",
    document: /ventricular arrhythm|aritmie ventricolar/i,
    condition: /tachicardia ventricolar|fibrillazione ventricolar|aritmi|qt lungo|brugada|arresto cardiac/i,
  },
  {
    label: "Embolia polmonare",
    document: /pulmonary embolism|embolia polmonar/i,
    condition: /embolia|tromboembol|trombosi venos|\btvp\b|\bep\b/i,
  },
  {
    label: "Ipertensione polmonare",
    document: /pulmonary hypertension|ipertensione polmonar/i,
    condition: /ipertensione polmonar|cuore polmonare/i,
  },
  {
    label: "Ipertensione arteriosa",
    document: /(?<!pulmonary )(?<!portal )\bhypertension\b|ipertensione arterios/i,
    condition: /ipertensi|ipertension arter/i,
  },
  {
    label: "Endocardite",
    document: /endocardit/i,
    condition: /endocardit/i,
  },
  {
    label: "Malattie dell'aorta e delle arterie periferiche",
    document: /aortic|peripheral (?:arterial )?disease|dissezione aort|aneurisma/i,
    condition: /aort|aneurism|dissezion|arteriopati|ischemia acuta d|ischemia dell'arto/i,
  },
  {
    label: "Sincope",
    document: /syncope|sincope/i,
    condition: /sincop|perdita di coscienza|lipotimi/i,
  },
  {
    label: "Malattie cardiovascolari in gravidanza",
    document: /pregnancy cardiovascular|cardiovascolar\w* in gravidanza/i,
    condition: /gravid|gestan|preeclamps|puerper|partum/i,
  },
  { label: "Asma", document: /\basthma\b|\bgina\b|\basma\b/i, condition: /\basma|broncospasm/i },
  { label: "BPCO", document: /\bcopd\b|\bgold\b|\bbpco\b/i, condition: /\bbpco\b|broncopneumopati|enfisema/i },
  {
    label: "Polmonite",
    document: /pneumonia|polmonit/i,
    condition: /polmonit|insufficienza respirator|sepsi/i,
  },
  { label: "Sepsi", document: /sepsis|\bsepsi\b/i, condition: /sepsi|settic|shock/i },
];

/**
 * Un documento dedicato a un'altra patologia non entra nella valutazione.
 * Nel dubbio resta: se il titolo o il caso non sono riconosciuti, decide la somiglianza semantica.
 */
export function isOffTopicSource(title: string, caseTopic: string | null | undefined): boolean {
  const condition = caseTopic?.trim();
  if (!condition || !TOPICS.some((topic) => topic.condition.test(condition))) return false;
  const readable = title.replace(/_/g, " ");
  const topics = TOPICS.filter((topic) => topic.document.test(readable));
  return topics.length > 0 && !topics.some((topic) => topic.condition.test(condition));
}

/** Esclude bibliografie, indici e documenti fuori tema. L'ordine per pertinenza resta quello del recupero. */
export function selectRelevantChunks<T extends { title: string; content: string }>(
  chunks: readonly T[],
  caseTopic: string | null | undefined,
  limit: number,
): T[] {
  return chunks
    .filter((chunk) => !isBibliographicChunk(chunk.content) && !isOffTopicSource(chunk.title, caseTopic))
    .slice(0, limit);
}

const SOCIETIES = /\b(?:ESC(?:[ /]ERS)?|ERS(?:[ /]ATS)?|ATS(?:[ /](?:ERS|IDSA))?|BTS|EASL|ESMO|ESGE|ACG|AHA|GINA|GOLD|AIOM|KDIGO|IDSA|SIN|ADA|EULAR|ECCO|IAP APA)\b/;

const TITLE_OVERRIDES: ReadonlyArray<readonly [RegExp, string]> = [
  [/nomenclatore.*(?:tariffario|specialistica)/i, "Nomenclatore tariffario della specialistica ambulatoriale"],
  [/legge 219 2017/i, "Legge 219/2017 – Consenso informato"],
  [/gelli/i, "Legge 24/2017 (Gelli-Bianco)"],
  [/codice.{0,3}deontologia.{0,3}medica/i, "Codice di deontologia medica"],
];

/** Dal nome del file al titolo da mostrare. I titoli già leggibili restano come sono. */
export function formatSourceTitle(raw: string): string {
  const unprefixed = raw.trim().replace(/^\[[A-Z]+\]\s*/, "").replace(/^Rif\.\s+(?=\S+\.(?:pdf|docx?|md|txt)\b)/i, "");
  // "2014-Codice.pdf - Art. 13 (Prescrizione)": il nome del file, poi il punto citato.
  const cited = /^(\S+\.(?:pdf|docx?|md|txt))\s*(?:[-–]\s*)?(\S.*)$/i.exec(unprefixed);
  if (cited) {
    const detail = cited[2]!;
    return `${formatSourceTitle(cited[1]!)}${detail.startsWith("(") ? " " : ", "}${detail}`;
  }
  const isFileName = /_|\.(?:pdf|docx?|md|txt)$/i.test(unprefixed) || /^[\w]+(?:-[\w]+){2,}$/.test(unprefixed);
  if (!isFileName) return unprefixed;

  const clean = unprefixed
    .replace(/\.(?:pdf|docx?|md|txt)$/i, "")
    .replace(/_+/g, " ")
    // "2023-ESC-Linee-guida": i trattini separano le parole solo se il nome non ha spazi.
    .replace(/^\S+$/, (name) => name.replace(/-+/g, " "))
    .replace(/^\d{1,3}\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  const override = TITLE_OVERRIDES.find(([pattern]) => pattern.test(clean));
  if (override) return override[1];

  const society = SOCIETIES.exec(clean)?.[0].replace(" ", "/");
  const year = /\b(?:19|20)\d{2}\b/.exec(clean)?.[0];
  if (society && /guideline|linee guida/i.test(clean)) {
    const topic =
      TOPICS.find((item) => item.document.test(clean))?.label ??
      clean
        .replace(SOCIETIES, "")
        .replace(/\b(?:19|20)\d{2}\b|\bguidelines?\b|\blinee guida(?: per la gestione dell[ae])?\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
    return [`Linee guida ${society}${year ? ` ${year}` : ""}`, topic].filter(Boolean).join(" – ");
  }
  // "neurobiologia empatia clinica" → iniziale maiuscola, sigle invariate.
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}
