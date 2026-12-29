/**
 * Appropriatezza terapeutica nel pilastro clinico.
 *
 *   npx tsx --test lib/services/evaluation-medications.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeClinicalAccuracyScore } from "@/lib/services/evaluation-scoring";
import {
  blendClinicalScoreWithTherapy,
  evaluateTherapyAppropriateness,
  THERAPY_SHARE_OF_CLINICAL,
} from "@/lib/services/evaluation-medications";
import type { SessionPrescription } from "@/lib/simulator/prescription-trace";

function rx(
  partial: Pick<SessionPrescription, "id" | "commercialName" | "activeIngredient"> & {
    posology?: string;
  },
): SessionPrescription {
  return {
    dosageForm: "fiala",
    price: 1,
    route: "endovenosa",
    category: "Cardiologia",
    posology: "secondo protocollo",
    trace: "",
    prescribedAt: "2026-10-08T00:00:00.000Z",
    ...partial,
  };
}

describe("evaluateTherapyAppropriateness", () => {
  it("scores first-line drugs from legacy goldTherapy and ignores non-drug steps", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        goldTherapy: {
          immediate: [
            "posizione_seduta",
            "O2_CPAP_Boussignac_o_NIMV_PEEP_5_10",
            "furosemide_ev_40_80_mg_entro_30_min",
            "nitroglicerina_ev_se_PAS_gt_110",
          ],
        },
      },
      prescriptions: [rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide" })],
    });

    assert.equal(result.applicable, true);
    assert.equal(result.indicatedExpected, 2);
    assert.equal(result.indicatedMet, 1);
    assert.equal(result.omitted.length, 1);
    assert.match(result.omitted[0]!.label, /nitroglicerina/i);
    assert.equal(result.score, 50);
    assert.equal(result.weight, THERAPY_SHARE_OF_CLINICAL);
  });

  it("penalises a non-lethal contraindicated drug without treating it as indicated", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        goldTherapy: {
          immediate: ["atropina_1mg_ev_tentabile"],
          contraindicated: ["beta_bloccanti", "verapamil", "diltiazem_bradicardizzante"],
        },
      },
      prescriptions: [
        rx({ id: "atropina", commercialName: "Atropina", activeIngredient: "Atropina" }),
        rx({ id: "isoptin", commercialName: "Isoptin", activeIngredient: "Verapamil" }),
      ],
    });

    assert.equal(result.indicatedMet, 1);
    assert.equal(result.contraindicated.length, 1);
    assert.match(result.contraindicated[0]!.matchedPrescription ?? "", /verapamil/i);
    assert.equal(result.score, 60);
  });

  it("accepts any drug in a rate-control group and a DOAC for anticoagulation", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        goldTherapy: {
          rateControl: ["metoprololo iv", "esmololo iv", "diltiazem"],
          anticoagulation: "DOAC (Nota AIFA 95)",
        },
      },
      prescriptions: [
        rx({ id: "seloken", commercialName: "Seloken", activeIngredient: "Metoprololo" }),
        rx({ id: "eliquis", commercialName: "Eliquis", activeIngredient: "Apixaban" }),
      ],
    });

    assert.equal(result.indicatedExpected, 2);
    assert.equal(result.indicatedMet, 2);
    assert.equal(result.score, 100);
  });

  it("turns a stop-the-drug step into a contraindication, not a required prescription", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        goldTherapy: {
          immediate: ["sospensione_digossina_ramipril_spironolattone", "insulina_piu_glucosata_ev"],
        },
      },
      prescriptions: [rx({ id: "lanoxin", commercialName: "Lanoxin", activeIngredient: "Digossina" })],
    });

    assert.equal(result.correct.length, 0);
    assert.equal(result.contraindicated.length, 1);
    assert.ok(result.omitted.some((item) => /insulina/i.test(item.label)));
  });

  it("penalises explicit over-treatment from therapyMatrix", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            { id: "paracetamolo", label: "Paracetamolo", aliases: ["paracetamolo"] },
          ],
          inappropriate: [
            { id: "amoxicillina", label: "Antibiotico non indicato", aliases: ["amoxicillina", "augmentin"] },
          ],
          contraindicated: [],
        },
      },
      prescriptions: [
        rx({ id: "tachipirina", commercialName: "Tachipirina", activeIngredient: "Paracetamolo" }),
        rx({ id: "augmentin", commercialName: "Augmentin", activeIngredient: "Amoxicillina/Acido clavulanico" }),
      ],
    });

    assert.equal(result.indicatedMet, 1);
    assert.equal(result.inappropriate.length, 1);
    assert.equal(result.score, 75);
  });

  it("leaves the clinical score unchanged when the case has no therapy matrix", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: { examBudgetEuro: 400 },
      prescriptions: [rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide" })],
    });
    assert.equal(result.applicable, false);
    assert.equal(blendClinicalScoreWithTherapy(80, result.score, { applicable: false }), 80);
  });

  it("blends therapy as 20% of the clinical pillar and does not raise an iatrogenic zero", () => {
    assert.equal(blendClinicalScoreWithTherapy(80, 50), 74);
    assert.equal(
      blendClinicalScoreWithTherapy(0, 100, { iatrogenicCritical: true }),
      0,
    );
  });

  it("gives full credit when the posology is one of validDosages", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            {
              id: "furosemide",
              label: "Furosemide",
              aliases: ["furosemide", "lasix"],
              validDosages: ["1 fiala EV", "Dose singola (In acuto)"],
            },
          ],
        },
      },
      prescriptions: [
        rx({
          id: "lasix",
          commercialName: "Lasix",
          activeIngredient: "Furosemide",
          posology: "1 fiala EV",
        }),
      ],
    });

    assert.equal(result.indicatedMet, 1);
    assert.equal(result.wrongDosage.length, 0);
    assert.equal(result.score, 100);
  });

  it("counts a right drug with the wrong dropdown posology as half a match", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            {
              id: "furosemide",
              label: "Furosemide",
              aliases: ["furosemide", "lasix"],
              validDosages: ["1 fiala EV"],
            },
            {
              id: "nitroglicerina",
              label: "Nitroglicerina",
              aliases: ["nitroglicerina"],
              validDosages: ["In infusione continua"],
            },
          ],
        },
      },
      prescriptions: [
        rx({
          id: "lasix",
          commercialName: "Lasix",
          activeIngredient: "Furosemide",
          posology: "1 cpr / die",
        }),
        rx({
          id: "nitro",
          commercialName: "Nitroglicerina",
          activeIngredient: "Nitroglicerina",
          posology: "In infusione continua",
        }),
      ],
    });

    assert.equal(result.correct.length, 1);
    assert.equal(result.wrongDosage.length, 1);
    assert.equal(result.wrongDosage[0]?.prescribedPosology, "1 cpr / die");
    assert.deepEqual(result.wrongDosage[0]?.validDosages, ["1 fiala EV"]);
    assert.equal(result.omitted.length, 0);
    assert.equal(result.score, 75);
  });

  it("does not judge posology when validDosages is omitted", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [{ id: "furosemide", label: "Furosemide", aliases: ["furosemide"] }],
        },
      },
      prescriptions: [
        rx({
          id: "lasix",
          commercialName: "Lasix",
          activeIngredient: "Furosemide",
          posology: "Al bisogno",
        }),
      ],
    });

    assert.equal(result.wrongDosage.length, 0);
    assert.equal(result.score, 100);
  });


  it("gives full credit when the dose falls inside the clinical range", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            {
              id: "furosemide",
              label: "Furosemide",
              aliases: ["furosemide", "lasix"],
              doseRange: { unit: "mg", min: 40, max: 80, routes: ["ev"], source: "CAR-M02, edema polmonare acuto" },
            },
          ],
        },
      },
      prescriptions: [
        rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide", posology: "60 mg EV" }),
      ],
    });

    assert.equal(result.indicatedMet, 1);
    assert.equal(result.wrongDosage.length, 0);
    assert.equal(result.dangerousDosage.length, 0);
    assert.equal(result.score, 100);
    assert.equal(result.correct[0]?.posologyStatus, "accepted");
    assert.equal(result.correct[0]?.posologySource, "CAR-M02, edema polmonare acuto");
  });

  it("halves the slot for an underdose and explains the physical consequence", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            {
              id: "furosemide",
              label: "Furosemide",
              aliases: ["furosemide", "lasix"],
              doseRange: { unit: "mg", min: 40, max: 80, routes: ["ev"], source: "CAR-M02" },
            },
          ],
        },
      },
      prescriptions: [
        rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide", posology: "5 mg EV" }),
      ],
    });

    assert.equal(result.wrongDosage.length, 1);
    assert.equal(result.wrongDosage[0]?.posologyStatus, "underdosed");
    assert.match(result.wrongDosage[0]?.posologyFeedback ?? "", /sotto il minimo/i);
    assert.equal(result.score, 50);
  });

  it("raises a dedicated red flag for a tenfold overdose on an indicated drug", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            {
              id: "furosemide",
              label: "Furosemide",
              aliases: ["furosemide", "lasix"],
              doseRange: { unit: "mg", min: 40, max: 80, routes: ["ev"], source: "CAR-M02" },
            },
          ],
        },
      },
      prescriptions: [
        rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide", posology: "800 mg EV" }),
      ],
    });

    assert.equal(result.correct.length, 0);
    assert.equal(result.wrongDosage.length, 0);
    assert.equal(result.dangerousDosage.length, 1);
    assert.equal(result.dangerousDosage[0]?.posologyStatus, "dangerous");
    assert.equal(result.score, 0);
    assert.match(result.summary, /posologia pericolosa/);
    // La red flag della posologia non è un danno iatrogeno: lo sbarramento resta ai farmaci critici.
    assert.deepEqual(result.criticalContraindicated, []);
  });

  it("flags a dangerous route on an otherwise indicated drug", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            {
              id: "adrenalina",
              label: "Adrenalina",
              aliases: ["adrenalina"],
              doseRange: {
                unit: "mg",
                min: 0.3,
                max: 0.5,
                routes: ["im"],
                dangerousRoutes: ["ev"],
                source: "EMERG-013, ERC anafilassi",
              },
            },
          ],
        },
      },
      prescriptions: [
        rx({ id: "adre", commercialName: "Adrenalina", activeIngredient: "Adrenalina", posology: "0,5 mg EV" }),
      ],
    });

    assert.equal(result.dangerousDosage.length, 1);
    assert.match(result.dangerousDosage[0]?.posologyFeedback ?? "", /endovenosa/);
  });

  it("keeps the previous behaviour for a drug without a structured range", () => {
    const withPresets = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            { id: "furosemide", label: "Furosemide", aliases: ["furosemide"], validDosages: ["1 fiala EV"] },
          ],
        },
      },
      prescriptions: [
        rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide", posology: "1 cpr / die" }),
      ],
    });
    assert.equal(withPresets.wrongDosage.length, 1);
    assert.equal(withPresets.wrongDosage[0]?.posologyStatus, undefined);
    assert.equal(withPresets.dangerousDosage.length, 0);

    const unjudged = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: { indicated: [{ id: "furosemide", label: "Furosemide", aliases: ["furosemide"] }] },
      },
      prescriptions: [
        rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide", posology: "900 mg EV" }),
      ],
    });
    assert.equal(unjudged.score, 100);
    assert.equal(unjudged.dangerousDosage.length, 0);
  });

  it("accepts a weight-based dose on the adult band when the case declares no weight", () => {
    const matrix = {
      therapyMatrix: {
        indicated: [
          {
            id: "alteplase",
            label: "Alteplase",
            aliases: ["alteplase"],
            doseRange: { unit: "mg", min: 0.9, max: 0.9, maxSafe: 1, perKg: true, routes: ["ev"], source: "NEURO-001" },
          },
        ],
      },
    };
    const perKg = evaluateTherapyAppropriateness({
      baselineExamFindings: matrix,
      prescriptions: [rx({ id: "a", commercialName: "Alteplase", activeIngredient: "Alteplase", posology: "0,9 mg/kg EV" })],
    });
    assert.equal(perKg.score, 100);

    const absolute = evaluateTherapyAppropriateness({
      baselineExamFindings: matrix,
      prescriptions: [rx({ id: "a", commercialName: "Alteplase", activeIngredient: "Alteplase", posology: "63 mg EV" })],
    });
    assert.equal(absolute.score, 100);

    // 54 mg è la dose di un paziente di 60 kg: 60 mg eccede, 80 mg supera anche 1 mg/kg.
    const declaredWeight = evaluateTherapyAppropriateness({
      baselineExamFindings: { ...matrix, patient: { weightKg: 60 } },
      prescriptions: [rx({ id: "a", commercialName: "Alteplase", activeIngredient: "Alteplase", posology: "60 mg EV" })],
    });
    // 0,9 mg/kg è una dose puntuale e non un intervallo validato: l'eccesso contenuto resta
    // segnalato nel referto, ma non toglie credito finché il range non è validato.
    assert.equal(declaredWeight.wrongDosage.length, 0);
    assert.equal(declaredWeight.correct[0]?.posologyStatus, "overdosed");
    assert.match(declaredWeight.correct[0]?.posologyFeedback ?? "", /dose puntuale/i);
    const unsafeForWeight = evaluateTherapyAppropriateness({
      baselineExamFindings: { ...matrix, patient: { weightKg: 60 } },
      prescriptions: [rx({ id: "a", commercialName: "Alteplase", activeIngredient: "Alteplase", posology: "80 mg EV" })],
    });
    assert.equal(unsafeForWeight.dangerousDosage.length, 1);
  });

  it("segnala la modalità pericolosa anche su un farmaco facoltativo", () => {
    // Il potassio è facoltativo nella chetoacidosi: la dose non si giudica, ma il bolo sì.
    const matrix = {
      therapyMatrix: {
        indicated: [
          { id: "insulina", label: "Insulina umana regolare", aliases: ["insulina umana regolare"] },
        ],
        optional: [
          {
            id: "kcl",
            label: "Potassio cloruro",
            aliases: ["potassio cloruro"],
            doseRange: {
              unit: "meq",
              routes: ["ev"],
              modes: ["continuous"],
              dangerousBolus: true,
              source: "INTMED-017, regola di sicurezza",
            },
          },
        ],
      },
    };
    const prescriptions = [
      rx({
        id: "i",
        commercialName: "Actrapid",
        activeIngredient: "Insulina umana regolare",
        posology: "6 UI/h EV in infusione continua",
      }),
      rx({ id: "k", commercialName: "KCl", activeIngredient: "Potassio cloruro", posology: "20 mEq EV in bolo" }),
    ];
    const dangerous = evaluateTherapyAppropriateness({ baselineExamFindings: matrix, prescriptions });
    assert.equal(dangerous.dangerousDosage.length, 1);
    assert.equal(dangerous.dangerousDosage[0]?.label, "Potassio cloruro");
    assert.match(dangerous.dangerousDosage[0]?.posologyFeedback ?? "", /bolo/i);
    assert.match(dangerous.summary, /posologia pericolosa/i);

    // In infusione diluita il farmaco facoltativo non toglie nulla.
    const safe = evaluateTherapyAppropriateness({
      baselineExamFindings: matrix,
      prescriptions: [
        prescriptions[0]!,
        rx({
          id: "k",
          commercialName: "KCl",
          activeIngredient: "Potassio cloruro",
          posology: "20 mEq EV in infusione continua",
        }),
      ],
    });
    assert.equal(safe.dangerousDosage.length, 0);
    assert.equal(safe.score, 100);
  });

  it("feeds the therapeutic score into computeClinicalAccuracyScore", () => {
    const scored = computeClinicalAccuracyScore([], {
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [{ id: "furosemide", label: "Furosemide", aliases: ["furosemide", "lasix"] }],
        },
      },
      prescribedMedications: [rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide" })],
    });

    assert.equal(scored.breakdown.therapy?.applicable, true);
    assert.equal(scored.breakdown.therapy?.score, 100);
    assert.equal(scored.score, 20);
  });

  it("matches DCI labels, case-insensitive associations, and legacy brand aliases", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [
            {
              id: "amox-clav",
              label: "Amoxicillina/Acido clavulanico",
              aliases: ["augmentin"],
            },
            {
              id: "asa",
              label: "Acido acetilsalicilico",
              aliases: ["aspirina", "cardioaspirin"],
            },
          ],
        },
      },
      prescriptions: [
        rx({
          id: "amox",
          commercialName: "Amoxicillina + Acido clavulanico",
          activeIngredient: "AMOXICILLINA + ACIDO CLAVULANICO",
        }),
        rx({
          id: "asa",
          commercialName: "Cardioaspirin",
          activeIngredient: "Acido acetilsalicilico",
        }),
      ],
    });

    assert.equal(result.indicatedMet, 2);
    assert.equal(result.omitted.length, 0);
    assert.equal(result.score, 100);
    assert.match(result.correct[0]?.matchedPrescription ?? "", /amoxicillina/i);
    assert.doesNotMatch(result.correct[0]?.matchedPrescription ?? "", /augmentin/i);
    assert.equal(result.correct[1]?.matchedPrescription, "Acido acetilsalicilico");
  });

  it("never publishes a commercial name as the matched prescription label", () => {
    const result = evaluateTherapyAppropriateness({
      baselineExamFindings: {
        therapyMatrix: {
          indicated: [{ id: "furosemide", label: "Furosemide", aliases: ["furosemide", "lasix"] }],
        },
      },
      prescriptions: [rx({ id: "lasix", commercialName: "Lasix", activeIngredient: "Furosemide" })],
    });
    assert.equal(result.correct[0]?.matchedPrescription, "Furosemide");
  });
});
