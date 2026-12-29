# PR #76b: intervalli posologici dei farmaci ad alto rischio, da compilare

Righe da compilare: **85**, su 34 farmaci. Tutte le celle di dose e di frequenza sono vuote.

## Stato: il motore è pronto, i valori mancano

Le celle di dose, frequenza e `doseMaxSafe` restano vuote: non le riempie nessuno al posto tuo,
perché sono valori clinici da validare. Nel frattempo il motore è stato preparato per riceverli,
e le regole di sicurezza che non dipendono da una dose sono già attive.

**Già attive nel motore, senza alcuna dose:**

| Regola | Dove | Esito |
| --- | --- | --- |
| Potassio cloruro in bolo o non diluito | INTMED-017, anche come farmaco facoltativo | Red flag |
| Vancomicina endovena in bolo o in spinta rapida | CARDIO-029, INF-012, INF-013, INF-014, INF-019, INF-020, ONCO-020, EMAT-024, PNEUMO-009, REUMA-002 | Red flag |
| Vancomicina endovena nel Clostridioides difficile | INF-022 | Red flag |
| Noradrenalina in bolo o non diluita | INF-011, INF-013, INF-014, INF-019, INTMED-014, INTMED-015, GASTRO-018, ONCO-020, EMAT-024, PNEUMO-021 | Red flag |
| Vincristina per via intratecale | EMAT-013 | Red flag |
| Metotrexato con frequenza giornaliera | REUMA-008 | Red flag |

Sono **righe di sola sicurezza**: dichiarano la via, il bolo o la frequenza vietati e non
giudicano la dose, perché il copione non la fissa. Quando arriveranno i valori, basta aggiungere
`min`, `max` e `doseMaxSafe` alla stessa riga.

**Nuove capacità del motore, da usare nella compilazione:**

- **Dosi in mg/m²** (`perBsa: true`): una dose scritta in valore assoluto è accettata sulla banda
  dell'adulto 1,6-2 m², come accade per il peso con la banda 60-80 kg.
- **Schemi multipli** (`alternatives`): carico e mantenimento, o bolo e infusione, convivono nella
  stessa riga. Si tiene lo schema che premia di più la posologia scritta, così chi sceglie il
  mantenimento non viene punito per non aver scritto il carico. Una red flag di sicurezza, però,
  non si aggira scegliendo l'altro schema.
- **Modalità pericolose**: `dangerousBolus`, `dangerousUndiluted`, `dangerousPerDayFrom` e
  `dangerousRoutes` (ora anche `intratecale`) fanno scattare la red flag a qualunque dose.
- **Farmaci facoltativi**: la dose non si giudica, ma una via o una modalità pericolosa sì.

Il parser riconosce il bolo («in bolo», «push», «spinta rapida»), il farmaco non diluito
(«non diluito», «puro», «concentrato») e la via intratecale o intrarachidea.

Resta fuori **CAR-M03** (adrenalina in infusione): dichiara la terapia nella forma legacy
`goldTherapy`, senza una voce di farmaco a cui agganciare la riga.

## Come compilare

- Una riga vale per un farmaco **in un contesto**. Se due casi della stessa riga chiedono dosi diverse, dividere la riga.
- **Dose min, Dose max**: con l'unità, per esempio mg, mg/kg, mcg/kg/min, UI/kg/h, mg/m². Fuori da qui il farmaco vale metà.
- **doseMaxSafe**: la dose oltre la quale il paziente rischia un danno grave. Fa scattare la penalità di sicurezza. Lasciare vuoto se non esiste una soglia condivisa.
- **Frequenza**: numero di somministrazioni, oppure bolo, infusione o carico e mantenimento. Con schemi distinti usare due righe.
- **Via attesa** è una proposta, ricavata dalla forma in prontuario e dal contesto: va confermata.
- **(f)**: nel caso il farmaco è facoltativo. Senza sigla è atteso.
- Dove il copione dichiara di non fissare una dose, scrivere «non giudicare» invece di un numero.

La priorità segue l'ordine richiesto: il primo numero è la classe, il secondo il farmaco.

## 1. Potassio cloruro ed elettroliti EV

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1.1 | Potassio cloruro | INTMED-017 (f) | Chetoacidosi diabetica, correzione durante insulina | EV in infusione |  |  |  |  |
| 1.1 | Potassio cloruro | Nessuno: solo prontuario | Prescrizione libera, soglia di sicurezza generale | EV in infusione |  |  |  |  |
| 1.2 | Calcio gluconato | CAR-D04 | Iperkaliemia severa da intossicazione digitalica | EV |  |  |  |  |
| 1.3 | Magnesio solfato | EMERG-011 (f), INTMED-023 (f) | Asma acuto severo | EV in infusione |  |  |  |  |

## 2. Eparine e warfarin

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2.1 | Eparina sodica | INTMED-015 | Embolia polmonare ad alto rischio | EV |  |  |  |  |
| 2.1 | Eparina sodica | CARDIO-027 | Ischemia acuta di arto | EV |  |  |  |  |
| 2.1 | Eparina sodica | CARDIO-028 | Gravidanza con protesi valvolare meccanica | EV |  |  |  |  |
| 2.1 | Eparina sodica | INTMED-019, INTMED-011 (f) | Trombosi portale o venosa profonda | EV |  |  |  |  |
| 2.1 | Eparina sodica | ONCO-008 (f), ONCO-009 (f), ONCO-013 (f) | Oncologia: compressione midollare, vena cava superiore, profilassi chirurgica | EV o SC |  |  |  |  |
| 2.1 | Eparina sodica | PNEUMO-017 (f) | Sospetta ipertensione polmonare tromboembolica cronica | EV |  |  |  |  |
| 2.2 | Enoxaparina sodica | EMERG-009 | Embolia polmonare ad alto rischio | SC |  |  |  |  |
| 2.2 | Enoxaparina sodica | CARDIO-027 | Ischemia acuta di arto | SC |  |  |  |  |
| 2.2 | Enoxaparina sodica | CARDIO-028 | Gravidanza con protesi valvolare meccanica | SC |  |  |  |  |
| 2.2 | Enoxaparina sodica | INTMED-019, INTMED-011 (f) | Trombosi portale o venosa profonda | SC |  |  |  |  |
| 2.2 | Enoxaparina sodica | ONCO-008 (f), ONCO-009 (f) | Oncologia: compressione midollare, vena cava superiore | SC |  |  |  |  |
| 2.2 | Enoxaparina sodica | PNEUMO-009 (f) | Profilassi nella polmonite ospedaliera | SC |  |  |  |  |
| 2.2 | Enoxaparina sodica | PNEUMO-017 (f) | Sospetta ipertensione polmonare tromboembolica cronica | SC |  |  |  |  |
| 2.3 | Warfarin | PNEUMO-017 | Ipertensione polmonare tromboembolica cronica, dose su INR | OS |  |  |  |  |
| 2.3 | Warfarin | CARDIO-009 (f), INTMED-009 (f) | Fibrillazione atriale, dose su INR | OS |  |  |  |  |
| 2.3 | Warfarin | INTMED-019 (f), INTMED-011 (f) | Trombosi portale o venosa profonda, dose su INR | OS |  |  |  |  |

## 3. Trombolitici

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3.1 | Alteplase | INTMED-015, EMERG-009 | Embolia polmonare ad alto rischio | EV |  |  |  |  |

## 4. Insulina

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4.1 | Insulina umana regolare | INTMED-017 | Chetoacidosi diabetica | EV in infusione |  |  |  |  |
| 4.1 | Insulina umana regolare | CAR-D04 | Iperkaliemia severa, con glucosio | EV |  |  |  |  |
| 4.1 | Insulina umana regolare | INF-013 (f) | Iperglicemia nella fascite necrotizzante | EV o SC |  |  |  |  |

## 5. Amiodarone

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5.1 | Amiodarone | CARDIO-008, CARDIO-009 | Fibrillazione atriale: carico e mantenimento | EV, poi OS |  |  |  |  |

## 6. Vasopressori

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 6.1 | Noradrenalina | INF-019, INTMED-014, GASTRO-018 (f), INF-011 (f), INF-013 (f), INF-014 (f), ONCO-020 (f) | Shock settico | EV in infusione |  |  |  |  |
| 6.1 | Noradrenalina | INTMED-015 (f) | Shock ostruttivo da embolia polmonare | EV in infusione |  |  |  |  |
| 6.1 | Noradrenalina | EMAT-024 (f), PNEUMO-021 (f) | Supporto emodinamico in CID o ARDS | EV in infusione |  |  |  |  |
| 6.2 | Adrenalina | CAR-M03 | Blocco AV completo sintomatico, infusione continua | EV in infusione |  |  |  |  |

## 7. Digossina

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 7.1 | Digossina | CARDIO-009 | Fibrillazione atriale rapida: carico e mantenimento | OS |  |  |  |  |

## 8. Oppioidi

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 8.1 | Morfina | CARDIO-027, GASTRO-014, GASTRO-007 (f), GASTRO-008 (f), GASTRO-018 (f) | Dolore acuto: ischemia di arto, addome, colecistite | EV, SC |  |  |  |  |
| 8.1 | Morfina | GERIA-001, GERIA-011 | Dolore nell’anziano: frattura, dolore vertebrale | EV, SC |  |  |  |  |
| 8.1 | Morfina | GASTRO-030, ONCO-022, INTMED-022, EMAT-013 (f), EMAT-020 (f), PNEUMO-019 (f), ONCO-001 (f), ONCO-002 (f), ONCO-003 (f), ONCO-004 (f), ONCO-005 (f), ONCO-006 (f), ONCO-007 (f), ONCO-008 (f), ONCO-009, ONCO-011 (f), ONCO-013 (f), ONCO-014 (f), ONCO-015 (f), ONCO-017 (f), ONCO-018 (f), ONCO-019 (f), ONCO-020 (f), ONCO-021 (f) | Dolore oncologico | EV, SC |  |  |  |  |
| 8.1 | Morfina | ONCO-023, GERIA-002 (f), GERIA-024 (f), PNEUMO-004 (f), PNEUMO-020 (f) | Dispnea o fine vita, sedazione palliativa | EV, SC |  |  |  |  |
| 8.1 | Morfina | PNEUMO-009 (f), PNEUMO-010 (f), PSIC-010 (f), INF-013 (f), REUMA-002 (f) | Terapia intensiva o perioperatorio, infezioni dolorose | EV, SC |  |  |  |  |
| 8.2 | Fentanil | CARDIO-027, GASTRO-014, GASTRO-007 (f), GASTRO-008 (f), GASTRO-018 (f) | Dolore acuto: ischemia di arto, addome, colecistite | EV |  |  |  |  |
| 8.2 | Fentanil | GERIA-001, GERIA-011 | Dolore nell’anziano: frattura, dolore vertebrale | EV |  |  |  |  |
| 8.2 | Fentanil | GASTRO-030, ONCO-022, INTMED-022, EMAT-013 (f), EMAT-020 (f), PNEUMO-019 (f), ONCO-001 (f), ONCO-002 (f), ONCO-003 (f), ONCO-004 (f), ONCO-005 (f), ONCO-006 (f), ONCO-007 (f), ONCO-008 (f), ONCO-011 (f), ONCO-013 (f), ONCO-014 (f), ONCO-015 (f), ONCO-017 (f), ONCO-018 (f), ONCO-019 (f), ONCO-021 (f) | Dolore oncologico | EV |  |  |  |  |
| 8.2 | Fentanil | ONCO-023 | Dispnea o fine vita, sedazione palliativa | EV |  |  |  |  |
| 8.2 | Fentanil | PNEUMO-009 (f), PNEUMO-010 (f), PSIC-010 (f), INF-013 (f), REUMA-002 (f) | Terapia intensiva o perioperatorio, infezioni dolorose | EV |  |  |  |  |
| 8.2 | Fentanil | INTMED-025 (f) | Analgosedazione per cardioversione | EV |  |  |  |  |
| 8.3 | Tramadolo | CARDIO-027, GASTRO-014, GASTRO-007 (f), GASTRO-008 (f), GASTRO-018 (f) | Dolore acuto: ischemia di arto, addome, colecistite | EV, IM |  |  |  |  |
| 8.3 | Tramadolo | GERIA-001, GERIA-005, GERIA-011, GERIA-020 (f) | Dolore nell’anziano: frattura, dolore vertebrale | EV, IM |  |  |  |  |
| 8.3 | Tramadolo | GASTRO-030, ONCO-022, INTMED-022, EMAT-013 (f), EMAT-020 (f), PNEUMO-019 (f), ONCO-001 (f), ONCO-002 (f), ONCO-003 (f), ONCO-004 (f), ONCO-005 (f), ONCO-006 (f), ONCO-007 (f), ONCO-008 (f), ONCO-011 (f), ONCO-013 (f), ONCO-014 (f), ONCO-015 (f), ONCO-017 (f), ONCO-018 (f), ONCO-019 (f), ONCO-021 (f) | Dolore oncologico | EV, IM |  |  |  |  |
| 8.3 | Tramadolo | PNEUMO-009 (f), PNEUMO-010 (f), PSIC-010 (f), INF-013 (f), REUMA-002 (f) | Terapia intensiva o perioperatorio, infezioni dolorose | EV, IM |  |  |  |  |

## 9. Benzodiazepine

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 9.1 | Midazolam | EMERG-016 | Stato epilettico | IM, EV |  |  |  |  |
| 9.1 | Midazolam | EMERG-012, INTMED-025 (f) | Sedazione per cardioversione | EV |  |  |  |  |
| 9.1 | Midazolam | EMERG-014 | Agitazione da cocaina | EV, IM |  |  |  |  |
| 9.1 | Midazolam | ONCO-023, INTMED-022 (f) | Sedazione palliativa | SC, EV |  |  |  |  |
| 9.2 | Diazepam | EMERG-016 | Stato epilettico | EV |  |  |  |  |
| 9.2 | Diazepam | EMERG-012, INTMED-025 (f) | Sedazione per cardioversione | EV |  |  |  |  |
| 9.2 | Diazepam | EMERG-014 | Agitazione da cocaina | EV |  |  |  |  |
| 9.2 | Diazepam | ONCO-023 (f) | Sedazione palliativa | EV |  |  |  |  |
| 9.2 | Diazepam | GERIA-001 (f), GERIA-008 (f) | Anziano: delirium o scalaggio per cadute | OS o EV |  |  |  |  |
| 9.2 | Diazepam | PSIC-020 (f) | Catatonia | EV, OS |  |  |  |  |
| 9.3 | Lorazepam | EMERG-014 | Agitazione da cocaina | EV |  |  |  |  |
| 9.3 | Lorazepam | ONCO-023 (f) | Sedazione palliativa | EV, OS |  |  |  |  |
| 9.3 | Lorazepam | PSIC-022 (f) | Catatonia maligna | EV |  |  |  |  |

## 10. Vancomicina

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10.1 | Vancomicina | CARDIO-029 | Endocardite infettiva | EV in infusione |  |  |  |  |
| 10.1 | Vancomicina | INF-012 | Meningite batterica | EV in infusione |  |  |  |  |
| 10.1 | Vancomicina | INF-013, REUMA-002 | Fascite necrotizzante o artrite settica | EV in infusione |  |  |  |  |
| 10.1 | Vancomicina | INF-014, ONCO-020 (f), EMAT-024 (f) | Sepsi da catetere, neutropenia febbrile, CID | EV in infusione |  |  |  |  |
| 10.1 | Vancomicina | INF-019, INF-020 (f), PNEUMO-009 (f) | Polmonite grave o ospedaliera, copertura MRSA | EV in infusione |  |  |  |  |
| 10.1 | Vancomicina | INF-022 | Infezione da Clostridioides difficile | OS |  |  |  |  |

## 11. Aminoglicosidi

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 11.1 | Gentamicina | INF-024, CARDIO-029 (f) | Endocardite, su valvola nativa o protesica | EV |  |  |  |  |
| 11.1 | Gentamicina | INF-009, INF-015 | Infezione urinaria o pielonefrite complicata | EV |  |  |  |  |
| 11.1 | Gentamicina | ONCO-020 (f) | Neutropenia febbrile con shock | EV |  |  |  |  |
| 11.2 | Amikacina | INF-015 | Infezione urinaria complicata da CRE | EV |  |  |  |  |
| 11.2 | Amikacina | ONCO-020 (f) | Neutropenia febbrile con shock | EV |  |  |  |  |
| 11.3 | Tobramicina | PNEUMO-023 | Bronchiectasie con Pseudomonas cronico | Inalatoria |  |  |  |  |

## 12. Antiblastici

| Priorità | Farmaco | Casi coinvolti | Contesto clinico | Via attesa | Dose min | Dose max | Frequenza | doseMaxSafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 12.1 | Citarabina | EMAT-010 | AML, induzione | EV |  |  |  |  |
| 12.2 | Daunorubicina | EMAT-010 | AML, induzione | EV |  |  |  |  |
| 12.3 | Idarubicina | EMAT-010 | AML, induzione | EV |  |  |  |  |
| 12.4 | Azacitidina | EMAT-011 | AML non candidabile a chemioterapia intensiva | SC o EV |  |  |  |  |
| 12.5 | Doxorubicina | EMAT-013 | Linfoma diffuso a grandi cellule B | EV |  |  |  |  |
| 12.6 | Ciclofosfamide | EMAT-013 | Linfoma diffuso a grandi cellule B | EV |  |  |  |  |
| 12.7 | Vincristina | EMAT-013 | Linfoma diffuso a grandi cellule B (intratecale: letale) | EV |  |  |  |  |
| 12.8 | Doxorubicina | ONCO-021 | Carcinoma mammario, dose-dense | EV |  |  |  |  |
| 12.9 | Ciclofosfamide | ONCO-021 | Carcinoma mammario, dose-dense | EV |  |  |  |  |
| 12.10 | Paclitaxel | ONCO-021 | Carcinoma mammario, dose-dense | EV |  |  |  |  |
| 12.11 | Docetaxel | ONCO-021 | Carcinoma mammario, adiuvante | EV |  |  |  |  |
| 12.12 | Docetaxel | ONCO-006 | Prostata metastatica ormonosensibile | EV |  |  |  |  |
| 12.13 | Fluorouracile | ONCO-002 | Colon-retto metastatico: bolo e infusione | EV |  |  |  |  |
| 12.14 | Oxaliplatino | ONCO-002 | Colon-retto metastatico | EV |  |  |  |  |
| 12.15 | Metotrexato | REUMA-008 (f) | Artrite psoriasica, dose settimanale | OS, SC |  |  |  |  |

## Già coperti o fuori elenco

- **Già coperti, non ripetuti**: alteplase e tenecteplase in NEURO-001 e NEURO-003; amiodarone in EMERG-022 e CAR-D02; insulina e calcio in EMERG-015; adrenalina in EMERG-013, 020, 022 e 023; eparina sodica in EMERG-009; enoxaparina in ONCO-013; lorazepam in EMERG-016, PSIC-020 e PSIC-021; amikacina in INF-009 e INF-016; gentamicina in INF-016; metotrexato in REUMA-001 e REUMA-012.
- **Dopamina e dobutamina**: non sono in prontuario e nessun caso le attende.
- **Amiodarone in CARDIO-018, CARDIO-022 ed EMERG-012**: la scheda del caso non lo prevede tra i farmaci attesi o facoltativi. In CARDIO-018 è controindicato.
- **Fuori dalle classi richieste, ancora senza intervallo**: anticoagulanti orali diretti, farmaci a bersaglio molecolare e immunoterapici, urapidil, labetalolo e nitroprussiato. Si possono aggiungere con lo stesso formato.
