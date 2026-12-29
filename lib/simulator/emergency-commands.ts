/**
 * Comandi che lo studente esegue al letto: rianimazione (pannello "Emergenza") e procedure
 * specialistiche (pannello "Procedure e attivazioni"). Gli id non cambiano: sono nel registro.
 * Unica fonte per interfaccia, registro della sessione e motore di valutazione.
 */
export type ProcedureCategory = "respiro" | "cuore" | "neuro" | "addome" | "altro";

export const PROCEDURE_CATEGORIES: ReadonlyArray<{ id: ProcedureCategory; label: string }> = [
  { id: "respiro", label: "Respiro e torace" },
  { id: "cuore", label: "Cuore e vasi" },
  { id: "neuro", label: "Neurologia e colonna" },
  { id: "addome", label: "Addome e chirurgia" },
  { id: "altro", label: "Altre procedure" },
];

export type EmergencyCommand = {
  id: string;
  label: string;
  hint: string;
  group: "resuscitation" | "procedure";
  /** Sezione del pannello "Procedure e attivazioni". Solo per `group: "procedure"`. */
  category?: ProcedureCategory;
  /** Testo registrato quando il caso non ha un reperto proprio. Non anticipa l'esito. */
  performed: string;
};

export const EMERGENCY_COMMANDS = [
  {
    id: "monitor",
    label: "Monitor multiparametrico",
    hint: "Ritmo, SpO₂, pressione, temperatura",
    group: "resuscitation",
    performed: "Monitor collegato.",
  },
  {
    id: "polso",
    label: "Controllo del polso",
    hint: "Polso centrale e respiro",
    group: "resuscitation",
    performed: "Polso centrale controllato.",
  },
  {
    id: "rcp",
    label: "RCP",
    hint: "Compressioni toraciche e ventilazioni",
    group: "resuscitation",
    performed: "RCP eseguita: compressioni toraciche con interruzioni minime.",
  },
  {
    id: "defibrillazione",
    label: "Defibrillazione",
    hint: "Shock non sincronizzato",
    group: "resuscitation",
    performed: "Shock erogato. Riprendere subito le compressioni.",
  },
  {
    id: "vie-aeree",
    label: "Vie aeree e ossigeno",
    hint: "Pervietà, O₂, pallone e maschera",
    group: "resuscitation",
    performed: "Vie aeree gestite, ossigeno in corso.",
  },
  {
    id: "ossigenoterapia",
    label: "Ossigenoterapia",
    hint: "Cannule, maschera, alti flussi",
    group: "procedure",
    category: "respiro",
    performed: "Ossigenoterapia avviata.",
  },
  {
    id: "ventilazione-non-invasiva",
    label: "CPAP / NIV",
    hint: "Ventilazione non invasiva",
    group: "procedure",
    category: "respiro",
    performed: "Ventilazione non invasiva avviata.",
  },
  {
    id: "intubazione",
    label: "Intubazione e ventilazione invasiva",
    hint: "Intubazione orotracheale",
    group: "procedure",
    category: "respiro",
    performed: "Intubazione eseguita, ventilazione invasiva avviata.",
  },
  {
    id: "decompressione-toracica",
    label: "Decompressione toracica",
    hint: "Ago o toracostomia",
    group: "procedure",
    category: "respiro",
    performed: "Decompressione toracica eseguita.",
  },
  {
    id: "drenaggio-pleurico",
    label: "Drenaggio pleurico",
    hint: "Tubo toracico, guida ecografica",
    group: "procedure",
    category: "respiro",
    performed: "Drenaggio pleurico posizionato.",
  },
  {
    id: "toracoscopia",
    label: "Toracoscopia",
    hint: "Pneumologia interventistica o chirurgia toracica",
    group: "procedure",
    category: "respiro",
    performed: "Toracoscopia richiesta e programmata.",
  },
  {
    id: "emodinamica-pci",
    label: "Emodinamica / PCI",
    hint: "Attivazione della sala, angioplastica",
    group: "procedure",
    category: "cuore",
    performed: "Sala di emodinamica attivata per la PCI.",
  },
  {
    id: "cardioversione",
    label: "Cardioversione",
    hint: "Shock sincronizzato",
    group: "procedure",
    category: "cuore",
    performed: "Shock sincronizzato erogato.",
  },
  {
    id: "pacing",
    label: "Pacing",
    hint: "Stimolazione temporanea",
    group: "procedure",
    category: "cuore",
    performed: "Stimolazione temporanea avviata.",
  },
  {
    id: "impianto-pacemaker",
    label: "Impianto di pacemaker",
    hint: "Attivazione dell'elettrofisiologia",
    group: "procedure",
    category: "cuore",
    performed: "Elettrofisiologia attivata per l'impianto di pacemaker.",
  },
  {
    id: "pericardiocentesi",
    label: "Pericardiocentesi",
    hint: "Drenaggio pericardico",
    group: "procedure",
    category: "cuore",
    performed: "Pericardiocentesi eseguita.",
  },
  {
    id: "cardiochirurgia",
    label: "Cardiochirurgia",
    hint: "Attivazione urgente",
    group: "procedure",
    category: "cuore",
    performed: "Cardiochirurgia attivata.",
  },
  {
    id: "chirurgia-vascolare",
    label: "Chirurgia vascolare",
    hint: "Attivazione urgente, aorta e arti",
    group: "procedure",
    category: "cuore",
    performed: "Chirurgia vascolare attivata.",
  },
  {
    id: "stent-cava",
    label: "Stent della vena cava",
    hint: "Radiologia interventistica",
    group: "procedure",
    category: "cuore",
    performed: "Radiologia interventistica attivata per lo stent della vena cava.",
  },
  {
    id: "ecls",
    label: "Centro ECLS",
    hint: "Attivazione e trasferimento",
    group: "procedure",
    category: "cuore",
    performed: "Centro ECLS attivato, trasferimento avviato.",
  },
  {
    id: "trombectomia-meccanica",
    label: "Trombectomia meccanica",
    hint: "Attivazione della neurointerventistica",
    group: "procedure",
    category: "neuro",
    performed: "Neurointerventistica attivata per la trombectomia meccanica.",
  },
  {
    id: "endoarteriectomia",
    label: "Endoarteriectomia carotidea",
    hint: "Chirurgia della carotide",
    group: "procedure",
    category: "neuro",
    performed: "Endoarteriectomia carotidea richiesta e programmata.",
  },
  {
    id: "decompressione-midollare",
    label: "Decompressione midollare",
    hint: "Neurochirurgia o chirurgia spinale",
    group: "procedure",
    category: "neuro",
    performed: "Chirurgia spinale attivata per la decompressione midollare.",
  },
  {
    id: "immobilizzazione-spinale",
    label: "Immobilizzazione spinale",
    hint: "Collare e allineamento",
    group: "procedure",
    category: "neuro",
    performed: "Immobilizzazione spinale mantenuta.",
  },
  {
    id: "elettroconvulsivante",
    label: "Terapia elettroconvulsivante",
    hint: "Psichiatria e anestesia",
    group: "procedure",
    category: "neuro",
    performed: "Terapia elettroconvulsivante richiesta e programmata.",
  },
  {
    id: "ercp",
    label: "ERCP",
    hint: "Drenaggio biliare, sfinterotomia",
    group: "procedure",
    category: "addome",
    performed: "ERCP richiesta all'endoscopia.",
  },
  {
    id: "chirurgia-urgente",
    label: "Chirurgia d'urgenza",
    hint: "Attivazione della sala operatoria",
    group: "procedure",
    category: "addome",
    performed: "Chirurgia d'urgenza attivata.",
  },
  {
    id: "sbrigliamento",
    label: "Sbrigliamento chirurgico",
    hint: "Attivazione della sala operatoria",
    group: "procedure",
    category: "addome",
    performed: "Sbrigliamento chirurgico urgente attivato.",
  },
  {
    id: "controllo-emorragia",
    label: "Controllo dell'emorragia",
    hint: "Compressione, laccio, cintura pelvica",
    group: "procedure",
    category: "altro",
    performed: "Emorragia trattata con compressione e presidi esterni.",
  },
  {
    id: "rimozione-cvc",
    label: "Rimozione del catetere venoso",
    hint: "Controllo della fonte",
    group: "procedure",
    category: "altro",
    performed: "Catetere venoso centrale rimosso.",
  },
  {
    id: "radioterapia-urgente",
    label: "Radioterapia urgente",
    hint: "Attivazione della radioterapia",
    group: "procedure",
    category: "altro",
    performed: "Radioterapia urgente attivata.",
  },
] as const satisfies readonly EmergencyCommand[];

export const EMERGENCY_COMMAND_IDS: readonly string[] = EMERGENCY_COMMANDS.map((command) => command.id);

/** Rilevazioni: contano anche come esame obiettivo. Gli altri comandi sono procedure. */
const ASSESSMENT_IDS = new Set(["monitor", "polso"]);

export function findEmergencyCommand(id: string | null | undefined): EmergencyCommand | null {
  const wanted = (id ?? "").trim().toLowerCase();
  return EMERGENCY_COMMANDS.find((command) => command.id === wanted) ?? null;
}

export function isEmergencyProcedure(id: string): boolean {
  return findEmergencyCommand(id) !== null && !ASSESSMENT_IDS.has(id.trim().toLowerCase());
}

/** Procedure del pannello, divise per sezione. Uguali in ogni caso: non suggeriscono la diagnosi. */
export function proceduresByCategory(): Array<{ id: ProcedureCategory; label: string; commands: EmergencyCommand[] }> {
  const commands: readonly EmergencyCommand[] = EMERGENCY_COMMANDS;
  return PROCEDURE_CATEGORIES.map((category) => ({
    ...category,
    commands: commands.filter((command) => command.group === "procedure" && command.category === category.id),
  }));
}

export const EMERGENCY_MILESTONE_SOURCE = "emergency_command";
const MILESTONE_PREFIX = "emergency_";

export function emergencyMilestoneKey(id: string): string {
  return `${MILESTONE_PREFIX}${id}`;
}

/** Comandi registrati sul server: valgono anche se il client perde lo stato (refresh). */
export function emergencyActionsFromMilestones(
  milestones: ReadonlyArray<{ milestoneKey: string; label?: string | null }>,
): string[] {
  return milestones
    .filter((item) => item.milestoneKey.startsWith(MILESTONE_PREFIX))
    .map((item) => item.milestoneKey.slice(MILESTONE_PREFIX.length))
    .filter((id) => findEmergencyCommand(id) !== null);
}

/** Aggiunge alla traccia i comandi che il server ha registrato e il browser non ha inviato. */
export function mergeEmergencyActions<T extends { id: string; name: string; finding: string }>(
  bedside: readonly T[],
  milestones: ReadonlyArray<{ milestoneKey: string }>,
): Array<{ id: string; name: string; finding: string }> {
  const present = new Set(bedside.map((item) => item.id));
  const missing = emergencyActionsFromMilestones(milestones)
    .filter((id) => !present.has(id))
    .flatMap((id) => {
      const command = findEmergencyCommand(id);
      return command ? [{ id, name: command.label, finding: command.performed }] : [];
    });
  return [...bedside, ...missing];
}
