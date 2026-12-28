/** Con una condotta ottimale, fatta solo di comandi che esistono, ogni caso vale almeno 28/30. */
import assert from "node:assert/strict";
import { it } from "node:test";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import { optimalConduct, readFormulary } from "@/lib/services/testing/optimal-conduct";
import { simulateProfile } from "@/lib/services/testing/simulate-profile";

it("every case in the catalog reaches 28/30 with optimal conduct", async () => {
  const formulary = readFormulary();
  const cases = await getCaseRegistry();
  assert.ok(cases.length >= 327, `Casi nel registro: ${cases.length}`);
  const low: string[] = [];
  for (const item of cases) {
    const result = await simulateProfile(optimalConduct(item, formulary));
    if (result.finalTotal < 28 || result.fatalErrors.length > 0) {
      low.push(`${item.id} ${result.finalTotal} ${result.fatalErrors.map((error) => error.description).join("; ")}`);
    }
  }
  assert.deepEqual(low, []);
});
