import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isActionIdExecuted } from "@/lib/services/evaluation-clinical-esc";
import {
  MACRO_AREA_WEIGHTS,
  computeTotalScoreTrentesimi,
  dimensionContributionTrentesimi,
} from "@/lib/services/evaluation-scoring";
import {
  boundedRagAdjustment,
  citationBacked,
  composeHybridPillarScores,
  stampWaterfallFinals,
  waterfallFinals,
  type HybridScoreInput,
} from "@/lib/services/hybrid-pillar-scoring";
import {
  buildUnifiedSimulationTrace,
  containsCorrectSolutionKey,
  formatUnifiedTraceForPrompt,
  toPublicRefertoFields,
} from "@/lib/services/unified-simulation-trace";

const baseInput: HybridScoreInput = {
  matrixClinical: 80,
  clinicalAuditScore: 60,
  clinicalAuditEvaluable: true,
  timeMalusFraction: 0.2,
  failedDiagnosisAttempts: 1,
  clinicalKiller: false,
  diagnosisLevel: "EXACT_OR_SYNONYM",
  contraindicatedDrugs: [],
  anamnesisCap: null,
  legalBase: { score: 80, findings: [{ id: "differential", label: "Differenziale", detail: "", penalty: 20 }] },
  legalAuditScore: 78,
  consentNote: "Modulo registrato.",
  legalSevereCap: false,
  appropriatenessScore: 70,
  physicalExamDelta: 4,
  economyScore: 40,
  economyComment: "Spreco su un esame ridondante.",
  empathyComposite: 90,
  finalStress: 85,
  ragClinical: { score: 10, feedback: "Scostamento da ESC STEMI 2023." },
  ragLegal: { score: 100, feedback: "Conforme a Gelli-Bianco 24/2017, art. 5." },
  ragSourceTitles: ["Linee guida ESC STEMI 2023.pdf", "Legge Gelli-Bianco 24/2017"],
};

describe("hybrid pillar scoring", () => {
  it("recognizes hyphen and underscore as the same action id", () => {
    assert.equal(isActionIdExecuted("ecg-12", new Set(["ecg_12"]), []), true);
    assert.equal(isActionIdExecuted("ecg-12", new Set(["troponin"]), []), false);
  });

  it("keeps time, wrong diagnosis, stress and fatal allergy after the RAG nudge", () => {
    const scored = composeHybridPillarScores(baseInput);
    assert.ok(scored.scores.clinical < 80);
    assert.ok(scored.scores.clinical > 0);
    const kinds = scored.waterfall.clinical.map((step) => step.kind);
    assert.ok(kinds.includes("penalty"));
    assert.equal(scored.waterfall.clinical.some((step) => step.label === "Diagnosi errate"), true);
    assert.equal(scored.waterfall.clinical.some((step) => step.label === "Malus tempo"), true);
    assert.equal(scored.scores.empathy, 74);

    const killed = composeHybridPillarScores({
      ...baseInput,
      clinicalKiller: true,
      ragClinical: { score: 100, feedback: "ESC STEMI 2023 rispettata." },
    });
    assert.equal(killed.scores.clinical, 0);
    assert.equal(
      boundedRagAdjustment({
        deterministic: 0,
        ragScore: 100,
        feedback: "ESC STEMI 2023",
        sourceTitles: baseInput.ragSourceTitles,
        frozen: true,
      }),
      0,
    );
  });

  it("does not let RAG replace a pillar", () => {
    const scored = composeHybridPillarScores({
      ...baseInput,
      timeMalusFraction: 0,
      failedDiagnosisAttempts: 0,
      ragClinical: { score: 0, feedback: "Violazione di ESC STEMI 2023." },
    });
    assert.ok(scored.scores.clinical >= 60);
    assert.notEqual(scored.scores.clinical, 0);
  });

  it("keeps exams and economy independent", () => {
    const scored = composeHybridPillarScores(baseInput);
    assert.notEqual(scored.scores.exams, scored.scores.economy);
    assert.equal(scored.scores.economy, 40);
    assert.equal(scored.scores.exams, 74);
  });

  it("exposes one legal score for the pillar and the CTU section", () => {
    const scored = composeHybridPillarScores(baseInput);
    const stamped = stampWaterfallFinals(scored.waterfall, scored.scores);
    assert.equal(waterfallFinals(stamped).legal, scored.scores.legal);
    const capped = composeHybridPillarScores({
      ...baseInput,
      legalBase: { score: 100, findings: [] },
      legalSevereCap: true,
    });
    assert.ok(capped.scores.legal <= 35);
    const consented = composeHybridPillarScores(baseInput);
    assert.ok(consented.scores.legal > 0);
  });

  it("nudges only when the text names a retrieved document", () => {
    const titles = baseInput.ragSourceTitles;
    assert.equal(citationBacked("Dolore escluso, processo corretto.", titles), false);
    assert.equal(citationBacked("Come da linea guida ESC.", titles), false);
    assert.equal(citationBacked("Condotta coerente con ESC STEMI 2023.", titles), true);
    assert.equal(citationBacked("Condotta coerente con ESC STEMI 2023.", []), false);
  });

  it("applies the anamnesis cap and the diagnosis bar after every raise", () => {
    const generous = { ...baseInput, matrixClinical: 100, clinicalAuditScore: 100, timeMalusFraction: 0, failedDiagnosisAttempts: 0 };
    assert.equal(composeHybridPillarScores({ ...generous, anamnesisCap: 15 }).scores.clinical, 15);
    assert.equal(composeHybridPillarScores({ ...generous, diagnosisLevel: "WRONG_OR_EMPTY" }).scores.clinical, 39);
    assert.ok(composeHybridPillarScores({ ...generous, diagnosisLevel: "PARTIAL_SYNDROMIC" }).scores.clinical >= 80);
  });

  it("keeps the clinical audit within 15 points and never across the threshold", () => {
    const clinical = (matrixClinical: number, clinicalAuditScore: number) =>
      composeHybridPillarScores({ ...baseInput, ragClinical: null, timeMalusFraction: 0, failedDiagnosisAttempts: 0, matrixClinical, clinicalAuditScore }).scores.clinical;
    assert.equal(clinical(80, 60), 72);
    assert.equal(clinical(100, 0), 85);
    assert.equal(clinical(45, 0), 40);
    assert.equal(clinical(30, 100), 39);
    const nudged = composeHybridPillarScores({
      ...baseInput, timeMalusFraction: 0, failedDiagnosisAttempts: 0, matrixClinical: 38, clinicalAuditScore: 38,
      ragClinical: { score: 100, feedback: "Condotta coerente con ESC STEMI 2023." },
    });
    assert.equal(nudged.scores.clinical, 39);
  });

  it("charges a contraindicated drug on the whole clinical pillar", () => {
    const clean = { ...baseInput, timeMalusFraction: 0, failedDiagnosisAttempts: 0 };
    const before = composeHybridPillarScores(clean).scores.clinical;
    const after = composeHybridPillarScores({ ...clean, contraindicatedDrugs: ["Propranololo"] }).scores.clinical;
    assert.equal(before - after, 40);
  });

  it("matches the trentesimi total to the five contributions", () => {
    const scored = composeHybridPillarScores(baseInput);
    const weights = MACRO_AREA_WEIGHTS;
    const contributions = [
      dimensionContributionTrentesimi(scored.scores.clinical, weights.clinicalDiagnostic),
      dimensionContributionTrentesimi(scored.scores.legal, weights.legalCompliance),
      dimensionContributionTrentesimi(scored.scores.exams, weights.examAppropriateness),
      dimensionContributionTrentesimi(scored.scores.empathy, weights.empathy),
      dimensionContributionTrentesimi(scored.scores.economy, weights.economicSustainability),
    ];
    const sum = Math.round(contributions.reduce((acc, value) => acc + value, 0) * 10) / 10;
    assert.equal(sum, computeTotalScoreTrentesimi(scored.scores));
    const stamped = stampWaterfallFinals(scored.waterfall, scored.scores);
    assert.deepEqual(waterfallFinals(stamped), scored.scores);
  });
});

describe("unified simulation trace", () => {
  it("keeps every maneuver and every exam report", () => {
    const trace = buildUnifiedSimulationTrace({
      chatHistory: [{ role: "user", content: "Da quanto ha dolore?" }],
      physicalExams: [
        { id: "blood-pressure", name: "Pressione arteriosa", finding: "150/90 mmHg" },
        { id: "auscultation", name: "Auscultazione cardiaca", finding: "Soffio sistolico" },
      ],
      requestedExamIds: ["ecg", "troponin"],
      exams: [
        { id: "ecg", name: "ECG", cost: 20 },
        { id: "troponin", name: "Troponina", cost: 15 },
      ],
      examOverrides: {
        ecg: { summary: "Sopraslivellamento anteriore", isAbnormal: true, formattedText: "ECG: STEMI anteriore" },
      },
      examRules: { indicated: ["ecg", "troponin"], acceptable: [], inappropriate: [], fatal: [] },
      diagnosisEntered: "angina",
      diagnosisVerdict: { level: "WRONG_OR_EMPTY", rationale: "Patologia diversa da quella del caso." },
    });
    const prompt = formatUnifiedTraceForPrompt(trace);
    assert.match(prompt, /Pressione arteriosa/);
    assert.match(prompt, /Auscultazione cardiaca/);
    assert.match(prompt, /Sopraslivellamento anteriore/);
    assert.equal(trace.diagnosis.matchesReference, false);
    assert.match(prompt, /WRONG_OR_EMPTY/);
  });

  it("shortens only the dialogue when the prompt is too long", () => {
    const trace = buildUnifiedSimulationTrace({
      chatHistory: Array.from({ length: 400 }, (_, index) => ({ role: "user" as const, content: `Domanda ${index} `.repeat(20) })),
      requestedExamIds: ["ecg"],
      exams: [{ id: "ecg", name: "ECG", cost: 20 }],
      prescriptions: [{ commercialName: "Ticagrelor", activeIngredient: "Ticagrelor", route: "orale", posology: "180 mg", price: 1 }],
      informedConsent: true,
      dischargeNote: "Dimissione programmata con doppia antiaggregazione.",
    });
    const prompt = formatUnifiedTraceForPrompt(trace, { maxChars: 6000 });
    assert.ok(prompt.length <= 6000, String(prompt.length));
    for (const fact of [/ECG/, /Ticagrelor/, /doppia antiaggregazione/, /CONSENSO: raccolto/]) assert.match(prompt, fact);
  });

  it("keeps the public referto free of correctSolution", () => {
    const view = toPublicRefertoFields({
      correctSolution: "STEMI",
      feedback: { correctSolution: "STEMI" },
      scoreWaterfall: { clinical: [] },
    });
    assert.equal(containsCorrectSolutionKey(view), false);
  });
});
