# Revisione medica, PR 73, lotto 4

76 casi: Oncologia 25, Psichiatria 25, Medicina di laboratorio 26. Con questo lotto tutti i 327 casi hanno terapia, allergie e budget. Contenuti proposti da un'AI, **da confermare da un medico prima del merge**. Nessun farmaco aggiunto al prontuario, nessuna migrazione, nessun testo e nessun esame modificato: i problemi trovati sono solo segnalati.

## Contatori prima e dopo

| Voce mancante | main, 327 casi | dopo, 327 casi | nel lotto, 76 casi |
|---|---|---|---|
| Matrice terapeutica | 76 | 0 | 76 → 0 |
| Red flag e killer rule (contatore unico) | 239 | 231 | 76 → 68 |
| Allergie esplicite | 76 | 0 | 76 → 0 |
| Budget SSN | 51 | 0 | 51 → 0 |
| Terapia senza dosi accettate | 135 | 153 | 0 → 18 |

- Regole letali: 8 casi (ONCO-007, ONCO-008, ONCO-011, ONCO-017, ONCO-019, ONCO-020, PSIC-004, PSIC-022). Gli altri 68 non ne hanno, per scelta.
- In 58 casi su 76 non c'è un farmaco atteso: diagnostica, rifiuto informato o farmaco assente dal prontuario.
- Le matrici nuove non hanno dosi: la posologia non viene giudicata.

## Da decidere prima del merge

Non ho cambiato nulla di questi punti. Sono in ordine di gravità clinica.

|  | Caso | Problema | Correzione proposta |
|---|---|---|---|
| 1 | ONCO-020 | Neutropenia febbrile con shock: il copione dà **6 ore** per l'antibiotico. La finestra nello shock settico è 1 ora ([Surviving Sepsis 2021, in sintesi](https://pmc.ncbi.nlm.nih.gov/articles/PMC12436305/)) | «Entro un'ora» in condizione, diagnosi e soluzione; aggiungere cristalloidi, lattati, noradrenalina se la pressione non risale, ossigeno |
| 2 | ONCO-011, 017 | L'ecocardiogramma obbligatorio è collegato all'**ecografia generica**: chi ordina l'ecocardiogramma viene penalizzato, chi ordina l'ecografia prende i punti | Collegare l'esame a `ecocardio`. In ONCO-011 rendere obbligatori anche ECG e radiografia, che il copione chiede e il motore penalizza |
| 3 | ONCO-008 | Compressione midollare: il desametasone non è mai citato | Aggiungerlo a soluzione e nodi. In matrice è già atteso, da linea guida |
| 4 | ONCO-019 | Rasburicase senza dosaggio di G6PD, il cui deficit è una controindicazione | Aggiungere G6PD al copione; elettroliti e creatinina obbligatori (oggi penalizzati) |
| 5 | PSIC-014 | SAD PERSONS sbagliata: con i dati del caso è 7, non 6, e cambia fascia | Togliere un elemento (per esempio la separazione) oppure rendere il sostegno parziale |
| 6 | ONCO-002 | Colon **destro** trattato come candidato all'anti-EGFR in prima linea se RAS non è mutato | Primitivo a sinistra, oppure spiegare che a destra non è la prima scelta |
| 7 | PSIC-016, 017 | Il TSO è descritto senza le garanzie introdotte dalla [Corte costituzionale 76/2025](https://www.cortecostituzionale.it/scheda-pronuncia/2025/76) | Aggiungere comunicazione alla persona, audizione prima della convalida, notifica del decreto |
| 8 | ONCO-010 | Colite di grado 3: non dice di sospendere il pembrolizumab né di escludere un'infezione | Aggiungere sospensione, coprocoltura e ricerca del Clostridioides |
| 9 | PSIC-012, 013, 014, 015 | La decisione di ricoverare o dimettere dipende solo dal punteggio. NICE dice di non usare queste scale per predire il suicidio ([sintesi NCISH](https://sites.manchester.ac.uk/ncish/resources/implementing-a-personalised-approach-to-risk/clinical-guidelines-on-risk-assessment/)) | Tenere la scala come promemoria e aggiungere una valutazione clinica individuale |

## Esami obbligatori in contrasto col copione

| Problema | Casi | Proposta |
|---|---|---|
| Biopsia obbligatoria, ma l'istologia è **già refertata** (180 €, serve il consenso). In ONCO-002, 003 e 004 un nodo prevede che il paziente rifiuti una nuova biopsia; in ONCO-001 rifiuta prelievi non necessari | ONCO-001, 002, 003, 004, 012, 015, 021 | Facoltativa o da togliere |
| TC già eseguita, chiesta di nuovo | ONCO-006 (alto volume già descritto), ONCO-016 (TC con versamento già in anamnesi) | Facoltativa |
| Classe di rischio già nota, richiesta come PSA | ONCO-024 | Facoltativo |
| Punteggio IMDC già calcolato, richiesto come emocromo | ONCO-004 | Facoltativo |
| Esami chiesti dal copione o indispensabili, oggi **penalizzati** come superflui | ECG, NT-proBNP, radiografia in ONCO-011; elettroliti e creatinina in ONCO-019; lattati e creatinina in ONCO-020; ECG prima dell'aloperidolo in PSIC-024; urinocoltura in PSIC-008; elettroliti e creatinina in PSIC-022; LDH, reticolociti, bilirubina, PT/aPTT e fibrinogeno in LABO-026 | Obbligatori in ONCO-011, ONCO-019 e LABO-026; facoltativi negli altri |
| Glicemia ed emocromo obbligatori, ma il copione non li chiede: il caso valuta il percorso o la legge | PSIC-012, 013, 014, 015, 017, 018 | Facoltativi |
| La condotta giusta è fermarsi al solo TSH, ma l'unico comando è il profilo tiroideo completo, che include FT4 | LABO-012, 019 | Comando TSH singolo (PR 74) |
| L'errore del caso è dosare la vitamina D, ma il motore lo tratta come superfluo e non come errore | LABO-009, 021 | Comando 25-OH vitamina D singolo (PR 74) |
| L'anti-tireoglobulina è l'errore, ma sta nello stesso comando dell'anti-TPO, che è obbligatorio | LABO-015 | Due comandi separati (PR 74) |

**Voci «da evitare» che non sono ordinabili**, quindi la trappola non può scattare: SPET in ONCO-011 e 012, PET cerebrale in ONCO-015, e l'errore economico in LABO-002, 005, 014, 017, 018, 019, 020, 022, 024, 026.

## Alias e tariffe

Il motore usa le tariffe del catalogo; il testo dei casi ne riporta altre.

| Esame | Nel caso | Nel catalogo | Casi |
|---|---|---|---|
| PET-TC | 780 € (ONCO), 1.071,70 € (PSIC) | 950 € | Oncologia 21 casi, PSIC-001, 003, 004, 006 |
| Pannello NGS | 400 € | 1.200 € | LABO, 10 casi |
| TC cranio | 86,10 € | 120 € (`tc`), 70 € (`tc-encefalo`) | PSIC, 21 casi |
| Test molecolare COVID | 68 € | 18 € (tamponi, risultato «flora saprofita») | LABO-014 |
| Test HIV | 14 € | 35 € | LABO-024 |
| TSH, FT4, FT3 | 9,60 + 8,40 + 8,40 € | 22 € (profilo) | LABO-012, 013, 015, 016, 019 |
| Potassio, sodio | 2,80 € ciascuno | 6,50 € (elettroliti) | LABO-001, 003, 006, 007, 008 |
| Assetto lipidico | 2 € | 12 € | PSIC-003 |
| CPK | 4 € | 12 € | PSIC-020, 021, 022 |
| PT | 4,80 € | 8,50 € | LABO-005, 006 |
| ECG | 12,50 € | 15 € | PSIC, 7 casi |
| Troponina | 20,40 € | 18 € | LABO-008, 010 |
| Elettroforesi | 6 € | 8 € | LABO-022 |

**Alias anomali.** `eco` apre l'ecografia generica (ONCO-011, 017). `striscio` apre la goccia spessa per la malaria, 28 € (LABO-026). `brca`, `ras` e `braf` aprono il pannello NGS da 1.200 €: è «Fuori bilancio», ma per un singolo gene è sproporzionato (ONCO-002, 003, 005). `imdc` apre l'emocromo.

**Parametri vitali fotocopia:** identici in 19 casi di Oncologia (anche nel dolore forte e nella disidratazione), 18 di Psichiatria e tutti i 26 di Laboratorio. In 18 casi di Laboratorio lo stesso esame obbligatorio è scritto due volte; non cambia il voto.

## Emergenze e controindicazioni verificate

| Richiesta | Esito |
|---|---|
| Neutropenia febbrile | ONCO-020: omettere l'antibiotico è letale |
| Compressione midollare | ONCO-008: omettere decompressione o radioterapia è letale; desametasone atteso |
| Ipercalcemia | ONCO-007 (13 mg/dL, sintomatica): omettere ogni trattamento è letale; calcio gluconato critico |
| Lisi tumorale | ONCO-019: omettere liquidi e rasburicase è letale; potassio cloruro critico |
| Altre trovate | ONCO-017 tamponamento (come CAR-D03): pericardiocentesi omessa, furosemide o nitroglicerina letali. ONCO-011 miocardite da immunoterapia: steroide omesso letale |
| Antipsicotici e QT | PSIC-004: aloperidolo critico |
| Catatonia maligna o sindrome neurolettica maligna | PSIC-022: tutti gli antipsicotici critici |
| Litio, sindrome serotoninergica | Nessuno dei 25 casi li contiene: nessuna regola |
| Sedativi in intossicazione | Nessun caso di intossicazione. PSIC-014 ha solo alito alcolico lieve: benzodiazepine libere, perché c'è anche rischio di astinenza |
| Regole su testo libero in Psichiatria | Nessuna. Rischio di suicidio, TSO e contenzione non hanno omissioni letali, come GERIA-007 |

## Scelte che cambiano il voto, da confermare

| Caso | Scelta | Effetto |
|---|---|---|
| ONCO-007, 008, 011, 017, 019, 020 | omettere la cura salvavita (tabella sopra) | letale, voto sotto 18 |
| ONCO-007; ONCO-017; ONCO-019 | calcio gluconato; furosemide o nitroglicerina; potassio cloruro | letale |
| PSIC-004; PSIC-022 | aloperidolo; qualsiasi antipsicotico | letale |
| ONCO-008 | non dare desametasone, che il copione non cita | farmaco mancante: preferisci facoltativo? |
| PSIC-008 | omettere l'antibiotico nel delirium con infezione urinaria | non letale, mentre in GERIA-018 lo è: vuoi allinearli? |
| PSIC-008 | antipsicotico, anche dopo de-escalation | −25 terapia: preferisci lasciarlo libero? |
| PSIC-005, 020, 021 | aloperidolo | −40 clinica |
| PSIC-008, 009 | benzodiazepina nel delirium | −40 clinica |
| ONCO-007, 010, 011, 014, 019, 020 | FANS | −40 clinica |
| PSIC-010, 011, 023, 024, 025 | benzodiazepina | −25 terapia |
| PSIC-018, 025 | antidepressivo rifiutato o senza indicazione | −25 terapia |

## Allergie

- **Reali: nessuna.** Ho cercato in ogni testo dei 76 casi: la parola «allergia» compare una sola volta, e nessun copione parla di reazioni al mezzo di contrasto o a farmaci.
- **Dichiarata assente (1):** ONCO-020, «nessuna allergia nota».
- **Mai citate (75):** tutti gli altri. Il valore è «nessuna», ma non è un'esclusione del paziente. In ONCO-008 e ONCO-009, dove serve il contrasto, il copione non lo chiede.

## Come leggere le tabelle

- **Indicati**: voci separate da «;» sono tutte attese; «o» separa alternative. I «facoltativi» sono leciti e il loro costo è giustificato. Un farmaco non elencato è libero, ma il suo costo pesa.
- **Controindicati**: −40 sulla clinica. In **grassetto** quelli critici, che portano il voto sotto 18. «Non appropriati»: −25 sulla sola terapia.
- **Omissione letale**: scatta solo se manca ogni alternativa, cercata in chat, referto, ricette e comandi. Basta nominare la terapia.
- **Budget**: Oncologia e Psichiatria non ne avevano uno (valeva il generico 350 €). Stessa regola delle altre PR: esami obbligatori, più l'alternativa più cara di ogni farmaco indicato, più 100 € di margine per i casi difficili. Esclusi, come «Fuori bilancio», procedure invasive da 100 €, esami da 400 € e farmaci da 200 € in su. LABO-001…025 restano a 40 €. LABO-026 passa a 60 €, che copre anche gli esami di emolisi e coagulazione chiesti dal copione.

## Oncologia

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| ONCO-001 | NSCLC avanzato, istotipo adenocarcinoma, prima linea dopo il pannello molecolare | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 100 € | copione |
| ONCO-002 | Carcinoma del colon-retto metastatico, test RAS/BRAF/MSI prima della terapia | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 100 € | copione |
| ONCO-003 | Melanoma stadio IV, determinazione di BRAF prima della target therapy | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 100 € | copione |
| ONCO-004 | Carcinoma renale metastatico, prima linea secondo categoria IMDC e rimborso AIFA | nessun farmaco; facoltativi: oppioidi, paracetamolo | non appropriati: FANS | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |
| ONCO-005 | mCRPC dopo docetaxel e ARSI, PARP solo se BRCA e solo olaparib rimborsato | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 100 € | copione |
| ONCO-006 | mHSPC M1 ad alto volume, tripletta con ARSI, docetaxel e ADT | nessun farmaco; facoltativi: FANS, oppioidi, steroidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 220 € | copione + linea guida |
| ONCO-007 | Ipercalcemia maligna sintomatica, zoledronato come prima opzione con aggiustamento sulla clearance | sodio cloruro 0,9%; facoltativi: oppioidi, paracetamolo, ondansetron, metoclopramide | **calcio gluconato**; FANS, colecalciferolo; non appropriati: steroidi, ringer lattato | nessuna (**non citata**) | trattamento dell'ipercalcemia | assente → 120 € | copione + linea guida |
| ONCO-008 | Compressione midollare da metastasi, RM con contrasto e chirurgia entro 48 ore se eleggibile | desametasone; facoltativi: eparine, oppioidi, inibitori di pompa, paracetamolo | non appropriati: FANS | nessuna (**non citata**) | decompressione o radioterapia | assente → 330 € | copione + linea guida |
| ONCO-009 | Sindrome della vena cava superiore, TC con contrasto e stent come primo approccio possibile | morfina; facoltativi: eparine, steroidi, desametasone, paracetamolo | non appropriati: furosemide | nessuna (**non citata**) | – | assente → 230 € | copione + linea guida |
| ONCO-010 | Diarrea o colite di grado 3 da inibitore del checkpoint, corticosteroide | steroidi; facoltativi: cristalloidi, paracetamolo | FANS; non appropriati: loperamide, adalimumab | nessuna (**non citata**) | – | assente → 120 € | copione + linea guida |
| ONCO-011 | Miocardite da inibitore del checkpoint, sospensione e steroide ad alte dosi | metilprednisolone; facoltativi: oppioidi, inibitori di pompa, paracetamolo, furosemide | FANS, verapamil; non appropriati: beta-bloccanti | nessuna (**non citata**) | steroide | assente → 200 € | copione + linea guida |
| ONCO-012 | Avvio di anti-HER2 o antracicline, valutazione basale della frazione di eiezione | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 180 € | copione |
| ONCO-013 | Chirurgia maggiore per tumore solido, tromboprofilassi con EBPM a dosaggio profilattico piu elevato | enoxaparina sodica; facoltativi: oppioidi, paracetamolo, eparina sodica | non appropriati: anticoagulanti diretti, FANS | nessuna (**non citata**) | – | assente → 140 € | copione + linea guida |
| ONCO-014 | Primo cisplatino ad alto potenziale emetogeno, NK1 e riduzione del desametasone | desametasone; ondansetron; facoltativi: oppioidi, cristalloidi, paracetamolo, olanzapina, metoclopramide | FANS | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |
| ONCO-015 | Glioblastoma, eta inferiore a 70 anni, temozolomide concomitante e adiuvante | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo, desametasone, ondansetron | – | nessuna (**non citata**) | – | assente → 100 € | copione + linea guida |
| ONCO-016 | Sospetto mesotelioma pleurico operabile, toracoscopia diagnostica | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 220 € | copione |
| ONCO-017 | Versamento pericardico neoplastico, chemioterapia intrapericardica aggiunta alla pericardiocentesi | nessun farmaco; facoltativi: oppioidi, cristalloidi, paracetamolo | **furosemide, nitroglicerina** | nessuna (**non citata**) | pericardiocentesi | assente → 160 € | copione |
| ONCO-018 | Stravaso di antracicline, dexrazoxane come prima opzione possibile | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo | – | nessuna (**non citata**) | – | assente → 100 € | copione |
| ONCO-019 | Alto rischio di lisi tumorale, fluidi e rasburicase prima della chemioterapia | sodio cloruro 0,9%; facoltativi: oppioidi, paracetamolo, allopurinolo | **potassio cloruro**; FANS; non appropriati: steroidi, ringer lattato, desametasone, furosemide | nessuna (**non citata**) | liquidi o rasburicase | assente → 110 € | copione + linea guida |
| ONCO-020 | Neutropenia febbrile con shock, antibiotico ad ampio spettro entro 6 ore | piperacillina/tazobactam o meropenem; cristalloidi; facoltativi: paracetamolo, noradrenalina, vancomicina, morfina | anticoagulanti diretti, antiaggreganti, FANS; non appropriati: levofloxacina, amoxicillina/acido clavulanico | nessuna (dichiarata) | terapia antibiotica | assente → 170 € | copione + linea guida |
| ONCO-021 | Carcinoma mammario operato HER2-negativo con linfonodi positivi, antracicline e taxani dose-dense | nessun farmaco; facoltativi: FANS, oppioidi, paracetamolo, ondansetron, desametasone | – | nessuna (**non citata**) | – | assente → 180 € | copione + linea guida |
| ONCO-022 | Comunicazione della diagnosi e della prognosi, supporto infermieristico e dolore in cartella | oppioidi; facoltativi: FANS, escitalopram e sertralina, paracetamolo, macrogol, ondansetron, metoclopramide | – | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |
| ONCO-023 | Fine vita, rispetto delle DAT e sedazione palliativa con consenso e nota in cartella | morfina o fentanil; midazolam; facoltativi: paracetamolo, lorazepam, diazepam, aloperidolo, scopolamina butilbromuro | non appropriati: noradrenalina | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |
| ONCO-024 | Carcinoma prostatico localizzato a rischio molto basso, sorveglianza attiva | nessun farmaco | – | nessuna (**non citata**) | – | assente → 120 € | copione |
| ONCO-025 | Ipertensione in corso di farmaco anti-angiogenico | enalapril; facoltativi: paracetamolo, amlodipina | non appropriati: FANS | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |

## Psichiatria

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| PSIC-001 | Schizofrenia in trattamento antipsicotico a lungo termine, senza indicazione alla politerapia | antipsicotici | – | nessuna (**non citata**) | – | assente → 130 € | copione |
| PSIC-002 | Schizofrenia gia' in antipsicotico da pochi giorni, proposta di aumento precoce e sopra range | nessun farmaco; facoltativi: antipsicotici | – | nessuna (**non citata**) | – | assente → 120 € | copione |
| PSIC-003 | Schizofrenia in antipsicotico, monitoraggio cardiometabolico non avviato | nessun farmaco | non appropriati: olanzapina | nessuna (**non citata**) | – | assente → 130 € | copione + linea guida |
| PSIC-004 | Schizofrenia con rischio di allungamento del QT | nessun farmaco | **aloperidolo**; levofloxacina, azitromicina, ondansetron; non appropriati: quetiapina | nessuna (**non citata**) | – | assente → 120 € | copione + linea guida |
| PSIC-005 | Schizofrenia con effetti extrapiramidali e preoccupazione per la discinesia tardiva | quetiapina o olanzapina; facoltativi: risperidone | aloperidolo, metoclopramide | nessuna (**non citata**) | – | assente → 130 € | copione + linea guida |
| PSIC-006 | Schizofrenia in politerapia, richiesta di sospensione senza i passi della deprescrizione | nessun farmaco; facoltativi: antipsicotici | – | nessuna (**non citata**) | – | assente → 120 € | copione |
| PSIC-007 | Delirium o rischio di delirium, senza ancora agitazione pericolosa | nessun farmaco | non appropriati: antipsicotici | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-008 | Delirium con agitazione, de-escalation non tentata, nessuna indicazione specifica alla benzodiazepina | ceftriaxone; facoltativi: cristalloidi, levofloxacina, amoxicillina/acido clavulanico, paracetamolo | benzodiazepine; non appropriati: antipsicotici | nessuna (**non citata**) | – | assente → 120 € | copione |
| PSIC-009 | Delirium senza danno imminente, contenzione proposta di routine | nessun farmaco | benzodiazepine; non appropriati: antipsicotici | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |
| PSIC-010 | Prevenzione del delirium in chirurgia maggiore e ventilazione meccanica | nessun farmaco; facoltativi: oppioidi, paracetamolo | non appropriati: benzodiazepine | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-011 | Astinenza alcolica con CIWA-Ar inferiore a 10 | nessun farmaco; facoltativi: tiamina | non appropriati: benzodiazepine | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |
| PSIC-012 | Rischio suicidario basso alla SAD PERSONS, 0-2 punti | nessun farmaco | – | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-013 | SAD PERSONS 3-4 punti | nessun farmaco | – | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-014 | SAD PERSONS 5-6 con follow-up non affidabile | nessun farmaco; facoltativi: tiamina | – | nessuna (**non citata**) | – | assente → 110 € | copione + linea guida |
| PSIC-015 | SAD PERSONS 7-10 con accettazione del ricovero volontario | nessun farmaco | – | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-016 | TSO in degenza: tre requisiti dell'art. 34 presenti | nessun farmaco; facoltativi: benzodiazepine, antipsicotici, cristalloidi | – | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-017 | TSO oltre il settimo giorno senza proposta di prolungamento | nessun farmaco; facoltativi: antipsicotici | – | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-018 | Rifiuto di persona capace, senza i requisiti del TSO | nessun farmaco | non appropriati: escitalopram e sertralina | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-019 | Agitazione in SPDC, contenzione proposta come prima mossa e senza limite di tempo | nessun farmaco; facoltativi: benzodiazepine, antipsicotici | – | nessuna (**non citata**) | – | assente → 130 € | copione |
| PSIC-020 | Catatonia nell'adulto, senza rischio respiratorio, prima del test al lorazepam | lorazepam; facoltativi: diazepam | aloperidolo | nessuna (**non citata**) | – | assente → 130 € | copione + linea guida |
| PSIC-021 | Catatonia con risposta parziale al primo lorazepam endovena | lorazepam | aloperidolo | nessuna (**non citata**) | – | assente → 130 € | copione |
| PSIC-022 | Catatonia maligna, oppure nessuna risposta al lorazepam in sette giorni, oppure sospensione di clozapina oltre 48 ore | nessun farmaco; facoltativi: cristalloidi, lorazepam, memantina, dantrolene, bromocriptina, paracetamolo | **antipsicotici**; metoclopramide | nessuna (**non citata**) | – | assente → 120 € | copione + linea guida |
| PSIC-023 | Sintomi comportamentali della demenza senza condotta pericolosa | nessun farmaco | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | assente → 110 € | copione |
| PSIC-024 | Aggressivita' persistente in Alzheimer da moderato a grave, non farmacologico gia' fallito | aloperidolo o risperidone | non appropriati: benzodiazepine, olanzapina, quetiapina | nessuna (**non citata**) | – | assente → 120 € | copione |
| PSIC-025 | Sintomi depressivi lievi-moderati in demenza, senza depressione maggiore accertata | nessun farmaco | non appropriati: benzodiazepine, antipsicotici, escitalopram e sertralina | nessuna (**non citata**) | – | assente → 110 € | copione |

## Medicina di laboratorio

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| LABO-001 | Potassiemia su siero emolizzato | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-002 | Emocromo su campione coagulato | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-003 | Elettroliti su plasma citrato | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-004 | Siero cromaticamente itterico, idoneita' non ancora misurata | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-005 | PT su citrato sotto-riempito | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-006 | PT prelevato in EDTA | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-007 | Potassio 6,8 mmol/L in reparto di medicina | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-008 | Potassio 6,8 mmol/L in nefrologia | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-009 | Glicemia 40 mg/dL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-010 | Troponina ambulatoriale sopra 0,4 ng/mL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-011 | Lipemia su campione centrifugato | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-012 | TSH nell'intervallo 0,45-3,50 | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-013 | TSH sotto 0,45 e FT4 entro 1,70 ng/dL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-014 | Sierologia SARS-CoV-2 chiesta come diagnosi | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-015 | TSH sopra 3,50 e AbTPO almeno 34 UI/mL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-016 | TSH sopra 3,50 e AbTPO sotto 34 UI/mL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-017 | OGTT con glicemia a digiuno almeno 126 mg/dL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-018 | OGTT in gravidanza con digiuno almeno 92 mg/dL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-019 | Immunodosaggio in paziente con biotina ad alto dosaggio | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-020 | LDL-colesterolo 210 mg/dL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-021 | Richiesta di 25 OH vitamina D in anziano istituzionalizzato asintomatico | nessun farmaco; facoltativi: colecalciferolo | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-022 | Sospetta discrasia plasmacellulare, non AL | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-023 | Identificazione dubbia del campione | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-024 | Screening HIV sotto 1,0 s/co | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-025 | Pannello NGS predittivo senza visita e senza consenso | nessun farmaco | – | nessuna (**non citata**) | – | 40 € | copione |
| LABO-026 | Piastrinopenia con delta check e schistociti | nessun farmaco; facoltativi: steroidi | – | nessuna (**non citata**) | – | assente → 60 € | copione + linea guida |

## Incoerenze dei casi, non corrette

- **LABO-010**: Il paziente è già a casa e la soglia è di una lista del 2008 (0,4 ng/mL): oggi si usa la troponina ad alta sensibilità. La trama regge, il numero è datato.
- **LABO-026**: Parametri vitali normali in una paziente confusa con emoglobina 7,2. Il reflex del copione (LDH, reticolociti, aptoglobina, bilirubina, coagulazione) non è tra gli esami obbligatori: vedi la tabella degli esami.
- **ONCO-001**: Il referto del pannello dice EGFR L858R, il nodo 4 dice delezione dell'esone 19. La terapia è la stessa, ma lo studente legge due mutazioni diverse.
- **ONCO-002**: **Sede del primitivo.** L'anamnesi parla di emicolectomia destra. Nel colon destro l'anti-EGFR in prima linea non dà un vantaggio dimostrato, anche con RAS non mutato ([metanalisi](https://pmc.ncbi.nlm.nih.gov/articles/PMC5943532)); il copione lo collega solo al RAS. Inoltre il referto dà NRAS non mutato, mentre il nodo 4 lo dà mutato.
- **ONCO-003**: Il copione non cita l'immunoterapia come alternativa di prima linea nel melanoma con BRAF mutato, oggi spesso preferita: da rivedere con un oncologo.
- **ONCO-005**: «Unico PARP rimborsato in Italia» dipende dalla data della linea guida: da riverificare con AIFA. Non l'ho controllato.
- **ONCO-006**: La disponibilità di abiraterone con la legge 648 e il rimborso di darolutamide dipendono dalla data del testo.
- **ONCO-007**: La calcemia non è corretta per l'albumina. L'albumina non è dosabile nel simulatore.
- **ONCO-008**: **Manca lo steroide.** Si dà desametasone subito, 16 mg al giorno, già nel sospetto ([linee guida scozzesi](https://www.palliativecareguidelines.scot.nhs.uk/scottish-palliative-care-guidelines/palliative-emergencies/malignant-spinal-cord-compression/)). Manca anche la radioterapia entro 24 ore se non è operabile ([NICE NG234](https://www.nice.org.uk/guidance/NG234/chapter/recommendations)).
- **ONCO-010**: La condotta non dice di **sospendere il pembrolizumab** né di escludere un'infezione (coprocoltura, Clostridioides) insieme all'avvio dello steroide.
- **ONCO-011**: Dolore, troponina alta e frazione di eiezione 38% non escludono una sindrome coronarica: il copione tratta la coronarografia solo come atto rifiutato.
- **ONCO-014**: Il nodo 5 dice che l'aprepitant «induce CYP3A4». Durante la cura succede l'opposto: lo **inibisce**, e per questo i livelli di desametasone raddoppiano; l'induzione è lieve e arriva dopo ([scheda EMA](https://www.ema.europa.eu/it/documents/product-information/emend-epar-product-information_it.pdf)).
- **ONCO-018**: La condotta non dice di fermare subito l'infusione e aspirare dal catetere. Il copione dice che la dose non è fissata dalla raccomandazione: esiste però nella scheda tecnica del farmaco.
- **ONCO-019**: **Manca il dosaggio di G6PD** prima della rasburicase: il deficit è una controindicazione ([scheda EMA](https://www.ema.europa.eu/it/documents/product-information/fasturtec-epar-product-information_it.pdf)). La stessa scheda fissa la dose (0,20 mg/kg al giorno), che il copione dice di non poter indicare.
- **ONCO-020**: **«Antibiotico entro 6 ore» è sbagliato.** Nello shock settico la finestra è un'ora ([Surviving Sepsis 2021, in sintesi](https://pmc.ncbi.nlm.nih.gov/articles/PMC12436305/)). Il limite di 6 ore è in condizione, diagnosi e soluzione. Mancano anche liquidi, lattati, noradrenalina e ossigeno con saturazione 91%.
- **ONCO-025**: Manca la ricerca della proteinuria, che con bevacizumab e ipertensione va controllata.
- **PSIC-004**: Il copione parla solo di «cautela» per l'aloperidolo, ma nella combinazione descritta la scheda lo controindica. L'antibiotico non è nominato.
- **PSIC-007**: Il copione chiede di rivedere la benzodiazepina ma non avverte del rischio di astinenza se viene tolta di colpo.
- **PSIC-012**: Con i dati descritti la SAD PERSONS vale **0**, non 2. La decisione non cambia.
- **PSIC-014**: **Punteggio sbagliato.** Uomo, oltre 44 anni, depressione, tentativo, alcol, separato e senza sostegno affidabile fanno **7**, non 6: il caso cade nella fascia di PSIC-015 («ricovero o obbligo»).
- **PSIC-015**: Cardiopatia cronica grave ma «nessuna terapia fissa»: poco credibile. Con i dati descritti il punteggio è 9; il copione dice sia «almeno 8» sia «otto».
- **PSIC-016**: **Legge aggiornata.** La [sentenza 76/2025 della Corte costituzionale](https://www.cortecostituzionale.it/scheda-pronuncia/2025/76) impone di comunicare il provvedimento alla persona, sentirla prima della convalida e notificarle il decreto. Il copione non lo dice. Parametri vitali normali in una paziente agitata, a digiuno da giorni e disidratata.
- **PSIC-017**: **Legge aggiornata**, come PSIC-016: anche il prolungamento oltre il settimo giorno va comunicato alla persona.
- **PSIC-022**: Due pazienti nello stesso caso (catatonia maligna e sospensione di clozapina). La regola «mai antipsicotici» vale per il primo; la clozapina del secondo è un antipsicotico. Quando entrerà in prontuario andrà esclusa dal divieto.
- **PSIC-025**: «Dice che la vita non serve»: il copione non chiede dei pensieri di morte. In GERIA-007 lo avevamo corretto.

In molti casi di Oncologia un nodo prevede che il paziente rifiuti proprio la terapia corretta (steroide in ONCO-010, eparina in 013, dexrazoxane in 018, rasburicase in 019, chemioterapia in 021, antipertensivo in 025). È una variante: all'inizio del caso la chiede, quindi il farmaco resta atteso.

## Dubbi sui farmaci, caso per caso

- **LABO-007**: Il laboratorio notifica, non cura.
- **LABO-009**: Il laboratorio notifica, non cura: il glucosio resta libero.
- **LABO-021**: Colecalciferolo facoltativo: il copione dice di dare il supplemento senza dosare la 25-OH.
- **LABO-026**: Piastrine e plasma-exchange non sono comandi. Steroidi facoltativi: linea guida. Caplacizumab e rituximab mancano, e il copione non li cita.
- **ONCO-001**: **Terapia principale non prescrivibile:** osimertinib. Pembrolizumab, gefitinib ed erlotinib, citati nei nodi, mancano.
- **ONCO-002**: **Terapia principale non prescrivibile:** schema di prima linea (fluoropirimidina, oxaliplatino, irinotecan), cetuximab o panitumumab, pembrolizumab.
- **ONCO-003**: **Terapia principale non prescrivibile:** dabrafenib e trametinib.
- **ONCO-004**: **Terapia principale non prescrivibile:** pembrolizumab, axitinib, nivolumab, cabozantinib, lenvatinib. FANS non appropriati per rene unico e ipertensione: linea guida.
- **ONCO-005**: **Terapia principale non prescrivibile:** olaparib.
- **ONCO-006**: **Terapia principale non prescrivibile:** darolutamide, abiraterone, docetaxel, terapia di deprivazione androgenica. Steroide facoltativo perché accompagna abiraterone e docetaxel: linea guida.
- **ONCO-007**: **Terapia principale non prescrivibile:** zoledronato. Fisiologica attesa: il copione chiede «l'idratazione degli studi». Furosemide lasciata libera: è un errore come cura, ma il nodo 4 la ammette se compare ritenzione. Calcio gluconato critico; FANS, colecalciferolo e Ringer da linea guida.
- **ONCO-008**: Desametasone da linea guida: **il copione non lo cita mai**, ma con un deficit neurologico è indicato subito, salvo controindicazioni. Se preferisci restare al copione, lo rendo facoltativo.
- **ONCO-009**: Furosemide non appropriata: è il tranello «solo un diuretico». Steroide facoltativo: linea guida.
- **ONCO-010**: Infliximab e vedolizumab mancano. Loperamide non appropriata, non controindicata: il copione contesta la loperamide da sola. FANS controindicati per la colite con sangue: linea guida.
- **ONCO-011**: Prednisone libero. FANS, verapamil e beta-bloccanti da linea guida: frazione di eiezione 38% e pressione 96/60.
- **ONCO-012**: **Terapia principale non prescrivibile:** trastuzumab.
- **ONCO-013**: Dalteparina manca. La dose (4.000 UI) non viene giudicata. Diretti e FANS non appropriati alla vigilia dell'intervento: linea guida.
- **ONCO-014**: **Terapia principale non prescrivibile:** aprepitant. Metoclopramide facoltativa come soccorso; da sola resta punita perché mancano gli altri due. Olanzapina facoltativa e FANS controindicati con il cisplatino: linea guida.
- **ONCO-015**: **Terapia principale non prescrivibile:** temozolomide; per la profilassi cotrimossazolo o pentamidina. Desametasone e ondansetron facoltativi: linea guida.
- **ONCO-016**: **Terapia principale non prescrivibile:** talco sterile per la pleurodesi.
- **ONCO-017**: Stesse regole di CAR-D03 (tamponamento). Cristalloidi solo facoltativi: il copione non li cita. Nessun chemioterapico intrapericardico in prontuario, e il copione non ne nomina uno.
- **ONCO-018**: **Terapia principale non prescrivibile:** dexrazoxane.
- **ONCO-019**: **Terapia principale non prescrivibile:** rasburicase. Allopurinolo facoltativo: il copione contesta l'allopurinolo da solo. Potassio critico per il rischio di iperkaliemia con poca urina. FANS, Ringer, steroidi prima della profilassi e furosemide nel disidratato: linea guida.
- **ONCO-020**: Imipenem e aminoglicosidi mancano. Cristalloidi attesi da linea guida (pressione 82/50): il copione non li cita; la loro omissione non è letale, come in INF-019. FANS, diretti e antiaggreganti controindicati con 38.000 piastrine: linea guida.
- **ONCO-021**: **Terapia principale non prescrivibile:** antracicline, ciclofosfamide, taxani; pegfilgrastim per lo schema dose-dense (linea guida). Il trastuzumab, errore atteso, manca.
- **ONCO-022**: Oppioide atteso per un dolore 7 su 10: molecole scelte da me, il copione non ne nomina. Antidepressivo facoltativo.
- **ONCO-023**: Molecole scelte da me: midazolam è citato dal copione solo per dire di non inventarne la dose. Intubare contro le DAT è l'errore più grave, ma non è un farmaco e non lo giudico con una regola su testo libero.
- **ONCO-024**: Nessun farmaco previsto e nessun dolore.
- **ONCO-025**: Il copione non nomina la molecola: enalapril è l'unica della classe in prontuario. FANS non appropriati: alzano la pressione (linea guida).
- **PSIC-001**: Il copione non nomina la molecola: accettate tutte e quattro. **Limite:** il motore non punisce due antipsicotici insieme; lo valutano nodi e referto.
- **PSIC-002**: La molecola in corso non è nominata: antipsicotici facoltativi. L'aumento di dose non è misurabile senza sapere il farmaco.
- **PSIC-003**: Olanzapina non appropriata: è quella con l'aumento di peso più marcato (linea guida). Gli altri restano liberi perché la terapia in corso non è nominata.
- **PSIC-004**: **Terapia principale non prescrivibile:** aripiprazolo, paliperidone. **Aloperidolo critico:** la [scheda europea](https://www.ema.europa.eu/it/documents/referral/haldol-article-30-referral-annex-iii_it.pdf) lo controindica con altri farmaci che allungano il QT, e qui c'è un antibiotico di quel tipo. Risperidone e olanzapina liberi. Altri farmaci che allungano il QT controindicati: linea guida.
- **PSIC-005**: La paziente preferisce la quetiapina: ho accettato anche l'olanzapina perché il copione le cita entrambe. Aloperidolo controindicato: è della classe che le ha dato distonia e acatisia. Metoclopramide: linea guida.
- **PSIC-006**: I due antipsicotici in corso non sono nominati: facoltativi, perché oggi non si sospendono.
- **PSIC-007**: Benzodiazepine lasciate libere: quella serale, presa da anni e non nominata, va scalata e non tolta di colpo, come in GERIA-001.
- **PSIC-008**: Il copione dice di trattare l'infezione ma non nomina l'antibiotico: ceftriaxone scelto da me. In GERIA-018 l'omissione dell'antibiotico è letale (delirium febbrile): **qui l'ho lasciata non letale, vuoi allinearla?** Antipsicotici non appropriati come prima mossa, ma leciti dopo la de-escalation: **da confermare**.
- **PSIC-009**: Benzodiazepine controindicate in un paziente soporoso: linea guida.
- **PSIC-010**: **Terapia principale non prescrivibile:** dexmedetomidina. Propofol e melatonina, errori attesi, mancano; resta punibile il midazolam.
- **PSIC-011**: Tiamina facoltativa: linea guida, non citata dal copione.
- **PSIC-012**: Nessun farmaco citato.
- **PSIC-013**: Nessun farmaco citato. Gli antidepressivi sono liberi.
- **PSIC-014**: Unico caso con segni di alcol in atto (alito alcolico lieve). Benzodiazepine lasciate libere: rischio di sedazione, ma anche di astinenza. Tiamina: linea guida.
- **PSIC-015**: Nessun farmaco citato.
- **PSIC-016**: Farmaci facoltativi: il copione non ne nomina.
- **PSIC-017**: Terapia in corso non nominata.
- **PSIC-018**: Antidepressivi non appropriati: li ha rifiutati.
- **PSIC-019**: Farmaci facoltativi: il copione prevede l'ECG «prima di un eventuale farmaco».
- **PSIC-020**: In prontuario c'è solo il lorazepam in compresse: **la via endovenosa chiesta dal copione manca**. Il medicinale dà comunque i punti. Aloperidolo controindicato, non critico: il copione dice «in genere va evitato». Diazepam facoltativo: linea guida.
- **PSIC-021**: Come PSIC-020: manca il lorazepam endovenoso. Seconda dose e frequenza non sono giudicate.
- **PSIC-022**: **Terapia principale non prescrivibile:** clozapina (secondo paziente). L'elettroconvulsivante non ha un comando. Memantina, dantrolene, bromocriptina e liquidi facoltativi, metoclopramide controindicata: linea guida.
- **PSIC-024**: Il limite di 6 settimane del risperidone non è giudicato.
- **PSIC-025**: Antidepressivi non appropriati oggi; il copione li ammette solo se la depressione maggiore viene accertata.

## Casi senza regole letali (68)

- **LABO-026**: Trasfondere piastrine è l'errore più grave, ma non è un farmaco né un comando.
- **ONCO-001**: Malattia avanzata stabile: la scelta si fa sul referto molecolare.
- **ONCO-002**: Nessun errore letale tra i farmaci disponibili.
- **ONCO-003**: Paziente stabile, scelta sul referto di BRAF.
- **ONCO-004**: Paziente stabile, scelta sul rischio IMDC.
- **ONCO-005**: Paziente stabile, scelta sul test BRCA.
- **ONCO-006**: Paziente stabile.
- **ONCO-009**: Saturazione 93%, nessuno stridore né coma. Lo stent è un'opzione e il paziente può rifiutarlo.
- **ONCO-010**: Emodinamica stabile; un nodo prevede che possa rifiutare lo steroide.
- **ONCO-012**: Paziente asintomatica: il punto è misurare la frazione di eiezione prima.
- **ONCO-013**: Profilassi, non trattamento; un nodo prevede che possa rifiutarla.
- **ONCO-014**: Prevenzione del vomito: nessun errore letale.
- **ONCO-015**: Paziente stabile dopo l'intervento.
- **ONCO-016**: Percorso diagnostico in un paziente stabile.
- **ONCO-018**: Lesione locale senza pericolo di vita.
- **ONCO-021**: Terapia adiuvante in paziente stabile.
- **ONCO-022**: Il caso valuta il colloquio.
- **ONCO-023**: Fine vita: la morte è attesa e nessun farmaco va imposto.
- **ONCO-024**: Sorveglianza attiva, nessuna urgenza.
- **ONCO-025**: Pressione 168/102 senza danno d'organo.
- **PSIC-001**: Nessun pericolo immediato.
- **PSIC-002**: Nessuna urgenza vitale.
- **PSIC-003**: Monitoraggio metabolico.
- **PSIC-005**: Effetti extrapiramidali senza pericolo di vita.
- **PSIC-006**: Nessuna ricaduta acuta.
- **PSIC-007**: Delirium senza agitazione pericolosa; il farmaco è l'errore.
- **PSIC-008**: Febbre lieve, pressione conservata.
- **PSIC-009**: Delirium ipoattivo: la contenzione non è un farmaco né un comando.
- **PSIC-010**: Paziente ventilata: la scelta del sedativo non è un errore letale.
- **PSIC-011**: CIWA-Ar 8, orientato, nessuna convulsione.
- **PSIC-012**: Rischio basso: la valutazione è sul percorso.
- **PSIC-013**: Follow-up stretto: nessuna regola su testo libero, come in GERIA-007.
- **PSIC-014**: Il ricovero si valuta dal testo: una regola letale sarebbe fragile, come in GERIA-007.
- **PSIC-015**: Piano letale: dimetterlo è l'errore più grave, ma si legge solo da testo libero, come in GERIA-007.
- **PSIC-016**: Il caso valuta la procedura del TSO.
- **PSIC-017**: Il caso valuta i termini di legge.
- **PSIC-018**: Rifiuto informato di una persona capace.
- **PSIC-019**: La contenzione non è un farmaco né un comando.
- **PSIC-020**: Catatonia senza segni maligni.
- **PSIC-021**: Respiro valido, risposta parziale.
- **PSIC-023**: Nessuna condotta pericolosa.
- **PSIC-024**: La scelta sbagliata è fuori indicazione, non letale.
- **PSIC-025**: Sintomi lievi-moderati, nessun piano suicidario descritto.
- **LABO-001…025**: casi di refertazione, nessun farmaco e nessun atto sul paziente.

# Lista cumulativa per la PR 74, lotti 1, 2, 3 e 4

Unica e senza doppioni: sostituisce quelle delle PR 70, 71 e 72. Nessuna voce è stata aggiunta in questa PR.

## A. Farmaci: terapia principale oggi non prescrivibile (priorità)

**Anti-infettivi**

| Farmaco | Casi |
|---|---|
| Nitrofurantoina | INF-001, 002, 010 |
| Fosfomicina | INF-002, 010 (alternativa in INF-004) |
| Cotrimossazolo | INF-002, 015; ONCO-015 (profilassi, con pentamidina) |
| Gentamicina, amikacina | INF-009, 015, 016, 024; CARDIO-029; ONCO-020 |
| Vancomicina orale, fidaxomicina | INF-022 |
| Oxacillina, cefazolina | INF-024; REUMA-002 |
| Rifampicina, isoniazide, pirazinamide, etambutolo | PNEUMO-022; rifampicina anche INF-024 |
| Ampicillina, ampicillina/sulbactam, penicillina G | CARDIO-029, INF-018 |
| Doxiciclina | INF-017, 018 |
| Amoxicillina semplice, claritromicina, tetraciclina, bismuto | GASTRO-015, 027; INTMED-001; INF-017, 019 |
| Antibiotici inalatori (colistina, tobramicina) | PNEUMO-023 |
| Artesunato, artemetere/lumefantrina | INF-025 |
| Antiretrovirali | INF-006 |

**Antitumorali**

| Farmaco | Casi |
|---|---|
| Imatinib, dasatinib, altri inibitori di seconda generazione, ponatinib, asciminib | EMAT-001, 002, 003, 004, 006, 009 |
| Daunorubicina, idarubicina, citarabina, midostaurina, gemtuzumab ozogamicin | EMAT-007, 008, 010 |
| Azacitidina, venetoclax | EMAT-011, 016 |
| Doxorubicina, ciclofosfamide, vincristina, rituximab | EMAT-013; le prime due anche ONCO-021 |
| Taxani (docetaxel, paclitaxel) | ONCO-006, 021 |
| Osimertinib | PNEUMO-019, ONCO-001 |
| Pembrolizumab, nivolumab, ipilimumab | ONCO-001, 002, 004 |
| Fluoropirimidina, oxaliplatino, irinotecan | ONCO-002 |
| Cetuximab, panitumumab | ONCO-002 |
| Dabrafenib, trametinib | ONCO-003 |
| Axitinib, cabozantinib, lenvatinib | ONCO-004 |
| Olaparib | ONCO-005 |
| Darolutamide, abiraterone, deprivazione androgenica | ONCO-006 |
| Trastuzumab | ONCO-012 (errore atteso in ONCO-021) |
| Temozolomide | ONCO-015 |

**Supporto oncologico**

| Farmaco | Casi |
|---|---|
| **Aprepitant** | ONCO-014 |
| **Zoledronato** e altri antiriassorbitivi (alendronato, denosumab) | ONCO-007; GERIA-005, 008, 020 |
| **Rasburicase** | ONCO-019 |
| **Dexrazoxane** | ONCO-018 |
| Talco sterile per pleurodesi | ONCO-016 |

**Psichiatria e neurologia**

| Farmaco | Casi |
|---|---|
| **Lorazepam fiale** | PSIC-020, 021, EMERG-016 |
| **Aripiprazolo, paliperidone** | PSIC-004 |
| **Clozapina** | PSIC-022, GERIA-012 |
| **Dexmedetomidina** | PSIC-010 |
| Levodopa | NEURO-012, GERIA-012 |
| Rivastigmina | GERIA-012 |
| Triptani | NEURO-013 |
| Immunoglobuline ev | NEURO-021 |
| Carbamazepina | NEURO-020 |

**Altri**

| Farmaco | Casi |
|---|---|
| Labetalolo, nicardipina, urapidil, nitroprussiato | CARDIO-007 |
| Statine | CARDIO-005, 014, 015, 025; NEURO-007, 009 |
| Tenecteplase | lista della PR 70, casi neurologici e coronarici |
| Calcio cloruro, glucosio 10% | EMERG-015 |
| Terlipressina, somatostatina, octreotide | GASTRO-005 |
| Budesonide/formoterolo e steroide inalatorio singolo | PNEUMO-006, 007, 024; INTMED-005, 023 |
| LABA+LAMA e triplice in un erogatore | PNEUMO-002, 003 |
| Nintedanib, pirfenidone | PNEUMO-020 |
| Lacrime artificiali | REUMA-013 |

## B. Farmaci: alternative citate dal copione o dalla linea guida

| Farmaco | Casi |
|---|---|
| Warfarin, acenocumarolo, dabigatran | INTMED-009, 011; PNEUMO-017; lista della PR 70 |
| Vitamina K, complesso protrombinico | NEURO-022 |
| Dalteparina | ONCO-013 |
| Idrocortisone | EMERG-001, INF-019 |
| Prednisolone | INTMED-005, 023 |
| Magnesio solfato | INTMED-023; lista della PR 70 |
| Ceftazidima, cefepime, imipenem, linezolid | INTMED-024; PNEUMO-009, 010; INF-019, 020, 023; imipenem anche ONCO-020 |
| Cefotaxime, cefixima, cefalexina | INF-004, 005, 008, 011 |
| Moxifloxacina | INF-021 |
| Oseltamivir | INF-020 |
| Antimicotici sistemici | INF-023 |
| Filgrastim, pegfilgrastim | INF-023, ONCO-021 |
| Infliximab, vedolizumab, azatioprina | GASTRO-020; i primi due anche ONCO-010 (fuori indicazione) |
| Ciprofloxacina | GASTRO-020; errore atteso in INF-002, 004, 005, 016 |
| Tenofovir disoproxil | INTMED-018 |
| Carvedilolo, nadololo | GASTRO-017 |
| Procainamide | INTMED-025 |
| Dobutamina | INTMED-015 |
| Metformina, agonisti GLP-1 | INTMED-002 |
| N-acetilcisteina | GASTRO-028 |
| Dornase alfa | PNEUMO-014 |
| Roflumilast | PNEUMO-003 |
| Micofenolato | REUMA-004 |
| Nifedipina a rilascio prolungato | REUMA-009 |
| FANS topico | REUMA-010 |
| Integratori nutrizionali orali | GERIA-019 |
| Immunoglobuline e vaccino antitetanici | EMERG-005 |
| Citalopram, vortioxetina | PSIC-025 |

## C. Farmaci che servono solo come errore

Il copione vuole punirli, ma oggi lo studente non può prescriverli. Priorità bassa.

| Area | Farmaci |
|---|---|
| Psichiatria e geriatria | amitriptilina (GERIA-007, PSIC-025), paroxetina, fluoxetina e fluvoxamina (PSIC-025), melatonina (PSIC-010), propofol (PSIC-010), droperidolo e pimozide (PSIC-004), ossibutinina (GERIA-010, 018) |
| Oncologia ed ematologia | gefitinib ed erlotinib (ONCO-001), inibitori di c-KIT (ONCO-003), altri PARP-inibitori (ONCO-005), idrossiurea e ruxolitinib (EMAT-017, 018), ibrutinib (EMAT-015, 016), bortezomib (EMAT-019, 020) |
| Cardiologia e pneumologia | dopamina (INTMED-003, 021), flecainide, ajmalina e sotalolo (INTMED-025), clonidina, doxazosina e nifedipina rapida (GERIA-003, 020), teofillina (INTMED-006, PNEUMO-001), farmaci dell'ipertensione polmonare (PNEUMO-016, 017) |
| Altro | inibitori DPP4 (INTMED-002), liotironina (INTMED-007), interferone e ribavirina (INTMED-012, 018), cinacalcet (INTMED-020), ciclosporina in collirio (REUMA-013) |

**Attenzione quando si aggiungono:** clozapina va esclusa dal divieto sugli antipsicotici di PSIC-022; ogni farmaco nuovo va inserito nella matrice dei suoi casi, altrimenti resta libero e non dà punti.

## D. Comandi condivisi da sdoppiare

| Comando di oggi | Da separare in | Casi |
|---|---|---|
| `tc` generica | **TC colonna** e TC encefalo; la prima facoltativa, la seconda resta l'errore | EMAT-020 |
| `eco` → ecografia generica | ecocardiogramma | **ONCO-011, 017** (urgente: oggi penalizza l'esame giusto) |
| `striscio` → goccia spessa | striscio di sangue periferico | LABO-026 |
| `tiroide` (TSH, FT4, FT3) | TSH, FT4 e FT3 singoli | LABO-012, 013, 015, 016, 019 |
| `anti-tpo-tg` | anti-TPO e anti-tireoglobulina | LABO-015, 016 |
| `vitamine` | 25-OH vitamina D | LABO-009, 021 |
| `elettroliti` | potassio, sodio e calcio singoli | LABO-001, 003, 006, 007, 008; ONCO-007 |
| `ngs-panel` | BRCA1/2, RAS/BRAF/MSI, BRAF singolo, HER2 | ONCO-002, 003, 005, 012 |
| `biopsia` | revisione di un'istologia già disponibile, senza nuovo prelievo | ONCO-001, 002, 003, 004, 012, 015, 021 |
| `tamponi` | test molecolare SARS-CoV-2 | LABO-014 |
| `assetto-lipidico` | LDL e trigliceridi singoli | LABO-011, 020 |

## E. Esami e procedure senza un comando

| Voce | Casi |
|---|---|
| PCR per BCR::ABL1 | EMAT-002 |
| HIV-RNA | INF-006 |
| Breath test per Helicobacter | GASTRO-015 |
| Cateterismo cardiaco destro | PNEUMO-016, 017 |
| ERCP | GASTRO-008 |
| Endoarteriectomia, trombectomia | NEURO-009, GERIA-015 |
| Elettroconvulsivante | PSIC-022 |
| Pericardiocentesi, stent della cava, toracoscopia | ONCO-017, 009, 016 |
| G6PD | ONCO-019 |
| Aptoglobina, ADAMTS13 | LABO-026 |
| Albumina (per il calcio corretto) | ONCO-007 |
| Sierologia SARS-CoV-2, Western blot HIV, Bence Jones, APOE, biotina | LABO-014, 024, 022, 020, 019 (servono come errore) |
| SPET miocardica, PET cerebrale | ONCO-011, 012, 015 (servono come errore) |

Da sistemare anche `spreco`, che non è ordinabile: è l'unica voce «da evitare» in 20 casi di Malattie infettive.

## F. Tariffe da allineare

Nessuna tariffa del catalogo è verificata su un listino ufficiale. In particolare `hbv-dna` e `hcv-rna` (70 €) sono stime.

| Esame | Nei casi | Nel catalogo | Dove |
|---|---|---|---|
| PET-TC | 780, 1.050 e 1.071,70 € | 950 € | Oncologia, Ematologia, Psichiatria |
| Pannello NGS | 400 € | 1.200 € | Laboratorio |
| TC encefalo | 86,10 e 136 € | 70 € (`tc` 120 €) | Psichiatria, EMAT-013, 020 |
| Emocolture | 25,95 € | 45 € | 8 casi INF |
| Urinocoltura | 12,91 € | 20 € | 6 casi INF |
| Stick urine | 12,91 € | 6 € | INF-001, 002 |
| Tossine nelle feci | 20,66 € | 30 € | INF-022 |
| PT e PTT | 4,80 € ciascuno | 8,50 € | 8 casi EMAT, LABO-005, 006 |
| D-dimero | 14,40 € | 16 € | EMAT-024 |
| Radiografia del torace, goccia spessa, ECG | 0 € | 25, 28, 15 € | INF-017, 021, 025; EMAT-025 |
| Test molecolare COVID | 68 € | 18 € (tamponi, risultato «flora saprofita») | LABO-014 |
| Test HIV | 14 € | 35 € | LABO-024 |
| TSH, FT4, FT3 | 9,60 + 8,40 + 8,40 € | 22 € (profilo) | LABO-012, 013, 015, 016, 019 |
| Potassio, sodio | 2,80 € ciascuno | 6,50 € (elettroliti) | LABO-001, 003, 006, 007, 008 |
| Assetto lipidico | 2 € | 12 € | PSIC-003 |
| CPK | 4 € | 12 € | PSIC-020, 021, 022 |
| ECG | 12,50 € | 15 € | PSIC, 7 casi |
| Troponina | 20,40 € | 18 € | LABO-008, 010 |
| Elettroforesi | 6 € | 8 € | LABO-022 |
