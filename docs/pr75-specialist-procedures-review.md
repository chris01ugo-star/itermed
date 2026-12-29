# PR 75: procedure e attivazioni, audit LABO

Scheda di revisione. I collegamenti clinici sono proposti da un'AI, **da confermare da un medico prima del merge**. Nessuna migrazione, nessun database toccato.

## Cosa cambia

- Nuovo pannello **Procedure e attivazioni** nella scheda dell'esame obiettivo, sotto «Emergenza». È chiuso all'apertura e identico in tutti i casi (tranne Laboratorio, che non ha l'esame obiettivo): non suggerisce la diagnosi.
- Ogni comando usa il registro della PR 69 (`simulationMilestone`, chiave `emergency_<id>`): stesso endpoint, stesso recupero dopo un refresh, orario della prima esecuzione.
- Le killer rules leggono il comando per id, da una tabella unica (`lib/services/procedure-evidence.ts`). Il testo in chat, referto e ricette vale come prima.

## Le 7 procedure censite nella PR 73

| Procedura | Comando | Caso | Effetto sul voto |
|---|---|---|---|
| ERCP | nuovo | GASTRO-008 | Omissione letale (regola già presente) |
| Pericardiocentesi | già presente dalla PR 69 | CAR-D03, ONCO-017 | Omissione letale (regola già presente) |
| Trombectomia meccanica | nuovo | NEURO-001, 003, 004, 005 | Omissione letale (regola già presente). GERIA-015: facoltativa |
| Endoarteriectomia | nuovo | NEURO-009 | **Ora obbligatoria**, non letale: da 29,9 a 29,2 se omessa |
| Toracoscopia | nuovo | ONCO-016 | **Ora obbligatoria**, non letale: da 29,9 a 28,5 se omessa |
| Elettroconvulsivante | nuovo | PSIC-022 | Facoltativa: il copione accetta anche l'augmentazione farmacologica |
| Stent della vena cava | nuovo | ONCO-009 | Facoltativa: il copione dice «valutabile» e il paziente può rifiutare |

## Altri comandi nuovi

| Comando | Regole che sblocca |
|---|---|
| Ossigenoterapia | CAR-M02, CARDIO-012, EMERG-007, PNEUMO-021 |
| Intubazione e ventilazione invasiva | Le stesse, più EMERG-008, 024, INTMED-006, PNEUMO-004 |
| Emodinamica / PCI | CAR-F01, CARDIO-001, 003, EMERG-006 |
| Impianto di pacemaker | CAR-M03 (anche `pacing`, già presente) |
| Cardiochirurgia | CAR-D01, CARDIO-030 |
| Chirurgia vascolare | CARDIO-026, 027 |
| Drenaggio pleurico | EMERG-010 (anche `decompressione-toracica`, già presente); **obbligatorio** in PNEUMO-014 |
| Decompressione midollare, radioterapia urgente | ONCO-008 |
| Chirurgia d'urgenza | INF-013 (anche `sbrigliamento`, già presente) |

CPAP / NIV, cardioversione, pacing, decompressione toracica, pericardiocentesi, controllo dell'emorragia, sbrigliamento, rimozione del catetere, immobilizzazione ed ECLS passano da «Altre procedure urgenti» al nuovo pannello. Gli id non cambiano.

## Da confermare

- **Confermato il 29 dicembre**: le procedure di PNEUMO-014, NEURO-009 e ONCO-016 restano obbligatorie e non letali.
- **PNEUMO-014** non ha una killer rule, come deciso nella PR 71. Il drenaggio è ora un'azione obbligatoria, e ometterlo porta il voto da 29,9 a 29,2.
- **ONCO-008**: prima il comando «Decompressione toracica» sbloccava per errore la decompressione midollare, perché l'id conteneva la stessa parola. Ora no.
- **Consenso**: richiesto prima di ERCP, drenaggio pleurico, toracoscopia, endoarteriectomia, stent della cava, pacemaker, elettroconvulsivante. Non richiesto per la chiamata di una squadra (emodinamica, trombectomia, chirurgia). Una procedura scritta solo a parole non fa scattare il controllo del consenso.
- **Procedure facoltative e controindicate**: le due tabelle qui sotto sono lette dai copioni da un'AI.

## Penalità per le procedure non indicate

Ogni comando registrato riceve un ruolo dal server (`lib/services/procedure-role.ts`): indicata, facoltativa, non indicata, controindicata.

| Ruolo | Pilastro Esami | Pilastro Clinica |
|---|---|---|
| Indicata, facoltativa | 0 | 0 |
| Primo errore, non indicata | −10 | 0 |
| Ogni altra non indicata | −10 | −5 |
| Controindicata | −15 | −10 |
| Tetto per sessione | −60 (2,7/30) | −37 (3,3/30) |

Il tetto totale è **6,0/30**. Coinvolge due pilastri perché Esami, da solo, vale al massimo 4,5/30.

| Procedure incongrue, con il resto perfetto | Voto prima degli audit |
|---|---|
| Nessuna (CAR-M04) | 29,9 |
| 1 non indicata | 29,5 |
| 2 non indicate | 28,5 |
| 3 non indicate | 27,7 |
| 5 non indicate | 25,9 |
| Tutte le 26 procedure | 23,9 |
| 1 controindicata (PNEUMO-004, intubazione) | 28,3 |

- Tra le procedure del pannello è esente **solo l'ossigenoterapia**, salvo che il caso la controindichi (oggi nessun caso lo fa). Del pannello «Emergenza» restano fuori monitor, polso e vie aeree, che non sono atti invasivi. RCP e defibrillazione contano.
- Una procedura **indicata** è quella che il caso già chiede: killer rules, atti salvavita, azioni obbligatorie, percorso.
- Lo stesso comando premuto più volte conta una volta. Un caso senza percorso non viene giudicato.
- La penalità da sola non porta la Clinica sotto 40/100, la soglia che boccia. Per questo, con una Clinica già bassa, può togliere meno di 6 punti. Nel voto reale si aggiunge il giudizio degli audit.
- Gli audit clinico, legale e documentale ricevono **tutte** le procedure eseguite con il ruolo, in testa ai fatti, così restano anche quando il testo viene accorciato. Le istruzioni chiedono di nominare quelle incongrue e di non applicare da sole il tetto da errore critico. L'effetto sulle risposte del modello non è stato provato con chiamate reali.
- Il referto ha una scheda «Procedure e attivazioni» nella matrice clinica, anche nel referto condiviso. Le procedure incongrue compaiono anche nel commento del pilastro Esami, nel debrief e nella cascata del punteggio. I referti già salvati non cambiano.

**Facoltative** (nessuna penalità):

| Procedura | Casi |
|---|---|
| CPAP / NIV | EMERG-006, EMERG-011, INF-019, INTMED-023, PNEUMO-007, PNEUMO-012 |
| Cardiochirurgia | CAR-D03, CARDIO-029, EMERG-009, INF-024, INTMED-015, ONCO-017, PNEUMO-017 |
| Cardioversione | CARDIO-008, CARDIO-009 |
| Centro ECLS | EMERG-009, EMERG-020, EMERG-022, INTMED-015, PNEUMO-021 |
| Chirurgia d'urgenza | CAR-D01, CAR-D03, CARDIO-026, CARDIO-030, EMERG-018, GASTRO-008, GASTRO-014, GASTRO-018, GASTRO-020, ONCO-008, REUMA-002 |
| Chirurgia vascolare | CAR-D01, CARDIO-025, CARDIO-030, EMERG-018, NEURO-009 |
| Drenaggio pleurico | ONCO-016, PNEUMO-015 |
| Emodinamica / PCI | CAR-M01, CARDIO-002, CARDIO-015, EMERG-022 |
| Immobilizzazione spinale | EMERG-017, EMERG-018, EMERG-019 |
| Impianto di pacemaker | CAR-D02, CARDIO-018 |
| Intubazione e ventilazione invasiva | EMERG-006, EMERG-011, EMERG-013, EMERG-016, EMERG-018, EMERG-019, EMERG-020, EMERG-022, EMERG-023, GASTRO-005, INF-019, INTMED-023, NEURO-025, PNEUMO-007, PNEUMO-010, PSIC-010 |
| Pacing | CAR-D04, CARDIO-018 |
| Radioterapia urgente | ONCO-009, ONCO-015, ONCO-016 |
| Rimozione del catetere venoso | GERIA-018, INF-007, INTMED-013, INTMED-014 |
| Sbrigliamento chirurgico | GASTRO-020, REUMA-002 |
| Stent della vena cava | ONCO-009 |
| Terapia elettroconvulsivante | PSIC-022 |
| Toracoscopia | PNEUMO-014, PNEUMO-015 |
| Trombectomia meccanica | GERIA-015, NEURO-006 |

Il pannello non ha un comando per il catetere vescicale: per questo «Rimozione del catetere venoso» è tollerata nei quattro casi con catetere urinario.

**Controindicate**: CPAP/NIV in CAR-D03 (tamponamento), RCP in EMERG-018 (emorragia con polso presente), defibrillazione in EMERG-020 (PEA, già nel caso), intubazione in PNEUMO-004, GERIA-024 e ONCO-023 (volontà del paziente).

## Audit LABO, sola lettura

**Decisione del 29 dicembre**: i 26 casi restano. Lo script è in `scripts/archive/sync-lab-gold-cases.ts` e si ferma prima di leggere le credenziali; in testa c'è l'elenco di ciò che conviene recuperare. Non è mai stato eseguito. Il database di produzione non è stato consultato: il confronto è sul repository.

| | 26 casi attuali (LABO-001…026) | Casi dello script (LABO-V2-01…25) |
|---|---|---|
| Numero | 26 | **25**, non 10 |
| Difficoltà | 26 difficili | 5 facili, 10 medi, 10 difficili |
| Formato | Chat, esami, albero decisionale | Banco LIS: ispezione, disposizione per analita, reflex, telefonata con read-back; immagini in 8 casi |
| Fonti | Citazioni da documenti della knowledge base | Una sola citazione generica SIBioC, uguale in tutti |
| Revisione PR 73 e 74 | Sì | No |
| Audit su 327 casi | Compresi | Esclusi: hanno solo i test del banco |
| Apertura | Sì | **No, oggi**: mancano i file in `knowledge_base`, l'avvio risponde «Case not found» |

- **Si perde sostituendo**: revisione, fonti citate e temi assenti nei 25, come sierologia COVID, screening HIV, LDL e vitamina D.
- **Si guadagna**: il banco LIS, la gradazione di difficoltà e temi nuovi, come reazione trasfusionale, liquor, gruppo sanguigno, controllo di qualità, tossicologia e leucemia promielocitica.
- **Rischio dello script oggi**: nasconderebbe i 26 e attiverebbe 25 casi che non si aprono. Inoltre `ensureRegisteredCaseInDb` riattiva un caso LABO ogni volta che viene avviato.
- **Raccomandazione accolta**: tenere i 26 e archiviare lo script, conservando `laboratory-gold-cases.ts`. I temi nuovi dei 25 si possono portare nel catalogo in una PR dedicata, con file, fonti e revisione.

## Verifiche

| Controllo | Esito |
|---|---|
| `npx tsc --noEmit` | 0 errori |
| `npm test` | 493 su 493 (446 su `main`, 47 nuovi) |
| `ci-audit-all-cases.ts` | superato, 0 errori |
| Voto massimo su 327 casi | minimo 28,9/30, nessun caso cambiato rispetto a `main` |
