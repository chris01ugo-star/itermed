/** Regole introdotte dopo il report live su CAR-F01, una per difetto. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyAuditFailure } from "@/lib/ai/audit-failure";
import { AuditTimeoutError } from "@/lib/ai/audit-call";
import { isPosologyCompatible, allowedRoutes, prescriptionConflict } from "@/lib/medications/route-compatibility";
import { hasEmotionalCue } from "@/lib/reports/emotional-cues";
import { buildEmpathyNeuroCoaching } from "@/lib/services/empathy-neuro-rubric";
import { createLegalAuditTechnicalFallback, isLegalAuditTechnicalFailure, parseLegalAuditResponse, runLegalAudit } from "@/lib/services/legal-audit-service";
import { readPartialReport } from "@/lib/services/simulation-report-data";
import { formatSourceTitle, isBibliographicChunk, selectRelevantChunks } from "@/lib/services/rag-relevance";
import { clipText, decodeHtmlEntities, shortSummary, stripMissingPrice, stripRetrievalMeta } from "@/lib/text/report-text";

const legalParams = {
  simulationLog: { chatHistory: [], requestedExams: [], finalDiagnosis: "SCA" },
  legalChunks: [],
};
const legalAnswer = { complianceScore: 72, executiveSummary: "Condotta documentata." };

describe("legal audit", () => {
  it("accepts an answer with wrong or missing secondary fields", () => {
    const result = parseLegalAuditResponse({
      complianceScore: "72/100",
      overallVerdict: "qualcosa",
      comparativeAnalysis: [
        { userAction: "Consenso non raccolto", isProtected: "false", faultCategory: "sconosciuta" },
        "riga non valida",
        {},
      ],
      uncoveredAreas: null,
    });
    assert.equal(result.status, "EVALUATED");
    assert.equal(result.complianceScore, 72);
    assert.equal(result.comparativeAnalysis.length, 1);
    assert.equal(result.comparativeAnalysis[0]!.isProtected, false);
    assert.deepEqual(result.uncoveredAreas, []);
    assert.throws(() => parseLegalAuditResponse({ executiveSummary: "Senza punteggio" }));
  });

  it("tries again with a shorter prompt and another model", async () => {
    const calls: Array<{ model: string; length: number }> = [];
    const result = await runLegalAudit(
      { ...legalParams, legalChunks: [{ chunkId: "1", title: "Legge 24/2017", text: "Testo. ".repeat(900) }] },
      {
        generate: async ({ model, prompt }) => {
          calls.push({ model, length: prompt.length });
          if (calls.length === 1) throw new AuditTimeoutError("legal", 60_000);
          return legalAnswer;
        },
      },
    );
    assert.equal(result.complianceScore, 72);
    assert.notEqual(calls[0]!.model, calls[1]!.model);
    assert.ok(calls[1]!.length < calls[0]!.length);
  });

  it("records the exact cause of each failed attempt", async () => {
    const errors: unknown[] = [new AuditTimeoutError("legal", 60_000), Object.assign(new Error("no"), { statusCode: 503 })];
    const result = await runLegalAudit(legalParams, {
      generate: async () => {
        throw errors.shift();
      },
    });
    assert.ok(isLegalAuditTechnicalFailure(result));
    assert.deepEqual(result.technicalFailures?.map((item) => item.reason), ["timeout", "http_error"]);
    const invalid = await runLegalAudit(legalParams, { generate: async () => ({}) });
    assert.equal(invalid.technicalFailures?.[0]?.reason, "zod_error");
    assert.equal(classifyAuditFailure(new Error("boh")).reason, "unknown");
  });

  it("reads an old report with the technical text as partial, without a retry", () => {
    const partial = readPartialReport({ legalAudit: createLegalAuditTechnicalFallback() });
    assert.deepEqual(partial?.failedPillars, ["legal"]);
    assert.equal(partial?.canRetry, false);
  });
});

describe("report text", () => {
  it("clips only at the end of a sentence or of a word", () => {
    const text = "La spesa supera il percorso ideale perché non è dimostrato che tale scarto sia ingiustificato";
    for (let max = 20; max < text.length; max += 1) {
      const clipped = clipText(text, max);
      assert.ok(clipped.length <= max);
      const last = clipped.replace(/…$/, "").split(" ").at(-1)!;
      assert.ok(text.split(" ").includes(last), clipped);
    }
  });

  it("decodes entities, also when encoded twice", () => {
    assert.equal(decodeHtmlEntities("Door-to-Balloon &lt;90'"), "Door-to-Balloon <90'");
    assert.equal(decodeHtmlEntities("&amp;lt;90&#39;"), "<90'");
  });

  it("drops retrieval excuses, scoring formulas and missing prices", () => {
    assert.equal(
      stripRetrievalMeta(
        "L'estratto ESC 2023 sulle sindromi coronariche acute fornito contiene solo riferimenti bibliografici. Hai chiesto l'ECG.",
      ),
      "Hai chiesto l'ECG.",
    );
    assert.equal(stripRetrievalMeta("Non è però possibile stabilire dagli estratti forniti se era indicata."), "");
    assert.equal(shortSummary("Diagnosi corretta. Punteggio 100 − 20 con tetto a 20. Terapia errata. Terza frase."), "Diagnosi corretta. Terapia errata.");
    assert.equal(stripMissingPrice("Ritarda la riperfusione; costo non fornito nel catalogo disponibile."), "Ritarda la riperfusione.");
    assert.equal(stripMissingPrice("Costo non fornito nel catalogo disponibile."), "");
    assert.equal(stripMissingPrice("Il costo è alto e non cambia la terapia."), "Il costo è alto e non cambia la terapia.");
  });
});

describe("retrieved sources", () => {
  const bibliography =
    "123. Rossi A, Bianchi B, et al. Eur Heart J 2021;42:3599-3726. 124. Verdi C, Neri D, et al. Circulation 2020;141:e139. 125. Smith J, et al. doi:10.1093/eurheartj/ehad191";
  const advice =
    "Nei pazienti con STEMI si raccomanda l'angioplastica primaria entro 120 minuti dalla diagnosi. L'ECG va eseguito entro 10 minuti dal primo contatto medico.";

  it("excludes bibliographies and documents about other diseases", () => {
    assert.ok(isBibliographicChunk(bibliography));
    assert.ok(!isBibliographicChunk(advice));
    const kept = selectRelevantChunks(
      [
        { title: "ESC_2023_Cardiomyopathies_Guidelines", content: advice },
        { title: "ESC_2023_ACS_Guidelines", content: bibliography },
        { title: "ESC_2023_ACS_Guidelines", content: advice },
        { title: "ESC_2021_Heart_Failure_Guidelines", content: advice },
      ],
      "STEMI anteriore acuto",
      4,
    );
    assert.deepEqual(kept, [{ title: "ESC_2023_ACS_Guidelines", content: advice }]);
  });

  it("shows readable titles", () => {
    assert.equal(formatSourceTitle("ESC_2023_ACS_Guidelines"), "Linee guida ESC 2023 – Sindromi coronariche acute");
    assert.equal(
      formatSourceTitle("Nomenclatore_Tariffario_Specialistica_Ambulatoriale"),
      "Nomenclatore tariffario della specialistica ambulatoriale",
    );
    assert.equal(
      formatSourceTitle("Rif. 2023-ESC-Linee-guida-per-la-gestione-delle-sindromi-coronariche-acute.pdf (Timing PCI)"),
      "Linee guida ESC 2023 – Sindromi coronariche acute (Timing PCI)",
    );
    assert.equal(formatSourceTitle("227-20170317-legge-cd-gelli.pdf - Art. 5"), "Legge 24/2017 (Gelli-Bianco), Art. 5");
    assert.equal(formatSourceTitle("Legge 219/2017, art. 1"), "Legge 219/2017, art. 1");
  });
});

describe("empathy", () => {
  it("does not read an emotion in a factual answer", () => {
    for (const text of [
      "No, non assumo droghe. Di alcol bevo solo occasionalmente.",
      "Non ho paura, mi dica pure.",
      "Prendo un ansiolitico la sera.",
    ]) {
      assert.equal(hasEmotionalCue(text), false, text);
    }
    assert.ok(hasEmotionalCue("Ho paura di morire, dottore."));
  });

  it("never repeats a suggested phrase", () => {
    const chat = Array.from({ length: 4 }, () => [
      { role: "assistant", content: "Ho tanta paura, dottore." },
      { role: "user", content: "Fuma?" },
    ]).flat();
    const { suggestions } = buildEmpathyNeuroCoaching(chat);
    assert.ok(suggestions.length >= 2);
    assert.equal(new Set(suggestions).size, suggestions.length);
  });
});

describe("prescription", () => {
  it("rejects tablets given intravenously", () => {
    assert.ok(!allowedRoutes("compresse 200mg").includes("endovenosa"));
    assert.ok(allowedRoutes("fiale 150mg").includes("endovenosa"));
    assert.equal(isPosologyCompatible({ dosageForm: "compresse 200mg", route: "orale", posology: "1 fiala EV" }), false);
    assert.ok(prescriptionConflict({ dosageForm: "compresse 200mg", route: "endovenosa", posology: "1 fiala EV" }));
    assert.equal(prescriptionConflict({ dosageForm: "fiale 150mg", route: "endovenosa", posology: "1 fiala EV" }), null);
    assert.equal(prescriptionConflict({ dosageForm: "compresse 200mg", route: "orale", posology: "1 compressa al giorno" }), null);
  });
});
