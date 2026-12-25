/**
 * Il ricettario espone solo il principio attivo.
 *
 *   npx tsx --test lib/medications/dci-catalog.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { commercialBrandNames, visibleMedicationName } from "./dci";

function seedRows(): Array<{ commercialName: string; activeIngredient: string; searchAliases: string[] }> {
  const text = readFileSync("scripts/seed-medications.ts", "utf8");
  const rows: Array<{ commercialName: string; activeIngredient: string; searchAliases: string[] }> = [];
  const blocks = text.split(/\n  \{/);
  for (const block of blocks) {
    const commercial = block.match(/commercialName:\s*"([^"]+)"/);
    const ingredient = block.match(/activeIngredient:\s*"([^"]+)"/);
    const aliases = block.match(/searchAliases:\s*\[([^\]]*)\]/);
    if (!commercial || !ingredient || !aliases) continue;
    const searchAliases = [...aliases[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    rows.push({
      commercialName: commercial[1],
      activeIngredient: ingredient[1],
      searchAliases,
    });
  }
  return rows;
}

describe("catalogo DCI del ricettario", () => {
  it("usa il principio attivo come etichetta e tiene il nome commerciale solo negli alias", () => {
    const rows = seedRows();
    assert.ok(rows.length >= 90, `catalogo troppo piccolo: ${rows.length}`);
    const brands = new Set(commercialBrandNames());
    for (const row of rows) {
      assert.equal(row.commercialName, row.activeIngredient);
      assert.equal(
        visibleMedicationName(row.commercialName, row.activeIngredient),
        row.activeIngredient,
      );
      assert.equal(brands.has(row.commercialName.toLowerCase()), false, row.commercialName);
      for (const alias of row.searchAliases) {
        assert.notEqual(alias.toLowerCase(), row.activeIngredient.toLowerCase());
      }
    }
  });

  it("risolve i nomi commerciali storici nel principio attivo visibile", () => {
    assert.equal(visibleMedicationName("Lasix", "Furosemide"), "Furosemide");
    assert.equal(visibleMedicationName("Cardioaspirin", ""), "Acido acetilsalicilico");
    assert.equal(
      visibleMedicationName("Augmentin", "Amoxicillina/Acido clavulanico"),
      "Amoxicillina/Acido clavulanico",
    );
    const lasix = seedRows().find((row) => row.searchAliases.includes("Lasix"));
    assert.ok(lasix);
    assert.equal(lasix?.commercialName, "Furosemide");
    const augmentin = seedRows().find((row) => row.searchAliases.includes("Augmentin"));
    assert.ok(augmentin);
    assert.equal(augmentin?.activeIngredient, "Amoxicillina/Acido clavulanico");
  });
});
