/** Procedure incongrue: classificazione, penalità con tetto, traccia per gli audit e report. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { buildCoachingDebrief } from "@/lib/reports/coaching-debrief";
import { examsComment } from "@/lib/reports/pillar-comments";
import { CLINICAL_AUDIT_SYSTEM_PROMPT } from "@/lib/services/clinical-audit-service";
import { LEGAL_AUDIT_SYSTEM_PROMPT, buildLegalAuditUserPrompt } from "@/lib/services/legal-audit-service";
import {
  CONTRAINDICATED_PROCEDURES,
  CONTRAINDICATED_PROCEDURE_PENALTY,
  NON_INDICATED_PROCEDURE_PENALTY,
  OPTIONAL_PROCEDURES,
  PROCEDURE_PENALTY_CAP,
  assessProcedures,
  isIncongruousProcedure,
  procedurePenalty,
} from "@/lib/services/procedure-role";
import { optimalConduct, readFormulary } from "@/lib/services/testing/optimal-conduct";
import { simulateProfile } from "@/lib/services/testing/simulate-profile";
import { buildClinicalMatrix, buildUnifiedSimulationTrace, formatUnifiedTraceForPrompt } from "@/lib/services/unified-simulation-trace";
import { EMERGENCY_COMMANDS, EMERGENCY_COMMAND_IDS, emergencyMilestoneKey, mergeEmergencyActions } from "@/lib/simulator/emergency-commands";

const SPECIALIST_IDS: string[] = EMERGENCY_COMMANDS.filter((item) => item.group === "procedure").map((item) => item.id);
const formulary = readFormulary();
let cases: ClinicalCase[] = [];

before(async () => {
  cases = await getCaseRegistry();
});

const byId = (id: string): ClinicalCase => {
  const found = cases.find((item) => item.id === id);
  assert.ok(found, id);
  return found;
};
const assess = (caseId: string, ids: string[]) => assessProcedures({ ...byId(caseId), caseId }, ids);
const roleOf = (caseId: string, id: string) => assess(caseId, [id])[0]?.role;
/** Condotta ottimale più i comandi indicati, sul motore reale. */
async function grade(caseId: string, extra: string[]) {
  const profile = optimalConduct(byId(caseId), formulary);
  return simulateProfile({ ...profile, maneuvers: [...profile.maneuvers, ...extra] });
}

describe("ruolo delle procedure", () => {
  it("riconosce le attese da killer rules, azioni obbligatorie e percorso", () => {
    assert.equal(roleOf("car-f01", "emodinamica-pci"), "indicata");
    assert.equal(roleOf("NEURO-003", "trombectomia-meccanica"), "indicata");
    for (const [caseId, id] of [["PNEUMO-014", "drenaggio-pleurico"], ["NEURO-009", "endoarteriectomia"], ["ONCO-016", "toracoscopia"]] as const) {
      assert.equal(roleOf(caseId, id), "indicata", caseId);
    }
  });

  it("distingue facoltative, non indicate e controindicate", () => {
    assert.equal(roleOf("GASTRO-014", "chirurgia-urgente"), "facoltativa");
    assert.equal(roleOf("car-m04", "emodinamica-pci"), "non indicata");
    assert.equal(roleOf("EMERG-020", "defibrillazione"), "controindicata");
    // Le DAT prevalgono sulla killer rule, che accetta anche la ventilazione invasiva.
    assert.equal(roleOf("PNEUMO-004", "intubazione"), "controindicata");
    assert.equal(roleOf("PNEUMO-004", "ventilazione-non-invasiva"), "indicata");
  });

  it("esenta soltanto ossigenoterapia tra le procedure specialistiche", () => {
    const free = SPECIALIST_IDS.filter((id) => !isIncongruousProcedure(assess("EMAT-004", [id])[0]!));
    assert.deepEqual(free, ["ossigenoterapia"]);
  });

  it("non giudica un caso senza percorso e ignora ciò che non è un comando al letto", () => {
    assert.equal(procedurePenalty(assessProcedures({ caseId: "x" }, ["ercp"])), null);
    assert.deepEqual(assess("car-m04", ["ecg", "troponina", "informed_consent"]), []);
  });

  it("le tabelle nominano casi e comandi veri, senza sovrapporsi", () => {
    for (const [caseId, ids] of Object.entries(OPTIONAL_PROCEDURES)) {
      byId(caseId);
      for (const id of ids) {
        assert.ok(EMERGENCY_COMMAND_IDS.includes(id), `${caseId} ${id}`);
        assert.equal(roleOf(caseId, id), "facoltativa", `${caseId} ${id}`);
      }
    }
    for (const [caseId, entries] of Object.entries(CONTRAINDICATED_PROCEDURES)) {
      for (const id of Object.keys(entries)) assert.equal(roleOf(caseId, id), "controindicata", `${caseId} ${id}`);
    }
  });
});

describe("penalità", () => {
  it("toglie 10 punti di appropriatezza per una procedura invasiva non indicata, senza bocciare", async () => {
    const clean = await grade("car-m04", []);
    const wrong = await grade("car-m04", ["emodinamica-pci"]);
    assert.equal(clean.scores.exams - wrong.scores.exams, NON_INDICATED_PROCEDURE_PENALTY.exams);
    assert.equal(wrong.scores.clinical, clean.scores.clinical);
    assert.ok(clean.finalTotal - wrong.finalTotal <= 0.5);
    assert.ok(wrong.finalTotal < clean.finalTotal && wrong.finalTotal > 28);
    assert.deepEqual(wrong.fatalErrors, []);
    assert.match(wrong.waterfall.exams.find((step) => step.label === "Procedure non appropriate")?.detail ?? "", /Emodinamica/);
  });

  it("porta CAR-M04 sotto 24/30 con tutte le procedure, e si ferma a 6 punti", async () => {
    const clean = await grade("car-m04", []);
    const spam = await grade("car-m04", SPECIALIST_IDS);
    assert.equal(SPECIALIST_IDS.length, 26);
    assert.equal(clean.scores.exams - spam.scores.exams, PROCEDURE_PENALTY_CAP.exams);
    assert.equal(clean.scores.clinical - spam.scores.clinical, PROCEDURE_PENALTY_CAP.clinical);
    assert.equal(Math.round((clean.finalTotal - spam.finalTotal) * 10) / 10, 6);
    assert.ok(spam.finalTotal < 24, String(spam.finalTotal));
    assert.deepEqual(spam.fatalErrors, []);
    // Lo stesso comando premuto più volte conta una volta.
    assert.equal(procedurePenalty(assess("car-m04", ["ercp", "ercp"]))?.exams, NON_INDICATED_PROCEDURE_PENALTY.exams);
  });

  it("cresce con le ripetizioni e pesa di più per le controindicate", () => {
    const { exams, clinical } = procedurePenalty(assess("car-m04", ["ercp", "pacing", "ecls"]))!;
    assert.deepEqual([exams, clinical], [30, 10]);
    const harmful = procedurePenalty(assess("PNEUMO-004", ["intubazione"]))!;
    assert.deepEqual([harmful.exams, harmful.clinical], [15, 10]);
  });

  it("da sola non porta la clinica sotto la soglia di sufficienza", async () => {
    const profile = optimalConduct(byId("car-m04"), formulary);
    const weak = { ...profile, drugs: [], clinicalAudit: 20 };
    const before = await simulateProfile(weak);
    const after = await simulateProfile({ ...weak, maneuvers: [...weak.maneuvers, ...SPECIALIST_IDS] });
    assert.ok(before.measuredScores.clinical > 40 && before.measuredScores.clinical < 77, String(before.measuredScores.clinical));
    assert.equal(after.measuredScores.clinical, 40);
  });

  it("non tocca ossigenoterapia, procedure attese e facoltative", async () => {
    for (const [caseId, id] of [["car-m04", "ossigenoterapia"], ["car-f01", "emodinamica-pci"], ["GASTRO-014", "chirurgia-urgente"]] as const) {
      const clean = await grade(caseId, []);
      const after = await grade(caseId, [id]);
      assert.equal(after.scores.exams, clean.scores.exams, `${caseId} ${id}`);
      assert.equal(after.waterfall.exams.some((step) => step.label === "Procedure non appropriate"), false);
    }
  });

  it("penalizza ossigenoterapia se il caso la controindica", () => {
    const item = {
      goldStandardPath: ["ecg"],
      inappropriateExams: [{ examId: "ossigenoterapia", wasteRationale: "Saturazione normale." }],
    };
    const assessed = assessProcedures(item, ["ossigenoterapia"]);
    assert.deepEqual(assessed.map((entry) => [entry.role, entry.reason]), [["controindicata", "Saturazione normale."]]);
    assert.equal(procedurePenalty(assessed)?.exams, CONTRAINDICATED_PROCEDURE_PENALTY.exams);
  });

  it("non tocca la condotta ottimale di nessun caso", () => {
    for (const item of cases) {
      const profile = optimalConduct(item, formulary);
      const penalty = procedurePenalty(assessProcedures({ ...item, caseId: item.id }, [...profile.exams, ...profile.maneuvers]));
      assert.equal(penalty, null, `${item.id}: ${penalty?.detail}`);
    }
  });
});

describe("audit e report", () => {
  const milestones = SPECIALIST_IDS.map((id) => ({ milestoneKey: emergencyMilestoneKey(id) }));
  const traceWith = (reportLength = 0) =>
    buildUnifiedSimulationTrace({
      chatHistory: [],
      physicalExams: mergeEmergencyActions([], milestones),
      procedures: assess("car-m04", SPECIALIST_IDS),
      requestedExamIds: Array.from({ length: reportLength }, (_, index) => `esame-${index}`),
      examOverrides: Object.fromEntries(
        Array.from({ length: reportLength }, (_, index) => [`esame-${index}`, { summary: "referto molto lungo ".repeat(15) }]),
      ),
      dischargeNote: "Diario di dimissione completo. ".repeat(30),
    });

  it("il prompt elenca tutte le procedure premute, con il giudizio", () => {
    const text = formatUnifiedTraceForPrompt(traceWith());
    for (const command of EMERGENCY_COMMANDS.filter((item) => item.group === "procedure")) {
      assert.ok(text.includes(`- ${command.label} [`), command.id);
    }
    assert.match(text, /GIUDIZIO DEL SERVER "NON INDICATA": .*Emodinamica \/ PCI/);
    assert.match(CLINICAL_AUDIT_SYSTEM_PROMPT, /"NON INDICATA" O "CONTROINDICATA"/);
    assert.match(LEGAL_AUDIT_SYSTEM_PROMPT, /"NON INDICATA" o "CONTROINDICATA"/);
  });

  it("l'audit legale le riceve anche quando i fatti vengono accorciati", () => {
    const facts = formatUnifiedTraceForPrompt(traceWith(40), { includeTranscript: false });
    for (const compact of [false, true]) {
      const prompt = buildLegalAuditUserPrompt({
        simulationLog: { chatHistory: [], requestedExams: [], prescriptions: [] },
        corpus: [],
        referenceGuidelines: [],
        sourceBasis: "NORMATIVA_NAZIONALE_BASELINE",
        verifiedFacts: facts,
        compact,
      } as unknown as Parameters<typeof buildLegalAuditUserPrompt>[0]);
      assert.match(prompt, /parte centrale omessa/);
      for (const id of SPECIALIST_IDS) {
        const label = EMERGENCY_COMMANDS.find((item) => item.id === id)!.label;
        assert.ok(new RegExp(`GIUDIZIO DEL SERVER "[A-Z ]+": .*${label.replace(/[/.]/g, "\\$&")}`).test(prompt), `${compact ? "compatto" : "completo"}: ${id}`);
      }
    }
  });

  it("il report le mostra fuori dall'esame obiettivo e nei commenti", () => {
    const matrix = buildClinicalMatrix(traceWith());
    assert.equal(matrix.procedures.length, SPECIALIST_IDS.length);
    assert.deepEqual(matrix.physicalExams.performed, []);
    const procedures = matrix.procedures.filter((item) => ["emodinamica-pci", "ossigenoterapia"].includes(item.id));
    assert.equal(examsComment(null, procedures), "Procedure non indicate: Emodinamica / PCI.");
    assert.equal(examsComment(null, []), null);
    assert.match(buildCoachingDebrief({ procedures })[0]?.whatHappened.join(" ") ?? "", /Emodinamica/);
  });
});

describe("script LABO archiviato", () => {
  it("si ferma prima di leggere le credenziali e di aprire il database", () => {
    const source = readFileSync("scripts/archive/sync-lab-gold-cases.ts", "utf8");
    const guard = source.indexOf("\nrefuseToRun();");
    assert.ok(guard > 0);
    assert.ok(guard < source.indexOf("\nloadEnv("));
    assert.ok(guard < source.indexOf("new PrismaClient("));
  });
});
