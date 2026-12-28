/**
 * Comandi di emergenza che lo studente esegue dal pannello "Emergenza".
 * Unica fonte per interfaccia, registro della sessione e motore di valutazione.
 */
export type EmergencyCommand = {
  id: string;
  label: string;
  hint: string;
  group: "resuscitation" | "procedure";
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
    hint: "Pervietà, O₂, ventilazione, intubazione",
    group: "resuscitation",
    performed: "Vie aeree gestite, ossigeno in corso.",
  },
  {
    id: "ventilazione-non-invasiva",
    label: "CPAP / NIV",
    hint: "Ventilazione non invasiva",
    group: "procedure",
    performed: "Ventilazione non invasiva avviata.",
  },
  {
    id: "cardioversione",
    label: "Cardioversione",
    hint: "Shock sincronizzato",
    group: "procedure",
    performed: "Shock sincronizzato erogato.",
  },
  {
    id: "pacing",
    label: "Pacing",
    hint: "Stimolazione temporanea",
    group: "procedure",
    performed: "Stimolazione temporanea avviata.",
  },
  {
    id: "decompressione-toracica",
    label: "Decompressione toracica",
    hint: "Ago o toracostomia",
    group: "procedure",
    performed: "Decompressione toracica eseguita.",
  },
  {
    id: "pericardiocentesi",
    label: "Pericardiocentesi",
    hint: "Drenaggio pericardico",
    group: "procedure",
    performed: "Pericardiocentesi eseguita.",
  },
  {
    id: "controllo-emorragia",
    label: "Controllo dell'emorragia",
    hint: "Compressione, laccio, cintura pelvica",
    group: "procedure",
    performed: "Emorragia trattata con compressione e presidi esterni.",
  },
  {
    id: "immobilizzazione-spinale",
    label: "Immobilizzazione spinale",
    hint: "Collare e allineamento",
    group: "procedure",
    performed: "Immobilizzazione spinale mantenuta.",
  },
  {
    id: "rimozione-cvc",
    label: "Rimozione del catetere venoso",
    hint: "Controllo della fonte",
    group: "procedure",
    performed: "Catetere venoso centrale rimosso.",
  },
  {
    id: "sbrigliamento",
    label: "Sbrigliamento chirurgico",
    hint: "Attivazione della sala operatoria",
    group: "procedure",
    performed: "Sbrigliamento chirurgico urgente attivato.",
  },
  {
    id: "ecls",
    label: "Centro ECLS",
    hint: "Attivazione e trasferimento",
    group: "procedure",
    performed: "Centro ECLS attivato, trasferimento avviato.",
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
