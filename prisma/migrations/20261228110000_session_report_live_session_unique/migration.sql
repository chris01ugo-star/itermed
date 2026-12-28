-- Un solo report per sessione di simulazione, e un token per il worker che lo sta scrivendo.
-- PostgreSQL esegue lo script in una sola transazione: se un passo fallisce, non cambia nulla.

ALTER TABLE "SessionReport" ADD COLUMN IF NOT EXISTS "liveSessionId" TEXT;
ALTER TABLE "SessionReport" ADD COLUMN IF NOT EXISTS "workerToken" TEXT;

-- 1. Sessione scritta nella traccia: report in coda, falliti, parziali e casi abbandonati.
UPDATE "SessionReport"
SET "liveSessionId" = COALESCE(
  NULLIF(btrim("rawTrace"->>'liveSessionId'), ''),
  NULLIF(btrim("rawTrace"->'jobQueue'->>'liveSessionId'), '')
)
WHERE "liveSessionId" IS NULL;

-- 2. Un report completato non conserva la sessione, ma il suo inizio è la data di creazione
--    della sessione. Stesso utente, stesso caso, stesso millisecondo.
UPDATE "SessionReport" AS sr
SET "liveSessionId" = cs."id"
FROM "CaseSession" AS cs
WHERE sr."liveSessionId" IS NULL
  AND cs."userId" = sr."userId"
  AND cs."caseId" = sr."caseId"
  AND cs."createdAt" = sr."startedAt";

-- 3. Duplicati: resta il report completato più recente. Gli altri passano in archivio,
--    così escono da medie e classifica ma si possono recuperare.
CREATE TABLE IF NOT EXISTS "SessionReportDuplicate" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "keptReportId" TEXT NOT NULL,
  "liveSessionId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "report" JSONB NOT NULL,
  "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Nessun report nuovo deve entrare fra la scelta dei duplicati e il vincolo.
LOCK TABLE "SessionReport" IN SHARE ROW EXCLUSIVE MODE;

WITH ranked AS (
  SELECT
    "id",
    FIRST_VALUE("id") OVER best AS "keptReportId",
    ROW_NUMBER() OVER best AS position
  FROM "SessionReport"
  WHERE "liveSessionId" IS NOT NULL
  WINDOW best AS (
    PARTITION BY "liveSessionId"
    ORDER BY
      CASE
        WHEN "status" = 'COMPLETED' AND COALESCE("rawTrace"->>'dismissed', 'false') <> 'true' THEN 0
        WHEN "status" = 'FAILED' AND "rawTrace"->>'reportStatus' = 'PARTIAL' THEN 1
        WHEN "status" IN ('PENDING', 'PROCESSING') THEN 2
        WHEN "status" = 'COMPLETED' THEN 3
        ELSE 4
      END,
      COALESCE("completedAt", "createdAt") DESC,
      "id" DESC
  )
)
INSERT INTO "SessionReportDuplicate" ("id", "keptReportId", "liveSessionId", "userId", "report")
SELECT sr."id", ranked."keptReportId", sr."liveSessionId", sr."userId", to_jsonb(sr)
FROM "SessionReport" AS sr
JOIN ranked ON ranked."id" = sr."id"
WHERE ranked.position > 1
ON CONFLICT ("id") DO NOTHING;

DELETE FROM "SessionReport"
WHERE "id" IN (SELECT "id" FROM "SessionReportDuplicate");

-- 4. Vincolo. I report senza sessione (NULL) non si bloccano a vicenda.
CREATE UNIQUE INDEX IF NOT EXISTS "SessionReport_liveSessionId_key" ON "SessionReport"("liveSessionId");
