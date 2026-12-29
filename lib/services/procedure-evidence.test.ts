/** Procedure e attivazioni: catalogo, registro della sessione, killer rules e azioni obbligatorie. */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import type { ClinicalCase } from "@/lib/data/cases/types";
import { isOrderableExam, isPerformableAction } from "@/lib/exam-aliases";
import { assessFatalErrors } from "@/lib/services/evaluation-killer-switch";
import { requiresInformedConsent } from "@/lib/services/informed-consent-policy";
import { KILLER_RULE_PROCEDURES, narratedProcedureIds } from "@/lib/services/procedure-evidence";
import { optimalConduct, readFormulary } from "@/lib/services/testing/optimal-conduct";
import { emptyAnalytical, simulateProfile } from "@/lib/services/testing/simulate-profile";
import {
  EMERGENCY_COMMANDS,
  EMERGENCY_COMMAND_IDS,
  emergencyMilestoneKey,
  isEmergencyProcedure,
  mergeEmergencyActions,
  proceduresByCategory,
} from "@/lib/simulator/emergency-commands";

const INERT = "Buongiorno, mi racconti cosa succede e da quanto tempo. Resto in attesa e rivaluto domani.";
const NEW_PROCEDURES = [
  "ossigenoterapia", "intubazione", "drenaggio-pleurico", "toracoscopia", "emodinamica-pci", "impianto-pacemaker",
  "cardiochirurgia", "chirurgia-vascolare", "stent-cava", "trombectomia-meccanica", "endoarteriectomia",
  "decompressione-midollare", "elettroconvulsivante", "ercp", "chirurgia-urgente", "radioterapia-urgente",
];
const formulary = readFormulary();
let cases: ClinicalCase[] = [];

const byId = (id: string): ClinicalCase => {
  const found = cases.find((item) => item.id === id);
  assert.ok(found, id);
  return found;
};
const rulesOf = (item: ClinicalCase): string[][] =>
  (item.baselineExamFindings as { killerRules?: { fatalIfOmitted?: string[][] } }).killerRules?.fatalIfOmitted ?? [];
const omissions = (item: ClinicalCase, executedActionIds: string[], narrativeText = INERT): string[] =>
  assessFatalErrors(emptyAnalytical(), {
    baselineExamFindings: item.baselineExamFindings,
    prescribedMedications: [],
    executedActionIds,
    narrativeText,
  })
    .fatalErrors.map((error) => error.description)
    .filter((text) => text.startsWith("Omissione salvavita: "))
    .map((text) => text.replace("Omissione salvavita: ", ""));

before(async () => {
  cases = await getCaseRegistry();
});

describe("catalogo delle procedure", () => {
  it("offre ogni procedura una sola volta, in una sezione, come comando al letto", () => {
    const listed = proceduresByCategory().flatMap((category) => category.commands.map((command) => command.id));
    const expected = EMERGENCY_COMMANDS.filter((command) => command.group === "procedure").map((command) => command.id);
    assert.deepEqual([...listed].sort(), [...expected].sort());
    assert.equal(new Set(EMERGENCY_COMMAND_IDS).size, EMERGENCY_COMMAND_IDS.length);
    for (const id of NEW_PROCEDURES) {
      assert.ok(listed.includes(id), id);
      assert.equal(isPerformableAction(id), true, id);
      assert.equal(isOrderableExam(id), false, id);
      assert.equal(isEmergencyProcedure(id), true, id);
    }
  });

  it("riprende dal registro del server una procedura persa dal browser", () => {
    const merged = mergeEmergencyActions([], [{ milestoneKey: emergencyMilestoneKey("ercp") }]);
    assert.deepEqual(merged.map((item) => item.id), ["ercp"]);
  });

  it("chiede il consenso per l'atto invasivo, non per la chiamata di una squadra", () => {
    for (const id of ["ercp", "drenaggio-pleurico", "toracoscopia", "elettroconvulsivante"]) assert.equal(requiresInformedConsent(id), true, id);
    for (const id of ["emodinamica-pci", "trombectomia-meccanica", "cardiochirurgia", "ossigenoterapia"]) {
      assert.equal(requiresInformedConsent(id), false, id);
    }
  });
});

describe("killer rules e comandi", () => {
  it("ogni voce della tabella esiste nel catalogo dei casi e nomina comandi veri", () => {
    const labels = new Set(cases.flatMap((item) => rulesOf(item).map((group) => group[0]!.toLowerCase())));
    for (const [label, procedures] of Object.entries(KILLER_RULE_PROCEDURES)) {
      assert.ok(labels.has(label), `Regola non usata da nessun caso: ${label}`);
      for (const id of procedures) assert.ok(EMERGENCY_COMMAND_IDS.includes(id), `${label}: ${id}`);
    }
  });

  it("in tutti i casi un comando sblocca solo le regole che la tabella gli assegna", () => {
    for (const item of cases) {
      for (const group of rulesOf(item)) {
        const label = group[0]!.toLowerCase();
        const unlocked = EMERGENCY_COMMAND_IDS.filter((id) => !omissions(item, [id]).includes(label));
        assert.deepEqual(unlocked.sort(), [...(KILLER_RULE_PROCEDURES[label] ?? [])].sort(), `${item.id}: ${label}`);
      }
    }
  });

  const linked: Array<[string, string, string]> = [
    ["car-m02", "ossigenoterapia", "Avvio ossigeno in maschera."],
    ["CARDIO-012", "ventilazione-non-invasiva", "Avvio CPAP."],
    ["car-m03", "pacing", "Avvio il pacing transcutaneo."],
    ["car-m03", "impianto-pacemaker", "Dispongo pacemaker."],
    ["car-d01", "cardiochirurgia", "Chiamo la cardiochirurgia."],
    ["car-d03", "pericardiocentesi", "Eseguo pericardiocentesi."],
    ["ONCO-017", "pericardiocentesi", "Eseguo pericardiocentesi."],
    ["car-f01", "emodinamica-pci", "Attivo emodinamica."],
    ["CARDIO-001", "emodinamica-pci", "Attivo emodinamica."],
    ["EMERG-006", "emodinamica-pci", "Procedo con PCI."],
    ["EMERG-007", "ossigenoterapia", "Avvio ossigeno."],
    ["EMERG-008", "intubazione", "Avvio NIV."],
    ["EMERG-010", "decompressione-toracica", "Eseguo decompressione con ago."],
    ["EMERG-010", "drenaggio-pleurico", "Posiziono un drenaggio."],
    ["GASTRO-008", "ercp", "Chiedo ERCP."],
    ["NEURO-004", "trombectomia-meccanica", "Dispongo trombectomia."],
    ["NEURO-005", "trombectomia-meccanica", "Dispongo trombectomia."],
    ["ONCO-008", "decompressione-midollare", "Chiamo la neurochirurgia."],
    ["CARDIO-027", "chirurgia-vascolare", "Dispongo embolectomia."],
  ];
  for (const [caseId, command, words] of linked) {
    it(`${caseId}: la regola scatta senza atto, si sblocca con ${command} o con le parole`, () => {
      const item = byId(caseId);
      const missing = omissions(item, []).length;
      assert.ok(missing > 0);
      assert.equal(omissions(item, [command]).length, missing - 1, "comando");
      assert.equal(omissions(item, [], `${INERT} ${words}`).length, missing - 1, "testo");
    });
  }

  it("non confonde atti con un nome simile", () => {
    assert.equal(omissions(byId("ONCO-008"), ["decompressione-toracica"]).length, 1);
    assert.equal(omissions(byId("INTMED-015"), ["trombectomia-meccanica"]).length, 1);
    assert.equal(omissions(byId("EMERG-008"), ["ossigenoterapia"]).length, 1);
  });

  it("in arresto le parole non sostituiscono il comando", () => {
    assert.ok(omissions(byId("EMERG-022"), [], `${INERT} Inizio RCP e defibrillazione.`).some((text) => text.startsWith("RCP")));
  });

  it("il voto passa la soglia con il comando e la perde senza", async () => {
    for (const [caseId, command] of [["GASTRO-008", "ercp"], ["NEURO-004", "trombectomia-meccanica"], ["car-m03", "pacing"]] as const) {
      const best = optimalConduct(byId(caseId), formulary);
      const silent = { ...best, report: "=== DIAGNOSI ===\nDiagnosi: come da scheda. Follow-up e segnali di allarme spiegati." };
      assert.ok((await simulateProfile(silent)).finalTotal < 18, `${caseId} senza ${command}`);
      const done = await simulateProfile({ ...silent, consentForm: true, maneuvers: [...silent.maneuvers, command] });
      assert.ok(done.finalTotal >= 18, `${caseId} con ${command} → ${done.finalTotal}`);
    }
  });
});

describe("procedure attese ma non letali", () => {
  const expected = [
    ["PNEUMO-014", "drenaggio-pleurico", "Procedo a drenare con un tubo piccolo."],
    ["NEURO-009", "endoarteriectomia", "Propongo l'endoarteriectomia entro due settimane."],
    ["ONCO-016", "toracoscopia", "Propongo la toracoscopia."],
  ] as const;

  for (const [caseId, command, words] of expected) {
    it(`${caseId}: ${command} vale con il comando o a parole, l'omissione pesa ma non sbarra`, async () => {
      const best = optimalConduct(byId(caseId), formulary);
      assert.ok(best.maneuvers.includes(command));
      const report = "=== DIAGNOSI ===\nDiagnosi: come da scheda. Follow-up e segnali di allarme spiegati.";
      const without = { ...best, report, maneuvers: best.maneuvers.filter((id) => id !== command) };
      const full = await simulateProfile({ ...best, report });
      const omitted = await simulateProfile(without);
      const told = await simulateProfile({ ...without, report: `${report}\n${words}` });
      assert.deepEqual(omitted.fatalErrors, []);
      assert.ok(omitted.finalTotal < full.finalTotal, `${omitted.finalTotal} non è sotto ${full.finalTotal}`);
      assert.ok(omitted.finalTotal >= 18, `omissione → ${omitted.finalTotal}`);
      assert.ok(told.finalTotal > omitted.finalTotal, `a parole ${told.finalTotal}, omessa ${omitted.finalTotal}`);
    });
  }

  it("una negazione non vale come procedura", () => {
    const exams = byId("PNEUMO-014").mandatoryExams;
    assert.deepEqual(narratedProcedureIds(exams, "Non eseguo il drenaggio."), []);
    assert.deepEqual(narratedProcedureIds(exams, "Eseguo il drenaggio."), ["drenaggio-pleurico"]);
  });
});
