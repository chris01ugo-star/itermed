-- Farmaci indicati dai casi clinici e assenti dal ricettario.
-- I prezzi sono tariffe didattiche indicative. Una voce già presente non viene toccata.
INSERT INTO "Medication"
  ("id", "commercialName", "activeIngredient", "searchAliases", "dosageForm", "price", "category", "aifaBand", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'Vancomicina', 'Vancomicina', ARRAY['Vancocin', 'Vancocina']::TEXT[], 'fiale 1g', 12, 'Malattie Infettive', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Daptomicina', 'Daptomicina', ARRAY['Cubicin']::TEXT[], 'fiale 500mg', 90, 'Malattie Infettive', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Meropenem', 'Meropenem', ARRAY['Merrem']::TEXT[], 'fiale 1g', 15, 'Malattie Infettive', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Clindamicina', 'Clindamicina', ARRAY['Dalacin C']::TEXT[], 'fiale 600mg', 6, 'Malattie Infettive', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Alteplase', 'Alteplase', ARRAY['Actilyse', 'rt-PA']::TEXT[], 'flacone 50mg', 600, 'Urgenza', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Ferro solfato', 'Ferro solfato', ARRAY['Ferrograd', 'Solfato ferroso']::TEXT[], 'compresse 105mg', 4, 'Gastroenterologia', 'A', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Cianocobalamina', 'Cianocobalamina', ARRAY['Vitamina B12', 'Dobetin']::TEXT[], 'fiale 1000mcg', 4, 'Neurologia', 'A', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Acido folico', 'Acido folico', ARRAY['Folina', 'Folati']::TEXT[], 'capsule 5mg', 3, 'Gastroenterologia', 'A', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Levotiroxina', 'Levotiroxina', ARRAY['Eutirox', 'LT4']::TEXT[], 'compresse 50mcg', 3, 'Geriatria', 'A', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Albumina umana', 'Albumina umana', ARRAY['Albumina']::TEXT[], 'flacone 20% 50ml', 35, 'Gastroenterologia', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Dapagliflozin', 'Dapagliflozin', ARRAY['Forxiga', 'SGLT2']::TEXT[], 'compresse 10mg', 38, 'Cardiologia', 'A', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Empagliflozin', 'Empagliflozin', ARRAY['Jardiance', 'SGLT2']::TEXT[], 'compresse 10mg', 38, 'Cardiologia', 'A', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Entecavir', 'Entecavir', ARRAY['Baraclude']::TEXT[], 'compresse 0,5mg', 60, 'Malattie Infettive', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Tenofovir alafenamide', 'Tenofovir alafenamide', ARRAY['Vemlidy', 'Tenofovir', 'TAF']::TEXT[], 'compresse 25mg', 200, 'Malattie Infettive', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Sofosbuvir/Velpatasvir', 'Sofosbuvir/Velpatasvir', ARRAY['Epclusa', 'DAA']::TEXT[], 'compresse 400/100mg', 4000, 'Malattie Infettive', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Calcio gluconato', 'Calcio gluconato', ARRAY['Calcio gluconato 10%']::TEXT[], 'fiale 10% 10ml', 2, 'Urgenza', 'H', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Patiromer', 'Patiromer', ARRAY['Veltassa']::TEXT[], 'bustine 8,4g', 200, 'Cardiologia', 'A', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Anticorpi antidigossina (Fab)', 'Anticorpi antidigossina (Fab)', ARRAY['DigiFab', 'Digibind', 'Fab antidigossina']::TEXT[], 'flacone 40mg', 700, 'Urgenza', 'H', CURRENT_TIMESTAMP)
ON CONFLICT ("commercialName", "dosageForm") DO NOTHING;
