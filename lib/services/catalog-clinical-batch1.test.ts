/**
 * Contenuti clinici del primo lotto: Medicina d'urgenza, Cardiologia, Neurologia (85 casi).
 * Ogni regola fatale deve scattare sull'errore che descrive e restare muta sulle condotte lecite.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { evaluateTherapyAppropriateness, resolveTherapyMatrix } from "@/lib/services/evaluation-medications";
import { assessFatalErrors } from "@/lib/services/evaluation-killer-switch";
import { optimalConduct, readFormulary, type FormularyDrug } from "@/lib/services/testing/optimal-conduct";
import { emptyAnalytical, simulateProfile } from "@/lib/services/testing/simulate-profile";

const SPECIALTIES = ["cardiologia", "medicina_urgenza", "neurologia"];
const formulary = readFormulary();
const ingredients = [...new Set(formulary.map((drug) => drug.activeIngredient))];
let cases: ClinicalCase[] = [];

type Drug = { label: string; critical?: boolean };
type Authored = {
  allergies?: string[];
  examBudgetEuro?: number;
  therapyMatrix?: { indicated: Array<{ label?: string; anyOf: Drug[] }>; inappropriate?: Drug[]; contraindicated?: Drug[] };
  killerRules?: { fatalIfPrescribed?: string[][]; fatalIfOmitted?: string[][] };
};
const authored = (item: ClinicalCase) => item.baselineExamFindings as unknown as Authored;
const drugNamed = (name: string): FormularyDrug => {
  const found = formulary.find((drug) => drug.activeIngredient.toLowerCase() === name.toLowerCase());
  assert.ok(found, `Farmaco assente dal prontuario: ${name}`);
  return found;
};

before(async () => {
  cases = (await getCaseRegistry()).filter((item) => SPECIALTIES.includes(item.specialty ?? ""));
});

describe("catalogo clinico, lotto 1", () => {
  it("dichiara allergie, terapia e budget in tutti gli 85 casi", () => {
    assert.equal(cases.length, 85);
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
      const avoided = [...(matrix.inappropriate ?? []), ...(matrix.contraindicated ?? [])];
      for (const target of [...indicated, ...avoided]) {
        const hits = ingredients.filter(
          (name) =>
            evaluateTherapyAppropriateness({
              baselineExamFindings: { therapyMatrix: { indicated: [], contraindicated: [target] } },
              prescriptions: [drugNamed(name)],
            }).contraindicated.length > 0,
        );
        assert.deepEqual(hits, [target.label], item.id);
      }
      const both = indicated.filter((drug) => avoided.some((other) => other.label === drug.label));
      assert.deepEqual(both, [], `${item.id}: farmaco indicato e da evitare`);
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
        ...(data.therapyMatrix?.contraindicated ?? []).filter((drug) => drug.critical).map((drug) => drug.label),
        ...(data.killerRules?.fatalIfPrescribed ?? []).map((group) => group[0]!),
      ];
      const best = optimalConduct(item, formulary);
      for (const name of critical) {
        const drugs = [...best.drugs, { name: drugNamed(name).commercialName, posology: "dose standard" }];
        const result = await simulateProfile({ ...best, drugs });
        assert.ok(result.finalTotal < 18, `${item.id}: ${name} → ${result.finalTotal}`);
      }
    }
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
