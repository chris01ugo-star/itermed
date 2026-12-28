/**
 * Voto massimo raggiungibile in ogni caso, con la condotta ottimale e i soli comandi
 * presenti nel simulatore. Motore reale, senza database e senza LLM (audit a 100).
 *
 *   npm run audit:optimal
 *   npm run audit:optimal -- --strict            esce con 1 se un caso resta sotto 28/30
 *   npm run audit:optimal -- --json optimal.json
 */
import { writeFileSync } from "node:fs";
import { getCaseRegistry } from "@/lib/data/cases/registry";
import { optimalConduct, readFormulary } from "@/lib/services/testing/optimal-conduct";
import { simulateProfile } from "@/lib/services/testing/simulate-profile";

const TARGET = 28;

async function main() {
  const args = process.argv.slice(2);
  const jsonPath = args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined;
  const formulary = readFormulary();
  const rows: Array<Record<string, unknown> & { id: string; total: number; fatal: string[] }> = [];
  for (const item of await getCaseRegistry()) {
    const profile = optimalConduct(item, formulary);
    const result = await simulateProfile(profile);
    rows.push({
      id: item.id,
      specialty: item.specialtyLabel,
      total: result.finalTotal,
      ...result.measuredScores,
      fatal: result.fatalErrors.map((error) => error.description),
      requestedExams: profile.exams,
      maneuvers: profile.maneuvers,
      drugs: profile.drugs.map((drug) => drug.name),
    });
  }
  const below = (limit: number) => rows.filter((row) => row.total < limit);
  console.log(`Casi: ${rows.length}. Sotto 18: ${below(18).length}. Sotto 24: ${below(24).length}. Sotto 27: ${below(27).length}. Sotto ${TARGET}: ${below(TARGET).length}.`);
  console.log(`Minimo: ${Math.min(...rows.map((row) => row.total)).toFixed(1)}/30.`);
  for (const row of below(TARGET).sort((a, b) => a.total - b.total)) {
    console.log(
      `  ${row.id.padEnd(13)} ${row.total.toFixed(1).padStart(4)}  clinica ${row.clinical} legale ${row.legal} esami ${row.exams} empatia ${row.empathy} economia ${row.economy}${row.fatal.length > 0 ? `  ${row.fatal.join("; ")}` : ""}`,
    );
  }
  if (jsonPath) writeFileSync(jsonPath, JSON.stringify(rows, null, 2));
  if (args.includes("--strict") && below(TARGET).length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
