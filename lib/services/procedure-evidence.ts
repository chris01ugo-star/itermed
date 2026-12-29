/**
 * Prove di una procedura: il comando registrato, oppure le parole del medico.
 * Unica fonte per killer rules e azioni obbligatorie.
 */
import { mentionsAffirmatively } from "@/lib/clinical/negation";
import { canonicalExamId } from "@/lib/exam-aliases";
import { findEmergencyCommand } from "@/lib/simulator/emergency-commands";

const VENTILATION = ["ventilazione-non-invasiva", "intubazione"];
const OXYGEN = ["ossigenoterapia", "vie-aeree", ...VENTILATION];

/**
 * Etichetta della regola `fatalIfOmitted` (la prima voce del gruppo) → comandi che la soddisfano.
 * Per queste regole l'id del comando non viene letto come testo: "decompressione-toracica" non
 * deve valere come decompressione midollare. Una lista vuota dice che nessun comando basta.
 * Le regole assenti dalla tabella restano sul testo.
 */
export const KILLER_RULE_PROCEDURES: Readonly<Record<string, readonly string[]>> = {
  "ossigeno o supporto ventilatorio": OXYGEN,
  "ossigeno ad alti flussi o ventilazione": OXYGEN,
  "ventilazione non invasiva o invasiva": VENTILATION,
  "naloxone o supporto ventilatorio": ["vie-aeree", ...VENTILATION],
  "decompressione toracica": ["decompressione-toracica", "drenaggio-pleurico"],
  "riperfusione urgente (pci primaria)": ["emodinamica-pci"],
  "pacing o pacemaker": ["pacing", "impianto-pacemaker"],
  pericardiocentesi: ["pericardiocentesi"],
  "cardioversione elettrica": ["cardioversione", "defibrillazione"],
  "interruzione della tachicardia ventricolare": ["cardioversione"],
  "imaging aortico urgente o cardiochirurgia": ["cardiochirurgia"],
  "imaging urgente dell'aorta o chirurgia vascolare": ["chirurgia-vascolare"],
  "eparina o rivascolarizzazione urgente dell'arto": ["chirurgia-vascolare"],
  "riperfusione (trombolisi o embolectomia)": [],
  "riperfusione dell'ictus": ["trombectomia-meccanica"],
  "riperfusione dell'occlusione m1": ["trombectomia-meccanica"],
  "trombectomia meccanica": ["trombectomia-meccanica"],
  "decompressione biliare urgente": ["ercp"],
  "decompressione midollare urgente": ["decompressione-midollare", "radioterapia-urgente"],
  "controllo dell'emorragia esterna": ["controllo-emorragia"],
  sbrigliament: ["sbrigliamento", "chirurgia-urgente"],
  rimozione: ["rimozione-cvc"],
};

/** `null` se la regola non ha comandi censiti: in quel caso decide solo il testo. */
export function proceduresForRule(ruleLabel: string): readonly string[] | null {
  return KILLER_RULE_PROCEDURES[ruleLabel.trim().toLowerCase()] ?? null;
}

/**
 * Parole che valgono come il comando nei casi che lo chiedono tra le azioni obbligatorie.
 * RCP e shock restano fuori: in arresto conta solo ciò che è stato eseguito.
 */
const PROCEDURE_TERMS: Readonly<Record<string, readonly string[]>> = {
  "drenaggio-pleurico": ["drenaggio", "drenare", "dreno", "dreni", "tubo toracic", "tubo pleuric", "toracostomia"],
  endoarteriectomia: ["endoarteriectom", "endoarterectom", "tromboendoarteriectom"],
  toracoscopia: ["toracoscop", "pleuroscop", "vats"],
};

/** Procedure obbligatorie del caso che il medico ha disposto a parole, senza premere il comando. */
export function narratedProcedureIds(
  mandatoryExams: ReadonlyArray<{ examId: string }> | null | undefined,
  narrativeText: string,
): string[] {
  return (mandatoryExams ?? [])
    .map((exam) => canonicalExamId(exam.examId))
    .filter((id) => (PROCEDURE_TERMS[id] ?? []).some((term) => mentionsAffirmatively(narrativeText, term)));
}

/** Gli id dei soli comandi al letto, esclusi gli esami del catalogo. */
export function isBedsideCommand(id: string): boolean {
  return findEmergencyCommand(id) !== null;
}
