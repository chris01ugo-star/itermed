/**
 * Prontuario, catalogo esami e migrazione devono restare allineati:
 * il seed e la migrazione scrivono le stesse righe, il codice e la tabella gli stessi prezzi.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { canonicalExamId, isPanelRebuilt } from "@/lib/exam-aliases";
import { flattenCatalogExams } from "@/lib/exam-catalog-structure";
import { EXAM_DEFAULT_VALUES } from "@/lib/exam-default-values";
import { isBillingUnit, resolveBillingUnit } from "@/lib/medications/billing-unit";
import { evaluateTherapyAppropriateness } from "@/lib/services/evaluation-medications";

const seed = readFileSync("scripts/seed-medications.ts", "utf8");
const migration = readFileSync("prisma/migrations/20261228180000_formulary_exams_expansion/migration.sql", "utf8");

const seedRows = [
  ...seed.matchAll(
    /commercialName: "([^"]+)",\s*activeIngredient: "[^"]+",\s*searchAliases: \[[^\]]*\],\s*dosageForm: "([^"]+)",\s*price: ([\d.]+),\s*billingUnit: "([^"]+)"/g,
  ),
].map(([, name, form, price, unit]) => ({ name: name!, form: form!, price: Number(price), unit: unit! }));

const insertedRows = [
  ...migration.matchAll(/\(gen_random_uuid\(\)::text, '([^']+)', '[^']+', ARRAY\[.*?\]::TEXT\[\], '([^']+)', ([\d.]+), '[^']+', '[ACH]', '([^']+)', CURRENT_TIMESTAMP\)/g),
].map(([, name, form, price, unit]) => ({ name: name!, form: form!, price: Number(price), unit: unit! }));

describe("espansione del prontuario", () => {
  it("dichiara per ogni farmaco un prezzo e un'unità di costo, senza doppioni", () => {
    assert.equal(seedRows.length, [...seed.matchAll(/^    commercialName: "/gm)].length);
    assert.equal(new Set(seedRows.map((row) => `${row.name}|${row.form}`)).size, seedRows.length);
    for (const row of seedRows) {
      assert.ok(isBillingUnit(row.unit), `${row.name}: ${row.unit}`);
      assert.ok(row.price > 0, row.name);
    }
    assert.equal(resolveBillingUnit({}), "confezione");
  });

  it("la migrazione inserisce 109 righe, uguali a quelle del seed", () => {
    assert.equal(insertedRows.length, 109);
    for (const row of insertedRows) {
      assert.deepEqual(seedRows.find((other) => other.name === row.name && other.form === row.form), row, row.name);
    }
  });

  it("la migrazione è rieseguibile e tocca solo prontuario ed esami", () => {
    assert.match(migration, /ADD COLUMN IF NOT EXISTS "billingUnit"/);
    const inserts = migration.match(/INSERT INTO/g) ?? [];
    const guards = migration.match(/ON CONFLICT \([^)]*\) DO NOTHING/g) ?? [];
    assert.equal(guards.length, inserts.length);
    assert.doesNotMatch(migration, /\b(DELETE|DROP|TRUNCATE)\b/);
    const tables = [...migration.matchAll(/(?:ALTER TABLE|INSERT INTO|UPDATE) "(\w+)"/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(tables)].sort(), ["ExamMetadata", "Medication"]);
  });
});

describe("espansione del catalogo esami", () => {
  const catalog = new Set(flattenCatalogExams().map((exam) => exam.id));

  it("i prezzi della migrazione sono quelli del catalogo", () => {
    const [, added = "", aligned = ""] = migration.split(/-- [34]\. /);
    const inserted = [...added.matchAll(/^ {2}\('([\w-]+)', .*?(?:NULL|[\d.]+), (?:NULL|[\d.]+), ([\d.]+), \d+, '/gm)];
    const updated = [...aligned.matchAll(/^ {2}\('([\w-]+)', [\d.]+, ([\d.]+)\)/gm)];
    assert.equal(inserted.length, 24);
    assert.equal(updated.length, 21);
    for (const [, id, price] of [...inserted, ...updated]) {
      assert.ok(catalog.has(id!), id);
      assert.equal(EXAM_DEFAULT_VALUES[id!]?.price, Number(price), id);
    }
  });

  it("ogni comando sdoppiato apre se stesso, non più il pannello", () => {
    for (const id of ["tsh", "ft4", "ft3", "anti-tpo", "anti-tg", "potassio", "sodio", "calcio", "ldl", "trigliceridi", "vitamina-d", "striscio", "covid-molecolare", "ras", "braf", "brca", "tc-colonna"]) {
      assert.ok(catalog.has(id), id);
      assert.equal(canonicalExamId(id), id);
    }
  });

  it("i singoli dosaggi insieme valgono il pannello, uno solo no", () => {
    assert.equal(isPanelRebuilt("tiroide", ["tsh", "ft4", "ft3"]), true);
    assert.equal(isPanelRebuilt("tiroide", ["tsh"]), false);
  });
});

describe("formulazione e associazioni", () => {
  const omitted = (target: Record<string, unknown>, prescriptions: Array<{ commercialName: string; activeIngredient: string; dosageForm: string }>) =>
    evaluateTherapyAppropriateness({
      baselineExamFindings: { therapyMatrix: { indicated: [{ label: "voce", anyOf: [target] }] } },
      prescriptions: prescriptions.map((drug, index) => ({ id: String(index), ...drug })),
    }).omitted.length;
  const drug = (name: string, dosageForm: string) => ({ commercialName: name, activeIngredient: name, dosageForm });

  it("il lorazepam in fiale non è quello in compresse", () => {
    const target = { id: "lorazepam", label: "Lorazepam", aliases: ["lorazepam"], dosageForms: ["fiale"] };
    assert.equal(omitted(target, [drug("Lorazepam", "fiale 4mg")]), 0);
    assert.equal(omitted(target, [drug("Lorazepam", "compresse 1mg")]), 1);
  });

  it("un solo componente non copre un'associazione", () => {
    const target = { id: "levodopa-carbidopa", label: "Levodopa/Carbidopa", aliases: ["levodopa/carbidopa"] };
    assert.equal(omitted(target, [drug("Levodopa/Carbidopa", "compresse 100/25mg")]), 0);
    assert.equal(omitted(target, [drug("Carbidopa", "compresse 25mg")]), 1);
  });
});
