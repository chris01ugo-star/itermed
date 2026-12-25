-- Visible DCI labels for crystalloid, glucose and regular insulin.
UPDATE "Medication"
SET
  "searchAliases" = (
    SELECT ARRAY(
      SELECT DISTINCT alias
      FROM unnest(
        COALESCE("searchAliases", ARRAY[]::TEXT[])
        || ARRAY["commercialName", "activeIngredient", 'Soluzione Fisiologica 0.9%', 'Soluzione Fisiologica', 'Sodio cloruro']
      ) AS alias
      WHERE alias IS NOT NULL
        AND btrim(alias) <> ''
        AND lower(alias) <> lower('Sodio cloruro 0,9%')
    )
  ),
  "commercialName" = 'Sodio cloruro 0,9%',
  "activeIngredient" = 'Sodio cloruro 0,9%'
WHERE lower("activeIngredient") IN ('sodio cloruro', 'sodio cloruro 0,9%', 'sodio cloruro 0.9%')
   OR lower("commercialName") IN ('sodio cloruro', 'soluzione fisiologica', 'soluzione fisiologica 0.9%', 'soluzione fisiologica 0,9%');

UPDATE "Medication"
SET
  "searchAliases" = (
    SELECT ARRAY(
      SELECT DISTINCT alias
      FROM unnest(
        COALESCE("searchAliases", ARRAY[]::TEXT[])
        || ARRAY["commercialName", "activeIngredient", 'Glucosata 5%', 'Glucosata', 'Glucosio']
      ) AS alias
      WHERE alias IS NOT NULL
        AND btrim(alias) <> ''
        AND lower(alias) <> lower('Glucosio 5%')
    )
  ),
  "commercialName" = 'Glucosio 5%',
  "activeIngredient" = 'Glucosio 5%'
WHERE lower("activeIngredient") IN ('glucosio', 'glucosio 5%')
   OR lower("commercialName") IN ('glucosio', 'glucosata', 'glucosata 5%');

UPDATE "Medication"
SET
  "searchAliases" = (
    SELECT ARRAY(
      SELECT DISTINCT alias
      FROM unnest(
        COALESCE("searchAliases", ARRAY[]::TEXT[])
        || ARRAY["commercialName", "activeIngredient", 'Actrapid', 'Insulina umana']
      ) AS alias
      WHERE alias IS NOT NULL
        AND btrim(alias) <> ''
        AND lower(alias) <> lower('Insulina umana regolare')
    )
  ),
  "commercialName" = 'Insulina umana regolare',
  "activeIngredient" = 'Insulina umana regolare'
WHERE lower("activeIngredient") IN ('insulina umana', 'insulina umana regolare')
   OR lower("commercialName") IN ('insulina umana', 'actrapid');
