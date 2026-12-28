/**
 * Applica le migrazioni durante la build, ma non dalle anteprime Vercel: un'anteprima
 * che usa il database di produzione lo cambierebbe prima del merge.
 * Con un database separato per le anteprime, imposta PREVIEW_DATABASE_MIGRATIONS=1.
 */
import { spawnSync } from "node:child_process";

const isPreview = Boolean(process.env.VERCEL) && process.env.VERCEL_ENV !== "production";
if (isPreview && process.env.PREVIEW_DATABASE_MIGRATIONS !== "1") {
  console.log("[deploy-migrations] Anteprima: migrazioni saltate.");
} else {
  const result = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit" });
  process.exitCode = result.status ?? 1;
}
