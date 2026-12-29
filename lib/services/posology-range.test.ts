/**
 * Parser posologico e valutazione a intervallo clinico.
 *
 *   npx tsx --test lib/services/posology-range.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dailyDose, parsePosology } from "@/lib/services/posology-parse";
import { evaluatePosologyRange, type PosologyRangeSpec } from "@/lib/services/posology-range";

const range = (patch: Partial<PosologyRangeSpec> = {}): PosologyRangeSpec => ({
  unit: "mg",
  min: 500,
  max: 1000,
  source: "Test",
  ...patch,
});

describe("parser della posologia", () => {
  it("converte grammi, milligrammi e microgrammi nella stessa unità", () => {
    assert.equal(parsePosology("1 g").dose?.min, 1000);
    assert.equal(parsePosology("1000 mg").dose?.min, 1000);
    assert.equal(parsePosology("0,5 g").dose?.min, 500);
    assert.equal(parsePosology("500 mg").dose?.min, 500);
    assert.equal(parsePosology("0,5 mg").dose?.min, 0.5);
    assert.equal(parsePosology("500 mcg").dose?.min, 0.5);
    assert.equal(parsePosology("500 µg").dose?.min, 0.5);
  });

  it("legge le altre unità del ricettario", () => {
    assert.deepEqual(
      { unit: parsePosology("4000 UI").dose?.unit, min: parsePosology("4000 UI").dose?.min },
      { unit: "ui", min: 4000 },
    );
    assert.equal(parsePosology("1.000.000 UI").dose?.min, 1_000_000);
    assert.equal(parsePosology("20 mEq").dose?.unit, "meq");
    assert.equal(parsePosology("10 ml di calcio cloruro al 10%").dose?.min, 10);
    assert.equal(parsePosology("2 puff").dose?.unit, "puff");
    assert.equal(parsePosology("20 gocce").dose?.unit, "gtt");
    assert.equal(parsePosology("una fiala EV").dose?.min, 1);
    assert.equal(parsePosology("1 cpr / die").dose?.unit, "cpr");
  });

  it("legge gli intervalli e le dosi peso-dipendenti", () => {
    const span = parsePosology("40-80 mg EV").dose;
    assert.deepEqual({ min: span?.min, max: span?.max }, { min: 40, max: 80 });
    const perKg = parsePosology("0,9 mg/kg").dose;
    assert.equal(perKg?.per.perKg, true);
    assert.equal(perKg?.min, 0.9);
    const rate = parsePosology("5 mcg/kg/min in infusione").dose;
    assert.deepEqual({ kg: rate?.per.perKg, time: rate?.per.perTime }, { kg: true, time: "min" });
    assert.equal(parsePosology("75 mg/m2 al giorno").dose?.per.perBsa, true);
  });

  it("normalizza la frequenza scritta in ogni forma", () => {
    assert.equal(parsePosology("ogni 12h").perDay, 2);
    assert.equal(parsePosology("BID").perDay, 2);
    assert.equal(parsePosology("2 volte al giorno").perDay, 2);
    assert.equal(parsePosology("1 g x2").perDay, 2);
    assert.equal(parsePosology("ogni 8 ore").perDay, 3);
    assert.equal(parsePosology("TID").perDay, 3);
    assert.equal(parsePosology("ogni 6h").perDay, 4);
    assert.equal(parsePosology("QID").perDay, 4);
    assert.equal(parsePosology("1 cpr / die").perDay, 1);
    assert.equal(parsePosology("ogni 24h").perDay, 1);
    assert.equal(parsePosology("10 mg a settimana").perDay, null);
  });

  it("normalizza via e modalità", () => {
    assert.equal(parsePosology("1 fiala EV").route, "ev");
    assert.equal(parsePosology("per os").route, "os");
    assert.equal(parsePosology("2 cpr per bocca").route, "os");
    assert.equal(parsePosology("0,5 mg IM nella coscia").route, "im");
    assert.equal(parsePosology("4000 UI SC").route, "sc");
    assert.equal(parsePosology("5 mg nebulizzati").route, "inal");
    assert.equal(parsePosology("2 mg sublinguale").route, "sl");
    assert.equal(parsePosology("In infusione continua").mode, "continuous");
    assert.equal(parsePosology("Dose singola (In acuto)").mode, "single");
    assert.equal(parsePosology("Al bisogno").mode, "as_needed");
  });

  it("calcola la dose giornaliera totale da dose singola e frequenza", () => {
    assert.deepEqual(dailyDose(parsePosology("1 g ogni 8 ore")), { min: 3000, max: 3000, unit: "mg" });
    assert.deepEqual(dailyDose(parsePosology("500 mg BID")), { min: 1000, max: 1000, unit: "mg" });
    // Una velocità di infusione non si moltiplica per le somministrazioni.
    assert.equal(dailyDose(parsePosology("2 mg/h in infusione continua")), null);
  });
});

describe("valutazione sull'intervallo clinico", () => {
  it("accetta la dose dentro il range con via e frequenza coerenti", () => {
    const verdict = evaluatePosologyRange("1 g ogni 8 ore per os", range({ perDay: [3], routes: ["os"] }));
    assert.equal(verdict.status, "accepted");
    assert.equal(verdict.credit, 1);
    assert.equal(verdict.redFlag, false);
    assert.equal(verdict.feedback, "");
  });

  it("accetta la stessa dose scritta in un'altra unità o con un altro formato", () => {
    for (const written of ["1 g", "1000 mg", "1.000 mg", "1 grammo"]) {
      assert.equal(evaluatePosologyRange(written, range()).status, "accepted", written);
    }
    assert.equal(evaluatePosologyRange("0,5 g", range({ min: 500, max: 500 })).status, "accepted");
    assert.equal(
      evaluatePosologyRange("500 mcg", range({ unit: "mg", min: 0.5, max: 0.5 })).status,
      "accepted",
    );
  });

  it("tratta ogni 12 ore come 2 volte al giorno", () => {
    const spec = range({ min: 500, max: 500, perDay: [2] });
    assert.equal(evaluatePosologyRange("500 mg ogni 12h", spec).status, "accepted");
    assert.equal(evaluatePosologyRange("500 mg BID", spec).status, "accepted");
    assert.equal(evaluatePosologyRange("500 mg 2 volte al giorno", spec).status, "accepted");
  });

  it("dà credito parziale al sottodosaggio e lo spiega", () => {
    const verdict = evaluatePosologyRange("200 mg", range());
    assert.equal(verdict.status, "underdosed");
    assert.equal(verdict.credit, 0.5);
    assert.equal(verdict.redFlag, false);
    assert.match(verdict.feedback, /sotto il minimo/i);
    assert.match(verdict.feedback, /soglia terapeutica/i);
  });

  it("dà credito parziale alla frequenza imprecisa con dose corretta", () => {
    const verdict = evaluatePosologyRange("1 g una volta al giorno", range({ perDay: [3] }));
    assert.equal(verdict.status, "imprecise");
    assert.equal(verdict.credit, 0.5);
    assert.match(verdict.feedback, /frequenza/i);
  });

  it("segna come red flag l'errore di dieci volte", () => {
    const verdict = evaluatePosologyRange("10 g", range());
    assert.equal(verdict.status, "dangerous");
    assert.equal(verdict.credit, 0);
    assert.equal(verdict.redFlag, true);
    assert.match(verdict.feedback, /sovradosaggio/i);
  });

  it("distingue l'eccesso contenuto dal sovradosaggio pericoloso", () => {
    const spec = range({ min: 40, max: 50, maxSafe: 100 });
    const over = evaluatePosologyRange("75 mg", spec);
    assert.deepEqual([over.status, over.credit, over.redFlag], ["overdosed", 0.5, false]);
    const dangerous = evaluatePosologyRange("500 mg", spec);
    assert.deepEqual([dangerous.status, dangerous.credit, dangerous.redFlag], ["dangerous", 0, true]);
  });

  it("segna come red flag la via pericolosa, qualunque sia la dose", () => {
    const verdict = evaluatePosologyRange(
      "0,5 mg EV",
      range({ unit: "mg", min: 0.3, max: 0.5, routes: ["im"], dangerousRoutes: ["ev"] }),
    );
    assert.equal(verdict.status, "dangerous");
    assert.equal(verdict.redFlag, true);
    assert.match(verdict.feedback, /endovenosa/);
  });

  it("giudica la via sbagliata ma non pericolosa come imprecisione", () => {
    const verdict = evaluatePosologyRange("1 g IM", range({ routes: ["os"] }));
    assert.equal(verdict.status, "imprecise");
    assert.equal(verdict.credit, 0.5);
  });

  it("usa la via registrata dal ricettario quando la posologia non la ripete", () => {
    const spec = range({ routes: ["im"], dangerousRoutes: ["ev"] });
    assert.equal(evaluatePosologyRange("1 g", spec, { route: "ev" }).status, "dangerous");
    assert.equal(evaluatePosologyRange("1 g", spec, { route: "im" }).status, "accepted");
  });

  it("accetta una dose peso-dipendente scritta per kg o in valore assoluto", () => {
    const spec = range({ unit: "mg", min: 0.9, max: 0.9, maxSafe: 1, perKg: true, routes: ["ev"] });
    assert.equal(evaluatePosologyRange("0,9 mg/kg EV", spec).status, "accepted");
    // 63 mg su 70 kg: dentro la banda dell'adulto 60-80 kg.
    assert.equal(evaluatePosologyRange("63 mg EV", spec).status, "accepted");
    // Sotto il minimo anche per l'adulto più leggero.
    assert.equal(evaluatePosologyRange("20 mg EV", spec).status, "underdosed");
    assert.equal(evaluatePosologyRange("0,4 mg/kg EV", spec).status, "underdosed");
  });

  it("stringe la banda di peso quando il caso dichiara il peso del paziente", () => {
    const spec = range({ unit: "mg", min: 15, max: 15, perKg: true });
    assert.equal(evaluatePosologyRange("900 mg", spec, { patientWeightKg: 60 }).status, "accepted");
    assert.equal(evaluatePosologyRange("1200 mg", spec, { patientWeightKg: 60 }).status, "overdosed");
    // Senza peso dichiarato, 1200 mg resta dentro la banda 60-80 kg: nessuna trappola.
    assert.equal(evaluatePosologyRange("1200 mg", spec).status, "accepted");
  });

  it("legge la dose giornaliera totale quando il caso la vincola", () => {
    const spec = range({ unit: "mg", min: 0.5, max: 1, perDay: [1, 2], dailyMax: 2, dailyMaxSafe: 3 });
    assert.equal(evaluatePosologyRange("1 mg 2 volte al giorno", spec).status, "accepted");
    const excessive = evaluatePosologyRange("1 mg ogni 8 ore", spec);
    assert.equal(excessive.status, "overdosed");
    assert.match(excessive.feedback, /giornaliera/i);
    const dangerous = evaluatePosologyRange("1 mg ogni 4 ore", spec);
    assert.equal(dangerous.status, "dangerous");
    assert.equal(dangerous.redFlag, true);
  });

  it("segnala la posologia assente e non giudica ciò che non può leggere", () => {
    // Posologia assente: la riga compare nel report, ma non toglie punti, perché il
    // ricettario non permette di firmare senza posologia e il campo è vuoto solo nei dati legacy.
    assert.equal(evaluatePosologyRange("", range()).status, "missing");
    assert.equal(evaluatePosologyRange("   ", range()).credit, 1);
    assert.equal(evaluatePosologyRange("", range()).redFlag, false);
    // Dose non leggibile ma schema coerente: la dose non viene giudicata.
    const unreadable = evaluatePosologyRange("secondo protocollo", range());
    assert.equal(unreadable.status, "unreadable");
    assert.equal(unreadable.credit, 1);
    // Unità diversa da quella attesa: il range non si applica alla dose.
    assert.equal(evaluatePosologyRange("2 puff", range()).status, "unreadable");
  });

  it("cita la fonte e l'intervallo atteso in ogni esito", () => {
    const verdict = evaluatePosologyRange("10 g", range({ source: "EMERG-001, riquadro ERC" }));
    assert.equal(verdict.source, "EMERG-001, riquadro ERC");
    assert.match(verdict.expected, /500-1000 mg/);
    assert.match(verdict.feedback, /Atteso: 500-1000 mg/);
  });

  it("non penalizza lo scostamento su una dose puntuale, ma ne tiene la red flag", () => {
    // INF-008: il copione cita «ceftriaxone 2 g ogni 24 ore», una dose puntuale e non un
    // intervallo validato. Finché resta tale, 1 g non toglie punti: l'alternativa è
    // clinicamente plausibile e il referto la segnala soltanto.
    const spec = range({ unit: "mg", min: 2000, max: 2000, perDay: [1], routes: ["ev"] });
    const half = evaluatePosologyRange("1 g EV ogni 24 ore", spec);
    assert.equal(half.status, "underdosed");
    assert.equal(half.credit, 1);
    assert.equal(half.redFlag, false);
    assert.match(half.feedback, /dose puntuale/i);
    // Lo stesso vale per la frequenza imprecisa e per un eccesso contenuto.
    assert.equal(evaluatePosologyRange("2 g EV ogni 12 ore", spec).credit, 1);
    assert.equal(evaluatePosologyRange("3 g EV ogni 24 ore", spec).credit, 1);
    // L'errore macroscopico di dose resta una red flag: 20 g superano la soglia di sicurezza.
    const tenfold = evaluatePosologyRange("20 g EV ogni 24 ore", spec);
    assert.equal(tenfold.status, "dangerous");
    assert.equal(tenfold.credit, 0);
    assert.equal(tenfold.redFlag, true);
    // E così la via pericolosa, indipendentemente dalla dose.
    const byRoute = evaluatePosologyRange("2 g per os", range({
      unit: "mg",
      min: 2000,
      max: 2000,
      routes: ["ev"],
      dangerousRoutes: ["os"],
    }));
    assert.equal(byRoute.status, "dangerous");
    assert.equal(byRoute.redFlag, true);
    // Su un intervallo vero la penalità di metà credito resta attiva.
    const real = evaluatePosologyRange("100 mg", range({ unit: "mg", min: 500, max: 1000 }));
    assert.equal(real.status, "underdosed");
    assert.equal(real.credit, 0.5);
  });

  it("segnala come pericolose le modalità di somministrazione vietate", () => {
    // Potassio: la dose non è fissata, ma il bolo è letale a qualunque dose.
    const kcl: PosologyRangeSpec = {
      unit: "meq",
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source: "INTMED-017, regola di sicurezza",
    };
    const bolus = evaluatePosologyRange("20 mEq EV in bolo", kcl);
    assert.equal(bolus.status, "dangerous");
    assert.equal(bolus.credit, 0);
    assert.equal(bolus.redFlag, true);
    assert.match(bolus.feedback, /bolo/i);
    // In infusione diluita la stessa dose non è un errore, e la dose non viene giudicata.
    const infusion = evaluatePosologyRange("20 mEq EV in infusione continua", kcl);
    assert.equal(infusion.status, "accepted");
    assert.equal(infusion.credit, 1);
    assert.equal(infusion.redFlag, false);
    // Non diluito: pericoloso anche senza la parola bolo.
    assert.equal(evaluatePosologyRange("20 mEq EV non diluito", kcl).redFlag, true);
    // Vasopressore: la dose singola al posto dell'infusione continua è il bolo.
    const nora: PosologyRangeSpec = {
      unit: "mg",
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source: "INF-019, regola di sicurezza",
    };
    assert.equal(evaluatePosologyRange("1 mg EV in dose singola", nora).redFlag, true);
    assert.equal(evaluatePosologyRange("0,1 mcg/kg/min EV in infusione continua", nora).redFlag, false);
  });

  it("segnala la via letale e la frequenza che trasforma uno schema settimanale", () => {
    const vincristina: PosologyRangeSpec = {
      unit: "mg",
      routes: ["ev"],
      dangerousRoutes: ["intratecale"],
      source: "EMAT-013, regola di sicurezza",
    };
    const intrathecal = evaluatePosologyRange("2 mg per via intratecale", vincristina);
    assert.equal(intrathecal.status, "dangerous");
    assert.equal(intrathecal.redFlag, true);
    assert.match(intrathecal.feedback, /intratecale/i);
    assert.equal(evaluatePosologyRange("2 mg EV", vincristina).redFlag, false);

    // Vancomicina nel Clostridioides difficile: la via endovenosa non raggiunge il colon.
    const vancoOs: PosologyRangeSpec = {
      unit: "mg",
      routes: ["os"],
      dangerousRoutes: ["ev"],
      source: "INF-022, regola di sicurezza",
    };
    assert.equal(evaluatePosologyRange("125 mg EV ogni 6 ore", vancoOs).redFlag, true);
    assert.equal(evaluatePosologyRange("125 mg per os ogni 6 ore", vancoOs).redFlag, false);

    // Metotrexato: lo schema giornaliero al posto di quello settimanale.
    const mtx: PosologyRangeSpec = {
      unit: "mg",
      routes: ["os", "sc"],
      dangerousPerDayFrom: 1,
      source: "REUMA-008, regola di sicurezza",
    };
    const daily = evaluatePosologyRange("10 mg per os al giorno", mtx);
    assert.equal(daily.redFlag, true);
    assert.match(daily.feedback, /settimanale/i);
    assert.equal(evaluatePosologyRange("10 mg per os a settimana", mtx).redFlag, false);
  });

  it("legge le dosi per superficie corporea sulla banda dell'adulto", () => {
    const spec = range({ unit: "mg", min: 100, max: 100, perBsa: true, routes: ["ev"] });
    // Dose scritta nella stessa base: confronto diretto.
    assert.equal(evaluatePosologyRange("100 mg/m2 EV", spec).status, "accepted");
    // Dose assoluta: accettata su una superficie di 1,6-2 m².
    assert.equal(evaluatePosologyRange("180 mg EV", spec).status, "accepted");
    // Fuori banda, ma sotto la soglia: scostamento senza red flag.
    assert.equal(evaluatePosologyRange("400 mg EV", spec).redFlag, false);
    // Errore di dieci volte: red flag.
    assert.equal(evaluatePosologyRange("2000 mg EV", spec).redFlag, true);
    // Peso e superficie corporea non si convertono l'uno nell'altra.
    assert.equal(evaluatePosologyRange("3 mg/kg EV", spec).status, "unreadable");
  });

  it("accetta lo schema di carico e quello di mantenimento senza penalizzarne la scelta", () => {
    const amiodarone: PosologyRangeSpec = {
      unit: "mg",
      min: 300,
      max: 300,
      routes: ["ev"],
      modes: ["single"],
      source: "CARDIO-008, carico",
      alternatives: [
        {
          unit: "mg",
          min: 200,
          max: 200,
          perDay: [1],
          routes: ["os"],
          source: "CARDIO-008, mantenimento",
        },
      ],
    };
    assert.equal(evaluatePosologyRange("300 mg EV in bolo", amiodarone).credit, 1);
    assert.equal(evaluatePosologyRange("200 mg per os al giorno", amiodarone).credit, 1);
    // L'intervallo atteso mostra entrambi gli schemi.
    assert.match(evaluatePosologyRange("200 mg per os al giorno", amiodarone).expected, /oppure/);
    // Una dose fuori da entrambi resta un errore, e il fattore dieci resta una red flag.
    assert.equal(evaluatePosologyRange("3 g EV", amiodarone).redFlag, true);
    // Una regola di sicurezza non si aggira scegliendo l'altro schema.
    const withSafety: PosologyRangeSpec = {
      ...amiodarone,
      dangerousRoutes: ["intratecale"],
      alternatives: [{ ...amiodarone.alternatives![0]!, dangerousRoutes: ["intratecale"] }],
    };
    assert.equal(evaluatePosologyRange("200 mg per via intratecale", withSafety).redFlag, true);
  });

  it("riporta il nome del farmaco e la nota del caso nel riscontro", () => {
    const verdict = evaluatePosologyRange("10 mg", range({ min: 1, max: 2, rationale: "La dose è per chilo." }), {
      drugLabel: "Prednisone",
    });
    assert.match(verdict.feedback, /^Prednisone: /);
    assert.match(verdict.feedback, /La dose è per chilo\./);
  });
});
