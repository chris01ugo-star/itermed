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
| Trombectomia meccanica | nuovo | NEURO-001, 003, 004, 005 | Omissione letale (regola già presente). GERIA-015: solo registrata |
| Endoarteriectomia | nuovo | NEURO-009 | **Ora obbligatoria**, non letale: da 29,9 a 29,2 se omessa |
| Toracoscopia | nuovo | ONCO-016 | **Ora obbligatoria**, non letale: da 29,9 a 28,5 se omessa |
| Elettroconvulsivante | nuovo | PSIC-022 | Solo registrata: il copione accetta anche l'augmentazione farmacologica |
| Stent della vena cava | nuovo | ONCO-009 | Solo registrata: il copione dice «valutabile» e il paziente può rifiutare |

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

- **PNEUMO-014** non ha una killer rule: la PR 71 aveva scelto l'omissione non letale nel paziente stabile. L'ho mantenuta. Il drenaggio è ora un'azione obbligatoria, e ometterlo porta il voto da 29,9 a 29,2.
- **ONCO-008**: prima il comando «Decompressione toracica» sbloccava per errore la decompressione midollare, perché l'id conteneva la stessa parola. Ora no.
- **Consenso**: richiesto prima di ERCP, drenaggio pleurico, toracoscopia, endoarteriectomia, stent della cava, pacemaker, elettroconvulsivante. Non richiesto per la chiamata di una squadra (emodinamica, trombectomia, chirurgia). Una procedura scritta solo a parole non fa scattare il controllo del consenso.
- **Limite**: le procedure non hanno un costo, e premerne una non indicata non toglie punti nel calcolo deterministico. Esempio: attivare l'emodinamica in CAR-M04 (pericardite) lascia 29,9. Restano nel tracciato letto dall'audit.

## Audit LABO, sola lettura

`sync-lab-gold-cases.ts` non è stato eseguito né modificato. Il database di produzione non è stato consultato: il confronto è sul repository.

| | 26 casi attuali (LABO-001…026) | Casi dello script (LABO-V2-01…25) |
|---|---|---|
| Numero | 26 | **25**, non 10 |
| Difficoltà | 26 difficili | 5 facili, 10 medi, 10 difficili |
| Formato | Chat, esami, albero decisionale | Banco LIS: ispezione, disposizione per analita, reflex, telefonata con read-back; immagini in 7 casi |
| Fonti | Citazioni da documenti della knowledge base | Una sola citazione generica SIBioC, uguale in tutti |
| Revisione PR 73 e 74 | Sì | No |
| Audit su 327 casi | Compresi | Esclusi: hanno solo i test del banco |
| Apertura | Sì | **No, oggi**: mancano i file in `knowledge_base`, l'avvio risponde «Case not found» |

- **Si perde sostituendo**: revisione, fonti citate e temi assenti nei 25, come sierologia COVID, screening HIV, LDL e vitamina D.
- **Si guadagna**: il banco LIS, la gradazione di difficoltà e temi nuovi, come reazione trasfusionale, liquor, gruppo sanguigno, controllo di qualità, tossicologia e leucemia promielocitica.
- **Rischio dello script oggi**: nasconderebbe i 26 e attiverebbe 25 casi che non si aprono. Inoltre `ensureRegisteredCaseInDb` riattiva un caso LABO ogni volta che viene avviato.
- **Raccomandazione**: tenere i 26 e archiviare lo script, conservando `laboratory-gold-cases.ts`. I temi nuovi dei 25 si possono portare nel catalogo in una PR dedicata, con file, fonti e revisione.

## Verifiche

| Controllo | Esito |
|---|---|
| `npx tsc --noEmit` | 0 errori |
| `npm test` | 477 su 477 (446 prima, 31 nuovi) |
| `ci-audit-all-cases.ts` | superato, 0 errori |
| Voto massimo su 327 casi | minimo 28,9/30, nessun caso cambiato rispetto a `main` |
