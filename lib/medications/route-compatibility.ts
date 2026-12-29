/**
 * Formulazione, via e posologia devono stare insieme: una compressa non si dà in vena.
 * Stessa regola nel ricettario e sul server.
 */
import type { AdministrationRoute } from "@/lib/simulator/prescription-trace";

type FormKind = "oral_solid" | "oral_liquid" | "sublingual" | "injectable" | "infusion" | "inhaled" | "patch" | "rectal" | "topical";

/** L'ordine conta: "capsule per inalazione" e "sospensione orale" vanno lette prima della forma generica. */
const FORM_RULES: ReadonlyArray<readonly [RegExp, FormKind]> = [
  [/inala|nebulizz|aerosol/i, "inhaled"],
  [/cerott|transderm/i, "patch"],
  [/suppost|rettal|clisma|microclism/i, "rectal"],
  [/crema|pomata|unguento|\bgel\b|collirio|cutane|intrapleur/i, "topical"],
  [/sublingual|orosolubil|orodispers/i, "sublingual"],
  [/compress|capsul|\bcpr\b|\bcps\b/i, "oral_solid"],
  [/oral[ei]|sciropp|gocce|bustin|granulat/i, "oral_liquid"],
  [/fial|flaconcin|siring|penna|iniettabil/i, "injectable"],
  [/flacon|sacca|infusion/i, "infusion"],
];

const ROUTES_BY_KIND: Record<FormKind, readonly AdministrationRoute[]> = {
  oral_solid: ["orale"],
  oral_liquid: ["orale"],
  sublingual: ["sublinguale", "orale"],
  injectable: ["endovenosa", "intramuscolare", "sottocutanea"],
  infusion: ["endovenosa"],
  inhaled: ["inalatoria"],
  patch: ["transdermica"],
  rectal: ["rettale"],
  topical: ["topica"],
};

const ALL_ROUTES: readonly AdministrationRoute[] = [
  "orale",
  "endovenosa",
  "intramuscolare",
  "sottocutanea",
  "inalatoria",
  "sublinguale",
  "transdermica",
  "rettale",
  "topica",
];

function formKind(dosageForm: string): FormKind | null {
  return FORM_RULES.find(([pattern]) => pattern.test(dosageForm))?.[1] ?? null;
}

/** Vie possibili per una formulazione. Una formulazione non riconosciuta non viene limitata. */
export function allowedRoutes(dosageForm: string): readonly AdministrationRoute[] {
  const kind = formKind(dosageForm);
  return kind ? ROUTES_BY_KIND[kind] : ALL_ROUTES;
}

/** Vale sia per le voci del menù sia per la posologia scritta a mano. */
export function isPosologyCompatible(params: {
  dosageForm: string;
  route: AdministrationRoute;
  posology: string;
}): boolean {
  const kind = formKind(params.dosageForm);
  const text = params.posology;
  const injected = ["endovenosa", "intramuscolare", "sottocutanea"].includes(params.route);
  if (/\bfial[ae]\b/i.test(text) && (kind ? kind !== "injectable" && kind !== "inhaled" : !injected)) return false;
  if (/\b(?:cpr|cps|compress[ae]|capsul[ae])\b/i.test(text)) {
    if (kind ? kind !== "oral_solid" && kind !== "sublingual" : injected) return false;
  }
  if (/\be\.?v\b|\bendoven/i.test(text) && params.route !== "endovenosa") return false;
  if (/\bi\.?m\b|\bintramusc/i.test(text) && params.route !== "intramuscolare") return false;
  if (/\bs\.?c\b|\bsottocut/i.test(text) && params.route !== "sottocutanea") return false;
  if (/\bper os\b|\bvia orale\b/i.test(text) && params.route !== "orale") return false;
  if (/\binfusione\b/i.test(text) && params.route !== "endovenosa" && params.route !== "sottocutanea") return false;
  return true;
}

/** Messaggio per il medico se la combinazione è impossibile, altrimenti `null`. */
export function prescriptionConflict(params: {
  dosageForm: string;
  route: AdministrationRoute;
  posology: string;
}): string | null {
  const routes = allowedRoutes(params.dosageForm);
  if (!routes.includes(params.route)) {
    return `«${params.dosageForm}» non si somministra per via ${params.route}. Vie possibili: ${routes.join(", ")}.`;
  }
  if (!isPosologyCompatible(params)) {
    return `La posologia «${params.posology}» non corrisponde a «${params.dosageForm}» per via ${params.route}.`;
  }
  return null;
}
