/** Recap cronologico: costruzione, vecchi report, coda del browser e viste. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportAnnexSections } from "@/components/report/ReportAnnexSections";
import { ClinicalMatrixPanel } from "@/components/report/ReportMathPanels";
import { buildReportAnnexes, splitWrittenReport } from "@/lib/reports/report-annexes";
import { RecapOutbox } from "@/lib/simulator/recap-outbox";
import { RECAP_SOURCE, buildSessionRecap, readStoredRecap, type RecapMilestoneRow } from "@/lib/simulator/session-recap";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 8, minute));
const row = (
  source: string,
  category: string,
  minute: number,
  label: string,
  evidence: unknown,
  milestoneKey = `recap:${category}:${minute}`,
): RecapMilestoneRow => ({
  milestoneKey,
  label,
  category,
  source,
  evidence: typeof evidence === "string" ? evidence : JSON.stringify(evidence),
  detectedAt: at(minute),
});

const full = () =>
  buildSessionRecap({
    startedAt: at(0),
    closedAt: at(30),
    chat: [
      { role: "user", content: "Dove ha dolore?", createdAt: at(1).toISOString() },
      { role: "assistant", content: "Al petto.", createdAt: at(1).toISOString() },
      { role: "user", content: "[AZIONE_MEDICA: PRESCRIZIONE] L'utente ha prescritto X", createdAt: at(8).toISOString() },
      { role: "user", content: "[SISTEMA - AZIONE MEDICO]: Somministrata terapia: X", createdAt: at(8).toISOString() },
    ],
    milestones: [
      row(RECAP_SOURCE, "pressione", 2, "Pressione arteriosa", { ref: "blood-pressure", text: "150/90 mmHg" }),
      row(RECAP_SOURCE, "pressione", 12, "Pressione arteriosa", { ref: "blood-pressure", text: "125/80 mmHg" }),
      row(RECAP_SOURCE, "manovra", 3, "Torace", { ref: "lung-auscultation", text: "Murmure presente" }),
      row(RECAP_SOURCE, "nota", 4, "Nota", { text: "Pensare a STEMI" }),
      row(RECAP_SOURCE, "esame", 5, "ECG 12 derivazioni", { ref: "ecg" }),
      row("exam_request", "exam", 6, "Esame richiesto: Troponina", "troponina-hs — Troponina hs", "richiesto_troponina"),
      row("emergency_command", "clinical", 7, "RCP", "rcp — RCP × 2", "emergency_rcp"),
      row("user_action", "legal", 9, "Consenso", "informed_consent", "consenso_informato"),
      row(RECAP_SOURCE, "diagnosi", 10, "Tentativo", { text: "Reflusso", level: "WRONG_OR_EMPTY" }),
      row(RECAP_SOURCE, "diagnosi", 14, "Tentativo", { text: "STEMI anteriore", level: "EXACT_OR_SYNONYM" }),
      row("server_verdict", "clinical", 14, "Verdetto", { text: "STEMI anteriore", level: "EXACT_OR_SYNONYM" }, "final_diagnosis_verdict"),
    ],
    requestedExamIds: ["ecg", "troponina-hs"],
    examReports: { ecg: { summary: "Sopraslivellamento ST", isAbnormal: true } },
    prescriptions: [{ commercialName: "Aspirina", route: "orale", posology: "300 mg", price: 2, prescribedAt: at(8).toISOString() }],
  });

describe("session recap", () => {
  it("puts every kind of action in one chronological list", () => {
    const recap = full();
    assert.deepEqual(
      recap.events.map((event) => event.kind),
      ["domanda", "pressione", "manovra", "nota", "esame", "esame", "procedura", "farmaco", "consenso", "diagnosi", "pressione", "diagnosi"],
    );
    assert.equal(recap.events[0]!.detail, "Al petto.");
    assert.equal(recap.events.filter((event) => event.kind === "domanda").length, 1);
    assert.deepEqual(recap.events[4]!.badge, { label: "Alterato", tone: "risk" });
    assert.equal(recap.events[5]!.title, "Troponina hs");
    assert.match(recap.events[6]!.title, /2 volte/);
    assert.equal(recap.events[9]!.badge?.label, "Diagnosi errata");
  });

  it("does not repeat a procedure or a manoeuvre already in the log", () => {
    const recap = buildSessionRecap({
      milestones: [
        row(RECAP_SOURCE, "procedura", 3, "RCP", { ref: "rcp" }),
        row("emergency_command", "clinical", 3, "RCP", "rcp — RCP × 1", "emergency_rcp"),
      ],
      physicalExams: [
        { id: "rcp", name: "RCP", finding: "" },
        { id: "gcs", name: "GCS", finding: "15" },
      ],
    });
    assert.deepEqual(recap.events.map((event) => [event.title, event.at === null]), [["RCP", false], ["GCS", true]]);
  });

  it("survives storage and drops malformed events", () => {
    const recap = full();
    assert.deepEqual(readStoredRecap(JSON.parse(JSON.stringify(recap))), JSON.parse(JSON.stringify(recap)));
    assert.equal(readStoredRecap(null), null);
    assert.equal(readStoredRecap({ events: "x" }), null);
    assert.deepEqual(readStoredRecap({ events: [null, 3, { kind: "altro", id: "a", title: "b" }] })?.events, []);
  });
});

const LEGACY = {
  chatHistory: [
    { role: "user", content: "Ha allergie?" },
    { role: "assistant", content: "No." },
  ],
  reportText: "=== ANAMNESI ED ESAME OBIETTIVO ESSENZIALI ===\nDolore toracico.\n\n=== RISCONTRI DIAGNOSTICI E RAGIONAMENTO CLINICO ===\nECG con ST elevato: escluso reflusso.",
  medications: [{ commercialName: "Aspirina", route: "orale", posology: "300 mg", price: 2, prescribedAt: at(8).toISOString() }],
  simulationElapsedMinutes: 75,
  informedConsent: { status: "MISSING", formSigned: false, rationale: "Modulo assente." },
  unifiedTrace: {
    diagnosticExams: [{ id: "ecg", name: "ECG", summary: "", isAbnormal: null, formattedText: "", costEuro: 11.6 }],
    physicalExams: [{ id: "gcs", name: "GCS", finding: "15" }],
  },
};

describe("report annexes", () => {
  it("reads a report closed before the recap existed", () => {
    const annexes = buildReportAnnexes(LEGACY, { openedAt: at(0), closedAt: at(75) });
    assert.equal(annexes.elapsedMinutes, 75);
    assert.deepEqual(annexes.writtenReport.map((item) => item.title), [
      "Anamnesi ed esame obiettivo",
      "Riscontri diagnostici e ragionamento clinico",
    ]);
    assert.equal(annexes.consent?.status, "MISSING");
    assert.deepEqual(annexes.recap.events.map((event) => event.kind).sort(), ["domanda", "esame", "farmaco", "manovra"]);
    const html = renderToStaticMarkup(createElement(ReportAnnexSections, { annexes }));
    assert.match(html, /Referto non conservato/);
    assert.match(html, /Orario non registrato/);
  });

  it("never throws on empty or damaged traces", () => {
    for (const trace of [null, undefined, "x", [], {}, { recap: 3, chatHistory: "x", unifiedTrace: [], relationalAudit: {}, informedConsent: 1, examReports: [] }]) {
      const annexes = buildReportAnnexes(trace);
      assert.deepEqual(annexes.recap.events, []);
      renderToStaticMarkup(createElement(ReportAnnexSections, { annexes }));
    }
  });

  it("keeps a report without headings whole", () => {
    assert.deepEqual(splitWrittenReport("Testo libero"), [{ title: "Referto dello studente", text: "Testo libero" }]);
    assert.deepEqual(splitWrittenReport(""), []);
  });

  it("collapses the transcript on screen and prints it", () => {
    const html = renderToStaticMarkup(createElement(ReportAnnexSections, { annexes: buildReportAnnexes(LEGACY) }));
    const transcript = html.slice(html.indexOf("Trascrizione della chat"));
    assert.match(transcript, /hidden print:block/);
    assert.match(transcript, /Ha allergie\?/);
    assert.match(html.slice(0, html.indexOf("Trascrizione della chat")), /aria-expanded="true"/);
  });
});

describe("clinical matrix", () => {
  it("keeps every tab in the page, so the PDF has all of them", () => {
    const html = renderToStaticMarkup(
      createElement(ClinicalMatrixPanel, {
        matrix: {
          physicalExams: { performed: [{ id: "gcs", name: "GCS", finding: "15" }] },
          procedures: [{ id: "rcp", name: "RCP", finding: "Eseguita" }],
          diagnosticExams: { requested: [{ id: "ecg", name: "ECG", summary: "ST elevato" }] },
          therapies: { prescribed: [{ commercialName: "Aspirina", posology: "300 mg" }] },
          stressSummary: { finalStress: 30 },
        },
      }),
    );
    for (const text of ["GCS: 15", "RCP · Eseguita", "ST elevato", "300 mg", "finale 30"]) assert.ok(html.includes(text), text);
    assert.equal(html.match(/hidden print:block"/g)?.length, 4);
  });
});

describe("recap outbox", () => {
  it("retries a failed event later with its original time", async () => {
    let now = 1000;
    let online = false;
    const sent: Array<{ id: string; ageMs: number }> = [];
    const box = new RecapOutbox(async (events) => {
      if (!online) throw new Error("offline");
      sent.push(...events.map(({ id, ageMs }) => ({ id, ageMs })));
      return true;
    }, () => now);
    box.add({ id: "evento-01", kind: "manovra", title: "GCS" });
    await box.flush();
    assert.equal(box.pending, 1);
    online = true;
    now = 6000;
    box.add({ id: "evento-02", kind: "nota", title: "Nota" });
    await box.flush();
    assert.deepEqual(sent, [{ id: "evento-01", ageMs: 5000 }, { id: "evento-02", ageMs: 0 }]);
    assert.equal(box.pending, 0);
  });
});
