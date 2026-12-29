/**
 * Linter di coerenza clinica su tutto il registro dei casi. Deterministico, senza database e
 * senza LLM. Le regole sono in `lib/clinical/clinical-linter.ts`.
 *
 *   npm run lint:clinical                    esce con 1 se trova un'incoerenza
 *   npm run lint:clinical -- --json out.json
 */
import { writeFileSync } from "node:fs";
import { LINT_RULES, REVIEWED_REPEAT_EXAMS, lintClinicalCatalog, type LintRule } from "@/lib/clinical/clinical-linter";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import { readFormulary } from "@/lib/services/testing/optimal-conduct";

async function main() {
  const args = process.argv.slice(2);
  const jsonPath = args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined;
  const cases = await getCaseRegistry();
  const formulary = readFormulary();
  const issues = lintClinicalCatalog(cases, formulary);

  console.log(`[lint-clinical] ${cases.length} casi, ${formulary.length} farmaci, ${Object.keys(LINT_RULES).length} regole, ${Object.keys(REVIEWED_REPEAT_EXAMS).length} eccezioni revisionate`);
  for (const rule of Object.keys(LINT_RULES) as LintRule[]) {
    const hits = issues.filter((issue) => issue.rule === rule);
    console.log(`  ${hits.length === 0 ? "✓" : "✗"} ${LINT_RULES[rule]}: ${hits.length}`);
    for (const hit of hits) console.log(`      ${hit.caseId}: ${hit.detail}`);
  }
  if (jsonPath) writeFileSync(jsonPath, JSON.stringify(issues, null, 2));
  console.log(`[lint-clinical] ${issues.length === 0 ? "PASS" : `FAIL, ${issues.length} incoerenze`}`);
  if (issues.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("[lint-clinical] FAIL", error);
  process.exitCode = 1;
});
