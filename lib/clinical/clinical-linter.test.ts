import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { lintClinicalCatalog, type LintRule } from "@/lib/clinical/clinical-linter";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { readFormulary } from "@/lib/services/testing/optimal-conduct";

const formulary = readFormulary();
let cases: ClinicalCase[] = [];

type Mutable = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Regole che scattano su un caso reale dopo una modifica che lo rende incoerente. */
function rulesAfter(id: string, change: (item: Mutable) => void): LintRule[] {
  const source = cases.find((item) => item.id === id);
  assert.ok(source, id);
  const copy = structuredClone(source) as Mutable;
  change(copy);
  const catalog = cases.map((item) => (item.id === id ? (copy as ClinicalCase) : item));
  return lintClinicalCatalog(catalog, formulary)
    .filter((issue) => issue.caseId === id)
    .map((issue) => issue.rule);
}

describe("linter di coerenza clinica", () => {
  before(async () => {
    cases = await getCaseRegistry();
  });

  it("non trova incoerenze nei 327 casi", () => {
    assert.equal(cases.length, 327);
    assert.deepEqual(lintClinicalCatalog(cases, formulary), []);
  });

  it("allergie: farmaco atteso, classe cross-reattiva e profilo mancante", () => {
    const therapy = (label: string) => ({
      indicated: [{ id: "x", label, mode: "required", options: [{ id: "x", label, aliases: [label.toLowerCase()] }] }],
    });
    const withAllergy = (allergy: string, drug: string) => (item: Mutable) => {
      item.baselineExamFindings.allergies = [allergy];
      item.baselineExamFindings.therapyMatrix = therapy(drug);
    };
    assert.ok(rulesAfter("REUMA-011", withAllergy("penicillina", "Amoxicillina")).includes("allergia_terapia"));
    assert.ok(rulesAfter("REUMA-011", withAllergy("penicillina", "Cefalexina")).includes("allergia_terapia"));
    assert.ok(rulesAfter("REUMA-011", withAllergy("aspirina", "Ketorolac")).includes("allergia_terapia"));
    assert.ok(!rulesAfter("REUMA-011", withAllergy("penicillina", "Azitromicina")).includes("allergia_terapia"));
    assert.ok(
      rulesAfter("REUMA-011", (item) => {
        item.baselineExamFindings.allergies = [];
        item.pastMedicalHistory = "Allergia alla penicillina.";
      }).includes("allergia_non_strutturata"),
    );
  });

  it("parametri vitali contro testo, tracciato e segni", () => {
    assert.ok(rulesAfter("EMERG-007", (item) => void (item.description += " SpO2 97% in aria.")).includes("vitali_testo"));
    assert.ok(rulesAfter("EMERG-007", (item) => void (item.baselineExamFindings.vitals.bloodPressure = "110/60")).includes("vitali_testo"));
    assert.ok(rulesAfter("CARDIO-009", (item) => void (item.baselineExamFindings.vitals.heartRate = 90)).includes("vitali_ecg"));
    assert.ok(rulesAfter("LABO-014", (item) => void (item.baselineExamFindings.vitals.temperature = 36.5)).includes("vitali_segni"));
    assert.ok(
      rulesAfter("GASTRO-022", (item) => void (item.physicalExam.summary = "Non presenta ittero.")).includes("referto_obiettivita"),
    );
  });

  it("esame obbligatorio già refertato nel testo", () => {
    assert.deepEqual(
      rulesAfter("GERIA-006", (item) =>
        void item.mandatoryExams.push({ examId: "mmse", name: "MMSE", finding: "27/30", isAbnormal: false, isFatal: false }),
      ),
      ["esame_gia_refertato"],
    );
    // Un'eccezione rivista che non serve più va tolta dalla tabella.
    assert.deepEqual(
      rulesAfter("GERIA-004", (item) => void (item.mandatoryExams = item.mandatoryExams.filter((exam: Mutable) => exam.examId !== "mmse"))),
      ["eccezione_superflua"],
    );
  });

  it("referto con la tariffa al posto dei valori", () => {
    assert.deepEqual(
      rulesAfter("EMAT-013", (item) => void (item.mandatoryExams[0].finding = "DL LB N000002513, 4,80 euro. Emocromo con formula.")),
      ["referto_senza_risultato"],
    );
  });

  it("budget sotto la condotta attesa", () => {
    assert.ok(rulesAfter("PNEUMO-023", (item) => void (item.baselineExamFindings.examBudgetEuro = 5)).includes("budget_insufficiente"));
  });

  it("killer rules senza comando o contro la terapia attesa", () => {
    const rules = (killerRules: unknown) => (item: Mutable) => void (item.baselineExamFindings.killerRules = killerRules);
    for (const broken of [
      { fatalIfPrescribed: [["farmacoinventato"]] },
      { fatalIfOmitted: [["procedura inventata"]] },
      { requiredActs: [{ label: "x", actions: ["comando-inventato"] }] },
      { requiredActs: [{ label: "x" }] },
    ]) {
      assert.ok(rulesAfter("INTMED-024", rules(broken)).includes("regola_non_soddisfacibile"), JSON.stringify(broken));
    }
    assert.ok(
      rulesAfter("INTMED-024", (item) => {
        const label = item.baselineExamFindings.therapyMatrix.indicated[0].anyOf.map((option: Mutable) => option.aliases?.[0] ?? option.label);
        item.baselineExamFindings.killerRules = { fatalIfPrescribed: [label] };
      }).includes("regola_contro_terapia"),
    );
  });

  it("volontà del paziente: testo e tabella devono coincidere", () => {
    assert.deepEqual(
      rulesAfter("GERIA-024", (item) => {
        item.description = item.description.replace(", niente intubazione", "");
        item.pastMedicalHistory = item.pastMedicalHistory.replace(", no intubazione", "");
      }),
      ["volonta_procedura"],
    );
    assert.deepEqual(rulesAfter("EMERG-007", (item) => void (item.pastMedicalHistory += " Rifiuta l'intubazione.")), ["volonta_procedura"]);
  });

  it("tabelle con un caso che non esiste più", () => {
    const issues = lintClinicalCatalog(cases.filter((item) => item.id !== "GERIA-024"), formulary);
    assert.ok(issues.some((issue) => issue.rule === "regola_orfana" && issue.caseId === "GERIA-024"));
  });
});
