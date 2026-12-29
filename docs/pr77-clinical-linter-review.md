# PR #77: linter clinico, calibrazione LLM e casi corretti

Nessuna migrazione del database. Nessun intervallo posologico modificato.

## Linter

`npm run lint:clinical` confronta le parti di ogni caso fra loro, senza LLM e senza database. In CI è bloccante.
Prima passata sui 327 casi: 73 segnalazioni. Ora: 0, con 33 eccezioni motivate in `REVIEWED_REPEAT_EXAMS`.
Un'eccezione che non serve più diventa a sua volta un errore.

| Controllo | Prima passata | Esito |
| --- | --- | --- |
| Allergie contro terapia attesa, con classi cross-reattive | 0 | nessuna incoerenza |
| Allergia scritta nel testo ma non nel profilo | 0 | nessuna incoerenza |
| Parametri scritti nel testo o nei referti | 0 | nessuna incoerenza |
| Frequenza del tracciato | 4 | 4 corrette |
| Segni clinici contro parametri | 3 | 2 corrette, 1 falso positivo |
| Referto contro esame obiettivo | 1 | corretta |
| Esame obbligatorio già refertato nel testo | 58 | 25 resi facoltativi, 1 testo corretto, 30 eccezioni, 2 falsi positivi |
| Tariffa al posto del risultato (regola aggiunta dopo) | 24 casi | valori scritti, tabella sotto |
| Budget contro esami e terapia attesa | 1 | risolta rendendo facoltativa la TC già nota |
| Killer rules non soddisfacibili | 0 | nessuna incoerenza |
| Killer rule contro terapia attesa | 1 | falso positivo (Fab antidigossina) |
| Tabelle delle procedure con voci orfane | 0 | nessuna incoerenza |
| Rifiuto dell'intubazione, testo contro tabella | 5 | 2 corrette, 3 falsi positivi |

## Correzioni ai casi

| Caso | Correzione |
| --- | --- |
| GERIA-024 | «Niente intubazione» è ora scritto nella pianificazione condivisa, in descrizione, anamnesi, nodi e scudo legale |
| INTMED-006 | Le DAT rifiutano l'intubazione: ora il comando è controindicato, come in PNEUMO-004 |
| CARDIO-009 | FC nei parametri 120 → 132, come il tracciato |
| CARDIO-022 | FC nei parametri 120 → 168, come il tracciato; polso «regolare» nella tachicardia ventricolare monomorfa |
| CARDIO-021 | FC basale nel tracciato 88 → 110, come i parametri |
| CARDIO-023 | FC nel tracciato 68 → 85, come i parametri |
| CARDIO-013 | Tolta la «tachicardia» con FC 90 |
| LABO-014 | Temperatura 36,5 → 38,2 in un paziente con febbre da due giorni |
| GASTRO-022 | Ittero sclerale e cutaneo nell'esame obiettivo: bilirubina 3,4 mg/dL e titolo lo descrivono |
| ONCO-012 | Tolto il risultato dell'ecocardiogramma dal testo iniziale: il caso chiede di farlo |

Dalle incoerenze annotate nelle PR #71, #72 e #73, corrette quelle con una sola lettura possibile:

| Caso | Correzione |
| --- | --- |
| ONCO-001 | Il nodo 4 parla ora di L858R, come il referto |
| ONCO-014 | L'aprepitant inibisce CYP3A4 e induce CYP2C9 |
| GASTRO-019 | «Bacilli Gram-negativi»: mancava una parola. Coerente con la peritonite spontanea e con il ceftriaxone atteso |

### Esami resi facoltativi

Il risultato era già nel testo iniziale. Farli non costa punti, non farli nemmeno.

| Esame | Casi |
| --- | --- |
| MMSE | GERIA-006, GERIA-007, GERIA-012, GERIA-016 |
| Creatinina | INTMED-003, INTMED-020 |
| Lattati | INTMED-014, EMERG-021 |
| Radiografia | INTMED-024, PNEUMO-008, REUMA-007, REUMA-015 |
| ECG | EMERG-006, EMERG-007, NEURO-007, NEURO-008 |
| Emogas | EMERG-015 |
| TC | NEURO-001, NEURO-006, PNEUMO-023 |
| Doppler carotideo | NEURO-007, NEURO-009 |
| Calcemia, spirometria, ecocardiogramma, VES | ONCO-007, PNEUMO-003, PNEUMO-016, REUMA-011 |

In NEURO-007 resta obbligatorio l'NIHSS al letto, altrimenti il caso non avrebbe atti attesi.
EMERG-021 non era tra le 73 segnalazioni: la soluzione stessa dice «lattati già noti».

## Valori di laboratorio in Ematologia: proposta da validare

Il referto riportava la voce di listino. I valori sono scritti per il simulatore, coerenti con testo, midollo e parametri di ogni caso.
In EMAT-024 anche il D-dimero, obbligatorio, aveva solo la tariffa: ora è 8.600 ng/mL FEU. Lo score ISTH risulta 8 (CID manifesta da 5).

| Caso | Emocromo | PT / aPTT |
| --- | --- | --- |
| EMAT-001 | Hb 12,9 g/dL, MCV 88 fL, leucociti 148.000/mmc (neutrofili 58%, mielociti e metamielociti 26%, linfociti 4%, monociti 2%, eosinofili 3%, basofili 6%, blasti 1%), piastrine 520.000/mmc. Leucocitosi con spostamento a sinistra e basofilia. | PT 12,1 s, INR 1,0, aPTT 29 s. |
| EMAT-002 | Hb 12,3 g/dL, MCV 94 fL, leucociti 5.600/mmc (neutrofili 60%, linfociti 29%, monociti 7%, eosinofili 3%, basofili 1%), piastrine 212.000/mmc. Risposta ematologica completa, nessuna cellula immatura. | – |
| EMAT-003 | Hb 12,4 g/dL, MCV 95 fL, leucociti 9.800/mmc (neutrofili 66%, linfociti 20%, monociti 7%, eosinofili 3%, basofili 4%), piastrine 395.000/mmc. Lieve anemia e basofilia, nessun blasto circolante. | – |
| EMAT-004 | Hb 12,1 g/dL, MCV 93 fL, leucociti 18.600/mmc (neutrofili 68%, mielociti e metamielociti 8%, linfociti 12%, monociti 4%, eosinofili 3%, basofili 5%), piastrine 468.000/mmc. Leucocitosi con basofilia, nessun blasto circolante. | – |
| EMAT-005 | Hb 12,1 g/dL, MCV 90 fL, leucociti 7.400/mmc (neutrofili 66%, linfociti 25%, monociti 7%, eosinofili 1%, basofili 1%), piastrine 236.000/mmc. Risposta ematologica completa conservata. | – |
| EMAT-006 | Hb 14,2 g/dL, MCV 92 fL, leucociti 5.900/mmc (neutrofili 58%, linfociti 31%, monociti 7%, eosinofili 3%, basofili 1%), piastrine 228.000/mmc. Nessuna cellula immatura. | – |
| EMAT-007 | Hb 8,4 g/dL, MCV 98 fL, leucociti 2.100/mmc (neutrofili 28%, linfociti 58%, monociti 4%, blasti 10%), piastrine 42.000/mmc. Pancitopenia con blasti circolanti. | PT 12,8 s, INR 1,1, aPTT 31 s. |
| EMAT-008 | Hb 8,9 g/dL, MCV 94 fL, leucociti 6.800/mmc (neutrofili 48%, linfociti 30%, monociti 9%, eosinofili 4%, basofili 2%, blasti 7%), piastrine 58.000/mmc. Anemia e piastrinopenia con blasti circolanti. | PT 12,6 s, INR 1,1, aPTT 30 s. |
| EMAT-009 | Hb 10,2 g/dL, MCV 90 fL, leucociti 92.000/mmc (neutrofili 46%, mielociti e metamielociti 24%, linfociti 7%, monociti 3%, eosinofili 3%, basofili 9%, blasti 8%), piastrine 640.000/mmc. Leucocitosi con spostamento a sinistra, basofilia e blasti circolanti. | PT 12,9 s, INR 1,1, aPTT 32 s. |
| EMAT-010 | Hb 9,1 g/dL, MCV 95 fL, leucociti 38.500/mmc (neutrofili 26%, linfociti 22%, monociti 16%, eosinofili 1%, basofili 1%, blasti 34%), piastrine 51.000/mmc. Leucocitosi con blasti circolanti, anemia e piastrinopenia. | PT 12,9 s, INR 1,1, aPTT 31 s. |
| EMAT-011 | Hb 8,2 g/dL, MCV 101 fL, leucociti 3.200/mmc (neutrofili 24%, linfociti 46%, monociti 12%, blasti 18%), piastrine 36.000/mmc. Pancitopenia con blasti circolanti. | PT 12,7 s, INR 1,1, aPTT 33 s. |
| EMAT-012 | Hb 8,7 g/dL, MCV 89 fL, leucociti 24.600/mmc (neutrofili 12%, linfociti 22%, monociti 4%, blasti 62%), piastrine 48.000/mmc. Leucocitosi con blasti circolanti da tipizzare, anemia e piastrinopenia. | PT 12,5 s, INR 1,1, aPTT 30 s. |
| EMAT-013 | Hb 11,6 g/dL, MCV 84 fL, leucociti 7.800/mmc (neutrofili 72%, linfociti 14%, monociti 10%, eosinofili 3%, basofili 1%), piastrine 318.000/mmc. Lieve anemia, nessuna cellula linfomatosa circolante. | – |
| EMAT-014 | Hb 13,4 g/dL, MCV 91 fL, leucociti 4.600/mmc (neutrofili 66%, linfociti 20%, monociti 10%, eosinofili 3%, basofili 1%), piastrine 186.000/mmc. Lieve linfopenia dopo la terapia, nessuna altra citopenia. | – |
| EMAT-015 | Hb 13,9 g/dL, MCV 90 fL, leucociti 28.400/mmc (neutrofili 15%, linfociti 81%, monociti 3%, eosinofili 1%), piastrine 205.000/mmc. Linfocitosi di piccoli linfociti maturi con ombre di Gumprecht, senza anemia né piastrinopenia. | – |
| EMAT-016 | Hb 9,2 g/dL (92 g/L), MCV 92 fL, leucociti 96.000/mmc (neutrofili 6%, linfociti 92%, monociti 2%), piastrine 130.000/mmc. Linfocitosi di piccoli linfociti maturi, anemia e lieve piastrinopenia. | – |
| EMAT-017 | Hb 18,2 g/dL, ematocrito 54%, MCV 81 fL, leucociti 11.800/mmc (neutrofili 72%, linfociti 18%, monociti 6%, eosinofili 2%, basofili 2%), piastrine 512.000/mmc. Eritrocitosi con lieve leucocitosi e piastrinosi. | – |
| EMAT-018 | Hb 12,6 g/dL, MCV 88 fL, leucociti 9.200/mmc (neutrofili 68%, mielociti e metamielociti 3%, linfociti 19%, monociti 7%, eosinofili 2%, basofili 1%), piastrine 390.000/mmc. Lieve anemia, dacriociti e rari eritroblasti, nessun blasto circolante. | – |
| EMAT-019 | Hb 13,2 g/dL (132 g/L), MCV 90 fL, leucociti 6.300/mmc (neutrofili 58%, linfociti 31%, monociti 7%, eosinofili 3%, basofili 1%), piastrine 242.000/mmc. Nessuna anemia e nessuna citopenia. | – |
| EMAT-020 | Hb 12,8 g/dL (128 g/L), MCV 94 fL, leucociti 5.800/mmc (neutrofili 57%, linfociti 31%, monociti 8%, eosinofili 3%, basofili 1%), piastrine 198.000/mmc. Emazie impilate (rouleaux). | – |
| EMAT-021 | Hb 9,1 g/dL, MCV 104 fL, leucociti 3.400/mmc (neutrofili 48%, linfociti 40%, monociti 9%, eosinofili 2%, basofili 1%), piastrine 118.000/mmc. Anemia macrocitica con lieve leucopenia e piastrinopenia, nessun blasto circolante. | – |
| EMAT-022 | Hb 5,4 g/dL, MCV 84 fL, leucociti 7.200/mmc (neutrofili 68%, linfociti 23%, monociti 6%, eosinofili 2%, basofili 1%), piastrine 310.000/mmc. Anemia grave normocitica isolata. | – |
| EMAT-023 | Hb 8,6 g/dL, MCV 93 fL, leucociti 1.900/mmc (neutrofili 22%, linfociti 70%, monociti 5%, blasti 3%), piastrine 15.000/mmc. Pancitopenia con rari blasti circolanti. | – |
| EMAT-024 | Hb 11,2 g/dL, MCV 88 fL, leucociti 18.400/mmc (neutrofili 88%, linfociti 7%, monociti 5%), piastrine 35.000/mmc. Leucocitosi neutrofila e piastrinopenia, rari schistociti. | PT 19,6 s, INR 1,6, aPTT 48 s. PT e aPTT allungati. |

Le tre eccezioni nuove del linter (EMAT-021, 022, 023) sono casi in cui il testo dà un solo valore e il referto il conteggio completo.

## Calibrazione degli audit LLM

**Temperatura.** Ogni chiamata strutturata passa da `openAIObjectCall`, che ora chiede `temperature: 0` in modo esplicito.
Un test fallisce se una nuova chiamata la aggira. `gpt-6.1-sol`, usato per l'audit clinico e il primo tentativo della perizia,
non accetta la temperatura 0: il campo viene tolto e il ragionamento resta al minimo, `low`. Quell'audit quindi non è
perfettamente ripetibile: per questo il suo margine è limitato. Se un modello rifiuta la temperatura e si ripete senza, resta un avviso nel log.

**Margini**, confermati dal committente: 1,35/30 al massimo e nessun cambio tra sufficienza e insufficienza.

| Pilastro | Peso nel voto | Margine LLM prima | Margine LLM ora |
| --- | --- | --- | --- |
| Clinica | 30% | 40% del punteggio, fino a 40 punti (3,6/30) | 60/40 invariato, entro ±15 punti (1,35/30) |
| Tutela | invariato | ±15, senza attraversare la soglia di 40 | invariato |
| Linee guida (RAG) su Clinica e Tutela | – | ±5 con citazione; su Clinica poteva attraversare la soglia | ±5 con citazione, mai oltre la soglia |
| Laboratorio, comunicazione | – | 40% senza limite | 60/40 invariato, entro ±15 punti |
| Esami, Economia | – | nessuno, solo commento | invariato |
| Empatia | – | formula fissa su intenti classificati dall'LLM | invariato |
| Diagnosi | – | confronto deterministico, poi LLM su tre livelli | invariato |

Un giudizio LLM da solo non porta più un pilastro clinico da sufficiente a insufficiente, né il contrario.

## Da decidere con un clinico

- **EMAT-022**: nessun testo dice la causa dell'emoglobina di 5,4. Ho scelto un'anemia normocitica isolata, che non ne suggerisce una.
- **Ematologia, PET-TC non appropriata**: il referto riporta ancora la tariffa. Non è un esame obbligatorio e non è stato toccato.
- **EMERG-003, INTMED-007, INTMED-020**: gli unici esami del caso hanno già il risultato nel testo. Li ho lasciati obbligatori: toglierli svuoterebbe il percorso.
- **PSIC-016, LABO-026**: parametri vitali normali con un quadro grave. Il linter non li segnala perché nessun numero si contraddice.
- **INTMED-017**: il referto degli elettroliti non dà il potassio.
- Restano le altre voci annotate in `clinical-review-pr71-batch2.md`, `-pr72-batch3.md` e `-pr73-batch4.md`: chiedono una scelta clinica.
