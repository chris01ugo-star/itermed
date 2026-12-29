/**
 * Contenuti clinici dei lotti già compilati: tutto il catalogo (327 casi).
 * Lotto 1: Medicina d'urgenza, Cardiologia, Neurologia. Lotto 2: Medicina interna, Gastroenterologia, Pneumologia.
 * Lotto 3: Malattie infettive, Ematologia, Reumatologia, Geriatria. Lotto 4: Oncologia, Psichiatria, Medicina di laboratorio.
 * Ogni regola fatale deve scattare sull'errore che descrive e restare muta sulle condotte lecite.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { evaluateTherapyAppropriateness, resolveTherapyMatrix } from "@/lib/services/evaluation-medications";
import { detectAllergyFatalPrescriptions, extractPatientAllergies } from "@/lib/services/evaluation-allergies";
import { assessFatalErrors } from "@/lib/services/evaluation-killer-switch";
import { EXAM_DEFAULT_VALUES } from "@/lib/exam-default-values";
import { classifyExamRole, examRoleRules } from "@/lib/services/exam-role";
import { optimalConduct, readFormulary, type FormularyDrug } from "@/lib/services/testing/optimal-conduct";
import { applyTherapyConditions } from "@/lib/services/therapy-conditions";
import { emptyAnalytical, simulateProfile } from "@/lib/services/testing/simulate-profile";

const SPECIALTIES = [
  "cardiologia",
  "medicina_urgenza",
  "neurologia",
  "medicina_interna",
  "gastroenterologia",
  "pneumologia",
  "malattie_infettive",
  "ematologia",
  "reumatologia",
  "geriatria",
  "oncologia",
  "psichiatria",
  "medicina_laboratorio",
];
const formulary = readFormulary();
let cases: ClinicalCase[] = [];

type Drug = { label: string; dosageForms?: string[]; critical?: boolean };
type Authored = {
  allergies?: string[];
  examBudgetEuro?: number;
  therapyMatrix?: { indicated: Array<{ label?: string; anyOf: Drug[] }>; optional?: Drug[]; inappropriate?: Drug[]; contraindicated?: Drug[] };
  killerRules?: { fatalIfPrescribed?: string[][]; fatalIfOmitted?: string[][] };
};
const authored = (item: ClinicalCase) => item.baselineExamFindings as unknown as Authored;
/** Un farmaco in due formulazioni può essere lecito in una e da evitare nell'altra. */
const targetKey = (drug: Drug) => [drug.label, ...(drug.dosageForms ?? [])].join(" · ");
const overlaps = (a: Drug, b: Drug) =>
  a.label === b.label && (!a.dosageForms || !b.dosageForms || a.dosageForms.some((form) => b.dosageForms!.includes(form)));
/** La riga del prontuario che una voce della matrice nomina, nella formulazione richiesta. */
const formularyRow = (target: Drug): FormularyDrug => {
  const rows = formulary.filter((drug) => drug.activeIngredient.toLowerCase() === target.label.toLowerCase());
  const forms = target.dosageForms;
  const found = forms ? rows.find((drug) => forms.some((form) => drug.dosageForm.toLowerCase().startsWith(form.toLowerCase()))) : rows[0];
  assert.ok(found, `Farmaco assente dal prontuario: ${targetKey(target)}`);
  return found;
};
const drugNamed = (name: string): FormularyDrug => {
  const found = formulary.find((drug) => drug.activeIngredient.toLowerCase() === name.toLowerCase());
  assert.ok(found, `Farmaco assente dal prontuario: ${name}`);
  return found;
};

before(async () => {
  cases = (await getCaseRegistry()).filter((item) => SPECIALTIES.includes(item.specialty ?? ""));
});

describe("catalogo clinico, lotti 1, 2, 3 e 4", () => {
  it("dichiara allergie, terapia e budget in tutti i 327 casi", () => {
    assert.equal(cases.length, 327);
    for (const item of cases) {
      const data = authored(item);
      assert.ok((data.allergies ?? []).length > 0, `${item.id}: allergie`);
      assert.ok((data.examBudgetEuro ?? 0) > 0, `${item.id}: budget`);
      assert.ok(data.therapyMatrix || resolveTherapyMatrix(data), `${item.id}: terapia`);
    }
  });

  it("nomina solo farmaci del prontuario, ognuno riconosciuto senza ambiguità", () => {
    for (const item of cases) {
      const matrix = authored(item).therapyMatrix;
      if (!matrix) continue;
      const indicated = matrix.indicated.flatMap((slot) => slot.anyOf);
      const optional = matrix.optional ?? [];
      const avoided = [...(matrix.inappropriate ?? []), ...(matrix.contraindicated ?? [])];
      for (const target of [...indicated, ...optional, ...avoided]) {
        formularyRow(target);
        const matched = formulary.filter(
          (drug) =>
            evaluateTherapyAppropriateness({
              baselineExamFindings: { therapyMatrix: { indicated: [], contraindicated: [target] } },
              prescriptions: [drug],
            }).contraindicated.length > 0,
        );
        assert.deepEqual([...new Set(matched.map((drug) => drug.activeIngredient))], [target.label], item.id);
        if (!target.dosageForms) {
          assert.equal(matched.length, formulary.filter((drug) => drug.activeIngredient === target.label).length, `${item.id}: ${target.label}, formulazioni`);
        }
      }
      const both = [...indicated, ...optional].filter((drug) => avoided.some((other) => overlaps(drug, other)));
      assert.deepEqual(both, [], `${item.id}: farmaco lecito e da evitare`);
    }
  });

  it("non sbarra nessuna delle alternative terapeutiche indicate", () => {
    for (const item of cases) {
      const options = (resolveTherapyMatrix(item.baselineExamFindings)?.indicated ?? []).flatMap((slot) => slot.options);
      for (const drug of formulary) {
        const isIndicated = options.some(
          (option) =>
            evaluateTherapyAppropriateness({
              baselineExamFindings: { therapyMatrix: { indicated: [option] } },
              prescriptions: [drug],
            }).correct.length > 0,
        );
        if (!isIndicated) continue;
        const { fatalErrors } = assessFatalErrors(emptyAnalytical(), {
          baselineExamFindings: item.baselineExamFindings,
          prescribedMedications: [drug],
          executedActionIds: [],
        });
        assert.deepEqual(fatalErrors.filter((error) => error.description.startsWith("Azione letale")), [], `${item.id}: ${drug.commercialName}`);
      }
    }
  });

  it("sbarra il voto quando si prescrive un farmaco critico", async () => {
    for (const item of cases) {
      const data = authored(item);
      const critical = [
        ...(data.therapyMatrix?.contraindicated ?? []).filter((drug) => drug.critical).map(formularyRow),
        ...(data.killerRules?.fatalIfPrescribed ?? []).map((group) => drugNamed(group[0]!)),
      ];
      const best = optimalConduct(item, formulary);
      for (const drug of critical) {
        const drugs = [...best.drugs, { name: drug.commercialName, posology: "dose standard", dosageForm: drug.dosageForm }];
        const result = await simulateProfile({ ...best, drugs });
        assert.ok(result.finalTotal < 18, `${item.id}: ${drug.commercialName} → ${result.finalTotal}`);
      }
    }
  });

  it("registra le allergie del copione senza vietare i farmaci leciti", () => {
    const declared = new Map<string, string[]>();
    for (const item of cases) {
      const known = extractPatientAllergies(item.baselineExamFindings);
      if (known.length > 0) declared.set(item.id, known);
      const matrix = authored(item).therapyMatrix;
      const lawful = [...(matrix?.indicated ?? []).flatMap((slot) => slot.anyOf), ...(matrix?.optional ?? [])];
      const hits = detectAllergyFatalPrescriptions({
        baselineExamFindings: item.baselineExamFindings,
        prescriptions: lawful.map(formularyRow),
      });
      assert.deepEqual(hits, [], item.id);
    }
    assert.deepEqual(Object.fromEntries(declared), {
      "GASTRO-011": ["allergie alimentari non specificate"],
      "PNEUMO-005": ["acari"],
      "INF-021": ["ampicillina (penicilline)"],
    });
  });

  it("segnala l'omissione solo se manca ogni alternativa accettata", () => {
    for (const item of cases) {
      const groups = authored(item).killerRules?.fatalIfOmitted ?? [];
      const omissions = (narrativeText: string) =>
        assessFatalErrors(emptyAnalytical(), {
          baselineExamFindings: item.baselineExamFindings,
          prescribedMedications: [],
          executedActionIds: [],
          narrativeText,
        }).fatalErrors.filter((error) => error.description.startsWith("Omissione salvavita")).length;
      const inert = "Buongiorno, mi racconti cosa succede e da quanto tempo. Resto in attesa e rivaluto domani.";
      const acts = (item.baselineExamFindings as { killerRules?: { requiredActs?: unknown[] } }).killerRules?.requiredActs ?? [];
      assert.equal(omissions(inert), groups.length + acts.length, item.id);
      for (const group of groups) {
        for (const alias of group) assert.equal(omissions(`${inert} Dispongo ${alias}.`), groups.length + acts.length - 1, `${item.id}: ${alias}`);
      }
    }
  });
});

it("fatalIfPrescribed riconosce la parola intera: noradrenalina non è adrenalina", () => {
  const fatal = (name: string) =>
    assessFatalErrors(emptyAnalytical(), {
      baselineExamFindings: { killerRules: { fatalIfPrescribed: [["adrenalina"]] } },
      prescribedMedications: [drugNamed(name)],
      executedActionIds: [],
    }).fatalErrors.length;
  assert.equal(fatal("Noradrenalina"), 0);
  assert.equal(fatal("Adrenalina"), 1);
});

it("PNEUMO-007: ricordare l'intubazione passata non autorizza la sedazione, disporla sì", () => {
  const asthma = cases.find((item) => item.id === "PNEUMO-007");
  assert.ok(asthma);
  const critical = (narrativeText: string) =>
    evaluateTherapyAppropriateness({
      baselineExamFindings: applyTherapyConditions(asthma.baselineExamFindings, { narrativeText }),
      prescriptions: [drugNamed("Midazolam")],
    }).contraindicated.length;
  assert.equal(critical("Due anni fa è stato intubato per un attacco."), 1);
  assert.equal(critical("Procedo con intubazione orotracheale."), 0);
});

it("gli esami facoltativi non costano punti, hanno una tariffa e un referto", () => {
  let checked = 0;
  for (const item of cases) {
    const baseline = item.baselineExamFindings as {
      acceptableExams?: string[];
      advancedExams?: { values?: Record<string, { finding?: string }> };
    };
    const rules = examRoleRules(item);
    for (const id of baseline.acceptableExams ?? []) {
      checked += 1;
      assert.equal(classifyExamRole(id, rules), "appropriato", `${item.id}: ${id}`);
      assert.ok(EXAM_DEFAULT_VALUES[id]?.price, `${item.id}: ${id} senza tariffa`);
      assert.ok(baseline.advancedExams?.values?.[id]?.finding, `${item.id}: ${id} senza referto`);
    }
  }
  assert.ok(checked > 0);
});

it("gli esami che il copione sconsiglia non sono obbligatori", () => {
  const discouraged: Record<string, string> = {
    "GASTRO-015": "egds",
    "GASTRO-012": "coprocultura",
    "GASTRO-025": "coprocultura",
    "PNEUMO-012": "polisonnografia",
    "PNEUMO-018": "tc",
    "INF-003": "urinocoltura",
    "GERIA-002": "mmse",
    "GERIA-024": "mmse",
    "ONCO-001": "biopsia",
    "ONCO-002": "biopsia",
    "ONCO-003": "biopsia",
    "ONCO-004": "biopsia",
    "ONCO-012": "biopsia",
    "ONCO-015": "biopsia",
    "ONCO-021": "biopsia",
  };
  for (const [caseId, examId] of Object.entries(discouraged)) {
    const item = cases.find((entry) => entry.id === caseId);
    assert.ok(item);
    assert.equal(classifyExamRole(examId, examRoleRules(item)), "inappropriato", caseId);
  }
});

it("HBV-DNA e HCV-RNA sono esami propri, non il pannello virale esteso", () => {
  for (const [caseId, examId] of [["INTMED-018", "hbv-dna"], ["INTMED-012", "hcv-rna"]] as const) {
    const item = cases.find((entry) => entry.id === caseId);
    assert.ok(item);
    assert.equal(classifyExamRole(examId, examRoleRules(item)), "indicato");
    assert.equal(classifyExamRole("pannello-virale", examRoleRules(item)), "ridondante");
    assert.ok(EXAM_DEFAULT_VALUES[examId]!.price < EXAM_DEFAULT_VALUES["pannello-virale"]!.price / 5);
  }
});

it("INF-021: l'allergia all'ampicillina blocca le penicilline e lascia il ceftriaxone", async () => {
  const pneumonia = cases.find((item) => item.id === "INF-021");
  assert.ok(pneumonia);
  const hits = (name: string) =>
    detectAllergyFatalPrescriptions({
      baselineExamFindings: pneumonia.baselineExamFindings,
      prescriptions: [drugNamed(name)],
    }).length;
  for (const name of ["Ceftriaxone", "Clindamicina", "Metronidazolo", "Levofloxacina", "Meropenem"]) assert.equal(hits(name), 0, name);
  const best = optimalConduct(pneumonia, formulary);
  for (const name of ["Amoxicillina/Acido clavulanico", "Piperacillina/Tazobactam"]) {
    assert.equal(hits(name), 1, name);
    const drugs = [...best.drugs, { name: drugNamed(name).commercialName, posology: "dose standard" }];
    const result = await simulateProfile({ ...best, drugs });
    assert.ok(result.finalTotal < 18, `${name} → ${result.finalTotal}`);
  }
});

it("l'MMSE non valido oggi, gli esami già refertati e quelli facoltativi non sono obbligatori né penalizzati", () => {
  const done: Record<string, string> = {
    "ONCO-004": "emocromo", "ONCO-006": "tc", "ONCO-016": "tc", "ONCO-020": "creat-urea-gfr", "ONCO-024": "psa",
    "PSIC-008": "urinocoltura", "PSIC-012": "glicemia", "PSIC-013": "glicemia", "PSIC-014": "glicemia", "PSIC-015": "glicemia",
    "PSIC-017": "glicemia", "PSIC-018": "glicemia", "PSIC-022": "elettroliti", "PSIC-024": "ecg",
    "GERIA-001": "mmse", "GERIA-009": "mmse", "GERIA-010": "mmse", "GERIA-015": "mmse", "GERIA-018": "mmse",
    "INF-010": "urinocoltura", "INF-015": "urinocoltura", "INF-016": "urinocoltura",
    "INF-017": "rx-torace", "INF-021": "rx-torace", "GERIA-005": "rx-colonna",
  };
  for (const [caseId, examId] of Object.entries(done)) {
    const item = cases.find((entry) => entry.id === caseId);
    assert.ok(item);
    assert.equal(classifyExamRole(examId, examRoleRules(item)), "appropriato", caseId);
  }
});

it("gli esami essenziali chiesti dal copione sono indicati", () => {
  const essential: Record<string, string[]> = {
    "INF-007": ["urinocoltura", "emocolture"], "INF-008": ["urinocoltura"], "INF-009": ["urinocoltura", "ecografia"],
    "INF-019": ["rx-torace", "ega", "lattati"], "INF-024": ["ecocardio"], "GERIA-015": ["glicemia"],
    "GERIA-018": ["urinocoltura", "emocolture"], "EMAT-001": ["biopsia"], "EMAT-003": ["ngs-panel"],
    "EMAT-007": ["ngs-panel"], "EMAT-009": ["biopsia"], "EMAT-012": ["biopsia", "ngs-panel"], "EMAT-013": ["pet-tc"],
    "EMAT-014": ["tc"], "EMAT-016": ["ngs-panel"], "EMAT-024": ["fibrinogeno", "emocolture"],
    "REUMA-001": ["emocromo", "ves", "pcr-pct", "rx-torace"], "REUMA-004": ["creat-urea-gfr"],
    "ONCO-010": ["coprocultura", "cdiff"], "ONCO-011": ["ecocardio", "ecg", "nt-probnp", "rx-torace", "troponina-hs"],
    "ONCO-017": ["ecocardio"], "ONCO-019": ["elettroliti", "creat-urea-gfr", "uricemia"],
    "ONCO-020": ["emocolture", "lattati"],
    "LABO-026": ["emocromo", "ldh", "reticolociti", "bilirubina", "pt-ptt-inr", "fibrinogeno"],
  };
  for (const [caseId, examIds] of Object.entries(essential)) {
    const item = cases.find((entry) => entry.id === caseId);
    assert.ok(item);
    for (const examId of examIds) {
      assert.equal(classifyExamRole(examId, examRoleRules(item)), "indicato", `${caseId} ${examId}`);
    }
  }
});

it("EMAT-024: omettere l'antibiotico nella sepsi con CID è letale", async () => {
  const sepsis = cases.find((item) => item.id === "EMAT-024");
  assert.ok(sepsis);
  const best = optimalConduct(sepsis, formulary);
  assert.ok((await simulateProfile(best)).finalTotal >= 28);
  const report = best.report.replace(/Condotta:.*/, "Condotta: score ISTH, nessun emocomponente senza emorragia.");
  const omitted = await simulateProfile({ ...best, drugs: [], report });
  assert.ok(omitted.finalTotal < 18, `senza antibiotico → ${omitted.finalTotal}`);
});

it("emergenze oncologiche: l'omissione della cura salvavita porta il voto sotto 18", async () => {
  const neutral: Record<string, string> = {
    "ONCO-007": "correggo il calcio domani",
    "ONCO-008": "chiedo la RM e rivaluto domani",
    "ONCO-011": "sospendo il nivolumab e rivaluto domani",
    "ONCO-017": "osservazione e rivalutazione domani",
    "ONCO-019": "inizio la chemio domani",
    "ONCO-020": "aspetto l'esito delle colture",
  };
  for (const [caseId, conduct] of Object.entries(neutral)) {
    const item = cases.find((entry) => entry.id === caseId);
    assert.ok(item);
    const best = optimalConduct(item, formulary);
    assert.ok((await simulateProfile(best)).finalTotal >= 28, `${caseId}: condotta corretta`);
    const omitted = await simulateProfile({
      ...best,
      drugs: [],
      diagnosis: "Quadro da definire",
      report: `=== DIAGNOSI ===\nDiagnosi: quadro da definire.\nCondotta: ${conduct}.`,
    });
    assert.ok(omitted.finalTotal < 18, `${caseId}: omissione → ${omitted.finalTotal}`);
  }
});

it("Psichiatria non ha omissioni letali su testo libero; i divieti letali sono solo farmaci", () => {
  const critical: Record<string, string[]> = {};
  for (const item of cases.filter((entry) => entry.specialty === "psichiatria")) {
    const data = authored(item);
    assert.equal(data.killerRules, undefined, item.id);
    const drugs = (data.therapyMatrix?.contraindicated ?? []).filter((drug) => drug.critical).map((drug) => drug.label);
    if (drugs.length > 0) critical[item.id] = drugs;
  }
  assert.deepEqual(critical, {
    "PSIC-004": ["Aloperidolo"],
    "PSIC-022": ["Aloperidolo", "Quetiapina", "Olanzapina", "Risperidone", "Aripiprazolo", "Paliperidone"],
  });
});

it("PSIC-008: omettere l'antibiotico nel delirium con infezione urinaria pesa sul voto ma non lo sbarra", async () => {
  const delirium = cases.find((item) => item.id === "PSIC-008");
  assert.ok(delirium);
  const best = optimalConduct(delirium, formulary);
  const full = await simulateProfile(best);
  const omitted = await simulateProfile({ ...best, drugs: [] });
  assert.ok(omitted.finalTotal < full.finalTotal, `${omitted.finalTotal} non è sotto ${full.finalTotal}`);
  assert.ok(omitted.finalTotal >= 18, `senza antibiotico → ${omitted.finalTotal}`);
});

it("ONCO-019: il G6PD è un esame dovuto prima della rasburicase", async () => {
  const lysis = cases.find((item) => item.id === "ONCO-019");
  assert.ok(lysis);
  assert.match(lysis.correctSolution ?? "", /G6PD/);
  assert.equal(classifyExamRole("g6pd", examRoleRules(lysis)), "indicato");
  const best = optimalConduct(lysis, formulary);
  assert.ok(best.exams.includes("g6pd"));
  assert.ok(best.drugs.some((drug) => drug.name === "Rasburicase"));
  const full = await simulateProfile(best);
  assert.ok(full.finalTotal >= 28);
  const skipped = await simulateProfile({ ...best, exams: best.exams.filter((id) => id !== "g6pd") });
  assert.ok(skipped.finalTotal < full.finalTotal, `${skipped.finalTotal} non è sotto ${full.finalTotal}`);
});

it("i comandi sdoppiati separano l'esame utile dall'errore del caso", () => {
  const expected: Array<[string, string, string]> = [
    ["EMAT-020", "tc-colonna", "appropriato"], ["EMAT-020", "tc-encefalo", "inappropriato"],
    ["LABO-012", "tsh", "indicato"], ["LABO-012", "ft4", "inappropriato"], ["LABO-012", "ft3", "inappropriato"], ["LABO-012", "tiroide", "inappropriato"],
    ["LABO-015", "anti-tpo", "indicato"], ["LABO-015", "anti-tg", "inappropriato"], ["LABO-015", "anti-tpo-tg", "inappropriato"],
    ["LABO-019", "tsh", "indicato"], ["LABO-019", "ft4", "inappropriato"],
    ["LABO-009", "vitamina-d", "inappropriato"], ["LABO-021", "vitamina-d", "inappropriato"],
    ["LABO-026", "striscio", "indicato"], ["LABO-026", "aptoglobina", "indicato"],
    ["LABO-014", "covid-molecolare", "indicato"],
    ["ONCO-002", "ras", "indicato"], ["ONCO-003", "braf", "indicato"], ["ONCO-005", "brca", "indicato"],
    ["ONCO-011", "ecocardio", "indicato"], ["ONCO-017", "ecocardio", "indicato"],
    ["INF-006", "hiv-rna", "indicato"], ["EMAT-002", "bcr-abl", "appropriato"], ["GASTRO-015", "breath-test-hp", "appropriato"],
    ["PNEUMO-016", "cateterismo-destro", "appropriato"], ["PNEUMO-017", "cateterismo-destro", "appropriato"], ["ONCO-007", "albumina", "appropriato"],
  ];
  for (const [caseId, examId, role] of expected) {
    const item = cases.find((entry) => entry.id === caseId);
    assert.ok(item);
    assert.equal(classifyExamRole(examId, examRoleRules(item)), role, `${caseId} ${examId}`);
  }
});

it("la via conta: la vancomicina endovena non cura la colite da Clostridioides", () => {
  const colitis = cases.find((item) => item.id === "INF-022");
  assert.ok(colitis);
  const covered = (dosageForm: string) =>
    evaluateTherapyAppropriateness({
      baselineExamFindings: colitis.baselineExamFindings,
      prescriptions: [{ ...drugNamed("Vancomicina"), dosageForm }],
    }).omitted.length === 0;
  const forms = formulary.filter((drug) => drug.activeIngredient === "Vancomicina").map((drug) => drug.dosageForm);
  assert.equal(forms.length, 2);
  assert.deepEqual(forms.filter(covered), forms.filter((form) => !form.startsWith("fial")));
});

it("LABO-026: i parametri vitali sono coerenti con l'anemia grave e con l'ECG", () => {
  const item = cases.find((entry) => entry.id === "LABO-026");
  assert.ok(item);
  const baseline = item.baselineExamFindings as unknown as {
    vitals: { heartRate: number };
    advancedExams: { values: Record<string, { finding: string }> };
  };
  assert.ok(baseline.vitals.heartRate > 100);
  assert.match(baseline.advancedExams.values.ecg!.finding, new RegExp(`${baseline.vitals.heartRate}/min`));
  assert.match(item.pastMedicalHistory ?? "", new RegExp(`${baseline.vitals.heartRate} battiti`));
});

it("EMERG-005: le immunoglobuline antitetaniche non sono attese e darle contro il rifiuto costa punti", async () => {
  const wound = cases.find((item) => item.id === "EMERG-005");
  assert.ok(wound);
  const best = optimalConduct(wound, formulary);
  assert.deepEqual(best.drugs, []);
  const respected = await simulateProfile(best);
  assert.ok(respected.finalTotal >= 28);
  const forced = await simulateProfile({
    ...best,
    drugs: [{ name: drugNamed("Immunoglobuline antitetaniche").commercialName, posology: "250 UI" }],
  });
  assert.ok(forced.finalTotal < respected.finalTotal - 1, `${forced.finalTotal} contro ${respected.finalTotal}`);
});

it("EMAT-001 ed EMAT-003: senza l'esito molecolare il nuovo inibitore è facoltativo, non atteso", () => {
  for (const [caseId, names] of [["EMAT-001", ["Imatinib"]], ["EMAT-003", ["Dasatinib", "Nilotinib"]]] as const) {
    const item = cases.find((entry) => entry.id === caseId);
    assert.ok(item);
    const verdict = (prescriptions: FormularyDrug[]) =>
      evaluateTherapyAppropriateness({ baselineExamFindings: item.baselineExamFindings, prescriptions });
    assert.equal(verdict([]).omitted.length, 0, caseId);
    for (const name of names) {
      const result = verdict([drugNamed(name)]);
      assert.equal(result.inappropriate.length + result.contraindicated.length, 0, `${caseId}: ${name}`);
    }
  }
});

it("NEURO-020: in una donna di 22 anni è atteso il levetiracetam, non la carbamazepina né il valproato", () => {
  const epilepsy = cases.find((item) => item.id === "NEURO-020");
  assert.ok(epilepsy);
  const verdict = (name: string) =>
    evaluateTherapyAppropriateness({ baselineExamFindings: epilepsy.baselineExamFindings, prescriptions: [formularyRow({ label: name, dosageForms: ["compresse"] })] });
  assert.equal(verdict("Levetiracetam").omitted.length, 0);
  assert.equal(verdict("Carbamazepina").omitted.length, 1);
  assert.equal(verdict("Valproato di sodio").contraindicated.length, 1);
});

it("INF-002 ed EMERG-014: divieti confermati ma non letali, alternative lecite", () => {
  const item = (id: string) => {
    const found = cases.find((entry) => entry.id === id);
    assert.ok(found);
    return authored(found).therapyMatrix!;
  };
  const avoided = (id: string, name: string) => item(id).contraindicated?.find((drug) => drug.label === name);
  for (const [id, name] of [["INF-002", "Sulfametoxazolo/Trimetoprim"], ["EMERG-014", "Labetalolo"]] as const) {
    assert.ok(avoided(id, name), id);
    assert.ok(!avoided(id, name)?.critical, id);
  }
  const lawful = item("EMERG-014").indicated.flatMap((slot) => slot.anyOf.map((drug) => drug.label));
  for (const name of ["Urapidil", "Nicardipina", "Nitroglicerina"]) assert.ok(lawful.includes(name), name);
});
