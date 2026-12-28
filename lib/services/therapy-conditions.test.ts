import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { computeEconomySsnScore } from "@/lib/services/evaluation-economy-ssn";
import { evaluateTherapyAppropriateness } from "@/lib/services/evaluation-medications";
import { applyTherapyConditions, type TherapySessionFacts } from "@/lib/services/therapy-conditions";
import { optimalConduct, readFormulary } from "@/lib/services/testing/optimal-conduct";
import { simulateProfile } from "@/lib/services/testing/simulate-profile";

const formulary = readFormulary();
let cases: ClinicalCase[] = [];
const caseOf = (id: string) => cases.find((item) => item.id === id)!;
const drug = (name: string, price = 5) => {
  const found = formulary.find((item) => item.activeIngredient.startsWith(name))!;
  assert.ok(found, name);
  return { ...found, price };
};
const therapy = (id: string, names: string[], facts: TherapySessionFacts = {}) =>
  evaluateTherapyAppropriateness({
    baselineExamFindings: applyTherapyConditions(caseOf(id).baselineExamFindings, facts),
    prescriptions: names.map((name) => drug(name)),
  });

before(async () => {
  cases = await getCaseRegistry();
});

describe("condizioni della matrice terapeutica", () => {
  it("CAR-D02: l'amiodarone non è atteso dopo la cardioversione", () => {
    assert.equal(therapy("car-d02", []).score, 0);
    assert.equal(therapy("car-d02", ["Amiodarone"]).score, 100);
    assert.equal(therapy("car-d02", [], { executedActionIds: ["cardioversione"] }).score, 100);
    assert.equal(therapy("car-d02", [], { narrativeText: "Non eseguo la cardioversione." }).score, 0);
  });

  it("EMERG-011: la benzodiazepina è critica, salvo induzione per intubazione", async () => {
    const plain = therapy("EMERG-011", ["Midazolam"]).criticalContraindicated;
    assert.equal(plain.length, 1);
    assert.match(plain[0]!.rationale ?? "", /senza supporto ventilatorio/);
    const facts = { narrativeText: "Procedo con intubazione in sequenza rapida." };
    assert.equal(therapy("EMERG-011", ["Midazolam"], facts).contraindicated.length, 0);
    // Gestire le vie aeree con ossigeno non autorizza la sedazione.
    assert.equal(therapy("EMERG-011", ["Midazolam"], { executedActionIds: ["vie-aeree"] }).criticalContraindicated.length, 1);

    const best = optimalConduct(caseOf("EMERG-011"), formulary);
    const drugs = [...best.drugs, { name: "Midazolam", posology: "dose da protocollo" }];
    assert.ok((await simulateProfile({ ...best, drugs })).finalTotal < 18);
    const intubated = await simulateProfile({ ...best, drugs, report: `${best.report}\nIntubazione in sequenza rapida.` });
    assert.ok(intubated.finalTotal >= 28, `${intubated.finalTotal}`);
  });
});

describe("decisioni cliniche del lotto 1", () => {
  it("lascia liberi i farmaci non obbligatori e accetta le alternative", () => {
    for (const names of [[], ["Alteplase"]]) assert.equal(therapy("NEURO-006", names).score, 100);
    assert.equal(therapy("CARDIO-010", []).score, 100);
    assert.ok(therapy("CARDIO-010", ["Acido acetilsalicilico"]).inappropriate.length > 0);
    assert.equal(therapy("CARDIO-024", ["Furosemide"]).score, 100);
    assert.equal(therapy("CARDIO-011", ["Furosemide", "Enalapril", "Spironolattone", "Dapagliflozin"]).score, 100);
    assert.ok(therapy("CARDIO-009", ["Verapamil", "Apixaban"]).omitted.length > 0);
    for (const name of ["Alteplase", "Eparina"]) assert.equal(therapy("EMERG-009", [name]).score, 100);
    const refused = therapy("NEURO-023", ["Paracetamolo", "Aloperidolo"]);
    assert.equal(refused.contraindicated.length, 1);
    assert.equal(refused.criticalContraindicated.length, 0);
  });
});

describe("farmaci da 200 € in su in Economia", () => {
  const ecg = { examId: "ecg", name: "ECG", level: "I" as const, mandatory: true, finding: "", priceEuro: 80 };
  const run = (matrix: object, drugs: Array<ReturnType<typeof drug>>) =>
    computeEconomySsnScore({
      totalCostEuro: 80,
      budgetEuro: 100,
      orderedExams: [{ id: "ecg", name: "ECG", cost: 80 }],
      goldStandardPath: ["ecg"],
      mandatoryExams: [ecg],
      inappropriateExams: [],
      baselineExamFindings: { therapyMatrix: matrix },
      prescribedMedications: drugs,
    });
  const spec = (priceEuro?: number) => ({ id: "alteplase", label: "Alteplase", aliases: ["alteplase"], ...(priceEuro ? { priceEuro } : {}) });

  it("restano fuori da spesa, ideale e omissioni, ma visibili", () => {
    const done = run({ indicated: [spec(600)] }, [drug("Alteplase", 600)]);
    const omitted = run({ indicated: [spec(600)] }, []);
    for (const result of [done, omitted]) {
      assert.equal(result.score, 100);
      assert.equal(result.actualSpendEuro, 80);
      assert.equal(result.idealSpendEuro, 80);
      assert.equal(result.prescriptions.omissions.length, 0);
    }
    assert.equal(done.excludedMedicationEuro, 600);
    assert.ok(done.motivations.some((item) => item.id === "eco_high_cost_drugs_excluded"));
    assert.equal(run({ indicated: [spec()] }, [drug("Alteplase", 199)]).medicationSpendEuro, 199);
  });

  it("un farmaco facoltativo è spesa giustificata, non scostamento", () => {
    const enalapril = { id: "enalapril", label: "Enalapril", aliases: ["enalapril"] };
    assert.equal(run({ indicated: [], optional: [enalapril] }, [drug("Enalapril", 15)]).score, 100);
    assert.ok(run({ indicated: [], contraindicated: [spec()] }, [drug("Enalapril", 15)]).score < 100);
  });

  it("contano per intero se il farmaco è controindicato", () => {
    const result = run({ indicated: [], contraindicated: [spec()] }, [drug("Alteplase", 600)]);
    assert.equal(result.excludedMedicationEuro, 0);
    assert.equal(result.wasteEuro, 600);
    assert.ok(result.score < 20);
  });
});
