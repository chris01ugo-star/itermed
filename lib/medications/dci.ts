/**
 * Visible ricettario labels are Italian DCI only.
 * Former commercial names stay in search aliases and in this lookup so an
 * older session row still renders as the active ingredient.
 */

const BRAND_TO_DCI: Record<string, string> = {
  lasix: "Furosemide",
  "lasix fiale": "Furosemide",
  pantorc: "Pantoprazolo",
  peptazol: "Pantoprazolo",
  "pantorc/peptazol": "Pantoprazolo",
  "pantoprazolo sandoz": "Pantoprazolo",
  augmentin: "Amoxicillina/Acido clavulanico",
  eliquis: "Apixaban",
  rocefin: "Ceftriaxone",
  cardioaspirin: "Acido acetilsalicilico",
  cardioaspirina: "Acido acetilsalicilico",
  aspirina: "Acido acetilsalicilico",
  plavix: "Clopidogrel",
  brilique: "Ticagrelor",
  clexane: "Enoxaparina sodica",
  cordarone: "Amiodarone",
  "cordarone ev": "Amiodarone",
  concor: "Bisoprololo",
  "bisoprololo eg": "Bisoprololo",
  norvasc: "Amlodipina",
  enapren: "Enalapril",
  aldactone: "Spironolattone",
  lanoxin: "Digossina",
  seloken: "Metoprololo",
  xarelto: "Rivaroxaban",
  lixiana: "Edoxaban",
  pradaxa: "Dabigatran",
  coumadin: "Warfarin",
  sintrom: "Acenocumarolo",
  ventolin: "Salbutamolo",
  broncovaleas: "Salbutamolo",
  foster: "Beclometasone/Formoterolo",
  spiriva: "Tiotropio",
  "seretide diskus": "Salmeterolo/Fluticasone",
  seretide: "Salmeterolo/Fluticasone",
  deltacortene: "Prednisone",
  tavanic: "Levofloxacina",
  zitromax: "Azitromicina",
  antra: "Omeprazolo",
  nexium: "Esomeprazolo",
  normix: "Rifaximina",
  plasil: "Metoclopramide",
  flagyl: "Metronidazolo",
  laevolac: "Lattulosio",
  gaviscon: "Sodio alginato / Sodio bicarbonato",
  pentasa: "Mesalazina",
  toradol: "Ketorolac",
  "isoptin ev": "Verapamil",
  isoptin: "Verapamil",
  glucagen: "Glucagone",
  solumedrol: "Metilprednisolone",
  urbason: "Metilprednisolone",
  soldesam: "Desametasone",
  buscopan: "Scopolamina butilbromuro",
  tachipirina: "Paracetamolo",
  brufen: "Ibuprofene",
  voltaren: "Diclofenac",
  aulin: "Nimesulide",
  fentanest: "Fentanil",
  contramal: "Tramadolo",
  narcan: "Naloxone",
  venitrin: "Nitroglicerina",
  atrovent: "Ipratropio bromuro",
  zofran: "Ondansetron",
  imodium: "Loperamide",
  movicol: "Macrogol",
  valium: "Diazepam",
  tavor: "Lorazepam",
  ipnovel: "Midazolam",
  anexate: "Flumazenil",
  tazocin: "Piperacillina/Tazobactam",
  "soluzione fisiologica 0.9%": "Sodio cloruro 0,9%",
  "soluzione fisiologica 0,9%": "Sodio cloruro 0,9%",
  "soluzione fisiologica": "Sodio cloruro 0,9%",
  "sodio cloruro": "Sodio cloruro 0,9%",
  "glucosata 5%": "Glucosio 5%",
  glucosata: "Glucosio 5%",
  glucosio: "Glucosio 5%",
  actrapid: "Insulina umana regolare",
  "insulina umana": "Insulina umana regolare",
  zoloft: "Sertralina",
  cipralex: "Escitalopram",
  zyprexa: "Olanzapina",
  seroquel: "Quetiapina",
  risperdal: "Risperidone",
  serenase: "Aloperidolo",
  carbolithium: "Litio carbonato",
  depakin: "Valproato di sodio",
  benerva: "Tiamina",
  dantrium: "Dantrolene",
  parlodel: "Bromocriptina",
  inderal: "Propranololo",
  xanax: "Alprazolam",
  "noradrenalina tartrato": "Noradrenalina",
  "atropina solfato": "Atropina",
  "morfina cloridrato": "Morfina",
  "colecalciferolo (vitamina d)": "Colecalciferolo",
};

function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** DCI shown in the ricettario, chart, session, and debrief. */
export function visibleMedicationName(
  commercialName: string | null | undefined,
  activeIngredient: string | null | undefined,
): string {
  const ingredient = (activeIngredient ?? "").trim();
  if (ingredient) {
    const mappedIngredient = BRAND_TO_DCI[fold(ingredient)];
    return mappedIngredient ?? ingredient;
  }
  const commercial = (commercialName ?? "").trim();
  if (!commercial) return "";
  return BRAND_TO_DCI[fold(commercial)] ?? commercial;
}

export function commercialBrandNames(): string[] {
  return Object.keys(BRAND_TO_DCI);
}

export function dciForBrand(name: string | null | undefined): string | null {
  const key = fold(name ?? "");
  if (!key) return null;
  return BRAND_TO_DCI[key] ?? null;
}

/** Expand a stored label so matching still works if an old row kept a brand. */
export function expandMedicationSearchText(
  commercialName: string | null | undefined,
  activeIngredient: string | null | undefined,
): string {
  const visible = visibleMedicationName(commercialName, activeIngredient);
  return [commercialName, activeIngredient, visible].filter(Boolean).join(" ");
}
