# PR #77: linter clinico, calibrazione LLM e casi corretti

Nessuna migrazione del database. Nessun intervallo posologico modificato.

## Linter

`npm run lint:clinical` confronta le parti di ogni caso fra loro, senza LLM e senza database. In CI è bloccante.
Prima passata sui 327 casi: 73 segnalazioni. Ora: 0, con 30 eccezioni motivate in `REVIEWED_REPEAT_EXAMS`.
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
| GASTRO-019 | «Bacilli Gram-negativi»: mancava una parola. È una lettura clinica plausibile nella peritonite spontanea, da confermare |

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

## Calibrazione degli audit LLM

**Temperatura.** Ogni chiamata strutturata passa da `openAIObjectCall`, che ora chiede `temperature: 0` in modo esplicito.
Un test fallisce se una nuova chiamata la aggira. `gpt-6.1-sol`, usato per l'audit clinico e il primo tentativo della perizia,
non accetta la temperatura 0: il campo viene tolto e il ragionamento resta al minimo, `low`. Quell'audit quindi non è
perfettamente ripetibile: per questo il suo margine è limitato. Se un modello rifiuta la temperatura e si ripete senza, resta un avviso nel log.

**Margini.**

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

- **Ematologia, 24 emocromi e 8 PT/PTT**: il referto riporta la tariffa di legge al posto dei valori. Servono numeri scritti da un autore.
- **EMERG-003, INTMED-007, INTMED-020**: gli unici esami del caso hanno già il risultato nel testo. Li ho lasciati obbligatori: toglierli svuoterebbe il percorso.
- **PSIC-016, LABO-026**: parametri vitali normali con un quadro grave. Il linter non li segnala perché nessun numero si contraddice.
- **INTMED-017**: il referto degli elettroliti non dà il potassio.
- Restano le altre voci annotate in `clinical-review-pr71-batch2.md`, `-pr72-batch3.md` e `-pr73-batch4.md`: chiedono una scelta clinica.
