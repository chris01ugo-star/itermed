/**
 * Category 6: the opening title/triage and the patient voice must name the same
 * presenting symptom. Clinical synonyms count as the same symptom.
 */

export type SymptomFamily =
  | "chestPain"
  | "dyspnea"
  | "palpitations"
  | "syncope"
  | "headache"
  | "abdominalPain"
  | "legPain"
  | "fever";

const FAMILY_AFFIRM: Record<SymptomFamily, RegExp> = {
  chestPain:
    /dolore[^.]{0,48}(?:petto|torac|stern)|male al petto|fa male il petto|oppression[ei](?: toracica| al petto)?|peso (?:oppressivo )?(?:al petto|dietro lo sterno|sul petto)|morsa al petto|bruciore (?:al petto|retrosternale)|fastidio al petto/i,
  dyspnea:
    /dispnea|affanno|fiato corto|mancanza d['’]aria|difficolt[aà] a respirare|fame d['’]aria|ortopnea|respiro affannoso/i,
  palpitations: /palpitazion|cardiopalmo|cuore (?:che )?batt|battito (?:cardiaco )?(?:molto )?(?:veloce|forte|irregolare|accelerato)|tachicard/i,
  syncope: /sincope|svenut|perso conoscenza|perdita di coscienza|lipotimia/i,
  headache: /mal di testa|cefalea/i,
  abdominalPain: /dolore addominale|mal di pancia|dolore all['’]addome/i,
  legPain: /dolore[^.]{0,36}(?:gamba|polpacc)|claudicatio|gamba (?:sinistra |destra )?(?:fredda|dolente)/i,
  fever: /febbre|temperatura alta/i,
};

const FAMILY_DENY: Record<SymptomFamily, RegExp> = {
  chestPain:
    /non (?:ho|hai|ha|descrivi|descrivere) (?:mai )?(?:avuto )?(?:un )?dolore(?: toracico| al petto)?|nega(?:re)? (?:il )?dolore(?: toracico| al petto)?|senza dolore(?: toracico| al petto)?|non ho mai avuto dolori al petto|non descrivere un dolore toracico/i,
  dyspnea: /non (?:ho|ha) (?:difficolt[aà] a respirare|dispnea|affanno)|nega(?:re)? dispnea|senza dispnea|non mi manca il fiato/i,
  palpitations: /non (?:ho|ha) palpitazion|senza palpitazion/i,
  syncope: /non (?:sono|è) svenut|senza sincope|non ho perso conoscenza/i,
  headache: /non (?:ho|ha) mal di testa|senza cefalea/i,
  abdominalPain: /non (?:ho|ha) dolore addominale|senza dolore addominale/i,
  legPain: /non (?:ho|ha) dolore (?:alla gamba|ai polpacci)/i,
  fever: /non (?:ho|ha) febbre|senza febbre|apiressia/i,
};

export type CoherenceIssue = {
  code: string;
  detail: string;
};

function negatedAround(text: string, index: number): boolean {
  const window = text.slice(Math.max(0, index - 42), index).toLowerCase();
  return /\b(non|senza|nessun[oa]?|nega(?:re)?|mai)\b/.test(window);
}

function familiesIn(text: string, patterns: Record<SymptomFamily, RegExp>): SymptomFamily[] {
  return (Object.keys(patterns) as SymptomFamily[]).filter((family) => {
    const re = new RegExp(patterns[family].source, patterns[family].flags.includes("g") ? patterns[family].flags : `${patterns[family].flags}g`);
    let match: RegExpExecArray | null;
    while ((match = re.exec(text))) {
      if (!negatedAround(text, match.index)) return true;
    }
    return false;
  });
}

export function titlePromptCoherenceIssues(input: {
  title: string;
  presentation?: string | null;
  description?: string | null;
  patientPrompt?: string | null;
}): CoherenceIssue[] {
  const title = input.title?.trim() ?? "";
  const triage = [input.presentation, input.description].filter(Boolean).join("\n");
  const voice = input.patientPrompt?.trim() ?? "";
  if (!title || !voice) return [];

  const issues: CoherenceIssue[] = [];
  const titleFamilies = familiesIn(title, FAMILY_AFFIRM);
  const triageFamilies = familiesIn(triage, FAMILY_AFFIRM);
  const voiceFamilies = new Set(familiesIn(voice, FAMILY_AFFIRM));
  const voiceDenied = new Set(familiesIn(voice, FAMILY_DENY));

  for (const family of titleFamilies) {
    if (voiceDenied.has(family) && !voiceFamilies.has(family)) {
      issues.push({
        code: "title_symptom_denied_by_patient",
        detail: `Il titolo dichiara ${family} ma il patientPrompt lo nega o vieta di descriverlo`,
      });
      continue;
    }
    if (!voiceFamilies.has(family)) {
      issues.push({
        code: "title_symptom_missing_in_prompt",
        detail: `Il titolo dichiara ${family} ma il patientPrompt non lo racconta, nemmeno con un sinonimo`,
      });
    }
  }

  for (const family of triageFamilies) {
    if (titleFamilies.includes(family)) continue;
    if (voiceDenied.has(family) && !voiceFamilies.has(family)) {
      issues.push({
        code: "triage_symptom_denied_by_patient",
        detail: `Il triage dichiara ${family} ma il patientPrompt lo nega`,
      });
    }
  }

  return issues;
}
