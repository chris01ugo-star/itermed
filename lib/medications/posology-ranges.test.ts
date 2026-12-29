/**
 * Intervalli posologici sul catalogo reale: ogni riga deve agganciarsi a un farmaco
 * indicato del caso che la dichiara, e la condotta ottimale deve restare accettata.
 *
 *   npx tsx --test lib/medications/posology-ranges.test.ts
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { casesWithPosologyRanges, posologyRangeRows } from "@/lib/medications/posology-ranges";
import { evaluateTherapyAppropriateness, resolveTherapyMatrix } from "@/lib/services/evaluation-medications";
import { evaluatePosologyRange } from "@/lib/services/posology-range";
import { optimalConduct, readFormulary } from "@/lib/services/testing/optimal-conduct";

const formulary = readFormulary();
let cases: ClinicalCase[] = [];
const byId = (id: string) => cases.find((item) => item.id.toUpperCase().replace(/_/g, "-") === id);

before(async () => {
  cases = await getCaseRegistry();
});

describe("catalogo degli intervalli posologici", () => {
  it("dichiara intervalli coerenti: minimo positivo, massimo non inferiore, soglia di sicurezza sopra il massimo", () => {
    for (const { caseId, drug, range } of posologyRangeRows()) {
      const where = `${caseId}/${drug}`;
      assert.ok(range.min > 0, `${where}: minimo`);
      assert.ok(range.max >= range.min, `${where}: massimo`);
      if (range.maxSafe != null) assert.ok(range.maxSafe >= range.max, `${where}: soglia di sicurezza`);
      if (range.dailyMax != null && range.dailyMaxSafe != null) {
        assert.ok(range.dailyMaxSafe >= range.dailyMax, `${where}: soglia giornaliera`);
      }
      assert.ok(range.source.trim().length > 10, `${where}: fonte`);
      assert.ok(range.source.includes(caseId), `${where}: la fonte cita il caso`);
    }
  });

  it("aggancia ogni riga a un farmaco indicato del caso", () => {
    for (const { caseId, drug } of posologyRangeRows()) {
      const item = byId(caseId);
      assert.ok(item, `${caseId}: caso assente dal registro`);
      const matrix = resolveTherapyMatrix(item.baselineExamFindings);
      assert.ok(matrix, `${caseId}: matrice terapeutica assente`);
      const option = matrix.indicated
        .flatMap((slot) => slot.options)
        .find((item) => item.label.toLowerCase() === drug.toLowerCase());
      assert.ok(option, `${caseId}: ${drug} non è una voce indicata del caso`);
      assert.ok(option.doseRange, `${caseId}: ${drug} senza intervallo applicato`);
    }
  });

  it("nomina solo farmaci presenti nel prontuario", () => {
    for (const { caseId, drug } of posologyRangeRows()) {
      const found = formulary.some((item) => item.activeIngredient.toLowerCase() === drug.toLowerCase());
      assert.ok(found, `${caseId}: ${drug} assente dal prontuario`);
    }
  });

  it("accetta la posologia della condotta ottimale in ogni caso coperto", () => {
    for (const caseId of casesWithPosologyRanges()) {
      const item = byId(caseId);
      assert.ok(item, caseId);
      const best = optimalConduct(item, formulary);
      const result = evaluateTherapyAppropriateness({
        baselineExamFindings: item.baselineExamFindings,
        prescriptions: best.drugs.map((drug, index) => ({
          id: `rx-${index}`,
          commercialName: drug.name,
          activeIngredient: drug.name,
          dosageForm: drug.dosageForm ?? "",
          posology: drug.posology,
        })),
      });
      assert.deepEqual(
        result.dangerousDosage.map((row) => `${row.label}: ${row.prescribedPosology}`),
        [],
        `${caseId}: la condotta ottimale non può generare una posologia pericolosa`,
      );
      assert.deepEqual(
        result.wrongDosage.map((row) => `${row.label}: ${row.prescribedPosology} → ${row.expectedPosology}`),
        [],
        `${caseId}: la condotta ottimale non può generare una posologia fuori schema`,
      );
    }
  });

  it("riconosce il sovradosaggio di dieci volte su ogni intervallo del catalogo", () => {
    for (const { caseId, drug, range } of posologyRangeRows()) {
      const tenfold = `${range.max * 10} ${range.unit === "ui" ? "UI" : range.unit}${range.perKg ? "/kg" : ""}`;
      const verdict = evaluatePosologyRange(tenfold, range, { route: range.routes?.[0] ?? null });
      assert.equal(verdict.redFlag, true, `${caseId}/${drug}: ${tenfold} dovrebbe essere una red flag`);
    }
  });

  it("accetta la dose minima e la dose massima dichiarate", () => {
    for (const { caseId, drug, range } of posologyRangeRows()) {
      for (const dose of [range.min, range.max]) {
        const written = [
          `${String(dose).replace(".", ",")} ${range.unit === "ui" ? "UI" : range.unit}${range.perKg ? "/kg" : ""}`,
          range.routes?.[0] ?? "",
          range.perDay?.[0] === 1 ? "al giorno" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const verdict = evaluatePosologyRange(written, range, {
          route: range.routes?.[0] ?? null,
          patientWeightKg: null,
        });
        assert.ok(
          verdict.status === "accepted" || verdict.status === "imprecise",
          `${caseId}/${drug}: «${written}» → ${verdict.status} (${verdict.feedback})`,
        );
        assert.equal(verdict.redFlag, false, `${caseId}/${drug}: «${written}» non è pericolosa`);
      }
    }
  });
});
