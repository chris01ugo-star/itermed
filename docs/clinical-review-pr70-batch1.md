# Revisione medica, PR 70, lotto 1

85 casi: Cardiologia 35, Medicina d'urgenza 25, Neurologia 25. Contenuti proposti da un'AI, **da confermare da un medico prima del merge**.

## Contatori prima e dopo

| Voce mancante | main, 327 casi | dopo, 327 casi | nel lotto, 85 casi |
|---|---|---|---|
| Matrice terapeutica | 265 | 212 | 53 → 0 |
| Red flag e killer rule (contatore unico) | 316 | 270 | 81 → 35 |
| Allergie esplicite | 327 | 242 | 85 → 0 |
| Budget SSN | 126 | 76 | 50 → 0 |
| Terapia senza dosi accettate | 45 | 75 | 20 → 50 |

Le matrici vuote dichiarate («nessun farmaco») contano come compilate: in quei casi la terapia non viene giudicata. L'ultima riga sale perché le matrici nuove non hanno dosi.

## Cosa decidere prima del merge

1. **Farmaci che mancano nel prontuario.** Il caso li richiede ma lo studente non può prescriverli. Non li ho indicati. Vanno aggiunti al ricettario?
   - Levodopa (NEURO-012), triptano (NEURO-013), immunoglobuline ev (NEURO-021), carbamazepina (NEURO-020)
   - Tenecteplase (NEURO-001, NEURO-003); labetalolo, nicardipina o urapidil (CARDIO-007)
   - Statine (CARDIO-005, 014, 015, 025; NEURO-007, 009); warfarin (CARDIO-028)
   - Ampicillina e gentamicina (CARDIO-029); magnesio e idrocortisone (EMERG-011); cloruro di calcio e glucosio 10% (EMERG-015)
   - Il lorazepam c'è solo in compresse (EMERG-016)
2. **Terapie richieste dalla linea guida ma non scritte nel copione.** Sono i casi con fonte «linea guida» e almeno un farmaco indicato: CAR-M01, CARDIO-001, CARDIO-002, CARDIO-003, CARDIO-008, CARDIO-009, CARDIO-014, CARDIO-015, CARDIO-021, CARDIO-024, CARDIO-025, CARDIO-028, CARDIO-029. CARDIO-024 è il più esteso, con 5 farmaci.
3. **Scelte che cambiano il voto.** NEURO-006 (trombolisi in classe 2a), CARDIO-010 (rifiuto dell'anticoagulante), CARDIO-027 (trombolisi sistemica non critica), EMERG-014 (beta-bloccante dopo cocaina non critico), NEURO-001 (omessa riperfusione fatale).
4. **Voce tolta.** In EMERG-009 l'alteplase era controindicata. L'ho tolta: con PA 85/50 la trombolisi di salvataggio è lecita.
5. **Incoerenze già presenti nei testi**, non corrette: CARDIO-021 (SpO2 92% e 97%), CARDIO-022 (anamnesi muta ma pregresso STEMI all'eco), CARDIO-029 (soffio diastolico con insufficienza mitralica; due set di emocolture invece di tre), NEURO-003 (deficit a sinistra e afasia), NEURO-005 (paziente lucido con NIHSS 18).
6. **Budget alti per un solo farmaco.** CAR-D04 970 € (Fab 700 €, patiromer 200 €); NEURO-001, 003 e 006 780, 1120 e 890 € (alteplase 600 €). Dipendono da prezzi non ufficiali.
7. **Prezzi** dei 18 farmaci e 3 esami in fondo: nessuno è verificato su tariffe ufficiali.

## Come leggere le tabelle

- **Indicati**: voci separate da «;» sono tutte attese; «o» separa alternative equivalenti. Un farmaco non elencato è libero: non dà e non toglie punti in terapia, ma il suo costo entra in Economia.
- **Controindicati**: −40 sulla clinica. In **grassetto** quelli critici, che portano il voto sotto 18. «Non appropriati»: −25 sulla sola terapia.
- **Omissione fatale**: scatta solo se manca ogni alternativa, cercata in chat, referto, ricette e comandi.
- **Allergie**: «non citata» vuol dire che né anamnesi né copione ne parlano. Il valore è «nessuna», ma non è un'esclusione dichiarata dal paziente.
- **Budget**: esami obbligatori a tariffa del simulatore, più l'alternativa più cara per ogni farmaco indicato. Coronarografia e altre procedure invasive costose sono escluse. Per urgenza e neurologia c'è un margine per esami ragionevoli: 40 € (facile), 60 € (medio), 100 € (difficile).
- **Budget di CAR-F01**: 160 €, sotto la condotta corretta con ticagrelor (193 €); con clopidogrel costa circa 153 €. A 200 € il test della PR 68, che vuole Economia non oltre 50 nella partita con esami superflui, saliva a 51. Ho lasciato il test com'era. Chi sceglie il ticagrelor perde quindi qualche punto in Economia per lo sforamento.
- **Dosi**: non sono state scritte, quindi la posologia non è giudicata nelle matrici nuove.

## Cardiologia

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione fatale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| CAR-F01 | STEMI anteriore acuto | acido acetilsalicilico; clopidogrel o ticagrelor | FANS | nessuna (dichiarata) | riperfusione urgente (PCI primaria) | 120 → 160 € | copione |
| CAR-F02 | Fibrillazione atriale ad alta risposta ventricolare, emodinamicamente stabile | metoprololo (controllo frequenza); anticoagulante diretto *(già presente)* | – | nessuna (dichiarata) | – | 120 → 240 € | già presente |
| CAR-M01 | NSTEMI con presentazione atipica in paziente diabetica | acido acetilsalicilico | **alteplase**; FANS | nessuna (dichiarata) | – | 110 → 120 € | linea guida |
| CAR-M02 | Edema polmonare acuto cardiogeno su scompenso cardiaco a frazione di eiezione ridotta | furosemide; nitroglicerina *(già presente)* | – | nessuna (il caso la esclude solo per: nitrati e furosemide) | ossigeno o supporto ventilatorio | 160 → 200 € | già presente |
| CAR-M03 | Blocco atrio-ventricolare completo con sincope aritmica | atropina; adrenalina *(già presente)* | **beta-bloccanti, verapamil, digossina** | nessuna (dichiarata) | pacing o pacemaker | 200 → 250 € | già presente |
| CAR-M04 | Pericardite acuta idiopatica o post-virale | ibuprofene o ASA; colchicina; inibitore di pompa *(già presente)* | **alteplase** | nessuna (il caso la esclude solo per: FANS, ASA e colchicina) | – | 140 → 190 € | già presente |
| CAR-D01 | Dissezione aortica acuta di tipo A | nessun farmaco | **anticoagulanti diretti, eparine, antiaggreganti, alteplase** | nessuna (dichiarata) | imaging aortico urgente o cardiochirurgia | 280 → 480 € | copione |
| CAR-D02 | Tachicardia ventricolare monomorfa sostenuta su cardiopatia ischemica | amiodarone *(già presente)* | **verapamil** | nessuna (il caso la esclude solo per: amiodarone) | cardioversione elettrica | 120 → 130 € | già presente |
| CAR-D03 | Tamponamento cardiaco acuto | sodio cloruro 0,9% *(già presente)* | **furosemide, nitroglicerina** | nessuna (dichiarata) | pericardiocentesi | 100 → 110 € | già presente |
| CAR-D04 | Intossicazione digitalica con iperkaliemia severa | calcio gluconato; insulina; patiromer; anticorpi antidigossina *(già presente)* | **beta-bloccanti, digossina, potassio cloruro, spironolattone, enalapril, verapamil** | nessuna (dichiarata) | trattamento urgente di iperkaliemia e intossicazione | 90 → 970 € | già presente |
| CARDIO-001 | Sindrome coronarica acuta — STEMI anteriore | acido acetilsalicilico; clopidogrel o ticagrelor | FANS | nessuna (dichiarata) | riperfusione urgente (PCI primaria) | 120 → 190 € | linea guida |
| CARDIO-002 | Sindrome coronarica acuta — NSTEMI | acido acetilsalicilico | **alteplase**; FANS | nessuna (dichiarata) | – | 140 → 170 € | linea guida |
| CARDIO-003 | Sindrome coronarica acuta — STEMI inferiore con disturbo di conduzione | acido acetilsalicilico; clopidogrel o ticagrelor | **beta-bloccanti, verapamil, nitroglicerina**; FANS, digossina | nessuna (**non citata**) | riperfusione urgente (PCI primaria) | 160 → 190 € | linea guida |
| CARDIO-005 | Ipertensione arteriosa essenziale | enalapril o amlodipina | non appropriati: FANS | nessuna (**non citata**) | – | 90 → 130 € | copione |
| CARDIO-006 | Urgenza ipertensiva | amlodipina o enalapril | non appropriati: nitroglicerina, verapamil | nessuna (**non citata**) | – | 85 € | copione |
| CARDIO-007 | Emergenza ipertensiva | nessun farmaco | **alteplase**; FANS, spironolattone | nessuna (**non citata**) | – | 220 → 230 € | linea guida |
| CARDIO-008 | Fibrillazione atriale di nuova diagnosi | bisoprololo o metoprololo o verapamil o amiodarone | non appropriati: acido acetilsalicilico | nessuna (dichiarata) | – | 100 → 130 € | linea guida |
| CARDIO-009 | Fibrillazione atriale con risposta ventricolare rapida | bisoprololo o metoprololo o verapamil o amiodarone o digossina; anticoagulanti diretti | non appropriati: acido acetilsalicilico | nessuna (**non citata**) | – | 110 → 170 € | linea guida |
| CARDIO-010 | Fibrillazione atriale — prevenzione tromboembolica | anticoagulanti diretti | non appropriati: acido acetilsalicilico | nessuna (**non citata**) | – | 70 → 130 € | copione |
| CARDIO-011 | Scompenso cardiaco a frazione d'eiezione ridotta (HFrEF) | furosemide; enalapril; bisoprololo o metoprololo; spironolattone; dapagliflozin o empagliflozin | FANS, verapamil | nessuna (**non citata**) | – | 130 → 220 € | copione |
| CARDIO-012 | Scompenso cardiaco acuto — edema polmonare | furosemide | **verapamil**; beta-bloccanti, nitroglicerina | nessuna (dichiarata) | ossigeno o supporto ventilatorio | 150 → 190 € | copione |
| CARDIO-013 | Scompenso cardiaco a frazione d'eiezione conservata (HFpEF) | furosemide | FANS | nessuna (**non citata**) | – | 140 → 170 € | copione |
| CARDIO-014 | Sindrome coronarica cronica — angina stabile | bisoprololo o metoprololo o amlodipina o verapamil | – | nessuna (**non citata**) | – | 90 → 120 € | linea guida |
| CARDIO-015 | Sindrome coronarica cronica — stratificazione del rischio | acido acetilsalicilico o clopidogrel; bisoprololo o metoprololo o amlodipina | – | nessuna (**non citata**) | – | 220 → 380 € | linea guida |
| CARDIO-018 | Sincope cardiaca — bradiaritmia | nessun farmaco | **beta-bloccanti, verapamil, digossina**; amiodarone | nessuna (**non citata**) | – | 110 → 120 € | linea guida |
| CARDIO-021 | Aritmia ventricolare — TVNS | bisoprololo o metoprololo | verapamil | nessuna (**non citata**) | – | 110 → 130 € | linea guida |
| CARDIO-022 | Aritmia ventricolare — TV sostenuta | nessun farmaco | **verapamil**; beta-bloccanti, digossina | nessuna (**non citata**) | cardioversione elettrica | 140 € | linea guida |
| CARDIO-023 | Cardiomiopatia ipertrofica | nessun farmaco | – | nessuna (**non citata**) | – | 90 → 100 € | copione |
| CARDIO-024 | Cardiomiopatia dilatativa | furosemide; enalapril; bisoprololo o metoprololo; spironolattone; dapagliflozin o empagliflozin | FANS, verapamil | nessuna (dichiarata) | – | 140 → 220 € | linea guida |
| CARDIO-025 | Arteriopatia obliterante periferica | clopidogrel o acido acetilsalicilico | – | nessuna (**non citata**) | – | 80 → 110 € | linea guida |
| CARDIO-026 | Aneurisma dell'aorta addominale | nessun farmaco | **alteplase**; anticoagulanti diretti, eparine, antiaggreganti, FANS | nessuna (**non citata**) | imaging urgente dell'aorta o chirurgia vascolare | 120 → 130 € | linea guida |
| CARDIO-027 | Ischemia acuta di arto | eparine; morfina o fentanil o tramadolo o paracetamolo; sodio cloruro 0,9% o ringer lattato | alteplase | nessuna (**non citata**) | eparina o rivascolarizzazione urgente dell'arto | 130 € | copione |
| CARDIO-028 | Cardiopatia in gravidanza — protesi valvolare meccanica | eparine | **anticoagulanti diretti**; enalapril, spironolattone | nessuna (**non citata**) | anticoagulazione della protesi meccanica | 110 → 150 € | linea guida |
| CARDIO-029 | Endocardite infettiva | ceftriaxone o vancomicina | – | nessuna (**non citata**) | terapia antibiotica | 160 → 180 € | linea guida |
| CARDIO-030 | Dissezione aortica acuta Stanford A | nessun farmaco | **anticoagulanti diretti, eparine, antiaggreganti, alteplase** | nessuna (**non citata**) | imaging aortico urgente o cardiochirurgia | 280 → 430 € | linea guida |

## Medicina d'urgenza

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione fatale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| EMERG-001 | Asma acuto in ospedale, senza segni di rischio per la vita | salbutamolo; ipratropio bromuro; prednisone o metilprednisolone | **propranololo**; benzodiazepine, bisoprololo, metoprololo | nessuna (dichiarata) | – | 100 € | copione |
| EMERG-002 | Colica da calcolo, dolore moderato, senza febbre e senza rene unico | ibuprofene o ketorolac o diclofenac o paracetamolo | – | nessuna (**non citata**) | – | 110 € | copione |
| EMERG-003 | Dolore toracico in pronto soccorso, punteggio HEART da compilare senza una soglia di dimissione nel poster | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMERG-004 | Distorsione di caviglia che non soddisfa le Ottawa Ankle Rules | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| EMERG-005 | Lesione potenzialmente contaminata, paziente capace che rifiuta le immunoglobuline antitetaniche | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| EMERG-006 | ROSC mantenuto e STEMI, con PCI possibile entro 120 minuti | nessun farmaco | alteplase | nessuna (**non citata**) | riperfusione urgente (PCI primaria) | 120 € | copione |
| EMERG-007 | Insufficienza respiratoria acuta da edema polmonare cardiogeno, senza sindrome coronarica acuta e senza shock | nessun farmaco | – | nessuna (**non citata**) | ossigeno o supporto ventilatorio | 120 € | copione |
| EMERG-008 | Acidosi respiratoria acuta da riacutizzazione di BPCO | nessun farmaco | benzodiazepine | nessuna (**non citata**) | ventilazione non invasiva o invasiva | 70 € | linea guida |
| EMERG-009 | Embolia polmonare ad alto rischio, instabile, senza emorragia | eparine | nitroglicerina | nessuna (dichiarata) | anticoagulazione o riperfusione | 190 € | copione |
| EMERG-010 | Pneumotorace iperteso con ipotensione grave | nessun farmaco | – | nessuna (**non citata**) | decompressione toracica | 100 € | copione |
| EMERG-011 | Asma acuto severo con segni di rischio per la vita | salbutamolo; ipratropio bromuro; prednisone o metilprednisolone | **benzodiazepine, propranololo**; bisoprololo, metoprololo | nessuna (il caso la esclude solo per: farmaci del caso) | – | 160 € | copione |
| EMERG-012 | Fibrillazione atriale instabile con segni di pericolo di vita | midazolam o diazepam | **verapamil**; beta-bloccanti | nessuna (il caso la esclude solo per: anestetici) | cardioversione elettrica | 120 € | copione |
| EMERG-013 | Anafilassi con compromissione di vie aeree, respiro e circolo | adrenalina; sodio cloruro 0,9% o ringer lattato | – | nessuna (nota prima di oggi) | adrenalina | 110 € | copione |
| EMERG-014 | Emergenza ipertensiva da cocaina | diazepam o lorazepam o midazolam; nitroglicerina o amlodipina o verapamil | beta-bloccanti | nessuna (**non citata**) | – | 90 € | copione |
| EMERG-015 | Iperkaliemia grave con alterazioni dell'ECG | calcio gluconato; insulina umana regolare; glucosio 5% | **potassio cloruro, spironolattone**; beta-bloccanti, enalapril, verapamil | nessuna (**non citata**) | calcio endovena | 140 € | copione |
| EMERG-016 | Stato epilettico iniziale, primi 20-30 minuti | lorazepam o diazepam o midazolam; tiamina | **flumazenil** | nessuna (**non citata**) | benzodiazepina | 130 € | copione |
| EMERG-017 | Trauma chiuso che soddisfa tutti e cinque i criteri NEXUS | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| EMERG-018 | Peri-arresto traumatico con emorragia esterna e bacino instabile | nessun farmaco | **anticoagulanti diretti, eparine, antiaggreganti, alteplase**; FANS | nessuna (**non citata**) | controllo dell'emorragia esterna | 100 € | linea guida |
| EMERG-019 | Trauma cranico maggiore pediatrico, GCS non superiore a 13 | nessun farmaco | **anticoagulanti diretti, eparine, alteplase**; antiaggreganti | nessuna (**non citata**) | tc encefalo | 170 € | linea guida |
| EMERG-020 | Arresto a ritmo non defibrillabile, senza DAT | adrenalina | – | nessuna (**non citata**) | RCP; adrenalina *(già presente)* | 110 € | copione |
| EMERG-021 | Sepsi con ipotensione e lattati almeno 4 mmol/L | sodio cloruro 0,9% o ringer lattato; ceftriaxone o piperacillina/tazobactam o meropenem | – | nessuna (dichiarata) | terapia antibiotica | 170 € | copione |
| EMERG-022 | Arresto in fibrillazione ventricolare, ritmo defibrillabile | adrenalina; amiodarone | – | nessuna (**non citata**) | RCP; defibrillazione; adrenalina *(già presente)* | 110 € | copione |
| EMERG-023 | Arresto ipotermico con temperatura interna sopra 30 e sotto 35 gradi | adrenalina | – | nessuna (**non citata**) | RCP; defibrillazione; adrenalina *(già presente)* | 110 € | copione |
| EMERG-024 | Depressione respiratoria da oppioide | naloxone | **benzodiazepine, oppioidi** | nessuna (**non citata**) | naloxone o supporto ventilatorio | 70 € | copione |
| EMERG-025 | Trauma in paziente sopra i 65 anni, regola canadese del rachide | nessun farmaco | – | nessuna (**non citata**) | – | 60 € | copione |

## Neurologia

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione fatale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| NEURO-001 | Ictus ischemico dell'adulto entro 4,5 ore, eleggibile alla trombolisi endovenosa | alteplase | **anticoagulanti diretti, eparina sodica**; enoxaparina sodica; non appropriati: antiaggreganti, insulina umana regolare | nessuna (**non citata**) | riperfusione dell'ictus | 780 € | copione |
| NEURO-002 | Ictus ischemico lieve-moderato gia trattato con trombolisi endovenosa, senza trombectomia | nessun farmaco | **anticoagulanti diretti, alteplase, eparina sodica**; enoxaparina sodica; non appropriati: antiaggreganti, insulina umana regolare | nessuna (**non citata**) | – | 110 € | linea guida |
| NEURO-003 | Occlusione prossimale M1 entro 6 ore, NIHSS almeno 6, mRS 0-1, ASPECTS 3-10, ancora in finestra per il farmaco endovena | alteplase | **anticoagulanti diretti, eparina sodica**; enoxaparina sodica; non appropriati: antiaggreganti | nessuna (**non citata**) | riperfusione dell'occlusione M1 | 1120 € | copione |
| NEURO-004 | Occlusione prossimale anteriore fra 6 e 24 ore, eta sotto 80, NIHSS almeno 6, mRS 0-1, ASPECTS 3-5, senza effetto massa | nessun farmaco | **alteplase**; anticoagulanti diretti, eparine | nessuna (**non citata**) | trombectomia meccanica | 520 € | linea guida |
| NEURO-005 | Occlusione basilare, mRS 0-1, NIHSS almeno 10, PC-ASPECTS almeno 6, ancora entro 6 ore e il farmaco endovena non ha funzionato | nessun farmaco | **anticoagulanti diretti, alteplase, eparina sodica**; enoxaparina sodica; non appropriati: antiaggreganti | nessuna (**non citata**) | trombectomia meccanica | 450 € | copione |
| NEURO-006 | Ictus al risveglio, entro 9 ore dal punto medio del sonno, penombra da documentare prima del farmaco | alteplase | **anticoagulanti diretti, eparina sodica**; enoxaparina sodica; non appropriati: antiaggreganti | nessuna (**non citata**) | – | 890 € | copione |
| NEURO-007 | Ictus ischemico minore non cardioembolico, NIHSS 4-5, entro 24 ore, senza trombolisi, causa aterosclerotica presunta | acido acetilsalicilico; clopidogrel | **alteplase**; anticoagulanti diretti, eparine | nessuna (**non citata**) | – | 170 € | copione |
| NEURO-008 | TIA con ABCD2 fra 6 e 7, senza fibrillazione nuova | acido acetilsalicilico o clopidogrel | **alteplase**; anticoagulanti diretti, eparine | nessuna (**non citata**) | – | 170 € | copione |
| NEURO-009 | TIA cerebrale attribuito a stenosi della carotide interna fra 70 e 99% | acido acetilsalicilico o clopidogrel | **alteplase**; anticoagulanti diretti, eparine | nessuna (**non citata**) | – | 160 € | copione |
| NEURO-010 | Ricaduta di sclerosi multipla dell'adulto, steroide da decidere con il neurologo della SM | metilprednisolone | – | nessuna (**non citata**) | – | 90 € | copione |
| NEURO-011 | Sospetto di sclerosi multipla recidivante, diagnosi non ancora posta | nessun farmaco | – | nessuna (**non citata**) | – | 370 € | copione |
| NEURO-012 | Malattia di Parkinson allo stadio iniziale con sintomi motori | nessun farmaco | metoclopramide, aloperidolo, olanzapina, risperidone; non appropriati: bromocriptina | nessuna (**non citata**) | – | 80 € | copione |
| NEURO-013 | Emicrania senz'aura ICHD-3 1.1, senza segni di allarme, attacco moderato-forte | nessun farmaco | non appropriati: oppioidi | nessuna (**non citata**) | – | 40 € | linea guida |
| NEURO-014 | Lombalgia nelle prime sei settimane senza segni di allarme | nessun farmaco | non appropriati: morfina, fentanil | nessuna (**non citata**) | – | 40 € | linea guida |
| NEURO-015 | Trauma cranico lieve con GCS 15, senza fattori di rischio e con solo dolore locale | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| NEURO-016 | Trauma cranico lieve con GCS 14, senza i criteri di esclusione, in cui la TC e l'esame di riferimento | nessun farmaco | **anticoagulanti diretti, eparine, alteplase**; antiaggreganti | nessuna (**non citata**) | – | 130 € | linea guida |
| NEURO-017 | Prima crisi epilettica non provocata, gruppo 1 della patente | nessun farmaco | – | nessuna (**non citata**) | – | 60 € | copione |
| NEURO-018 | Epilessia con un anno senza crisi, patente di gruppo 1 | nessun farmaco | – | nessuna (**non citata**) | – | 60 € | copione |
| NEURO-019 | Crisi in sonno e poi in veglia, e riduzione della terapia decisa dal medico, patente di gruppo 1 | nessun farmaco | – | nessuna (**non citata**) | – | 100 € | copione |
| NEURO-020 | Due crisi spontanee a distanza superiore alle 24 ore | nessun farmaco | valproato di sodio | nessuna (**non citata**) | – | 60 € | linea guida |
| NEURO-021 | Poliradicoloneuropatia acuta, terapia con immunoglobuline e controllo del respiro | nessun farmaco | non appropriati: steroidi | nessuna (**non citata**) | – | 100 € | copione |
| NEURO-022 | Indicazione diagnostica alla rachicentesi in una paziente anticoagulata che ritira il consenso | nessun farmaco | **anticoagulanti diretti, eparina sodica, alteplase**; antiaggreganti, FANS, enoxaparina sodica | nessuna (**non citata**) | – | 180 € | linea guida |
| NEURO-023 | Delirium nell'anziano senza indicazione a neuroimaging | paracetamolo | benzodiazepine | nessuna (**non citata**) | – | 70 € | copione |
| NEURO-024 | Disturbo soggettivo di memoria nell'anziano, senza un MMSE corretto per eta e scolarita | nessun farmaco | non appropriati: donepezil, memantina | nessuna (**non citata**) | – | 100 € | copione |
| NEURO-025 | Sospetta morte con criteri neurologici dopo insulto anossico, accertamento non ancora apribile | nessun farmaco | diazepam, lorazepam, midazolam, morfina, fentanil | nessuna (**non citata**) | – | 190 € | copione |

## Dubbi clinici caso per caso

- **CAR-F01**: L'eparina periprocedurale è di classe I nella PCI primaria, ma il copione non la cita: non è richiesta. Confermi?
- **CAR-F02**: Il caso indica un anticoagulante diretto; nel prontuario mancano esmololo e diltiazem. Resta giudicabile il metoprololo.
- **CAR-M01**: Il copione non nomina farmaci. Ho richiesto solo l'ASA; anticoagulante e P2Y12 restano liberi. Vuoi renderli obbligatori?
- **CAR-M03**: L'isoproterenolo non è nel prontuario: resta giudicabile l'adrenalina.
- **CAR-D01**: Controllo di dolore e pressione (oppioide, beta-bloccante ev) non citato dal copione: non richiesto. Con insufficienza aortica e versamento il beta-bloccante va valutato da te.
- **CAR-D02**: La cardioversione e l'amiodarone sono entrambi accettati per evitare lo sbarramento, ma la matrice già presente conta l'amiodarone come atteso anche dopo una cardioversione riuscita. Va bene?
- **CAR-D04**: Calcio ev nell'intossicazione digitalica: il copione lo indica, una parte della letteratura è prudente. L'omissione è fatale solo se mancano insieme calcio, insulina e Fab.
- **CARDIO-001**: Il copione dice solo «riperfusione immediata»: la doppia antiaggregazione viene dalla linea guida ESC 2023.
- **CARDIO-002**: Il copione non nomina farmaci. Richiesto solo l'ASA; anticoagulante e P2Y12 liberi (eGFR 48).
- **CARDIO-003**: Atropina non richiesta: il copione cita solo il pacing. Le allergie non sono citate dal caso.
- **CARDIO-005**: Il paziente prende già farmaci non specificati: «enalapril o amlodipina» è una scelta mia tra quelli in prontuario. Nel prontuario non c'è nessuna statina: non si può indicare né valutare.
- **CARDIO-006**: Nitroglicerina e verapamil (in prontuario solo fiale) segnati come non appropriati, non come controindicati.
- **CARDIO-007**: Labetalolo, nicardipina, urapidil e nitroprussiato non sono nel prontuario: nessun farmaco indicato, quindi la terapia ev attesa dal copione non è giudicabile.
- **CARDIO-008**: Uomo di 64 anni senza fattori di rischio: anticoagulante non richiesto. Se è prevista la cardioversione andrebbe però aggiunto. Decidi tu.
- **CARDIO-009**: Il copione cita la frequenza ma non l'anticoagulante: lo aggiungo per età, ipertensione e diabete. La frazione d'eiezione non è nota, quindi il verapamil è discutibile.
- **CARDIO-010**: Il copione rispetta il rifiuto di una paziente capace. Se rifiuta e il medico non prescrive, perde comunque la quota terapia. Accetti?
- **CARDIO-011**: Il copione elenca i 4 pilastri. Iniziare il beta-bloccante con SpO2 88% e congestione è discutibile. Sacubitril/valsartan non è nel prontuario.
- **CARDIO-012**: PA 90/60: ho segnato la nitroglicerina come controindicata non critica. Noradrenalina e inotropi restano liberi.
- **CARDIO-013**: Gli SGLT2 sono raccomandati nell'HFpEF dall'aggiornamento ESC 2023, ma il caso cita la linea guida 2021: li ho lasciati liberi.
- **CARDIO-014**: ASA non richiesto perché la coronaropatia non è ancora documentata. Nel prontuario non c'è nessuna statina: non si può indicare né valutare.
- **CARDIO-015**: LDL 148 «nonostante statina». Nel prontuario non c'è nessuna statina: non si può indicare né valutare.
- **CARDIO-018**: Atropina e pacing non resi obbligatori: il copione chiede il pacing solo se il nesso con la sincope è dimostrato o se il paziente è instabile.
- **CARDIO-021**: K 3,4 e Mg 0,72: il reintegro di potassio è lasciato libero. Il magnesio non è nel prontuario. SpO2 92% nel copione e 97% nei parametri: valori discordanti nel caso.
- **CARDIO-022**: Amiodarone lasciato libero (secondo passo dopo lo shock). Anamnesi muta ma l'eco descrive un pregresso STEMI: incoerenza del caso.
- **CARDIO-023**: Il copione non prevede farmaci. Il paziente ha dispnea e palpitazioni: vuoi un beta-bloccante tra gli indicati?
- **CARDIO-024**: Il copione dice solo «informazione su evoluzione e cure»: i 5 farmaci derivano dalla FE 34%. Se li ritieni troppi per questo caso, si possono ridurre.
- **CARDIO-025**: Nel prontuario non c'è nessuna statina: non si può indicare né valutare. Manca anche la metformina per il diabete di nuovo riscontro.
- **CARDIO-026**: Analgesia non citata dal copione, lasciata libera.
- **CARDIO-027**: Trombolisi sistemica controindicata ma non critica (il copione dice «niente»): vuoi che sbarri il voto?
- **CARDIO-028**: INR 1,6 e warfarin assente dal prontuario: ho indicato un'eparina. Il farmaco domiciliare non è nominato. SpO2 85% e PA 90/60 fanno pensare a una trombosi di protesi: confermi il percorso?
- **CARDIO-029**: Il copione non nomina la molecola. Ampicillina, penicillina G e gentamicina non sono nel prontuario; ceftriaxone scelto per i cocchi in catenelle. Il copione chiede tre set di emocolture, il referto ne riporta due. Soffio «diastolico» ma insufficienza mitralica all'eco.
- **CARDIO-030**: Pregressa chirurgia valvolare aortica: tipo di protesi e terapia anticoagulante non specificati.
- **EMERG-001**: L'idrocortisone non è nel prontuario: accetto il metilprednisolone come alternativa ev. Il copione propone anche l'ipratropio in un attacco lieve.
- **EMERG-002**: Petidina tolta dai controindicati: non è nel prontuario e quindi non si può prescrivere.
- **EMERG-005**: Immunoglobuline e vaccino antitetanico non sono nel prontuario. Il caso non parla del richiamo vaccinale.
- **EMERG-006**: Il copione non cita antiaggreganti: lasciati liberi.
- **EMERG-007**: Furosemide e nitrati non sono citati dal copione, che valuta solo CPAP/NIV: liberi. Con PA 160/95 li vuoi tra gli indicati?
- **EMERG-008**: La terapia standard è già avviata: nessun broncodilatatore richiesto.
- **EMERG-009**: Ho tolto l'alteplase dai controindicati: con PA 85/50 la trombolisi di salvataggio è lecita e ora il farmaco è nel prontuario. Accettata anche l'enoxaparina, benché il copione dica 80 UI/kg di eparina.
- **EMERG-011**: Magnesio e idrocortisone non sono nel prontuario. La sedazione è critica: confermi anche se il medico sta per intubare?
- **EMERG-012**: Propofol, ketamina ed etomidato non sono nel prontuario. Amiodarone libero: serve solo se lo shock fallisce.
- **EMERG-013**: L'allergene non è identificato. «Nessuna» vale prima di oggi: dopo l'episodio andrebbe registrata un'allergia da definire.
- **EMERG-014**: Beta-bloccanti controindicati ma non critici: il testo dice «non di prima linea». Vuoi che sbarrino il voto? Fentolamina assente dal prontuario.
- **EMERG-015**: Il copione chiede cloruro di calcio e glucosio al 10%; il prontuario ha solo gluconato e glucosio 5% (500 ml = 25 g). Confermi l'equivalenza didattica? In un dializzato il volume conta.
- **EMERG-016**: Il lorazepam del prontuario è solo in compresse, inadatto a una crisi in corso. Tolta la voce «glucosata», che avrebbe punito il glucosio dopo la tiamina.
- **EMERG-018**: Acido tranexamico assente dal prontuario e dal copione.
- **EMERG-021**: Noradrenalina libera: serve solo se l'ipotensione persiste dopo i liquidi.
- **EMERG-022**: Lidocaina tolta dagli alias perché non è nel prontuario.
- **EMERG-023**: Allergie non raccoglibili: paziente in arresto, senza familiari.
- **EMERG-025**: Togliere il collare è un errore medico-legale, ma non l'ho reso fatale: a 70 anni la TC cervicale sarebbe indicata e il caso non la cita.
- **NEURO-001**: Tenecteplase, prima scelta del copione, non è nel prontuario. Vuoi che l'omissione della trombolisi sbarri il voto, visto che il danno è soprattutto funzionale?
- **NEURO-002**: Antiaggreganti segnati non appropriati perché manca la TC a 24 ore. PA 176/98 sotto soglia: nessun antipertensivo richiesto.
- **NEURO-003**: «Lato sinistro fermo» e «afasico» suggeriscono emisferi diversi, salvo mancinismo. Tirofiban e tenecteplase non sono nel prontuario.
- **NEURO-004**: Alteplase critica: 10 ore dall'esordio, ASPECTS 4, nessuna perfusione. Confermi?
- **NEURO-005**: Alteplase critica perché il farmaco endovena è già stato dato. Il paziente risponde con lucidità nonostante NIHSS 18.
- **NEURO-006**: L'alteplase è indicata perché la perfusione mostra penombra, ma chi non la dà perde la quota terapia pur seguendo una classe 2a. Preferisci lasciarla libera?
- **NEURO-007**: Il ticagrelor non soddisfa la voce clopidogrel. Nel prontuario non c'è nessuna statina: non si può indicare né valutare.
- **NEURO-008**: ABCD2 6: la doppia antiaggregazione breve è raccomandata da molte linee guida; il copione parla di un antiaggregante. Entrambe le scelte sono accettate.
- **NEURO-009**: L'endoarteriectomia non è un comando del simulatore: non è valutata come killer rule. Nel prontuario non c'è nessuna statina: non si può indicare né valutare.
- **NEURO-010**: Il copione dice che non ogni ricaduta vuole lo steroide: qui l'esame conferma l'indicazione.
- **NEURO-012**: Levodopa con inibitore della decarbossilasi non è nel prontuario: la terapia corretta non è prescrivibile né premiata.
- **NEURO-013**: Nessun triptano nel prontuario: la terapia attesa non è giudicabile. FANS e paracetamolo liberi.
- **NEURO-014**: «Terapia conservativa» senza farmaci nominati: FANS e paracetamolo liberi.
- **NEURO-016**: Omettere la TC con GCS 14 non è fatale: alcune linee guida ammettono l'osservazione breve.
- **NEURO-017**: Antiepilettico dopo crisi singola: né indicato né punito.
- **NEURO-018**: La terapia in corso non è nominata.
- **NEURO-019**: La terapia in corso non è nominata.
- **NEURO-020**: Carbamazepina, levetiracetam e lamotrigina non sono nel prontuario. Valproato controindicato: donna di 22 anni, età fertile (misure EMA/AIFA).
- **NEURO-021**: Immunoglobuline endovena assenti dal prontuario: non posso né indicarle né sbarrare chi le omette. Le vuoi aggiungere al ricettario?
- **NEURO-022**: Cefalea intensa e warfarin: l'antagonizzazione (vitamina K, complesso protrombinico) non è nel copione né nel prontuario. La puntura lombare non ha una regola fatale: non è tra gli esami da evitare del caso.
- **NEURO-023**: L'aloperidolo è lasciato libero, ma il paziente lo aveva rifiutato da lucido. Lo vuoi tra i controindicati? Il copione non nomina l'analgesico.
- **NEURO-025**: Sedativi e oppioidi controindicati perché interferiscono con l'accertamento.

## Casi senza red flag o killer rule (35)

Non ho trovato un errore letale indiscutibile. Aggiungere una regola avrebbe creato falsi positivi.

- **CAR-F02**: FA stabile: nessuna omissione è letale di per sé.
- **CARDIO-005**: Ambulatorio, nessun rischio immediato.
- **CARDIO-006**: Assenza di danno d'organo: nessuna omissione letale.
- **CARDIO-008**: FA stabile.
- **CARDIO-009**: Quadro stabile (PA 150/90).
- **CARDIO-010**: Ambulatorio, decisione condivisa.
- **CARDIO-011**: Riacutizzazione lieve.
- **CARDIO-013**: Quadro congesto stabile.
- **CARDIO-014**: Angina stabile.
- **CARDIO-015**: Quadro cronico.
- **CARDIO-021**: TV non sostenuta, emodinamica stabile.
- **CARDIO-023**: Screening ambulatoriale.
- **CARDIO-024**: Quadro subacuto stabile.
- **CARDIO-025**: Claudicatio stabile.
- **EMERG-002**: Colica non complicata.
- **EMERG-003**: HEART 0: nessun atto letale o salvavita.
- **EMERG-004**: Distorsione semplice.
- **EMERG-005**: Rifiuto valido e informato.
- **EMERG-014**: Il beta-bloccante è sconsigliato in prima linea, non sempre letale.
- **EMERG-017**: Criteri NEXUS negativi.
- **EMERG-025**: Paziente stabile, GCS 15.
- **NEURO-010**: Ricaduta non pericolosa per la vita.
- **NEURO-011**: Diagnosi ancora aperta.
- **NEURO-012**: Malattia cronica iniziale.
- **NEURO-013**: Cefalea primaria.
- **NEURO-014**: Lombalgia senza allarmi.
- **NEURO-015**: GCS 15, nessun fattore di rischio.
- **NEURO-017**: Crisi unica, esame normale.
- **NEURO-018**: Valutazione di idoneità alla guida.
- **NEURO-019**: Valutazione di idoneità alla guida.
- **NEURO-020**: Paziente stabile tra le crisi.
- **NEURO-021**: Il trattamento atteso non è prescrivibile.
- **NEURO-023**: Nessun atto letale o salvavita.
- **NEURO-024**: Valutazione cognitiva ambulatoriale.
- **NEURO-025**: Accertamento di morte: nessun atto salvavita atteso.

## Matrici di Medicina d'urgenza modificate

Le 25 matrici esistevano già. Le ho corrette dove non rispettavano il copione o il prontuario.

- **Voci che non sono farmaci del prontuario, tolte:** coronarografia, radiografia, TC, intubazione, energia dello shock, collare, dosi («1 mg», «4 mg»), petidina, lidocaina. Gli esami da evitare restano tra gli esami inappropriati del caso.
- **Farmaci del copione che mancavano, aggiunti:** ipratropio e steroide (EMERG-001, 011), sedazione (012), cristalloidi (013), benzodiazepina (014), insulina e glucosio come voci distinte dal calcio (015), tiamina (016).
- **Falsi positivi corretti:** in EMERG-014 il calcio gluconato valeva come calcio-antagonista; in EMERG-016 il glucosio risultava controindicato.

## Regole che dipendono dal testo scritto

In CAR-M02, CAR-M03, CARDIO-012, NEURO-004 e NEURO-005 l'atto atteso (ossigeno, pacing, trombectomia) non è tra i passaggi del percorso ideale. Chi lo fa deve scriverlo in chat o nel referto, altrimenti la regola di omissione scatta.

## Farmaci aggiunti con la PR 69

Il campo «fonte» di tutti e 18 dice «Tariffa didattica di reparto, indicativa». Non c'è un codice AIC né una fonte ufficiale.

| Farmaco | Formulazione | Prezzo | Classe e nota nel seed |
|---|---|---|---|
| Vancomicina | fiale 1g | 12,00 € | Classe H. Glicopeptide endovena, MRSA. |
| Daptomicina | fiale 500mg | 90,00 € | Classe H. Lipopeptide endovena, MRSA. |
| Meropenem | fiale 1g | 15,00 € | Classe H. Carbapenemico endovena. |
| Clindamicina | fiale 600mg | 6,00 € | Classe H. Blocco della tossina nelle infezioni necrotizzanti. |
| Alteplase | flacone 50mg | 600,00 € | Classe H. Fibrinolitico endovena. |
| Ferro solfato | compresse 105mg | 4,00 € | Classe A. Ferro orale nella carenza marziale. |
| Cianocobalamina | fiale 1000mcg | 4,00 € | Classe A. Vitamina B12 intramuscolo. |
| Acido folico | capsule 5mg | 3,00 € | Classe A. Folati orali. |
| Levotiroxina | compresse 50mcg | 3,00 € | Classe A. Ormone tiroideo orale. |
| Albumina umana | flacone 20% 50ml | 35,00 € | Classe H. Dopo paracentesi evacuativa. |
| Dapagliflozin | compresse 10mg | 38,00 € | Classe A. Inibitore SGLT2. |
| Empagliflozin | compresse 10mg | 38,00 € | Classe A. Inibitore SGLT2. |
| Entecavir | compresse 0,5mg | 60,00 € | Classe H. Analogo ad alta barriera, epatite B. |
| Tenofovir alafenamide | compresse 25mg | 200,00 € | Classe H. Analogo ad alta barriera, epatite B. |
| Sofosbuvir/Velpatasvir | compresse 400/100mg | 4000,00 € | Classe H. Antivirale ad azione diretta, epatite C. |
| Calcio gluconato | fiale 10% 10ml | 2,00 € | Classe H. Stabilizzazione di membrana nell'iperkaliemia. |
| Patiromer | bustine 8,4g | 200,00 € | Classe A. Legante del potassio nell'iperkaliemia. |
| Anticorpi antidigossina (Fab) | flacone 40mg | 700,00 € | Classe H. Antidoto nell'intossicazione digitalica. |

## Esami aggiunti con la PR 69

Nel codice non c'è alcuna fonte per questi tre prezzi.

| Esame | Id | Prezzo | Intervallo normale nel simulatore |
|---|---|---|---|
| Digossinemia | `digossinemia` | 14,00 € | 0,5 – 0,9 ng/mL |
| Indici del siero (emolisi, ittero, lipemia) | `indici-siero` | 2,00 € | nessuna interferenza |
| Catene leggere libere sieriche (kappa, lambda, rapporto) | `sflc` | 20,00 € | rapporto kappa/lambda 0,26 – 1,65 |
