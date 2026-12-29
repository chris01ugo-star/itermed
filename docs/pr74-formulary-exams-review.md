# PR 74: prontuario, catalogo esami e casi collegati

Scheda di revisione. Contenuti clinici e prezzi proposti da un'AI, **da confermare da un medico prima del merge**. La migrazione non è stata eseguita su nessun database reale: serve prima il backup su Neon.

## Numeri

| Voce | Prima | Dopo |
|---|---|---|
| Voci del prontuario | 114 | 223 (100 della lista A, 5 per le 4 molecole citate nella richiesta, 4 aggiunte dopo la revisione) |
| Esami nel catalogo | 141 | 165 (17 comandi singoli e 7 esami nuovi) |
| Casi con terapia attesa e prescrivibile, su 327 | 153 | 188 |
| Casi che passano da nessun farmaco atteso a terapia valutabile | – | **35** |
| Casi già valutabili con voci o alternative aggiunte | – | 39 |
| Voto massimo raggiungibile, minimo su 327 | 28,9 | 28,9 |

I 35 casi sbloccati: CARDIO-007; EMAT-002, 004, 006, 010, 011, 013; INF-001, 002, 006, 010, 015, 016, 022, 024, 025; NEURO-012, 013, 020, 021; ONCO-001, 002, 003, 004, 005, 006, 015, 018, 021; PNEUMO-002, 020, 022; PSIC-004, 010; REUMA-013.

I 39 completati: CARDIO-015, 025, 029; EMERG-001, 011, 014, 015, 016; GASTRO-005, 015, 027; INF-004, 009, 012, 013, 014, 017, 018, 019; INTMED-001, 005, 023; NEURO-001, 003, 007, 009; ONCO-007, 014, 019; PNEUMO-003, 005, 007, 017, 023, 025; PSIC-001, 020, 021; REUMA-002.

Restano 139 casi senza un farmaco atteso: diagnostica, rifiuto informato, procedure (PR 75) o alternative non aggiunte.

## Da confermare prima del merge

- **Prezzi dei farmaci.** Confermati come provvisori. Solo 3 su 109 vengono da una lista AIFA: amoxicillina 3,27 €, alendronato 11,94 €, aripiprazolo 19,50 € ([equivalenti](https://www.aifa.gov.it/documents/20142/2693710/Lista_farmaci_equivalenti_Nome_Commerciale_15.01.2025.pdf), [classe A](https://www.aifa.gov.it/sites/default/files/Allegato_1_Classe_A_per_pubblicazione.pdf)). Il complesso protrombinico (230 €) è il prezzo ex factory di una [lista AIFA del 2016](https://www.aifa.gov.it/sites/default/files/Classe_H_per_Principio_Attivo_15.09.2016.pdf). Gli altri sono stime didattiche. Per i farmaci da 200 € in su la stima non cambia il voto economico: sono «Fuori bilancio».
- **Flaconi e dose intera.** «Singola dose» vuol dire un flacone o una fiala. Per rituximab, pembrolizumab, rasburicase, artesunato e simili la dose vera richiede più flaconi: il costo mostrato è più basso di quello reale.
- **Tariffe SSN al posto del listino Fasdac.** Alcuni casi citavano prezzi Fasdac, più alti. Ho allineato campi e testi alle tariffe SSN. Le citazioni delle fonti e le frasi che dicono «voce Fasdac» restano com'erano.
- **Tariffe provvisorie, confermate:** BCR::ABL1 151,30 € per analogia con BRAF, BRCA 800 €, cateterismo destro 600 €. **Test COVID molecolare**: da 68 a 35 €; la citazione della fonte in LABO-014 riporta ancora 68 €, perché è testuale. Restano stime lo striscio (3,15 €) e l'HBV-DNA (41,85 €, il codice trovato è quello qualitativo).
- **`ras` costa 407,30 €**, quindi è «Fuori bilancio» (soglia 400 €). La tariffa non comprende l'MSI, che il comando invece referta.
- **INF-017, INTMED-001**: amoxicillina da sola attesa; amoxicillina/clavulanico passa a facoltativa. **GASTRO-015, 027**: amoxicillina/clavulanico tolta, non eradica l'Helicobacter.
- **GERIA-005, 008, 020**: antiriassorbitivi segnati non appropriati oggi, prima vanno corretti vitamina D e calcio.
- **PNEUMO-019**: osimertinib non appropriato finché il risultato di EGFR non c'è.
- **Statine**: ho aggiunto una sola molecola, atorvastatina 40 mg, attesa dove il caso chiede una statina.
- **INF-025**: artesunato accettato come alternativa all'artemetere/lumefantrina.
- **INF-006**: HIV-RNA ora obbligatorio, perché la soluzione lo chiede come conferma. Come gli altri test HIV richiede il consenso.
- **Bismuto**: in Italia si trova solo dentro Pylera. Qui è una voce a sé, facoltativa.

## Aggiustamenti dopo la revisione del 29 dicembre 2026

| Punto | Ora |
|---|---|
| EMAT-001 | Imatinib non più atteso: facoltativo. La fusione si dimostra con la biopsia, che resta obbligatoria |
| EMAT-003 | Dasatinib e nilotinib non più attesi: facoltativi finché la ricerca di mutazioni è in corso. Imatinib resta «non appropriato», come chiede il copione |
| NEURO-020 | Atteso solo levetiracetam. Carbamazepina tolta, valproato controindicato. Lamotrigina non è in prontuario, quindi non c’è. Soluzione aggiornata ([NICE NG217](https://www.nice.org.uk/guidance/NG217/chapter/5-Treating-epileptic-seizures-in-children): lamotrigina o levetiracetam in età fertile) |
| INF-002 | Confermato: cotrimossazolo controindicato con warfarin, non critico |
| EMERG-014 | Confermato: labetalolo da evitare, non critico. Urapidil, nicardipina e nitroglicerina valide |
| EMERG-005 | Immunoglobuline antitetaniche controindicate, non critiche: il paziente capace rifiuta. Darle costa punti, non darle è la condotta corretta |

### Dove entrano le quattro molecole

| Molecola | Attesa | Facoltativa | Non appropriata | Controindicata |
|---|---|---|---|---|
| Metformina | CARDIO-025 | INTMED-002, 009 | – | INF-013; INTMED-017 |
| Fitomenadione | – | GASTRO-028 | GERIA-014, 015; INTMED-016; NEURO-022 | CARDIO-028 |
| Complesso protrombinico umano | – | INTMED-016 | GASTRO-028; GERIA-014; NEURO-022 | CARDIO-028; EMAT-024; GERIA-015 |
| Immunoglobuline antitetaniche | – | – | – | EMERG-005 |

- **Metformina:** attesa in CARDIO-025 per il diabete di nuovo riscontro (HbA1c 7,5%). Ho aggiunto la creatinina facoltativa, normale, e il passaggio nella soluzione. Facoltativa dove è già in corso; controindicata nella chetoacidosi e nella fascite con instabilità.
- **Complesso protrombinico:** facoltativo nell'emorragia digestiva da anticoagulante diretto (INTMED-016), dove la vitamina K non serve. Negli altri casi non c'è un'emorragia da correggere, oppure c'è un rischio di trombosi: protesi meccanica, ictus ischemico, coagulazione intravascolare.
- **Vitamina K:** facoltativa nel danno epatico con INR 1,6 (GASTRO-028). In nessun caso c'è un'emorragia in corso di warfarin, quindi vitamina K e complesso protrombinico non sono mai attesi.
- Queste collocazioni sono scelte mie, da confermare.

## Alternative citate, non aggiunte

| Molecola | Caso | Perché può aspettare |
|---|---|---|
| Cefepime, ceftazidima | INTMED-024, INF-023 | Equivalenti di piperacillina/tazobactam e meropenem, già presenti |
| Linezolid | PNEUMO-009, 010; INF-019 | Alternativa alla vancomicina, già presente |
| Imipenem | ONCO-020 | Citato con meropenem, già presente |
| Carvedilolo | GASTRO-017 | Equivalente del propranololo, già presente |
| Tenofovir disoproxil | INTMED-018 | Equivalente di entecavir e TAF, già presenti |
| Lamotrigina | NEURO-020 | Alternativa al levetiracetam in età fertile |

## Farmaci nuovi

«Sbloccati» sono i casi in cui il farmaco è una scelta attesa. «Altri ruoli» conta i casi in cui è facoltativo (F) o da evitare (E). Fascia AIFA indicativa.

### Anti-infettivi

| Farmaco | Formulazione, via | Classe | Prezzo | Unità di costo | Fascia | Sbloccati | Altri ruoli |
|---|---|---|---|---|---|---|---|
| Nitrofurantoina | capsule 100mg, orale | Antisettico urinario | 4,50 € | confezione | A | INF-001, 002, 010 | E 1 |
| Fosfomicina | bustine 3g, orale | Antibatterico urinario, 2 bustine | 9 € | confezione | A | INF-001, 002, 004, 010 | – |
| Sulfametoxazolo/Trimetoprim | compresse 800/160mg, orale | Sulfamidico con trimetoprim | 3,50 € | confezione | A | INF-015; ONCO-015 | E 2 |
| Pentamidina | flaconcino 300mg, endovena | Antiprotozoario, profilassi di Pneumocystis | 60 € | singola dose | H | ONCO-015 | – |
| Gentamicina | fiale 80mg, endovena | Aminoglicoside | 2,50 € | singola dose | A | INF-009, 015, 016, 024 | F 2, E 1 |
| Amikacina | fiale 500mg, endovena | Aminoglicoside | 4 € | singola dose | A | INF-009, 015, 016 | F 1, E 1 |
| Vancomicina | capsule 125mg, orale | Glicopeptide orale, solo per Clostridioides difficile | 45 € | confezione | H | INF-022 | E 6 |
| Fidaxomicina | compresse 200mg, orale | Macrociclico per Clostridioides difficile, 20 compresse | 1.500 € FB | ciclo | H | INF-022 | – |
| Oxacillina | flaconcino 1g, endovena | Penicillina antistafilococcica | 3 € | singola dose | H | INF-024; REUMA-002 | – |
| Cefazolina | flaconcino 1g, endovena | Cefalosporina di prima generazione | 3,50 € | singola dose | A | INF-024; REUMA-002 | – |
| Rifampicina | capsule 300mg, orale | Rifamicina, antitubercolare | 4,50 € | confezione | A | INF-024; PNEUMO-022 | – |
| Isoniazide | compresse 200mg, orale | Antitubercolare | 5 € | confezione | A | PNEUMO-022 | – |
| Pirazinamide | compresse 500mg, orale | Antitubercolare | 9 € | confezione | A | PNEUMO-022 | – |
| Etambutolo | compresse 400mg, orale | Antitubercolare | 8 € | confezione | A | PNEUMO-022 | – |
| Ampicillina | flaconcino 1g, endovena | Aminopenicillina | 2,50 € | singola dose | A | CARDIO-029 | – |
| Ampicillina/Sulbactam | flaconcino 2g/1g, endovena | Aminopenicillina con inibitore delle beta-lattamasi | 6 € | singola dose | A | INF-018 | – |
| Benzilpenicillina | flacone 5.000.000 UI, endovena | Penicillina naturale | 4 € | singola dose | H | CARDIO-029 | – |
| Doxiciclina | compresse 100mg, orale | Tetraciclina | 4 € | confezione | A | INF-017, 018 | E 6 |
| Amoxicillina | compresse 1g, orale | Aminopenicillina, 12 compresse | 3,27 € ✓ | confezione | A | GASTRO-015, 027; INF-017; INTMED-001 | E 9 |
| Claritromicina | compresse 500mg, orale | Macrolide | 8 € | confezione | A | GASTRO-015; INF-017, 019; INTMED-001 | E 8 |
| Tetraciclina | capsule 250mg, orale | Tetraciclina | 5 € | confezione | A | GASTRO-015, 027 | E 1 |
| Bismuto subcitrato potassico | compresse 120mg, orale | Sale di bismuto, quadruplice terapia per Helicobacter | 15 € | confezione | C | – | F 2 |
| Colistimetato sodico | polvere per soluzione per nebulizzazione 1.000.000 UI, inalatoria | Polimixina inalatoria | 8 € | singola dose | H | PNEUMO-023 | – |
| Tobramicina | soluzione per nebulizzazione 300mg, inalatoria | Aminoglicoside inalatorio, 28 giorni | 1.800 € FB | ciclo | H | PNEUMO-023 | – |
| Artesunato | flaconcino 60mg, endovena | Antimalarico endovena | 300 € FB | singola dose | H | INF-025 | – |
| Artemetere/Lumefantrina | compresse 20/120mg, orale | Antimalarico orale, 24 compresse | 45 € | ciclo | C | INF-025 | – |
| Bictegravir/Emtricitabina/TAF | compresse 50/200/25mg, orale | Antiretrovirale in compressa unica | 700 € FB | confezione | H | INF-006 | – |

### Antitumorali

| Farmaco | Formulazione, via | Classe | Prezzo | Unità di costo | Fascia | Sbloccati | Altri ruoli |
|---|---|---|---|---|---|---|---|
| Imatinib | compresse 400mg, orale | Inibitore di BCR::ABL1 | 250 € FB | confezione | H | EMAT-002, 006 | F 1, E 3 |
| Dasatinib | compresse 100mg, orale | Inibitore di BCR::ABL1 di seconda generazione | 1.500 € FB | confezione | H | – | F 1, E 2 |
| Nilotinib | capsule 200mg, orale | Inibitore di BCR::ABL1 di seconda generazione | 2.500 € FB | confezione | H | – | F 1, E 2 |
| Ponatinib | compresse 45mg, orale | Inibitore di BCR::ABL1 attivo su T315I | 5.000 € FB | confezione | H | EMAT-004 | E 1 |
| Asciminib | compresse 40mg, orale | Inibitore allosterico di BCR::ABL1 | 5.000 € FB | confezione | H | EMAT-004 | E 1 |
| Daunorubicina | flacone 20mg, endovena | Antraciclina | 40 € | singola dose | H | EMAT-010 | F 1, E 2 |
| Idarubicina | flacone 10mg, endovena | Antraciclina | 150 € | singola dose | H | EMAT-010 | E 2 |
| Citarabina | flacone 1g, endovena | Antimetabolita | 15 € | singola dose | H | EMAT-010 | F 1, E 2 |
| Midostaurina | capsule 25mg, orale | Inibitore di FLT3 | 8.000 € FB | ciclo | H | EMAT-010 | E 2 |
| Gemtuzumab ozogamicin | flacone 5mg, endovena | Anticorpo anti-CD33 coniugato | 7.000 € FB | singola dose | H | – | F 1 |
| Azacitidina | flacone 100mg, endovena | Ipometilante | 100 € | singola dose | H | EMAT-011 | – |
| Venetoclax | compresse 100mg, orale | Inibitore di BCL-2 | 6.000 € FB | confezione | H | EMAT-011 | E 1 |
| Doxorubicina | flacone 50mg, endovena | Antraciclina | 25 € | singola dose | H | EMAT-013; ONCO-021 | – |
| Ciclofosfamide | flacone 1g, endovena | Alchilante | 12 € | singola dose | H | EMAT-013; ONCO-021 | – |
| Vincristina | flacone 1mg, endovena | Alcaloide della vinca | 10 € | singola dose | H | EMAT-013 | – |
| Rituximab | flacone 500mg, endovena | Anticorpo anti-CD20 | 600 € FB | singola dose | H | EMAT-013 | E 1 |
| Docetaxel | flacone 80mg, endovena | Taxano | 60 € | singola dose | H | ONCO-006, 021 | – |
| Paclitaxel | flacone 300mg, endovena | Taxano | 50 € | singola dose | H | ONCO-021 | – |
| Osimertinib | compresse 80mg, orale | Inibitore di EGFR di terza generazione | 5.500 € FB | confezione | H | ONCO-001 | E 1 |
| Pembrolizumab | flacone 100mg, endovena | Anticorpo anti-PD-1 | 3.500 € FB | singola dose | H | ONCO-004 | E 2 |
| Nivolumab | flacone 240mg, endovena | Anticorpo anti-PD-1 | 3.000 € FB | singola dose | H | ONCO-004 | E 1 |
| Ipilimumab | flacone 50mg, endovena | Anticorpo anti-CTLA-4 | 4.500 € FB | singola dose | H | – | E 1 |
| Fluorouracile | flacone 5g, endovena | Fluoropirimidina | 15 € | singola dose | H | ONCO-002 | – |
| Oxaliplatino | flacone 100mg, endovena | Derivato del platino | 40 € | singola dose | H | ONCO-002 | – |
| Irinotecan | flacone 100mg, endovena | Inibitore della topoisomerasi I | 35 € | singola dose | H | ONCO-002 | – |
| Cetuximab | flacone 500mg, endovena | Anticorpo anti-EGFR | 1.100 € FB | singola dose | H | – | E 1 |
| Panitumumab | flacone 400mg, endovena | Anticorpo anti-EGFR | 1.900 € FB | singola dose | H | – | E 1 |
| Dabrafenib | capsule 75mg, orale | Inibitore di BRAF | 6.000 € FB | confezione | H | ONCO-003 | – |
| Trametinib | compresse 2mg, orale | Inibitore di MEK | 5.500 € FB | confezione | H | ONCO-003 | – |
| Axitinib | compresse 5mg, orale | Inibitore di VEGFR | 3.500 € FB | confezione | H | ONCO-004 | – |
| Cabozantinib | compresse 40mg, orale | Inibitore di VEGFR e MET | 6.000 € FB | confezione | H | ONCO-004 | – |
| Lenvatinib | capsule 10mg, orale | Inibitore di VEGFR e FGFR | 1.800 € FB | confezione | H | ONCO-004 | – |
| Olaparib | compresse 150mg, orale | Inibitore di PARP | 3.000 € FB | confezione | H | ONCO-005 | – |
| Darolutamide | compresse 300mg, orale | Inibitore del recettore degli androgeni | 3.700 € FB | confezione | H | ONCO-006 | – |
| Abiraterone | compresse 500mg, orale | Inibitore di CYP17 | 300 € FB | confezione | H | ONCO-006 | – |
| Leuprorelina | siringa preriempita 11,25mg, sottocute o intramuscolo | Analogo del GnRH, deprivazione androgenica | 350 € FB | singola dose | A | ONCO-006 | – |
| Trastuzumab | flacone 150mg, endovena | Anticorpo anti-HER2 | 350 € FB | singola dose | H | – | F 1, E 1 |
| Temozolomide | capsule 100mg, orale | Alchilante orale | 100 € | ciclo | H | ONCO-015 | – |

### Supporto oncologico

| Farmaco | Formulazione, via | Classe | Prezzo | Unità di costo | Fascia | Sbloccati | Altri ruoli |
|---|---|---|---|---|---|---|---|
| Aprepitant | capsule 125mg + 80mg, orale | Antagonista NK1, 3 giorni | 60 € | ciclo | H | ONCO-014 | – |
| Acido zoledronico | flacone 4mg, endovena | Bifosfonato endovena | 60 € | singola dose | H | ONCO-007 | E 3 |
| Alendronato | compresse 70mg, orale | Bifosfonato orale, 4 compresse | 11,94 € ✓ | confezione | A | – | E 3 |
| Denosumab | siringa preriempita 60mg, sottocute | Anticorpo anti-RANKL | 180 € | singola dose | A | – | E 3 |
| Rasburicase | flacone 1,5mg, endovena | Urato ossidasi ricombinante | 110 € | singola dose | H | ONCO-019 | – |
| Dexrazoxane | flacone 500mg, endovena | Antidoto dello stravaso di antracicline | 900 € FB | singola dose | H | ONCO-018 | – |
| Talco sterile | polvere sterile per uso intrapleurico 4g, intrapleurica | Agente sclerosante per pleurodesi | 60 € | singola dose | H | – | F 1 |

### Psichiatria e neurologia

| Farmaco | Formulazione, via | Classe | Prezzo | Unità di costo | Fascia | Sbloccati | Altri ruoli |
|---|---|---|---|---|---|---|---|
| Lorazepam | fiale 4mg, endovena, intramuscolo | Benzodiazepina endovena o intramuscolo | 1,50 € | singola dose | H | EMERG-014, 016; PSIC-020, 021 | F 4, E 50 |
| Aripiprazolo | compresse 10mg, orale | Antipsicotico agonista parziale D2 | 19,50 € ✓ | confezione | A | PSIC-001, 004 | F 5, E 32 |
| Paliperidone | compresse rilascio prolungato 6mg, orale | Antipsicotico atipico | 60 € | confezione | A | PSIC-001, 004 | F 5, E 32 |
| Clozapina | compresse 100mg, orale | Antipsicotico atipico, emocromo obbligatorio | 10 € | confezione | A | – | F 2, E 29 |
| Dexmedetomidina | fiale 200mcg, endovena | Sedativo alfa-2 agonista | 20 € | singola dose | H | PSIC-010 | – |
| Levodopa/Carbidopa | compresse 100/25mg, orale | Dopaminergico | 6 € | confezione | A | NEURO-012 | F 1 |
| Rivastigmina | cerotti transdermici 4,6mg/24h, transdermica | Inibitore dell'acetilcolinesterasi | 50 € | confezione | A | – | F 1 |
| Sumatriptan | compresse 50mg, orale | Triptano | 10 € | confezione | A | NEURO-013 | – |
| Immunoglobuline umane endovena | flacone 10g, endovena | Immunoglobuline aspecifiche | 500 € FB | singola dose | H | NEURO-021 | – |
| Carbamazepina | compresse 200mg, orale | Antiepilettico | 5 € | confezione | A | – | – |

### Altri

| Farmaco | Formulazione, via | Classe | Prezzo | Unità di costo | Fascia | Sbloccati | Altri ruoli |
|---|---|---|---|---|---|---|---|
| Labetalolo | fiale 100mg, endovena | Alfa e beta-bloccante endovena | 5 € | singola dose | H | CARDIO-007 | E 20 |
| Nicardipina | fiale 25mg, endovena | Calcio-antagonista endovena | 15 € | singola dose | H | CARDIO-007; EMERG-014 | – |
| Urapidil | fiale 50mg, endovena | Alfa-bloccante endovena | 6 € | singola dose | H | CARDIO-007; EMERG-014 | – |
| Nitroprussiato di sodio | flacone 100mg, endovena | Vasodilatatore endovena | 20 € | singola dose | H | CARDIO-007 | – |
| Atorvastatina | compresse 40mg, orale | Statina ad alta intensità | 9 € | confezione | A | CARDIO-015, 025; NEURO-007, 009 | F 3 |
| Tenecteplase | flacone 50mg, endovena | Fibrinolitico in bolo | 900 € FB | singola dose | H | NEURO-001, 003 | E 25 |
| Calcio cloruro | fiale 10% 10ml, endovena | Stabilizzazione di membrana nell'iperkaliemia | 1,50 € | singola dose | H | EMERG-015 | E 2 |
| Glucosio 10% | flacone 500ml, endovena | Soluzione glucosata | 1,40 € | singola dose | H | EMERG-015 | – |
| Terlipressina | fiale 1mg, endovena | Analogo della vasopressina | 25 € | singola dose | H | GASTRO-005 | – |
| Somatostatina | fiale 3mg, endovena | Vasocostrittore splancnico | 50 € | singola dose | H | GASTRO-005 | – |
| Octreotide | fiale 0,1mg, endovena, sottocute | Analogo della somatostatina | 5 € | singola dose | A | GASTRO-005 | – |
| Budesonide/Formoterolo | polvere inalatoria 160/4,5mcg 120 dosi, inalatoria | ICS + LABA | 45 € | confezione | A | INTMED-005; PNEUMO-003, 005, 007, 025 | F 2, E 2 |
| Fluticasone propionato | sospensione inalatoria 250mcg 120 erogazioni, inalatoria | Steroide inalatorio singolo | 25 € | confezione | A | INTMED-005; PNEUMO-007 | E 2 |
| Indacaterolo/Glicopirronio | capsule per inalazione 85/43mcg, inalatoria | LABA + LAMA | 65 € | confezione | A | PNEUMO-002 | – |
| Fluticasone/Umeclidinio/Vilanterolo | polvere inalatoria 92/55/22mcg, inalatoria | ICS + LABA + LAMA | 75 € | confezione | A | PNEUMO-003 | E 2 |
| Nintedanib | capsule 150mg, orale | Antifibrotico | 2.500 € FB | confezione | H | PNEUMO-020 | – |
| Pirfenidone | compresse 801mg, orale | Antifibrotico | 1.800 € FB | confezione | H | PNEUMO-020 | – |
| Lacrime artificiali | collirio 10ml, oftalmica | Sostituto lacrimale | 10 € | confezione | C | REUMA-013 | – |

### Nominati nella richiesta, fuori dalla lista A

| Farmaco | Formulazione, via | Classe | Prezzo | Unità di costo | Fascia | Sbloccati | Altri ruoli |
|---|---|---|---|---|---|---|---|
| Warfarin | compresse 5mg, orale | Antagonista della vitamina K | 2,50 € | confezione | A | PNEUMO-017 | F 4, E 29 |
| Magnesio solfato | fiale 1g, endovena | Elettrolita endovena | 2 € | singola dose | H | – | F 2 |
| Idrocortisone | flaconcino 100mg, endovena | Corticosteroide endovena | 3 € | singola dose | A | EMERG-001, 011; INTMED-023 | F 1, E 12 |
| Levetiracetam | fiale 500mg, endovena | Antiepilettico endovena | 8 € | singola dose | H | – | F 1 |
| Levetiracetam | compresse 500mg, orale | Antiepilettico orale | 20 € | confezione | A | NEURO-020 | – |

### Aggiunti dopo la revisione

| Farmaco | Formulazione, via | Classe | Prezzo | Unità di costo | Fascia | Sbloccati | Altri ruoli |
|---|---|---|---|---|---|---|---|
| Metformina | compresse 1000mg, orale | Antidiabetico orale di prima linea | 4 € | confezione | A | CARDIO-025 | F 2, E 2 |
| Fitomenadione | fiale 10mg, endovena | Vitamina K1, antidoto degli antagonisti della vitamina K | 2 € | singola dose | A | – | F 1, E 5 |
| Complesso protrombinico umano | flaconcino 500 UI, endovena | Fattori II, VII, IX e X, antidoto in emergenza | 230 € FB | singola dose | H | – | F 1, E 6 |
| Immunoglobuline antitetaniche | siringa preriempita 250 UI, intramuscolo | Profilassi passiva del tetano | 15 € | singola dose | A | – | E 1 |

✓ prezzo da lista AIFA. FB: «Fuori bilancio», da 200 € in su.

### Unità di costo

Il campo `billingUnit` dice cosa copre il prezzo: `singola_dose` (91 voci), `confezione` (125), `ciclo` (7, un intero trattamento). È compilato anche per le 114 voci già presenti, compresi i 18 farmaci della PR 69, e compare nel ricettario, nella prescrizione e nella traccia per la valutazione. Le sessioni vecchie restano leggibili: senza il campo, nulla cambia.

### Formulazioni e associazioni

- La formulazione ora conta: vancomicina in capsule cura solo il Clostridioides, quella in fiale tutto il resto; il lorazepam in vena non è quello in compresse.
- Un solo componente non vale un'associazione (carbidopa non copre levodopa/carbidopa).
- I divieti di classe già scritti nei casi valgono anche per le molecole nuove: per esempio dove apixaban e rivaroxaban erano da evitare, lo è anche il warfarin. Le allergie alle penicilline comprendono ampicillina e oxacillina.

| Molecola nuova | Casi in cui eredita un divieto | Di cui letali |
|---|---|---|
| Aripiprazolo | 32 | PSIC-022 |
| Paliperidone | 32 | PSIC-022 |
| Clozapina | 29 | – |
| Warfarin | 27 | CARDIO-030; EMERG-018, 019; GASTRO-001, 002, 003, 004, 005; INTMED-016; NEURO-001, 002, 003, 005, 006, 016 |
| Tenecteplase | 25 | CARDIO-002, 007, 026, 030; EMERG-018, 019; GASTRO-001, 002, 003, 004, 005; INTMED-016; NEURO-002, 004, 005, 007, 008, 009, 016, 022 |
| Labetalolo | 20 | CARDIO-003, 018; EMERG-001, 011; INTMED-023; PNEUMO-007 |
| Idrocortisone | 12 | – |
| Amoxicillina | 9 | – |
| Claritromicina | 8 | – |
| Doxiciclina | 5 | – |
| Calcio cloruro | 2 | ONCO-007 |
| Budesonide/Formoterolo | 2 | – |
| Fluticasone/Umeclidinio/Vilanterolo | 2 | – |
| Fluticasone propionato | 2 | – |

## Comandi sdoppiati

|  | Comando di prima | Comando ora | Tariffa | Atteso | Facoltativo | Da evitare |
|---|---|---|---|---|---|---|
| 1 | `tc` generica | TC Colonna vertebrale senza m.d.c. (`tc-colonna`) | 104,50 € | – | EMAT-020 | – |
| 2 | `eco` → ecografia generica | Ecocardiogramma (c’era già) (`ecocardio`) | 75 € | CARDIO-001, 002, 003, 008, 011, 012, 013, 014, 015, 018, 021, 022, 023, 024, 028, 029; INF-024; INTMED-015; ONCO-011, 012, 017, 021; PNEUMO-016, 017 | – | EMERG-012, 020 |
| 3 | `striscio` → goccia spessa | Striscio di sangue periferico (`striscio`) | 3,15 € | LABO-026 | – | – |
| 4 | `tiroide` | TSH (`tsh`) | 4,75 € | GERIA-007; INTMED-007; LABO-012, 013, 015, 016, 019 | – | – |
| 4 | `tiroide` | FT4 (tiroxina libera) (`ft4`) | 4,80 € | INTMED-007; LABO-013, 015, 016 | – | LABO-012, 019 |
| 4 | `tiroide` | FT3 (triiodotironina libera) (`ft3`) | 4,80 € | LABO-013 | – | LABO-012, 019 |
| 5 | `anti-tpo-tg` | Anticorpi anti-TPO (`anti-tpo`) | 8,50 € | LABO-015, 016 | – | – |
| 5 | `anti-tpo-tg` | Anticorpi anti-tireoglobulina (anti-Tg) (`anti-tg`) | 7,80 € | LABO-016 | – | LABO-015 |
| 6 | `vitamine` | 25-OH vitamina D (`vitamina-d`) | 11,15 € | – | – | LABO-009, 021 |
| 7 | `elettroliti` | Potassio (K) (`potassio`) | 1,25 € | INTMED-003, 022; LABO-001, 003, 006, 007, 008 | – | EMERG-015 |
| 7 | `elettroliti` | Sodio (Na) (`sodio`) | 0,85 € | LABO-003 | – | – |
| 7 | `elettroliti` | Calcio totale (Ca) (`calcio`) | 1,10 € | INTMED-020; ONCO-007 | – | – |
| 8 | `ngs-panel` | RAS, BRAF e instabilità dei microsatelliti (MSI) (`ras`) | 407,30 € | ONCO-002 | – | – |
| 8 | `ngs-panel` | Mutazione BRAF V600 (`braf`) | 151,30 € | ONCO-003 | – | – |
| 8 | `ngs-panel` | BRCA1 e BRCA2 (germinale o somatico) (`brca`) | 800 € | ONCO-005 | – | – |
| 9 | `tamponi` | Test molecolare SARS-CoV-2 (`covid-molecolare`) | 35 € | LABO-014 | – | – |
| 10 | `assetto-lipidico` | Colesterolo LDL (`ldl`) | 1,75 € | LABO-020 | – | – |
| 10 | `assetto-lipidico` | Trigliceridi (`trigliceridi`) | 1,10 € | LABO-011 | – | – |

Il pannello resta nel catalogo. Chi chiede tutti i singoli dosaggi ottiene lo stesso merito del pannello; chi ne chiede uno non viene penalizzato se il pannello era atteso. Il nome `eco` non apre più l'ecografia generica: ONCO-011 e ONCO-017 usano l'ecocardiogramma.

## Esami nuovi

| Esame | Tariffa | Caso | Ruolo | Referto scritto |
|---|---|---|---|---|
| Trascritto BCR::ABL1 (RT-PCR quantitativa) | 151,30 € | EMAT-002 | facoltativo | BCR::ABL1 14% IS a 3 mesi, sul prelievo di ieri. È un valore solo: va confermato con un nuovo prelievo almeno 4 settimane dopo. |
| HIV-RNA quantitativo (carica virale) | 72 € | INF-006 | atteso | HIV-RNA 2.400.000 copie/mL: conferma l'infezione acuta con anticorpi ancora assenti. |
| Breath test all'urea per Helicobacter pylori | 20,10 € | GASTRO-015 | facoltativo | Breath test con urea marcata positivo, delta 13C 18 per mille. Alternativa non invasiva all'antigene fecale: ne basta uno. |
| Breath test all'urea per Helicobacter pylori | 20,10 € | GASTRO-027 | facoltativo | Breath test positivo, delta 13C 14 per mille: l'infezione persiste. Non dà la coltura né le resistenze. |
| Cateterismo cardiaco destro (Invasivo) | 600 € | PNEUMO-016 | facoltativo | PAP media 37 mmHg, pressione di incuneamento 9 mmHg, portata 3,8 L/min, resistenze polmonari 7,4 UW: ipertensione polmonare precapillare confermata. Il gruppo va ancora definito. |
| Cateterismo cardiaco destro (Invasivo) | 600 € | PNEUMO-017 | facoltativo | PAP media 30 mmHg, pressione di incuneamento 10 mmHg, portata 4,2 L/min, resistenze polmonari 4,8 UW: ipertensione polmonare precapillare. L'operabilità la decide il team. |
| Glucosio-6-fosfato deidrogenasi (G6PD) | 5,40 € | ONCO-019 | atteso | G6PD 9,8 U/g Hb: attività normale, la rasburicase non è controindicata. |
| Aptoglobina | 5,10 € | LABO-026 | atteso | Aptoglobina sotto 10 mg/dL: consumata, emolisi intravascolare. |
| Albumina sierica | 1,10 € | ONCO-007 | facoltativo | Albumina 3,4 g/dL: calcemia corretta circa 13,5 mg/dL. L'ipercalcemia è confermata. |

Il cateterismo destro è invasivo: chiede il consenso ed è «Fuori bilancio». Anche EMAT-020 ha un referto nuovo: TC della colonna a bassa dose: osteopenia diffusa, nessuna lesione litica di 5 mm o più, nessun crollo vertebrale.

## I 5 casi di Laboratorio rimasti in sospeso

| Caso | Ora |
|---|---|
| LABO-009 | Vitamina D e pannello vitamine da evitare: non c’entrano con la glicemia critica |
| LABO-012 | TSH atteso; FT4, FT3 e profilo completo da evitare |
| LABO-015 | TSH, FT4 e anti-TPO attesi; anti-tireoglobulina e pannello doppio da evitare |
| LABO-019 | TSH atteso; FT4, FT3 e profilo sullo stesso siero con biotina da evitare |
| LABO-021 | 25-OH vitamina D e pannello vitamine da evitare |

## LABO-026

| Parametro | Prima | Ora |
|---|---|---|
| Frequenza cardiaca | 76 | 114 |
| Pressione | 122/74 | 106/64 |
| Temperatura | 36,5 | 37,8 |
| Frequenza respiratoria | 14 | 22 |
| Saturazione | 98% | 97% |

Con emoglobina 7,2 g/dL e porpora trombotica trombocitopenica i parametri normali non erano credibili. Ora c'è una tachicardia compensatoria, con febbricola. La storia dice la stessa cosa (pallore, subittero, 114 battiti, fiato corto) e l'ECG facoltativo mostra tachicardia sinusale a 114/min, senza ischemia. Aggiunta l'aptoglobina attesa: sotto 10 mg/dL.

## Tariffe allineate

| Esame | Prima | Ora |
|---|---|---|
| PET-TC (`pet-tc`) | 950 € | 1.071,70 € |
| Pannello genetico NGS (`ngs-panel`) | 1.200 € | 1.200 € (confermato) |
| TC Encefalo senza m.d.c. (`tc-encefalo`) | 70 € | 86,10 € |
| TC Cranio senza mezzo di contrasto (`tc-cranio`) | 120 € | 86,10 € |
| Emocoltura (da due o più siti) (`emocolture`) | 45 € | 25,95 € |
| Urinocoltura con antibiogramma (`urinocoltura`) | 20 € | 16,40 € |
| Esame urine chimico-fisico e sedimento (`urine-sed`) | 6 € | 2,55 € |
| Ricerca Tossina Clostridium Difficile (`cdiff`) | 30 € | 43,70 € |
| Coagulazione (PT, PTT, INR) (`pt-ptt-inr`) | 8,50 € | 4,80 € |
| D-Dimero (`ddimero`) | 16 € | 4,40 € |
| RX Torace (2 proiezioni) (`rx-torace`) | 25 € | 18,60 € |
| Goccia spessa e striscio sottile (malaria) (`goccia-spessa`) | 28 € | 10,10 € |
| ECG (riposo/sforzo/Holter) (`ecg`) | 15 € | 11,60 € |
| Test combinato HIV Ag/Ab di IV generazione (`hiv-ag-ab`) | 35 € | 12,05 € |
| Ormoni tiroidei (TSH, FT3, FT4) (`tiroide`) | 22 € | 14,35 € |
| Assetto lipidico (Col Tot, HDL, LDL, TG) (`assetto-lipidico`) | 12 € | 5,85 € |
| Creatinchinasi (CPK) (`cpk`) | 12 € | 1,75 € |
| Troponina (alta sensibilità) (`troponina-hs`) | 18 € | 8,15 € |
| Elettroforesi proteica (Protidogramma) (`protidogramma`) | 8 € | 5,10 € |
| HBV-DNA quantitativo (`hbv-dna`) | 70 € | 41,85 € |
| HCV-RNA quantitativo (`hcv-rna`) | 70 € | 49,75 € |
| Anticorpi anti-TPO e anti-Tireoglobulina (anti-Tg) (`anti-tpo-tg`) | 18 € | 16,30 € |

La tabella ha una riga per comando, quindi alcune delle 19 voci ne occupano due. Le tariffe di TSH, potassio, test COVID e degli altri comandi nuovi sono nella tabella degli sdoppiati. Il pannello NGS resta a 1.200 €: i 400 € citati nei casi di Laboratorio non hanno riscontro. I farmaci della PR 69 mantengono il prezzo e ricevono l'unità di costo.

Fonti: [tariffario 2025](https://irp.cdn-website.com/7a1337a9/files/uploaded/NUOVO_TARIFFARIO_2025_IN_PDF.pdf) (secondaria), [tariffario ASL 2025](https://www.laboratoriobioanaliticodelta.it/wp-content/uploads/2025/04/Tab.-8.2.0-02-Tariffario-asl-agg.-2025.pdf) (secondaria), [Emilia-Romagna](https://salute.regione.emilia-romagna.it/ssr/strumenti-e-informazioni/nomenclatore-tariffario-rer/nomenclatore-30-dicembre-2024-1.pdf), [Piemonte](https://www.regione.piemonte.it/governo/bollettino/abbonati/2024/51/attach/dda1400000868_11200.pdf).

## Budget ricalcolati

Stessa regola delle PR precedenti, con i prezzi nuovi. Negli altri casi il budget basta già.

| Caso | Prima | Ora |
|---|---|---|
| CARDIO-007 | 230 € | 260 € |
| EMAT-010 | 80 € | 180 € |
| EMAT-011 | 80 € | 110 € |
| EMERG-016 | 130 € | 120 € |
| EMERG-022 | 110 € | 120 € |
| EMERG-023 | 110 € | 120 € |
| GASTRO-027 | 180 € | 190 € |
| INF-006 | 50 € | 90 € |
| INF-022 | 80 € | 100 € |
| INTMED-005 | 120 € | 140 € |
| INTMED-011 | 240 € | 230 € |
| NEURO-001 | 180 € | 190 € |
| NEURO-003 | 520 € | 540 € |
| NEURO-008 | 170 € | 180 € |
| NEURO-009 | 160 € | 170 € |
| NEURO-013 | 40 € | 50 € |
| NEURO-020 | 60 € | 80 € |
| NEURO-022 | 180 € | 200 € |
| ONCO-002 | 100 € | 160 € |
| ONCO-003 | 100 € | 260 € |
| ONCO-007 | 120 € | 170 € |
| ONCO-010 | 170 € | 190 € |
| ONCO-011 | 280 € | 270 € |
| ONCO-014 | 110 € | 170 € |
| ONCO-015 | 100 € | 260 € |
| ONCO-019 | 120 € | 240 € |
| ONCO-020 | 180 € | 160 € |
| ONCO-021 | 180 € | 280 € |
| PNEUMO-002 | 90 € | 110 € |
| PNEUMO-003 | 130 € | 200 € |
| PNEUMO-005 | 80 € | 100 € |
| PNEUMO-007 | 110 € | 120 € |
| PNEUMO-022 | 40 € | 50 € |
| PNEUMO-024 | 60 € | 70 € |
| PNEUMO-025 | 80 € | 90 € |
| PSIC-001 | 130 € | 180 € |
| PSIC-003 | 130 € | 120 € |
| PSIC-004 | 120 € | 180 € |
| PSIC-010 | 110 € | 130 € |
| PSIC-019 | 130 € | 120 € |
| PSIC-020 | 130 € | 110 € |
| PSIC-021 | 130 € | 110 € |
| PSIC-022 | 120 € | 110 € |

## Migrazione

`prisma/migrations/20261228180000_formulary_exams_expansion/migration.sql`

- Aggiunge la colonna `billingUnit` solo se manca, poi inserisce 109 farmaci e 24 esami con `ON CONFLICT DO NOTHING`.
- Aggiorna una tariffa solo se ha ancora il vecchio valore: un prezzo cambiato in amministrazione resta.
- Non tocca sessioni, prescrizioni salvate o report. Nessuna cancellazione.
- `ExamMetadata` non è creata da nessuna migrazione del progetto: se in produzione manca, la parte sugli esami si salta e l'app usa il catalogo nel codice.
- Provata su PostgreSQL locale con i dati di prima: 114 farmaci diventano 223 e 141 esami 165. Le righe esistenti sono identiche, a parte l'unità di costo. La seconda esecuzione non cambia nulla.
- Le anteprime Vercel non eseguono migrazioni (`scripts/deploy-migrations.mjs`). Finché non si migra, l'anteprima mostra i farmaci vecchi e funziona senza la nuova colonna.

## Fuori da questa PR

I 32 farmaci e gli 8 esami che servono solo come errore e le 7 procedure mancanti: PR 75. `sync-lab-gold-cases.ts` non è stato modificato né eseguito.
