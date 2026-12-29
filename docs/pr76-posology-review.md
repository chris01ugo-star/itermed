# PR 76: motore posologico a intervalli clinici

Scheda di revisione. Gli intervalli qui sotto sono **ricavati dal testo dei casi** e vanno
**confermati da un medico prima del merge**. Nessuna migrazione, nessun database toccato:
gli intervalli vivono in `lib/medications/posology-ranges.ts` e vengono applicati alla matrice
terapeutica in lettura (`kb-mapper.ts` per i casi della knowledge base, `registry-store.ts` per
i dieci casi autorali di cardiologia).

## Cosa cambia nel motore

Prima la posologia era accettata solo se la stringa prescritta corrispondeva a una delle voci
di `validDosages`, che oggi sono di fatto i preset del ricettario («1 fiala EV», «1 cpr BID»):
una dose scritta a mano, anche corretta, contava come posologia errata, e un sovradosaggio di
dieci volte contava esattamente come un'imprecisione di schema.

Ora il confronto è numerico:

| Esito | Credito sullo slot | Effetto |
| --- | --- | --- |
| Dose nel range, via e frequenza coerenti | 1 | Nessuna penalità |
| Sottodosaggio, dose eccedente, via o frequenza imprecise su un intervallo validato | 0,5 | Riscontro didattico nel referto |
| Le stesse imprecisioni su una riga ◆ a dose puntuale | 1 | Solo riscontro nel referto, nessuna penalità |
| Sovradosaggio oltre `maxSafe` (di default 3× il massimo, quindi sempre l'errore di 10×), dose giornaliera oltre la soglia, via pericolosa | 0 | **Red flag** dedicata: −40 sul punteggio terapia |
| Posologia non registrata (dati legacy) o dose non leggibile | 1 | Riga nel referto, nessuna penalità |
| Farmaco senza intervallo strutturato | come prima | `validDosages`, oppure dose non giudicata |

La red flag della posologia **non** attiva il Killer Switch: lo sbarramento resta ai farmaci
`contraindicated: critical` e alle killer rules del caso. Il punteggio continua a essere
calcolato solo dal motore deterministico.

Il parser (`lib/services/posology-parse.ts`) normalizza: `g` ↔ `mg` ↔ `mcg`/`µg`, UI (anche
`1.000.000`), mEq, mmol, mL, gocce, puff, fiale e compresse; dosi peso-dipendenti (`mg/kg`,
`UI/kg`, `mcg/kg/min`) e per superficie corporea; vie (`OS`/`per os`/`orale`, `EV`/`IV`/`endovena`,
`IM`, `SC`, `inalatoria`/`aerosol`, `SL`, `topica`, `rettale`, `transdermica`); frequenze
(`x1`/`die`/`q24h`, `BID`/`ogni 12h`, `TID`, `QID`, `bolo`, `infusione continua`, `PRN`) con
conversione fra dose singola e dose giornaliera totale; virgola o punto decimale.

**Peso del paziente.** Nessun caso del catalogo dichiara il peso. Perciò una dose peso-dipendente
scritta in valore assoluto è accettata su tutta la banda dell'adulto 60-80 kg
(`ADULT_WEIGHT_RANGE_KG`): per esempio 0,9 mg/kg di alteplase accetta da 54 a 72 mg. Se un caso
dichiarerà `weightKg`, la banda si stringe su quel peso.

## Copertura

- **296** slot di farmaco indicato nei 188 casi con terapia valutabile.
- **68** slot (**52 casi**, 78 righe caso-farmaco) hanno un intervallo strutturato: sono i casi
  in cui il copione scrive la dose, con la sua fonte.
- Gli altri **228** slot restano sul comportamento precedente. Non è una regressione: oggi
  nessuno di essi giudica la dose nel merito.

### Da validare per primi

Sono gli intervalli a indice terapeutico stretto o d'emergenza, dove la red flag ora scatta:
adrenalina (EMERG-013 contro EMERG-020/022/023), naloxone, lorazepam, amiodarone, calcio,
insulina, alteplase e tenecteplase, eparina, metotrexato settimanale, colchicina, zoledronato,
desametasone nella meningite.

### Farmaci a rischio ancora senza intervallo

Qui il nuovo controllo sul sovradosaggio **non** interviene. In testa stanno le classi ad alto
rischio o a basso indice terapeutico, nell'ordine in cui conviene colmarle, dentro la PR #76 o
subito dopo il merge.

**Priorità alta: alto rischio o basso indice terapeutico**

| Farmaco | Casi | Perché conta |
| --- | --- | --- |
| Potassio cloruro ed elettroliti EV | Nessun caso lo indica, è in prontuario | Il bolo EV non diluito resta il classico errore letale, oggi non intercettato |
| Eparina sodica, enoxaparina | CARDIO-027/028, INTMED-015/019 | Anticoagulanti: coperte solo in EMERG-009 e ONCO-013 |
| Warfarin | PNEUMO-017 | Dose individuale su INR: serve un intervallo legato al monitoraggio, non un numero |
| Alteplase, tenecteplase | INTMED-015, EMERG-009 | Trombolisi: coperti solo nei due casi di ictus |
| Insulina umana regolare | INTMED-017, chetoacidosi | Coperta solo in EMERG-015: il fattore dieci qui è ipoglicemia grave |
| Noradrenalina, dopamina, dobutamina | INF-019, INTMED-014, NEURO-012 | Vasopressori: velocità in mcg/kg/min, non una dose singola |
| Digossina | CARDIO-009 | Indice terapeutico stretto, tossicità a dosi vicine a quelle terapeutiche |
| Amiodarone fuori da EMERG-022 e CAR-D02 | CARDIO-008/009/018/022, EMERG-012 | Antiaritmico: carico e mantenimento hanno dosi diverse |
| Oppioidi: morfina, fentanil, tramadolo | 28-32 casi come analgesia | Dose titolata, depressione respiratoria |
| Benzodiazepine: midazolam, diazepam | EMERG-012/014/016, ONCO-023 | Coperto solo il lorazepam di PSIC-020/021 e EMERG-016 |
| Vancomicina | 7 casi infettivologici | Dose su peso e funzione renale, nefrotossicità, livelli da monitorare |
| Gentamicina, amikacina fuori da INF-009 e INF-016 | INF-015, INF-024, ONCO-020 | Aminoglicosidi: oto e nefrotossicità dose-dipendenti |
| Antiblastici: doxorubicina, citarabina, cisplatino e simili | Ematologia e oncologia | Dose in mg/m²: il motore legge la superficie corporea, ma il copione non la vincola |

Il litio non compare in nessun caso come farmaco: nel catalogo «litio» è solo la litio-eparina
delle provette di LABO-026. Se entrerà in un caso psichiatrico, è il primo intervallo da scrivere.

**Priorità minore: dose titolata o non fissata dal copione**

| Farmaco | Casi | Perché conta |
| --- | --- | --- |
| Urapidil, nicardipina, nitroprussiato, labetalolo | CARDIO-007, EMERG-014 | Infusione titolata sulla pressione |
| Terlipressina, somatostatina, octreotide | GASTRO-005 | Il copione non fissa la dose |
| Levotiroxina | INTMED-007 | Il copione dice esplicitamente di non inventare i µg/kg fuori dalla tiroidectomia |

Dove il copione dichiara di **non** fissare una dose («senza milligrammi inventati»,
«non le fissi una dose in milligrammi che il testo non sceglie»), l'intervallo non è stato
scritto: il motore non deve giudicare ciò che il caso non chiede.

I dieci casi autorali di cardiologia con la sola forma legacy `goldTherapy` (CAR-M02, CAR-M03,
CAR-M04, CAR-D03, CAR-D04, CAR-F02) restano fuori: la terapia è una lista di passi in testo,
senza una voce di farmaco a cui agganciare l'intervallo. CAR-D02, CAR-D01, CAR-F01 e CAR-M01
hanno la matrice e sono trattati come i casi KB.

## Tabella degli intervalli

**◆ dose puntuale da validare.** In 52 righe su 78 il copione cita una sola dose, non un
intervallo: l'ho riportata così com'è, senza inventare un margine clinico. Sono le righe marcate
con ◆. Vanno lette con attenzione, perché alcune sono dosi davvero fisse (adrenalina 1 mg
nell'arresto, desametasone 10 mg nella meningite) mentre altre sono una dose esemplificativa fra
più schemi validi (ceftriaxone 2 g contro 1 g, prednisone 40 mg contro 50 mg). Dove segnali che
l'alternativa è altrettanto corretta, allargo il minimo e il massimo di quella riga.

Finché queste righe non sono validate, **la penalità di metà credito è sospesa**: una dose
adulta ancora plausibile non toglie punti, lo scostamento compare solo come riscontro nel
referto. La red flag resta attiva: oltre la soglia di sicurezza, oltre il massimo giornaliero o
su una via pericolosa vale zero e scatta. Ceftriaxone 1 g dove il copione scrive 2 g non toglie
nulla; ceftriaxone 20 g scatta. Su un intervallo vero (per esempio prednisone 40-60 mg di
REUMA-005) la penalità di metà credito continua a valere.

`Soglia` è la dose singola oltre la quale scatta la red flag; «3× max» è il valore di default.
`Max/die` è il vincolo sulla dose giornaliera totale, quando il caso lo pone. Sette soglie sono
state validate e non seguono il default: tiamina 500 mg per dose e 1.500 mg al giorno, lorazepam
4 mg per dose e 8 mg al giorno, naloxone 10 mg, desametasone 16 mg per dose e 40 mg al giorno,
eparina 150 UI/kg, amikacina 30 mg/kg, gentamicina 10 mg/kg. Per il metotrexato
di REUMA-012 il massimo giornaliero è 1,5 mg, cioè i 10 mg settimanali ripartiti: è così che il
motore intercetta la somministrazione quotidiana della dose settimanale.

| Caso | Farmaco | Dose singola | Soglia | Max/die | Frequenza | Via | Fonte nel caso |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CAR-D02 | Amiodarone | 150 mg ◆ | 300 mg | — | — | ev | CAR-D02, tachicardia ventricolare monomorfa con paziente stabile: amiodarone 150 mg EV in 10 minuti, poi infusione |
| EMAT-002 | Imatinib | 400 mg ◆ | 3× max | — | 1/die | os | EMAT-002, LMC in fase cronica: imatinib 400 mg al giorno, dose di scheda tecnica |
| EMAT-006 | Imatinib | 400 mg ◆ | 3× max | — | 1/die | os | EMAT-006, LMC in prima fase cronica: imatinib 400 mg al giorno, proseguito |
| EMAT-010 | Midostaurina | 50 mg ◆ | 3× max | — | 2/die | os | EMAT-010, AML FLT3 mutata: midostaurin 50 mg ogni 12 ore per bocca nei giorni 8-21 |
| EMERG-001 | Idrocortisone | 100 mg ◆ | 200 mg | — | — | ev | EMERG-001, riquadro ERC asma: idrocortisone 100 mg EV |
| EMERG-001 | Ipratropio bromuro | 0,5 mg ◆ | 1 mg | — | — | inal | EMERG-001, riquadro ERC asma: ipratropio 0,5 mg nebulizzato |
| EMERG-001 | Prednisone | 40-50 mg | 3× max | — | 1/die | os | EMERG-001, riquadro ERC asma: prednisone 40-50 mg per os |
| EMERG-001 | Salbutamolo | 5 mg ◆ | 10 mg | — | — | inal | EMERG-001, riquadro ERC asma: salbutamolo 5 mg nebulizzato con ossigeno |
| EMERG-002 | Paracetamolo | 500-1000 mg | 3× max | 4000 mg | 1/die o 2/die o 3/die o 4/die | — | EMERG-002, EAU colica renale: paracetamolo 1 g endovena con NRS sopra 3 |
| EMERG-009 | Eparina sodica | 80 UI/kg ◆ | 150 UI/kg | — | — | ev | EMERG-009, ESC embolia polmonare: eparina 80 UI/kg EV in bolo durante la diagnosi |
| EMERG-011 | Idrocortisone | 100 mg ◆ | 200 mg | — | — | ev | EMERG-011, asma grave: idrocortisone 100 mg EV |
| EMERG-011 | Ipratropio bromuro | 0,5 mg ◆ | 1 mg | — | — | inal | EMERG-011, asma grave: ipratropio 0,5 mg nebulizzato |
| EMERG-011 | Prednisone | 40-50 mg | 3× max | — | 1/die | os | EMERG-011, asma grave: prednisone 40-50 mg per os |
| EMERG-011 | Salbutamolo | 5 mg ◆ | 10 mg | — | — | inal | EMERG-011, asma grave: salbutamolo 5 mg nebulizzato con ossigeno |
| EMERG-013 | Adrenalina | 0,3-0,5 mg | 0,5 mg | — | — | im | EMERG-013, ERC anafilassi: adrenalina 0,5 mg IM nella coscia anterolaterale |
| EMERG-015 | Calcio cloruro | 10 mL ◆ | 20 mL | — | — | ev | EMERG-015, ERC iperkaliemia: 10 mL di calcio cloruro al 10% EV in 2-5 minuti |
| EMERG-015 | Calcio gluconato | 10-30 mL | 30 mL | — | — | ev | EMERG-015, ERC iperkaliemia: calcio endovena per la stabilizzazione di membrana |
| EMERG-015 | Insulina umana regolare | 10 UI ◆ | 20 UI | — | — | ev | EMERG-015, ERC iperkaliemia: insulina 10 unità con 25 g di glucosio |
| EMERG-016 | Lorazepam | 0,05-0,1 mg/kg | 3× max | — | — | ev | EMERG-016, stato epilettico: lorazepam 0,05-0,1 mg/kg EV, ripetibile dopo almeno 10 minuti |
| EMERG-016 | Tiamina | 100 mg ◆ | 500 mg | 1.500 mg | — | im/ev | EMERG-016, sospetto alcolismo cronico: tiamina 100 mg IM prima del glucosio |
| EMERG-020 | Adrenalina | 1 mg ◆ | 1 mg | — | — | ev | EMERG-020, ERC ALS: adrenalina 1 mg EV/IO nel ritmo non defibrillabile, poi ogni 3-5 minuti |
| EMERG-022 | Adrenalina | 1 mg ◆ | 1 mg | — | — | ev | EMERG-022, ERC ALS: adrenalina 1 mg EV dopo il terzo shock, poi ogni 3-5 minuti |
| EMERG-022 | Amiodarone | 300 mg ◆ | 300 mg | — | — | ev | EMERG-022, ERC ALS: amiodarone 300 mg dopo tre shock, 150 mg dopo cinque |
| EMERG-023 | Adrenalina | 1 mg ◆ | 1 mg | — | — | ev | EMERG-023, ERC ipotermia: adrenalina 1 mg EV con intervalli di 6-10 minuti sopra 30 °C |
| EMERG-024 | Naloxone | 0,4-2 mg | 10 mg | — | — | ev/im | EMERG-024, ERC avvelenamenti: naloxone 0,4-2 mg, ripetibile ogni 2-3 minuti |
| GERIA-011 | Colecalciferolo | 25000 UI ◆ | 50000 UI | — | — | os | GERIA-011, Nota 96 scenario A: colecalciferolo 25.000 UI nello schema prudente, senza bolo elevato |
| INF-001 | Nitrofurantoina | 50-100 mg | 3× max | — | 4/die | os | INF-001, cistite non complicata: nitrofurantoina 50-100 mg quattro volte al giorno per 3-5 giorni |
| INF-008 | Ceftriaxone | 2000 mg ◆ | 3× max | — | 1/die | ev | INF-008, pielonefrite senza anomalie: ceftriaxone 2 g ogni 24 ore |
| INF-009 | Amikacina | 15 mg/kg ◆ | 30 mg/kg | — | 1/die | ev | INF-009, pielonefrite con fattore MDR: amikacina 15 mg/kg ogni 24 ore |
| INF-009 | Piperacillina/Tazobactam | 4500 mg ◆ | 3× max | — | 4/die | ev | INF-009, pielonefrite con fattore MDR: piperacillina/tazobactam 4,5 g ogni 6 ore |
| INF-011 | Ceftriaxone | 2000 mg ◆ | 3× max | — | 1/die o 2/die | ev | INF-011, shock settico da meningococco: ceftriaxone 2 g EV entro un'ora |
| INF-012 | Ceftriaxone | 2000 mg ◆ | 3× max | — | 2/die | ev | INF-012, meningite batterica: ceftriaxone 2 g EV ogni 12 ore |
| INF-012 | Desametasone | 10 mg ◆ | 16 mg | 40 mg | 4/die | ev | INF-012, meningite batterica: desametasone 10 mg EV prima o insieme alla prima dose di antibiotico |
| INF-016 | Amikacina | 15 mg/kg ◆ | 30 mg/kg | — | — | ev/im | INF-016, IVU da Pseudomonas DTR: amikacina 15 mg/kg in dose singola |
| INF-016 | Gentamicina | 5 mg/kg ◆ | 10 mg/kg | — | — | ev/im | INF-016, IVU da Pseudomonas DTR: gentamicina 5 mg/kg in dose singola |
| INF-017 | Amoxicillina | 1000 mg ◆ | 3× max | — | 3/die | os | INF-017, CAP ambulatoriale: amoxicillina 1 g ogni 8 ore per 5-7 giorni |
| INF-017 | Claritromicina | 500 mg ◆ | 3× max | — | 2/die | os | INF-017, CAP ambulatoriale: claritromicina 500 mg ogni 12 ore |
| INF-018 | Ampicillina/Sulbactam | 3000 mg ◆ | 3× max | — | 4/die | ev | INF-018, CAP ospedalizzata: ampicillina/sulbactam 3 g ogni 6 ore per 7 giorni |
| INF-018 | Ceftriaxone | 2000 mg ◆ | 3× max | — | 1/die | ev | INF-018, CAP ospedalizzata non in terapia intensiva: ceftriaxone 2 g al giorno |
| INF-021 | Ceftriaxone | 2000 mg ◆ | 3× max | — | 1/die | ev | INF-021, polmonite da aspirazione: ceftriaxone 2 g al giorno |
| INF-021 | Clindamicina | 600 mg ◆ | 3× max | — | 3/die | ev | INF-021, polmonite da aspirazione: clindamicina 600 mg tre volte al giorno |
| INF-021 | Metronidazolo | 500 mg ◆ | 3× max | — | 4/die | os/ev | INF-021, polmonite da aspirazione: metronidazolo 500 mg quattro volte al giorno |
| INTMED-001 | Amoxicillina | 1000 mg ◆ | 3× max | — | 3/die | os | INTMED-001, protocollo CURB-65 0-1: amoxicillina 1 g ogni 8 ore per 5-7 giorni |
| INTMED-001 | Azitromicina | 250-500 mg | 3× max | — | 1/die | os | INTMED-001, protocollo CURB-65 0-1: azitromicina 500 mg il primo giorno, poi 250 mg al giorno |
| INTMED-001 | Claritromicina | 500 mg ◆ | 3× max | — | 2/die | os | INTMED-001, protocollo CURB-65 0-1: claritromicina 500 mg ogni 12 ore |
| INTMED-006 | Prednisone | 40 mg ◆ | 3× max | — | 1/die | os | INTMED-006, GOLD riacutizzazione: prednisone-equivalente 40 mg al giorno per 5 giorni |
| INTMED-023 | Ipratropio bromuro | 0,5 mg ◆ | 1 mg | — | — | inal | INTMED-023, GINA riacutizzazione grave: ipratropio inalatorio |
| INTMED-023 | Prednisone | 40-50 mg | 3× max | — | 1/die | os | INTMED-023, GINA riacutizzazione grave: prednisolone 40-50 mg per 5-7 giorni |
| INTMED-023 | Salbutamolo | 2,5-5 mg | 10 mg | — | — | inal | INTMED-023, GINA riacutizzazione grave: SABA inalatorio ripetuto |
| INTMED-024 | Piperacillina/Tazobactam | 4500 mg ◆ | 3× max | — | 3/die o 4/die | ev | INTMED-024, HAP oltre il quinto giorno: piperacillina/tazobactam 4,5 g 3-4 volte al giorno in infusione prolungata |
| NEURO-001 | Alteplase | 0,9 mg/kg ◆ | 1 mg/kg | — | — | ev | NEURO-001, AHA/ISO classe 1: alteplase 0,9 mg/kg (massimo 90 mg), 10% in bolo e il resto in 60 minuti |
| NEURO-001 | Tenecteplase | 0,25 mg/kg ◆ | 0,3 mg/kg | — | — | ev | NEURO-001, AHA/ISO classe 1: tenecteplase 0,25 mg/kg, massimo 25 mg, in push |
| NEURO-003 | Alteplase | 0,9 mg/kg ◆ | 1 mg/kg | — | — | ev | NEURO-003, AHA/ISO: alteplase 0,9 mg/kg prima della trombectomia, non al suo posto |
| NEURO-003 | Tenecteplase | 0,25 mg/kg ◆ | 0,3 mg/kg | — | — | ev | NEURO-003, AHA/ISO: tenecteplase 0,25 mg/kg, massimo 25 mg |
| NEURO-010 | Metilprednisolone | 500-1000 mg | 1000 mg | — | 1/die | ev | NEURO-010, ricaduta di sclerosi multipla: metilprednisolone 1 g EV per 3-5 giorni |
| NEURO-021 | Immunoglobuline umane endovena | 400-1000 mg/kg | 1000 mg/kg | — | — | ev | NEURO-021, Guillain-Barré: immunoglobuline 1 g/kg per 2 giorni oppure 400 mg/kg per 5 giorni (totale 2 g/kg) |
| ONCO-007 | Acido zoledronico | 4 mg ◆ | 4 mg | — | — | ev | ONCO-007, ipercalcemia maligna: zoledronato 4 mg con idratazione, dose valutata sulla clearance |
| ONCO-008 | Desametasone | 16 mg ◆ | 3× max | 16 mg | 1/die o 2/die | ev/os | ONCO-008, compressione midollare metastatica: desametasone 16 mg al giorno |
| ONCO-010 | Metilprednisolone | 1-2 mg/kg | 3× max | — | 1/die | ev | ONCO-010, colite da checkpoint inhibitor di grado 3: corticosteroide 1-2 mg/kg al giorno o equivalente |
| ONCO-010 | Prednisone | 1-2 mg/kg | 3× max | — | 1/die | os | ONCO-010, colite da checkpoint inhibitor di grado 3: prednisone 1-2 mg/kg al giorno |
| ONCO-011 | Metilprednisolone | 1000 mg ◆ | 1000 mg | — | 1/die | ev | ONCO-011, miocardite da checkpoint inhibitor: metilprednisolone 1000 mg al giorno EV |
| ONCO-013 | Enoxaparina sodica | 4000 UI ◆ | 3× max | — | 1/die | sc | ONCO-013, chirurgia oncologica maggiore: enoxaparina 4000 UI al giorno, non 2500 |
| ONCO-014 | Aprepitant | 80-125 mg | 3× max | — | 1/die | os | ONCO-014, cisplatino ad alto potenziale emetogeno: aprepitant 125 mg il giorno 1, 80 mg i giorni 2 e 3 |
| ONCO-014 | Desametasone | 8-12 mg | 3× max | — | 1/die | ev/os | ONCO-014, profilassi antiemetica: desametasone 12 mg il giorno 1, 8 mg i giorni 2-4, ridotto del 50% per l'aprepitant |
| PNEUMO-001 | Prednisone | 40 mg ◆ | 3× max | — | 1/die | os | PNEUMO-001, GOLD: prednisone-equivalente 40 mg al giorno per 5 giorni |
| PNEUMO-001 | Salbutamolo | 2,5-5 mg | 10 mg | — | — | inal | PNEUMO-001, GOLD: broncodilatatore a breve durata d'azione, non teofillina |
| PNEUMO-006 | Prednisone | 40-50 mg | 3× max | — | 1/die | os | PNEUMO-006, GINA riacutizzazione moderata: prednisolone 40-50 mg al mattino per 5-7 giorni |
| PNEUMO-024 | Prednisone | 20 mg ◆ | 3× max | — | 1/die | os | PNEUMO-024, sarcoidosi: tabella di dosaggio, inizio 20 mg una volta al giorno |
| PSIC-020 | Lorazepam | 2 mg ◆ | 4 mg | 8 mg | — | ev | PSIC-020, catatonia: lorazepam 2 mg EV come test nell'adulto senza rischio respiratorio |
| PSIC-021 | Lorazepam | 2 mg ◆ | 4 mg | 8 mg | 3/die o 4/die | ev | PSIC-021, catatonia con risposta parziale: seconda dose di 2 mg EV, poi almeno tre somministrazioni al giorno |
| REUMA-001 | Metotrexato | 7,5-25 mg | 3× max | 3,6 mg | settimanale | os/sc | REUMA-001, artrite reumatoide all'esordio: metotrexato settimanale con acido folico |
| REUMA-004 | Idrossiclorochina | 200-400 mg | 3× max | 400 mg | 1/die o 2/die | os | REUMA-004, LES: idrossiclorochina 200 mg |
| REUMA-005 | Prednisone | 40-60 mg | 3× max | — | 1/die | os | REUMA-005, arterite a cellule giganti: prednisone 40-60 mg al giorno subito, senza attendere il referto |
| REUMA-006 | Colchicina | 0,5-1 mg | 3× max | 2 mg | 1/die o 2/die o 3/die | os | REUMA-006, attacco gottoso: colchicina 1 mg in acuto |
| REUMA-011 | Prednisone | 12,5-15 mg | 3× max | — | 1/die | os | REUMA-011, polimialgia reumatica: prednisone 12,5-15 mg al giorno |
| REUMA-012 | Metotrexato | 10 mg ◆ | 3× max | 1,5 mg | settimanale | os/sc | REUMA-012, follow-up di artrite reumatoide: metotrexato 10 mg a settimana, folato il giorno dopo |
| REUMA-014 | Idrossiclorochina | 200-400 mg | 3× max | 400 mg | 1/die o 2/die | os | REUMA-014, LES in gravidanza: idrossiclorochina 200 mg continuata |
| REUMA-015 | Colchicina | 0,5-1 mg | 3× max | 2 mg | 1/die o 2/die o 3/die | os | REUMA-015, CPPD: colchicina o FANS, non allopurinolo |

## Come si aggiunge o si corregge un intervallo

1. **Default del caso**: una riga in `CASE_RANGES` dentro `lib/medications/posology-ranges.ts`,
   con `source` che cita il caso e la frase da cui viene la dose.
2. **Override del singolo caso**: `doseRange` scritto direttamente sulla voce della matrice
   terapeutica nel JSON del caso (`baselineExamFindings.therapyMatrix.indicated[].doseRange`).
   Vince sempre sul default: è la via per l'aggiustamento renale, la dose di carico in emergenza,
   l'anziano fragile o la dose pediatrica.

Nessuna delle due strade tocca lo schema del database: `baselineExamFindings` è già JSON.

## Verifiche eseguite

| Comando | Esito |
| --- | --- |
| `npx tsc --noEmit` | 0 errori |
| `npm test` | 527 test, 527 passati (34 nuovi: parser, valutatore, catalogo) |
| `npx tsx scripts/ci-audit-all-cases.ts` | PASS, 317 file validi, 0 failure |
| `audit:optimal --strict` (327 casi) | Minimo **28,9/30**, nessun caso sotto 28 |

| `npx next build` | Build di produzione completata |

`npm run build` esegue anche `prisma migrate deploy` verso il database: in questa sessione è stato
eseguito il solo `npx next build`, che è la parte di compilazione, senza toccare il database.
