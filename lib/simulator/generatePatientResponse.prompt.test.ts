/**
 *   npx tsx --test lib/simulator/generatePatientResponse.prompt.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPatientSystemPrompt } from "@/lib/simulator/patient-system-prompt";

describe("patient system prompt", () => {
  it("puts identity and the chart blocks in one short prompt", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "58",
      patientSex: "F",
      chiefComplaint: "Dolore al petto",
      clinicalStory: "Dolore al petto da un'ora",
      vitalSigns: JSON.stringify({ heartRate: 110 }),
      patientStress: 80,
      trueDiagnosis: "STEMI",
      abnormalExams: "(nessuna)",
      clinicalSignsJson: "[]",
      painNrs: 9,
    });

    assert.match(prompt, /PROFILO ANAGRAFICO/);
    assert.match(prompt, /DONNA\/FEMMINA/);
    assert.match(prompt, /femminile/);
    assert.match(prompt, /Dolore al petto da un'ora/);
    assert.match(prompt, /Dolore: 9\/10/);
    assert.match(prompt, /Al primo turno racconta perché sei qui/);
    assert.match(prompt, /Non chiedere al medico cosa vuole sapere/);
    assert.match(prompt, /No, non prendo medicine di solito/);
    assert.match(prompt, /informazioni fornite/);
    assert.match(prompt, /Non inventare farmaci/);
    assert.doesNotMatch(prompt, /Diagnosi da non dire/);
    assert.doesNotMatch(prompt, /STEMI/);
    assert.doesNotMatch(prompt, /sono stanco/);
    assert.doesNotMatch(prompt, /note per il medico/);
    assert.doesNotMatch(prompt, /CLOSED-WORLD/);
    assert.doesNotMatch(prompt, /DIRETTIVA DI SICUREZZA/);
    assert.doesNotMatch(prompt, /Nessun farmaco domiciliare/);
    assert.doesNotMatch(prompt, /<GROUND_TRUTH_CONSTRAINTS>/);
    assert.ok(prompt.indexOf("Dolore al petto da un'ora") >= 0);
    assert.ok(prompt.indexOf("IDENTITÀ E DATI ANAGRAFICI") < prompt.indexOf("ANAMNESI INIZIALE"));
    assert.ok(prompt.indexOf("FASCIA STRESS") > prompt.indexOf("COPIONE E QUADRO DEL PAZIENTE"));
    assert.ok(prompt.indexOf("Parametri attuali:") > prompt.indexOf("COPIONE E QUADRO DEL PAZIENTE"));
  });

  it("keeps the chart story and the script without leaking the full name", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "87",
      patientName: "Ettore Barbieri",
      patientSex: "M",
      chiefComplaint: "Allettamento",
      clinicalStory:
        "Ettore Barbieri, 87 anni, è in reparto da cinque giorni. Bellelli dice di prevenire l'immobilizzazione.",
      vitalSigns: "{}",
      patientStress: 20,
      trueDiagnosis: "Decondizionamento",
      abnormalExams: "Esame obiettivo: eritema sacrale",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript:
        "ROLEPLAY. Sei Ettore Barbieri, 87 anni, lucido. Dici che sei a letto da giorni e ti fa male la schiena.",
    });

    assert.match(prompt, /Nome: E\.B\./);
    assert.doesNotMatch(prompt, /Ettore|Barbieri/);
    assert.match(prompt, /UOMO\/MASCHIO/);
    assert.match(prompt, /Dici che sei a letto da giorni/);
    assert.match(prompt, /in reparto da cinque giorni/);
    assert.doesNotMatch(prompt, /note per il medico/);
    assert.doesNotMatch(prompt, /nota di regia/);
  });

  it("drops the placeholder script and does not treat it as the persona", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "70",
      patientSex: "F",
      chiefComplaint: "Dispnea",
      clinicalStory: "È in reparto per una bronchite.",
      vitalSigns: "{}",
      patientStress: 10,
      trueDiagnosis: "(non definita nel caso)",
      abnormalExams: "(nessuna sensazione fisica esplicitata oltre al copione — non inventare esami)",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript:
        "Paziente in simulazione. Rispondi come paziente, senza diagnosi e senza valori vitali a voce.",
    });

    assert.match(prompt, /bronchite/);
    assert.doesNotMatch(prompt, /non c'è un copione separato/);
    assert.doesNotMatch(prompt, /Paziente in simulazione/);
    assert.doesNotMatch(prompt, /NON inventare un punteggio/);
  });

  it("keeps the hematology script and does not inject the hidden diagnosis", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "57",
      patientName: "Sara",
      patientSex: "F",
      chiefComplaint: "Blasti midollari 28%",
      clinicalStory: "Blasti midollari 28%, nessuna genetica ancora. FLT3, IDH1, IDH2 e NPM1 si cercano.",
      setting: "REPARTO",
      condition: "Sospetta leucemia mieloide acuta, genetica non ancora disponibile",
      presentation: "Qualcuno vuole chiamarla mielodisplasia perché i blasti non sono 30.",
      pastMedicalHistory: "Donna di 57 anni, fit, blasti midollari 28%, emocromo con pancitopenia.",
      redHerrings: ["Midostaurin senza FLT3."],
      anamnesisClues: [
        {
          prompt: "Si può dare midostaurin prima del FLT3?",
          rationale: "Il midostaurin è nella riga FLT3 mutato.",
        },
      ],
      physicalExamSummary: "Pallida, niente sanguinamento maggiore.",
      patientProfile: {
        healthLiteracy: "MEDIUM",
        emotionalState: "ANXIOUS",
        adherence: "FULL",
        lifestyleAndSocial: {
          sleepQuality: "FAIR",
          stressLevel: "HIGH",
          socialSupport: "ADEQUATE",
        },
        communicationStyle: "Accetta il midollo, rifiuta un farmaco scelto a caso.",
      },
      vitalSigns: JSON.stringify({ spo2: 88, respiratoryRate: 28, heartRate: 110 }),
      patientStress: 40,
      trueDiagnosis: "AML al 20%",
      abnormalExams: "(nessuna)",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript: "Sono Sara. Mi hanno trovato tanti blasti.",
    });

    assert.match(prompt, /Setting di presentazione: Reparto/);
    assert.match(prompt, /COPIONE E QUADRO DEL PAZIENTE/);
    assert.match(prompt, /Nome: S\./);
    assert.doesNotMatch(prompt, /\bSara\b/);
    assert.match(prompt, /Mi hanno trovato tanti blasti/);
    assert.doesNotMatch(prompt, /AML al 20%/);
    assert.doesNotMatch(prompt, /ti manca il fiato/);
    const rulesEnd = prompt.indexOf("COPIONE E QUADRO DEL PAZIENTE");
    assert.ok(rulesEnd > 0);
    assert.ok(prompt.indexOf("FASCIA STRESS") > rulesEnd);
  });

  it("keeps the authored script intact, including a later refusal", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "60",
      patientSex: "M",
      chiefComplaint: "Fiato corto",
      clinicalStory: "Da tre giorni ha più catarro giallo e fiato corto.",
      vitalSigns: "{}",
      patientStress: 20,
      trueDiagnosis: "nascosta",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript:
        "Ho più fiato corto e il catarro è giallo. Non voglio la PET. Se mi date l'ossigeno, non portatemi al 98%.",
    });

    const script = prompt.slice(prompt.indexOf("COPIONE E QUADRO DEL PAZIENTE"));
    assert.match(script, /catarro è giallo/);
    assert.match(script, /Non voglio la PET/);
    assert.match(script, /ossigeno/);
    assert.match(prompt, /Non anticipare un rifiuto/);
  });

  it("does not inject dyspnea from a dirty SpO2 when the script denies breathlessness", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "54",
      patientSex: "M",
      chiefComplaint: "Dolore al polpaccio",
      clinicalStory: "Da ieri ha dolore al polpaccio destro. Nega dispnea e dolore toracico.",
      presentation: "Nega dispnea. Non ha affanno.",
      vitalSigns: JSON.stringify({ spo2: 91, respiratoryRate: 22, heartRate: 88 }),
      patientStress: 30,
      trueDiagnosis: "nascosta",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: 4,
      roleplayScript: "Mi fa male il polpaccio. Non mi manca il fiato.",
    });
    assert.doesNotMatch(prompt, /ti manca il fiato/);
    assert.match(prompt, /Non contraddire e non negare/);
  });

  it("keeps the chest-pain chart and forbids denying a fact already in the anamnesis", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "58",
      patientSex: "M",
      caseTitle: "Uomo 58 anni con dolore toracico oppressivo e sudorazione",
      chiefComplaint: "Peso oppressivo dietro lo sterno da 40 minuti",
      clinicalStory: "Peso oppressivo dietro lo sterno da 40 minuti, irradiato al braccio sinistro.",
      presentation: "Uomo di 58 anni con peso retrosternale e sudorazione.",
      vitalSigns: JSON.stringify({ heartRate: 98, bloodPressure: "130/85" }),
      patientStress: 70,
      trueDiagnosis: "nascosta",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: 8,
      roleplayScript: "Da circa 40 minuti hai un peso oppressivo dietro lo sterno.",
    });
    assert.match(prompt, /Motivo di accesso:/);
    assert.match(prompt, /peso retrosternale|peso oppressivo dietro lo sterno/);
    assert.match(prompt, /Non contraddire e non negare alcun sintomo/);
    assert.doesNotMatch(prompt, /Se senti oppressione, peso, morsa, bruciore retrosternale o un fastidio allo stomaco/);
  });

  it("keeps the atypical stomach discomfort in the script", () => {
    const prompt = buildPatientSystemPrompt({
      patientAge: "66",
      patientSex: "F",
      caseTitle: "Donna di 66 anni con affanno, nausea e fastidio allo stomaco",
      chiefComplaint: "Affanno, nausea e fastidio allo stomaco",
      clinicalStory: "Dispnea da sforzo lieve, nausea ed epigastralgia da circa 3 ore.",
      vitalSigns: JSON.stringify({ heartRate: 88 }),
      patientStress: 60,
      trueDiagnosis: "nascosta",
      abnormalExams: "",
      clinicalSignsJson: "[]",
      painNrs: null,
      roleplayScript:
        "Da circa 3 ore hai mancanza d'aria, nausea e un fastidio allo stomaco. Se il medico chiede se hai dolore, conferma il fastidio allo stomaco.",
    });
    assert.match(prompt, /fastidio allo stomaco/);
    assert.match(prompt, /Non contraddire e non negare/);
    assert.doesNotMatch(prompt, /dolore toracico atipico/);
  });
});
