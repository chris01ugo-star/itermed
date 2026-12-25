-- AlterTable
ALTER TABLE "Medication" ADD COLUMN IF NOT EXISTS "searchAliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Keep the former commercial name as an invisible search alias.
UPDATE "Medication"
SET "searchAliases" = CASE
  WHEN "commercialName" = ANY("searchAliases") THEN "searchAliases"
  ELSE array_append("searchAliases", "commercialName")
END
WHERE lower("commercialName") <> lower("activeIngredient");

-- Copy aliases from duplicate packs onto the surviving DCI row, then drop the duplicate.
UPDATE "Medication" AS keep
SET "searchAliases" = (
  SELECT ARRAY(
    SELECT DISTINCT alias
    FROM unnest(keep."searchAliases" || dup."searchAliases" || ARRAY[dup."commercialName"]) AS alias
    WHERE alias IS NOT NULL AND btrim(alias) <> '' AND lower(alias) <> lower(keep."activeIngredient")
  )
)
FROM "Medication" AS dup
WHERE dup."dosageForm" = keep."dosageForm"
  AND lower(dup."activeIngredient") = lower(keep."activeIngredient")
  AND dup."id" <> keep."id"
  AND lower(keep."commercialName") = lower(keep."activeIngredient")
  AND lower(dup."commercialName") <> lower(dup."activeIngredient");

DELETE FROM "Medication" AS dup
USING "Medication" AS keep
WHERE dup."dosageForm" = keep."dosageForm"
  AND lower(dup."activeIngredient") = lower(keep."activeIngredient")
  AND dup."id" <> keep."id"
  AND lower(dup."commercialName") <> lower(dup."activeIngredient")
  AND lower(keep."commercialName") = lower(keep."activeIngredient");

DELETE FROM "Medication" AS dup
USING "Medication" AS keep
WHERE dup."dosageForm" = keep."dosageForm"
  AND lower(dup."activeIngredient") = lower(keep."activeIngredient")
  AND dup."id" > keep."id";

UPDATE "Medication"
SET "activeIngredient" = CASE
  WHEN lower("activeIngredient") = 'atropina solfato' THEN 'Atropina'
  WHEN lower("activeIngredient") = 'morfina cloridrato' THEN 'Morfina'
  WHEN lower("activeIngredient") = 'noradrenalina tartrato' THEN 'Noradrenalina'
  WHEN lower("activeIngredient") = 'colecalciferolo (vitamina d)' THEN 'Colecalciferolo'
  ELSE "activeIngredient"
END
WHERE lower("activeIngredient") IN (
  'atropina solfato',
  'morfina cloridrato',
  'noradrenalina tartrato',
  'colecalciferolo (vitamina d)'
);

UPDATE "Medication"
SET "commercialName" = "activeIngredient"
WHERE lower("commercialName") <> lower("activeIngredient");
