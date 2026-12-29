-- PR 74: prontuario, unità di costo, comandi sdoppiati e tariffe.
-- Rieseguibile: niente duplicati, e nessuna modifica a sessioni, prescrizioni o report già salvati.

-- 1. Unità di costo. Il default vale per le righe aggiunte a mano.
ALTER TABLE "Medication" ADD COLUMN IF NOT EXISTS "billingUnit" TEXT NOT NULL DEFAULT 'confezione';

UPDATE "Medication" AS m
SET "billingUnit" = v.unit, "updatedAt" = CURRENT_TIMESTAMP
FROM (VALUES
  ('Ceftriaxone', 'fiale 1g', 'singola_dose'),
  ('Morfina', 'fiale 10mg', 'singola_dose'),
  ('Glucagone', 'fiale 1mg', 'singola_dose'),
  ('Metilprednisolone', 'flaconcino 500mg', 'singola_dose'),
  ('Piperacillina/Tazobactam', 'flaconcino 4g/0.5g', 'singola_dose'),
  ('Paracetamolo', 'flacone 1000mg/100ml', 'singola_dose'),
  ('Diclofenac', 'fiale 75mg', 'singola_dose'),
  ('Fentanil', 'fiale 100mcg', 'singola_dose'),
  ('Tramadolo', 'fiale 100mg', 'singola_dose'),
  ('Naloxone', 'fiale 0.4mg', 'singola_dose'),
  ('Adenosina', 'fiale 6mg', 'singola_dose'),
  ('Nitroglicerina', 'fiale 5mg', 'singola_dose'),
  ('Eparina sodica', 'fiale 5000 UI', 'singola_dose'),
  ('Metilprednisolone', 'fiale 40mg', 'singola_dose'),
  ('Desametasone', 'fiale 4mg', 'singola_dose'),
  ('Ondansetron', 'fiale 8mg', 'singola_dose'),
  ('Diazepam', 'fiale 10mg', 'singola_dose'),
  ('Midazolam', 'fiale 5mg', 'singola_dose'),
  ('Flumazenil', 'fiale 0.5mg', 'singola_dose'),
  ('Sodio cloruro 0,9%', 'flacone 500ml', 'singola_dose'),
  ('Ringer lattato', 'flacone 500ml', 'singola_dose'),
  ('Glucosio 5%', 'flacone 500ml', 'singola_dose'),
  ('Potassio cloruro', 'fiale 20 mEq', 'singola_dose'),
  ('Aloperidolo', 'fiale 2mg', 'singola_dose'),
  ('Tiamina', 'fiale 100mg', 'singola_dose'),
  ('Dantrolene', 'fiale 20mg', 'singola_dose'),
  ('Adalimumab', 'siringa preriempita 40mg', 'singola_dose'),
  ('Vancomicina', 'fiale 1g', 'singola_dose'),
  ('Daptomicina', 'fiale 500mg', 'singola_dose'),
  ('Meropenem', 'fiale 1g', 'singola_dose'),
  ('Clindamicina', 'fiale 600mg', 'singola_dose'),
  ('Alteplase', 'flacone 50mg', 'singola_dose'),
  ('Cianocobalamina', 'fiale 1000mcg', 'singola_dose'),
  ('Albumina umana', 'flacone 20% 50ml', 'singola_dose'),
  ('Sofosbuvir/Velpatasvir', 'compresse 400/100mg', 'ciclo'),
  ('Calcio gluconato', 'fiale 10% 10ml', 'singola_dose'),
  ('Anticorpi antidigossina (Fab)', 'flacone 40mg', 'singola_dose')
) AS v(name, form, unit)
WHERE m."commercialName" = v.name AND m."dosageForm" = v.form AND m."billingUnit" = 'confezione';

-- 2. Farmaci nuovi. Una voce già presente non viene toccata.
INSERT INTO "Medication"
  ("id", "commercialName", "activeIngredient", "searchAliases", "dosageForm", "price", "category", "aifaBand", "billingUnit", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'Nitrofurantoina', 'Nitrofurantoina', ARRAY['Neofuradantin', 'Macrodantin']::TEXT[], 'capsule 100mg', 4.5, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Fosfomicina', 'Fosfomicina', ARRAY['Monuril', 'Fosfomicina trometamolo']::TEXT[], 'bustine 3g', 9, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Sulfametoxazolo/Trimetoprim', 'Sulfametoxazolo/Trimetoprim', ARRAY['Bactrim', 'Cotrimossazolo']::TEXT[], 'compresse 800/160mg', 3.5, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Pentamidina', 'Pentamidina', ARRAY['Pentacarinat']::TEXT[], 'flaconcino 300mg', 60, 'Malattie Infettive', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Gentamicina', 'Gentamicina', ARRAY['Gentalyn']::TEXT[], 'fiale 80mg', 2.5, 'Malattie Infettive', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Amikacina', 'Amikacina', ARRAY['BB-K8', 'Amicasil']::TEXT[], 'fiale 500mg', 4, 'Malattie Infettive', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Vancomicina', 'Vancomicina', ARRAY['Vancocina orale', 'Vancomicina orale']::TEXT[], 'capsule 125mg', 45, 'Malattie Infettive', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Fidaxomicina', 'Fidaxomicina', ARRAY['Dificlir']::TEXT[], 'compresse 200mg', 1500, 'Malattie Infettive', 'H', 'ciclo', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Oxacillina', 'Oxacillina', ARRAY['Penstapho']::TEXT[], 'flaconcino 1g', 3, 'Malattie Infettive', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Cefazolina', 'Cefazolina', ARRAY['Cefamezin', 'Totacef']::TEXT[], 'flaconcino 1g', 3.5, 'Malattie Infettive', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Rifampicina', 'Rifampicina', ARRAY['Rifadin']::TEXT[], 'capsule 300mg', 4.5, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Isoniazide', 'Isoniazide', ARRAY['Nicozid']::TEXT[], 'compresse 200mg', 5, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Pirazinamide', 'Pirazinamide', ARRAY['Piraldina']::TEXT[], 'compresse 500mg', 9, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Etambutolo', 'Etambutolo', ARRAY['Miambutol', 'Etapiam']::TEXT[], 'compresse 400mg', 8, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Ampicillina', 'Ampicillina', ARRAY['Amplital']::TEXT[], 'flaconcino 1g', 2.5, 'Malattie Infettive', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Ampicillina/Sulbactam', 'Ampicillina/Sulbactam', ARRAY['Unasyn']::TEXT[], 'flaconcino 2g/1g', 6, 'Malattie Infettive', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Benzilpenicillina', 'Benzilpenicillina', ARRAY['Penicillina G']::TEXT[], 'flacone 5.000.000 UI', 4, 'Malattie Infettive', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Doxiciclina', 'Doxiciclina', ARRAY['Bassado', 'Miraclin']::TEXT[], 'compresse 100mg', 4, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Amoxicillina', 'Amoxicillina', ARRAY['Zimox', 'Velamox']::TEXT[], 'compresse 1g', 3.27, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Claritromicina', 'Claritromicina', ARRAY['Klacid', 'Macladin', 'Veclam']::TEXT[], 'compresse 500mg', 8, 'Malattie Infettive', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Tetraciclina', 'Tetraciclina', ARRAY['Ambramicina']::TEXT[], 'capsule 250mg', 5, 'Gastroenterologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Bismuto subcitrato potassico', 'Bismuto subcitrato potassico', ARRAY['De-Nol', 'Pylera']::TEXT[], 'compresse 120mg', 15, 'Gastroenterologia', 'C', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Colistimetato sodico', 'Colistimetato sodico', ARRAY['Colistina', 'Promixin']::TEXT[], 'polvere per soluzione per nebulizzazione 1.000.000 UI', 8, 'Pneumologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Tobramicina', 'Tobramicina', ARRAY['Tobi', 'Bramitob']::TEXT[], 'soluzione per nebulizzazione 300mg', 1800, 'Pneumologia', 'H', 'ciclo', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Artesunato', 'Artesunato', ARRAY['Artesunate']::TEXT[], 'flaconcino 60mg', 300, 'Malattie Infettive', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Artemetere/Lumefantrina', 'Artemetere/Lumefantrina', ARRAY['Riamet', 'Coartem']::TEXT[], 'compresse 20/120mg', 45, 'Malattie Infettive', 'C', 'ciclo', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Bictegravir/Emtricitabina/TAF', 'Bictegravir/Emtricitabina/TAF', ARRAY['Biktarvy', 'Antiretrovirale', 'ART']::TEXT[], 'compresse 50/200/25mg', 700, 'Malattie Infettive', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Imatinib', 'Imatinib', ARRAY['Glivec']::TEXT[], 'compresse 400mg', 250, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Dasatinib', 'Dasatinib', ARRAY['Sprycel']::TEXT[], 'compresse 100mg', 1500, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Nilotinib', 'Nilotinib', ARRAY['Tasigna']::TEXT[], 'capsule 200mg', 2500, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Ponatinib', 'Ponatinib', ARRAY['Iclusig']::TEXT[], 'compresse 45mg', 5000, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Asciminib', 'Asciminib', ARRAY['Scemblix']::TEXT[], 'compresse 40mg', 5000, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Daunorubicina', 'Daunorubicina', ARRAY['Daunoblastina']::TEXT[], 'flacone 20mg', 40, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Idarubicina', 'Idarubicina', ARRAY['Zavedos']::TEXT[], 'flacone 10mg', 150, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Citarabina', 'Citarabina', ARRAY['Aracytin']::TEXT[], 'flacone 1g', 15, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Midostaurina', 'Midostaurina', ARRAY['Rydapt']::TEXT[], 'capsule 25mg', 8000, 'Oncologia', 'H', 'ciclo', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Gemtuzumab ozogamicin', 'Gemtuzumab ozogamicin', ARRAY['Mylotarg']::TEXT[], 'flacone 5mg', 7000, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Azacitidina', 'Azacitidina', ARRAY['Vidaza']::TEXT[], 'flacone 100mg', 100, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Venetoclax', 'Venetoclax', ARRAY['Venclyxto']::TEXT[], 'compresse 100mg', 6000, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Doxorubicina', 'Doxorubicina', ARRAY['Adriblastina']::TEXT[], 'flacone 50mg', 25, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Ciclofosfamide', 'Ciclofosfamide', ARRAY['Endoxan']::TEXT[], 'flacone 1g', 12, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Vincristina', 'Vincristina', ARRAY['Vincristina solfato']::TEXT[], 'flacone 1mg', 10, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Rituximab', 'Rituximab', ARRAY['MabThera', 'Truxima']::TEXT[], 'flacone 500mg', 600, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Docetaxel', 'Docetaxel', ARRAY['Taxotere']::TEXT[], 'flacone 80mg', 60, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Paclitaxel', 'Paclitaxel', ARRAY['Taxol']::TEXT[], 'flacone 300mg', 50, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Osimertinib', 'Osimertinib', ARRAY['Tagrisso']::TEXT[], 'compresse 80mg', 5500, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Pembrolizumab', 'Pembrolizumab', ARRAY['Keytruda']::TEXT[], 'flacone 100mg', 3500, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Nivolumab', 'Nivolumab', ARRAY['Opdivo']::TEXT[], 'flacone 240mg', 3000, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Ipilimumab', 'Ipilimumab', ARRAY['Yervoy']::TEXT[], 'flacone 50mg', 4500, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Fluorouracile', 'Fluorouracile', ARRAY['5-FU']::TEXT[], 'flacone 5g', 15, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Oxaliplatino', 'Oxaliplatino', ARRAY['Eloxatin']::TEXT[], 'flacone 100mg', 40, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Irinotecan', 'Irinotecan', ARRAY['Campto']::TEXT[], 'flacone 100mg', 35, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Cetuximab', 'Cetuximab', ARRAY['Erbitux']::TEXT[], 'flacone 500mg', 1100, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Panitumumab', 'Panitumumab', ARRAY['Vectibix']::TEXT[], 'flacone 400mg', 1900, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Dabrafenib', 'Dabrafenib', ARRAY['Tafinlar']::TEXT[], 'capsule 75mg', 6000, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Trametinib', 'Trametinib', ARRAY['Mekinist']::TEXT[], 'compresse 2mg', 5500, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Axitinib', 'Axitinib', ARRAY['Inlyta']::TEXT[], 'compresse 5mg', 3500, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Cabozantinib', 'Cabozantinib', ARRAY['Cabometyx']::TEXT[], 'compresse 40mg', 6000, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Lenvatinib', 'Lenvatinib', ARRAY['Lenvima']::TEXT[], 'capsule 10mg', 1800, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Olaparib', 'Olaparib', ARRAY['Lynparza']::TEXT[], 'compresse 150mg', 3000, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Darolutamide', 'Darolutamide', ARRAY['Nubeqa']::TEXT[], 'compresse 300mg', 3700, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Abiraterone', 'Abiraterone', ARRAY['Zytiga']::TEXT[], 'compresse 500mg', 300, 'Oncologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Leuprorelina', 'Leuprorelina', ARRAY['Enantone', 'Eligard', 'ADT']::TEXT[], 'siringa preriempita 11,25mg', 350, 'Oncologia', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Trastuzumab', 'Trastuzumab', ARRAY['Herceptin']::TEXT[], 'flacone 150mg', 350, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Temozolomide', 'Temozolomide', ARRAY['Temodal']::TEXT[], 'capsule 100mg', 100, 'Oncologia', 'H', 'ciclo', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Aprepitant', 'Aprepitant', ARRAY['Emend']::TEXT[], 'capsule 125mg + 80mg', 60, 'Oncologia', 'H', 'ciclo', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Acido zoledronico', 'Acido zoledronico', ARRAY['Zoledronato', 'Zometa']::TEXT[], 'flacone 4mg', 60, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Alendronato', 'Alendronato', ARRAY['Fosamax', 'Acido alendronico']::TEXT[], 'compresse 70mg', 11.94, 'Geriatria', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Denosumab', 'Denosumab', ARRAY['Prolia']::TEXT[], 'siringa preriempita 60mg', 180, 'Geriatria', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Rasburicase', 'Rasburicase', ARRAY['Fasturtec']::TEXT[], 'flacone 1,5mg', 110, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Dexrazoxane', 'Dexrazoxane', ARRAY['Savene', 'Cardioxane']::TEXT[], 'flacone 500mg', 900, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Talco sterile', 'Talco sterile', ARRAY['Steritalc']::TEXT[], 'polvere sterile per uso intrapleurico 4g', 60, 'Oncologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Lorazepam', 'Lorazepam', ARRAY['Tavor fiale', 'Lorazepam EV']::TEXT[], 'fiale 4mg', 1.5, 'Neurologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Aripiprazolo', 'Aripiprazolo', ARRAY['Abilify']::TEXT[], 'compresse 10mg', 19.5, 'Psichiatria', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Paliperidone', 'Paliperidone', ARRAY['Invega']::TEXT[], 'compresse rilascio prolungato 6mg', 60, 'Psichiatria', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Clozapina', 'Clozapina', ARRAY['Leponex']::TEXT[], 'compresse 100mg', 10, 'Psichiatria', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Dexmedetomidina', 'Dexmedetomidina', ARRAY['Dexdor']::TEXT[], 'fiale 200mcg', 20, 'Urgenza', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Levodopa/Carbidopa', 'Levodopa/Carbidopa', ARRAY['Sinemet']::TEXT[], 'compresse 100/25mg', 6, 'Neurologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Rivastigmina', 'Rivastigmina', ARRAY['Exelon']::TEXT[], 'cerotti transdermici 4,6mg/24h', 50, 'Geriatria', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Sumatriptan', 'Sumatriptan', ARRAY['Imigran', 'Triptano']::TEXT[], 'compresse 50mg', 10, 'Neurologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Immunoglobuline umane endovena', 'Immunoglobuline umane endovena', ARRAY['IVIG', 'Privigen', 'Immunoglobuline ev']::TEXT[], 'flacone 10g', 500, 'Neurologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Carbamazepina', 'Carbamazepina', ARRAY['Tegretol']::TEXT[], 'compresse 200mg', 5, 'Neurologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Labetalolo', 'Labetalolo', ARRAY['Trandate']::TEXT[], 'fiale 100mg', 5, 'Cardiologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Nicardipina', 'Nicardipina', ARRAY['Nicardipina EV']::TEXT[], 'fiale 25mg', 15, 'Cardiologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Urapidil', 'Urapidil', ARRAY['Ebrantil']::TEXT[], 'fiale 50mg', 6, 'Cardiologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Nitroprussiato di sodio', 'Nitroprussiato di sodio', ARRAY['Nitroprussiato']::TEXT[], 'flacone 100mg', 20, 'Cardiologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Atorvastatina', 'Atorvastatina', ARRAY['Torvast', 'Statina']::TEXT[], 'compresse 40mg', 9, 'Cardiologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Tenecteplase', 'Tenecteplase', ARRAY['Metalyse']::TEXT[], 'flacone 50mg', 900, 'Urgenza', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Calcio cloruro', 'Calcio cloruro', ARRAY['Calcio cloruro 10%']::TEXT[], 'fiale 10% 10ml', 1.5, 'Urgenza', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Glucosio 10%', 'Glucosio 10%', ARRAY['Glucosata 10%']::TEXT[], 'flacone 500ml', 1.4, 'Urgenza', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Terlipressina', 'Terlipressina', ARRAY['Glipressina']::TEXT[], 'fiale 1mg', 25, 'Gastroenterologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Somatostatina', 'Somatostatina', ARRAY['Stilamin']::TEXT[], 'fiale 3mg', 50, 'Gastroenterologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Octreotide', 'Octreotide', ARRAY['Sandostatina']::TEXT[], 'fiale 0,1mg', 5, 'Gastroenterologia', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Budesonide/Formoterolo', 'Budesonide/Formoterolo', ARRAY['Symbicort']::TEXT[], 'polvere inalatoria 160/4,5mcg 120 dosi', 45, 'Pneumologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Fluticasone propionato', 'Fluticasone propionato', ARRAY['Flixotide', 'ICS']::TEXT[], 'sospensione inalatoria 250mcg 120 erogazioni', 25, 'Pneumologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Indacaterolo/Glicopirronio', 'Indacaterolo/Glicopirronio', ARRAY['Ultibro', 'LABA/LAMA']::TEXT[], 'capsule per inalazione 85/43mcg', 65, 'Pneumologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Fluticasone/Umeclidinio/Vilanterolo', 'Fluticasone/Umeclidinio/Vilanterolo', ARRAY['Trelegy', 'Triplice inalatoria']::TEXT[], 'polvere inalatoria 92/55/22mcg', 75, 'Pneumologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Nintedanib', 'Nintedanib', ARRAY['Ofev']::TEXT[], 'capsule 150mg', 2500, 'Pneumologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Pirfenidone', 'Pirfenidone', ARRAY['Esbriet']::TEXT[], 'compresse 801mg', 1800, 'Pneumologia', 'H', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Lacrime artificiali', 'Lacrime artificiali', ARRAY['Ialuronato di sodio collirio']::TEXT[], 'collirio 10ml', 10, 'Reumatologia', 'C', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Warfarin', 'Warfarin', ARRAY['Coumadin']::TEXT[], 'compresse 5mg', 2.5, 'Cardiologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Magnesio solfato', 'Magnesio solfato', ARRAY['Magnesio EV']::TEXT[], 'fiale 1g', 2, 'Urgenza', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Idrocortisone', 'Idrocortisone', ARRAY['Solu-Cortef', 'Flebocortid']::TEXT[], 'flaconcino 100mg', 3, 'Urgenza', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Levetiracetam', 'Levetiracetam', ARRAY['Keppra EV']::TEXT[], 'fiale 500mg', 8, 'Neurologia', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Levetiracetam', 'Levetiracetam', ARRAY['Keppra']::TEXT[], 'compresse 500mg', 20, 'Neurologia', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Metformina', 'Metformina', ARRAY['Glucophage']::TEXT[], 'compresse 1000mg', 4, 'Geriatria', 'A', 'confezione', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Fitomenadione', 'Fitomenadione', ARRAY['Vitamina K', 'Vitamina K1', 'Konakion']::TEXT[], 'fiale 10mg', 2, 'Urgenza', 'A', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Complesso protrombinico umano', 'Complesso protrombinico umano', ARRAY['PCC', 'Confidex', 'Pronativ', 'Complesso protrombinico']::TEXT[], 'flaconcino 500 UI', 230, 'Urgenza', 'H', 'singola_dose', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Immunoglobuline antitetaniche', 'Immunoglobuline antitetaniche', ARRAY['Tetanus Gamma', 'Tetagam', 'Ig antitetaniche']::TEXT[], 'siringa preriempita 250 UI', 15, 'Urgenza', 'A', 'singola_dose', CURRENT_TIMESTAMP)
ON CONFLICT ("commercialName", "dosageForm") DO NOTHING;

-- 3 e 4. "ExamMetadata" non nasce da una migrazione: può mancare. In quel caso l'app usa già il catalogo nel codice.
DO $migration$
BEGIN
IF to_regclass('"ExamMetadata"') IS NULL THEN
  RETURN;
END IF;

-- 3. Comandi ed esami nuovi. Se la tabella è vuota li crea l'app dal catalogo, insieme a tutti gli altri.
INSERT INTO "ExamMetadata"
  ("id", "name", "category", "unit", "normalRangeMin", "normalRangeMax", "baseCost", "baseTurnaroundMinutes", "urgencyTiming", "routineTiming", "normalFindingText", "updatedAt")
SELECT v.id, v.name, v.category, v.unit, v.range_min::DOUBLE PRECISION, v.range_max::DOUBLE PRECISION, v.cost, v.minutes, v.urgency, v.routine, v.normal, CURRENT_TIMESTAMP
FROM (VALUES
  ('ldl', 'Colesterolo LDL', 'Laboratorio', 'mg/dL', NULL, 130, 1.75, 720, 'n.p.', '12h', '< 130 mg/dL'),
  ('trigliceridi', 'Trigliceridi', 'Laboratorio', 'mg/dL', NULL, 150, 1.1, 720, 'n.p.', '12h', '< 150 mg/dL'),
  ('potassio', 'Potassio (K)', 'Laboratorio', 'mmol/L', 3.5, 5, 1.25, 240, '30 min', '4h', '3,5 – 5,0 mmol/L'),
  ('sodio', 'Sodio (Na)', 'Laboratorio', 'mmol/L', 135, 145, 0.85, 240, '30 min', '4h', '135 – 145 mmol/L'),
  ('calcio', 'Calcio totale (Ca)', 'Laboratorio', 'mg/dL', 8.5, 10.5, 1.1, 240, '1h', '4h', '8,5 – 10,5 mg/dL'),
  ('albumina', 'Albumina sierica', 'Laboratorio', 'g/dL', 3.5, 5, 1.1, 240, '1h', '4h', '3,5 – 5,0 g/dL'),
  ('vitamina-d', '25-OH vitamina D', 'Laboratorio', 'ng/mL', 30, 100, 11.15, 4320, 'n.p.', '3-5 gg', '30 – 100 ng/mL'),
  ('striscio', 'Striscio di sangue periferico', 'Laboratorio', '', NULL, NULL, 3.15, 1440, '1h', '24h', 'Morfologia eritrocitaria regolare, schistociti < 1%'),
  ('g6pd', 'Glucosio-6-fosfato deidrogenasi (G6PD)', 'Laboratorio', 'U/g Hb', 7, 20.5, 5.4, 1440, '4h', '24h', '7,0 – 20,5 U/g Hb'),
  ('aptoglobina', 'Aptoglobina', 'Laboratorio', 'mg/dL', 30, 200, 5.1, 1440, '2h', '24h', '30 – 200 mg/dL'),
  ('tsh', 'TSH', 'Laboratorio', 'µUI/mL', 0.4, 4, 4.75, 1440, 'n.p.', '24h', '0,4 – 4,0 µUI/mL'),
  ('ft4', 'FT4 (tiroxina libera)', 'Laboratorio', 'ng/dL', 0.8, 1.8, 4.8, 1440, 'n.p.', '24h', '0,8 – 1,8 ng/dL'),
  ('ft3', 'FT3 (triiodotironina libera)', 'Laboratorio', 'pg/mL', 2.3, 4.2, 4.8, 1440, 'n.p.', '24h', '2,3 – 4,2 pg/mL'),
  ('anti-tpo', 'Anticorpi anti-TPO', 'Laboratorio', 'UI/mL', NULL, 34, 8.5, 7200, 'n.p.', '5-7 gg', '< 34 UI/mL'),
  ('anti-tg', 'Anticorpi anti-tireoglobulina (anti-Tg)', 'Laboratorio', 'UI/mL', NULL, 115, 7.8, 7200, 'n.p.', '5-7 gg', '< 115 UI/mL'),
  ('hiv-rna', 'HIV-RNA quantitativo (carica virale)', 'Laboratorio', 'copie/mL', NULL, 20, 72, 5760, 'n.p.', '3-5 gg', '< 20 copie/mL'),
  ('breath-test-hp', 'Breath test all''urea per Helicobacter pylori', 'Laboratorio', '', NULL, NULL, 20.1, 1440, 'n.p.', '24h', 'Delta 13C < 4 per mille (negativo)'),
  ('covid-molecolare', 'Test molecolare SARS-CoV-2', 'Laboratorio', '', NULL, NULL, 35, 1440, '4h', '24h', 'SARS-CoV-2 non rilevato'),
  ('bcr-abl', 'Trascritto BCR::ABL1 (RT-PCR quantitativa)', 'Laboratorio', '', NULL, NULL, 151.3, 10080, 'n.p.', '7 gg', 'Trascritto BCR::ABL1 non rilevato'),
  ('ras', 'RAS, BRAF e instabilità dei microsatelliti (MSI)', 'Laboratorio', '', NULL, NULL, 407.3, 14400, 'n.p.', '10 gg', 'KRAS, NRAS e BRAF non mutati; microsatelliti stabili'),
  ('braf', 'Mutazione BRAF V600', 'Laboratorio', '', NULL, NULL, 151.3, 14400, 'n.p.', '10 gg', 'BRAF V600 non mutato'),
  ('brca', 'BRCA1 e BRCA2 (germinale o somatico)', 'Laboratorio', '', NULL, NULL, 800, 28800, 'n.p.', '20 gg', 'Nessuna variante patogenetica in BRCA1 e BRCA2'),
  ('tc-colonna', 'TC Colonna vertebrale senza m.d.c.', 'Immagini', '', NULL, NULL, 104.5, 1440, '1h', '24h', 'Corpi vertebrali allineati e di altezza conservata, senza lesioni litiche'),
  ('cateterismo-destro', 'Cateterismo cardiaco destro (Invasivo)', 'Strumentale', '', NULL, NULL, 600, 4320, '2h', '3 gg', 'PAP media 14 mmHg; pressione di incuneamento 8 mmHg; resistenze polmonari < 2 UW')
) AS v(id, name, category, unit, range_min, range_max, cost, minutes, urgency, routine, normal)
WHERE EXISTS (SELECT 1 FROM "ExamMetadata")
ON CONFLICT ("id") DO NOTHING;

-- 4. Tariffe allineate. Si aggiorna solo chi ha ancora il vecchio valore predefinito: un prezzo cambiato in amministrazione resta.
UPDATE "ExamMetadata" AS e
SET "baseCost" = v.new_cost, "updatedAt" = CURRENT_TIMESTAMP
FROM (VALUES
  ('cpk', 12, 1.75),
  ('assetto-lipidico', 12, 5.85),
  ('protidogramma', 8, 5.1),
  ('troponina-hs', 18, 8.15),
  ('ddimero', 16, 4.4),
  ('pt-ptt-inr', 8.5, 4.8),
  ('tiroide', 22, 14.35),
  ('anti-tpo-tg', 18, 16.3),
  ('hiv-ag-ab', 35, 12.05),
  ('hbv-dna', 70, 41.85),
  ('hcv-rna', 70, 49.75),
  ('emocolture', 45, 25.95),
  ('urine-sed', 6, 2.55),
  ('cdiff', 30, 43.7),
  ('goccia-spessa', 28, 10.1),
  ('urinocoltura', 20, 16.4),
  ('rx-torace', 25, 18.6),
  ('pet-tc', 950, 1071.7),
  ('tc-cranio', 120, 86.1),
  ('tc-encefalo', 70, 86.1),
  ('ecg', 15, 11.6)
) AS v(id, old_cost, new_cost)
WHERE e."id" = v.id AND e."baseCost" = v.old_cost;
END
$migration$;
