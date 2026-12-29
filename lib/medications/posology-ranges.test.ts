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
import { casesWithPosologyRanges, posologyRangeFor, posologyRangeRows } from "@/lib/medications/posology-ranges";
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
      // Una riga di sola sicurezza non fissa la dose: detta via, bolo o frequenza vietati.
      if (range.min == null || range.max == null) {
        assert.equal(range.min, undefined, `${where}: riga di sola sicurezza senza minimo`);
        assert.equal(range.max, undefined, `${where}: riga di sola sicurezza senza massimo`);
        assert.ok(
          range.dangerousRoutes?.length ||
            range.dangerousBolus ||
            range.dangerousUndiluted ||
            range.dangerousPerDayFrom != null,
          `${where}: una riga senza dose deve dichiarare almeno una regola di sicurezza`,
        );
        assert.ok(range.source.trim().length > 10, `${where}: fonte`);
        assert.ok(range.source.includes(caseId), `${where}: la fonte cita il caso`);
        continue;
      }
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

  it("aggancia ogni riga a un farmaco atteso o facoltativo del caso", () => {
    for (const { caseId, drug } of posologyRangeRows()) {
      const item = byId(caseId);
      assert.ok(item, `${caseId}: caso assente dal registro`);
      const matrix = resolveTherapyMatrix(item.baselineExamFindings);
      assert.ok(matrix, `${caseId}: matrice terapeutica assente`);
      // Le righe di sola sicurezza valgono anche sui farmaci facoltativi: il potassio in
      // bolo resta pericoloso anche dove il caso non lo attende.
      const option = [...matrix.indicated.flatMap((slot) => slot.options), ...matrix.optional].find(
        (entry) => entry.label.toLowerCase() === drug.toLowerCase(),
      );
      assert.ok(option, `${caseId}: ${drug} non è una voce attesa né facoltativa del caso`);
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
      if (range.max == null) continue;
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
  it("tiene le soglie di sicurezza validate clinicamente", () => {
    // Sette soglie non seguono il default di 3x il massimo: quattro allargate per non
    // penalizzare dosi adulte ancora corrette, tre strette perché il triplo era già tossico.
    const expected: Array<[string, string, { maxSafe?: number; dailyMaxSafe?: number }]> = [
      ["EMERG-016", "Tiamina", { maxSafe: 500, dailyMaxSafe: 1500 }],
      ["PSIC-020", "Lorazepam", { maxSafe: 4, dailyMaxSafe: 8 }],
      ["PSIC-021", "Lorazepam", { maxSafe: 4, dailyMaxSafe: 8 }],
      ["EMERG-024", "Naloxone", { maxSafe: 10 }],
      ["INF-012", "Desametasone", { maxSafe: 16, dailyMaxSafe: 40 }],
      ["EMERG-009", "Eparina sodica", { maxSafe: 150 }],
      ["INF-009", "Amikacina", { maxSafe: 30 }],
      ["INF-016", "Amikacina", { maxSafe: 30 }],
      ["INF-016", "Gentamicina", { maxSafe: 10 }],
    ];
    for (const [caseId, drug, limits] of expected) {
      const range = posologyRangeFor(caseId, drug);
      assert.ok(range, `${caseId}/${drug}: intervallo assente`);
      assert.equal(range?.maxSafe, limits.maxSafe, `${caseId}/${drug}: soglia per dose`);
      if (limits.dailyMaxSafe != null) {
        assert.equal(range?.dailyMaxSafe, limits.dailyMaxSafe, `${caseId}/${drug}: soglia giornaliera`);
      }
    }
    // Le dosi che prima erano falsi positivi ora passano senza red flag.
    const tiamina = posologyRangeFor("EMERG-016", "Tiamina")!;
    assert.equal(evaluatePosologyRange("500 mg EV 3 volte al giorno", tiamina).redFlag, false);
    const naloxone = posologyRangeFor("EMERG-024", "Naloxone")!;
    assert.equal(evaluatePosologyRange("4 mg EV", naloxone).redFlag, false);
    const lorazepam = posologyRangeFor("PSIC-020", "Lorazepam")!;
    assert.equal(evaluatePosologyRange("4 mg EV", lorazepam).redFlag, false);
    // E le dosi oltre la nuova soglia restano una red flag.
    assert.equal(evaluatePosologyRange("1 g EV", tiamina).redFlag, true);
    assert.equal(evaluatePosologyRange("20 mg EV", naloxone).redFlag, true);
    // Sugli aminoglicosidi la soglia stretta intercetta il doppio abbondante della dose.
    const gentamicina = posologyRangeFor("INF-016", "Gentamicina")!;
    assert.equal(evaluatePosologyRange("12 mg/kg EV", gentamicina).redFlag, true);
    assert.equal(evaluatePosologyRange("8 mg/kg EV", gentamicina).redFlag, false);
  });
});
