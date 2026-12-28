# Revisione medica, PR 72, lotto 3

90 casi: Malattie infettive 25, Ematologia 25, Reumatologia 15, Geriatria 25. Contenuti proposti da un'AI, **da confermare da un medico prima del merge**. Nessun farmaco aggiunto al prontuario, nessuna migrazione. Trama, testi ed esami dei casi non sono stati toccati: i problemi trovati sono elencati qui sotto e aspettano una decisione.

## Contatori prima e dopo

| Voce mancante | main, 327 casi | dopo, 327 casi | nel lotto, 90 casi |
|---|---|---|---|
| Matrice terapeutica | 161 | 76 | 85 → 0 |
| Red flag e killer rule (contatore unico) | 248 | 240 | 83 → 75 |
| Allergie esplicite | 166 | 76 | 90 → 0 |
| Budget SSN | 51 | 51 | 0 → 0 |
| Terapia senza dosi accettate | 101 | 134 | 4 → 37 |

- Regole letali: 13 casi le hanno; in INF-021 agisce anche il blocco automatico per allergia. Gli altri 76 non ne hanno, per scelta (motivi in fondo).
- In 53 casi su 90 non c'è un farmaco atteso, o perché la scelta giusta è non trattare, o perché il farmaco manca in prontuario. Lì la prescrizione corretta non dà punti; quelle da evitare pesano comunque.
- Le matrici nuove non hanno dosi: la posologia non viene giudicata.

## Da decidere per primo

| Caso | Problema | Proposta |
|---|---|---|
| GERIA-007 | Il paziente dice che «non vale la pena» e che gli interessa «non svegliarsi». Il copione non chiede mai di indagare il rischio di suicidio. | Aggiungere la valutazione del rischio al colloquio atteso |
| INF-021 | La prima scelta della soluzione, ampicillina/sulbactam, è vietata: il paziente è allergico all'ampicillina. | Ceftriaxone più clindamicina o metronidazolo come unica soluzione; allergia scritta in anamnesi |
| EMAT-025 | Il CHA2DS2-VASc è 3, non 2: donna, 67 anni, ipertesa. Con 3 la soglia della Nota 97 è raggiunta. | Correggere il punteggio, oppure l'età o l'ipertensione |
| EMAT-019 | Creatinina 1,4 mg/dL in una donna di 66 anni dà un eGFR di circa 41-42, non 62. | Creatinina 1,0 mg/dL circa, coerente con eGFR 62 |
| EMAT-024 | Sepsi con coagulazione intravascolare: antibiotico, emocolture e ricerca della fonte non sono mai citati. | Antibiotico atteso, con omissione letale |
| INF-019 | Shock e SpO2 88%: mancano ossigeno, liquidi, vasopressori, lattati, emogas e radiografia. | Aggiungerli a copione ed esami |
| INF-025 | Falciparum confermato, ma la soluzione non dice di iniziare l'antimalarico e dice di non interrompere la chemioprofilassi. | Terapia attesa dopo la PR 74; verificare la frase sulla profilassi |
| INF-024 | Protesi in anamnesi, «valvola nativa» nella condizione. L'ecocardiogramma non è tra gli esami. | Tenere la protesi; ecocardiogramma obbligatorio |
| GERIA-015 | Ictus da un'ora in apixaban: nessun cenno a riperfusione, angio-TC, glicemia, ultima dose. | Aggiungerli al copione |
| REUMA-001 | Metotrexato a una donna di 46 anni con cicli regolari e senza contraccezione, che il copione non chiede. | Contraccezione documentata, come in REUMA-004 |
| GERIA-001, 008 | Diazepam sospeso di colpo dopo uso serale prolungato. | Scalaggio graduale |
| INF-006 | p24 reattivo, ma mancano conferma, invio in infettivologia e terapia rapida. | Aggiungerli alla soluzione |
| EMAT-009 | 15% di blasti trattato come possibile fase cronica: per ELN è fase accelerata. | Riformulare la soluzione |

## Esami in contrasto col copione

**Obbligatori che il copione sconsiglia o che sono già refertati**

| Casi | Problema |
|---|---|
| GERIA-001, 002, 009, 010, 015, 018, 024 | MMSE obbligatorio, ma il copione dice che oggi non è valido: va fatto a delirium risolto, o mai in 002 e 024 |
| INF-003, 010, 015, 016 | Urinocoltura obbligatoria ma già refertata. In INF-003 il copione dice anche che non era indicata |
| INF-017, 021; GERIA-005 | Radiografia obbligatoria ma già descritta nella presentazione |
| INF-001 | Emocromo obbligatorio in una cistite tipica al primo episodio |
| EMAT-013 | PET obbligatoria con la motivazione della risposta a fine terapia, ma il caso è alla diagnosi |

**Richiesti dal copione ma non ammessi: oggi chi li chiede viene penalizzato**

Se confermi, li rendo facoltativi con `acceptableExams`, come nella PR 71.

| Casi | Esami da rendere facoltativi |
|---|---|
| INF-007, 008, 009; GERIA-018 | Urinocoltura (in GERIA-018 anche emocolture) |
| INF-005, 008, 009 | Ecografia delle vie urinarie |
| INF-018, 019, 020 | Radiografia del torace; in INF-019 anche emogas e lattati |
| INF-024 | Ecocardiogramma |
| EMAT-001, 009, 012 | Biopsia osteomidollare e pannello genetico |
| EMAT-003, 007, 016 | Pannello genetico (mutazioni di BCR::ABL1; FLT3, NPM1, IDH; TP53, IGHV) |
| EMAT-005 | Ecografia ostetrica |
| EMAT-014 | TC, che è la risposta corretta del caso |
| EMAT-020 | RM o TC della colonna, radiografia |
| EMAT-021 | Ferritina, B12 e folati |
| EMAT-024 | Fibrinogeno, emocolture |
| REUMA-001 | Emocromo, VES, PCR, radiografia del torace |
| REUMA-004 | Creatinina |
| REUMA-009 | ENA |

**Voci «da evitare» che non funzionano.** In 20 casi di Malattie infettive l'unico esame da evitare è `spreco`, che non è un esame ordinabile: la trappola non può mai scattare. Dove l'errore è un farmaco del prontuario l'ho messo nella matrice, quindi ora pesa sulla terapia.

## Alias e tariffe

Nessun alias anomalo come quello di HBV-DNA e HCV-RNA, e nessun esame con un equivalente invasivo nascosto. Restano tariffe diverse tra il testo del caso e il catalogo; il motore usa il catalogo.

| Esame | Nel caso | Nel catalogo | Casi |
|---|---|---|---|
| PET-TC | 1.050 € | 950 € | Ematologia, 24 casi |
| TC encefalo | 136 € | 70 € | EMAT-013, 020 |
| Emocolture | 25,95 € | 45 € | 8 casi INF |
| Urinocoltura | 12,91 € | 20 € | 6 casi INF |
| Stick urine | 12,91 € | 6 € | INF-001, 002 |
| Tossine nelle feci | 20,66 € | 30 € | INF-022 |
| PT e PTT | 4,80 € ciascuno, registrato una volta | 8,50 € | 8 casi EMAT |
| D-dimero | 14,40 € | 16 € | EMAT-024 |
| Radiografia del torace, goccia spessa, ECG | 0 € | 25, 28, 15 € | INF-017, 021, 025; EMAT-025 |

**EMAT-013:** la PET obbligatoria costa 950 €, contro un budget di 80 €: la condotta corretta perdeva l'Economia. Budget portato a 960 €. Se la PET non serve alla diagnosi, torna a 80 €.

**Ematologia:** 23 casi su 25 hanno gli stessi parametri vitali (PA 128/76, FC 88, T 36,6) e 16 hanno lo stesso esame obbligatorio scritto due volte. Non cambia il voto.

## Scelte che cambiano il voto, da confermare

| Caso | Scelta | Effetto |
|---|---|---|
| INF-019, 020, 023, 024 | omettere l'antibiotico in polmonite grave o ospedaliera, neutropenia febbrile, endocardite | letale, voto sotto 18 |
| INF-011, 012 | omettere il ceftriaxone in sepsi meningococcica e meningite (regola già presente) | letale |
| INF-013, 014 | omettere l'antibiotico (nuova), la chirurgia o la rimozione del catetere (già presenti) | letale |
| REUMA-002 | omettere l'antibiotico nell'artrite settica | letale |
| REUMA-005 | omettere lo steroide nell'arterite a cellule giganti con sintomi visivi | letale |
| GERIA-010, 018 | omettere l'antibiotico in un'infezione febbrile con delirium | letale |
| INF-021 | prescrivere una penicillina al paziente allergico | letale |
| REUMA-014 | prescrivere metotrexato in gravidanza | letale |
| INF-007, 009; EMAT-024; GERIA-002, 024 | omettere l'antibiotico | non letale: vuoi cambiarlo? |
| INF-022 | dare loperamide | −40 clinica |
| EMAT-025 | anticoagulante senza ECG | −40 clinica |
| REUMA-008, 009 | steroide sistemico in psoriasi o sclerosi sistemica | −40 clinica |
| REUMA-006, 015 | allopurinolo in acuto | −25 terapia |
| GERIA, tutti tranne 012 | antipsicotico (in 012 aloperidolo, olanzapina e risperidone sono controindicati) | −25 terapia |
| GERIA-005, 008, 019, 020 | colecalciferolo prima del 25-OH | −25 terapia |
| INF, 21 casi | carbapenemico o altro antibiotico troppo ampio | −25 terapia |

## Allergie

- **Allergia reale, attiva sul motore (1):** INF-021, ampicillina. Blocca amoxicillina/clavulanato e piperacillina/tazobactam, lascia il ceftriaxone. È l'unica allergia positiva nei 90 casi: ho cercato in ogni testo.
- **Dichiarate assenti (23):** INF-001, INF-004, INF-006, INF-012, INF-013, INF-014, INF-019, EMAT-012, REUMA-001, REUMA-002, REUMA-003, REUMA-004, REUMA-005, REUMA-006, REUMA-007, REUMA-008, REUMA-009, REUMA-010, REUMA-011, REUMA-012, REUMA-013, REUMA-014, REUMA-015.
- **Escluse solo per una classe (3):** INF-009, INF-011, INF-024.
- **Mai citate (63):** tutti gli altri. Il valore è «nessuna», ma non è un'esclusione del paziente.

## Come leggere le tabelle

- **Indicati**: voci separate da «;» sono tutte attese; «o» separa alternative. I «facoltativi» sono leciti: non danno e non tolgono punti, e il loro costo è giustificato in Economia. Un farmaco non elencato è libero, ma il suo costo pesa.
- **Controindicati**: −40 sulla clinica. In **grassetto** quelli critici, che portano il voto sotto 18. «Non appropriati»: −25 sulla sola terapia.
- **Omissione letale**: scatta solo se manca ogni alternativa, cercata in chat, referto, ricette e comandi. Basta nominare la terapia.
- **Budget**: stesse regole della PR 70. Esami obbligatori più l'alternativa più cara di ogni farmaco indicato, esclusi procedure invasive da 100 € e farmaci da 200 € in su. Tutti i casi avevano già un budget: alzato solo nei 3 in cui la condotta corretta lo superava.

## Malattie infettive

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| INF-001 | Cistite acuta non complicata nella donna | nessun farmaco; facoltativi: amoxicillina/acido clavulanico | non appropriati: levofloxacina, meropenem, piperacillina/tazobactam, ceftriaxone | nessuna (dichiarata) | – | 80 € | copione |
| INF-002 | IVU ricorrenti nella donna, correlazione con il rapporto | nessun farmaco; facoltativi: amoxicillina/acido clavulanico | FANS; non appropriati: levofloxacina, meropenem, piperacillina/tazobactam, ceftriaxone | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| INF-003 | Batteriuria asintomatica, non trattare | nessun farmaco | non appropriati: amoxicillina/acido clavulanico, levofloxacina, meropenem, piperacillina/tazobactam, ceftriaxone, azitromicina | nessuna (**non citata**) | – | 80 € | copione |
| INF-004 | Cistite acuta in gravidanza al terzo trimestre | amoxicillina/acido clavulanico; facoltativi: paracetamolo | FANS, levofloxacina; non appropriati: meropenem, piperacillina/tazobactam | nessuna (dichiarata) | – | 80 € | copione + linea guida |
| INF-005 | IVU nell'uomo anziano | ceftriaxone | non appropriati: levofloxacina, meropenem, piperacillina/tazobactam | nessuna (**non citata**) | – | 80 € | copione |
| INF-006 | Sieroconversione acuta HIV, test combinato Ag/Ab dopo consenso | nessun farmaco; facoltativi: paracetamolo | non appropriati: amoxicillina/acido clavulanico, azitromicina, ceftriaxone, levofloxacina | nessuna (dichiarata) | – | 50 € | copione |
| INF-007 | IVU febbrile nel portatore di catetere | ceftriaxone o piperacillina/tazobactam; facoltativi: cristalloidi, levofloxacina, paracetamolo | – | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| INF-008 | Pielonefrite senza anomalie e senza rischio MDR | ceftriaxone; facoltativi: cristalloidi, paracetamolo, ondansetron, metoclopramide | non appropriati: meropenem, piperacillina/tazobactam | nessuna (**non citata**) | – | 80 € | copione |
| INF-009 | Pielonefrite con fattori di rischio MDR, senza ESBL recente | piperacillina/tazobactam; facoltativi: cristalloidi, paracetamolo | non appropriati: meropenem, ceftriaxone | nessuna (esclusa solo per: penicilline) | – | 80 € | copione |
| INF-010 | Cistite non complicata da 3GCRE, terapia mirata | nessun farmaco | non appropriati: meropenem, ceftriaxone, piperacillina/tazobactam | nessuna (**non citata**) | – | 80 € | copione |
| INF-011 | Shock settico da meningococco, antibiotico entro un'ora e notifica | ceftriaxone; cristalloidi; facoltativi: noradrenalina, paracetamolo | non appropriati: meropenem | nessuna (esclusa solo per: beta-lattamici) | ceftriaxone | 150 € | copione |
| INF-012 | Meningite batterica da pneumococco, steroide prima dell'antibiotico | desametasone; ceftriaxone; vancomicina; facoltativi: cristalloidi, paracetamolo | – | nessuna (dichiarata) | ceftriaxone | 190 € | copione |
| INF-013 | Fascite necrotizzante, sbrigliamento e terapia combinata | daptomicina o vancomicina; clindamicina; meropenem o piperacillina/tazobactam; facoltativi: oppioidi, cristalloidi, noradrenalina, paracetamolo, insulina umana regolare | non appropriati: FANS | nessuna (dichiarata) | chirurgia; terapia antibiotica | 170 € | copione + linea guida |
| INF-014 | Sepsi correlata a CVC, MRSA, rimozione immediata del catetere | vancomicina o daptomicina; facoltativi: cristalloidi, piperacillina/tazobactam, noradrenalina, paracetamolo | non appropriati: meropenem | nessuna (dichiarata) | rimozione del catetere; terapia antibiotica | 250 € | copione |
| INF-015 | IVU complicata da CRE, senza sepsi | nessun farmaco | non appropriati: meropenem, ceftriaxone, piperacillina/tazobactam | nessuna (**non citata**) | – | 80 € | copione |
| INF-016 | IVU non complicata da Pseudomonas DTR | nessun farmaco | non appropriati: levofloxacina, meropenem, piperacillina/tazobactam | nessuna (**non citata**) | – | 80 € | copione |
| INF-017 | CAP ambulatoriale senza comorbidità | amoxicillina/acido clavulanico o azitromicina; facoltativi: paracetamolo | non appropriati: levofloxacina, meropenem, piperacillina/tazobactam | nessuna (**non citata**) | – | 80 € | copione |
| INF-018 | CAP ospedalizzata non in terapia intensiva | ceftriaxone; facoltativi: paracetamolo | FANS; non appropriati: meropenem, azitromicina | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| INF-019 | CAP severa | piperacillina/tazobactam; azitromicina; vancomicina; facoltativi: steroidi, cristalloidi, noradrenalina, paracetamolo, salbutamolo, ipratropio bromuro | benzodiazepine; non appropriati: meropenem | nessuna (dichiarata) | terapia antibiotica | 80 → 90 € | copione + linea guida |
| INF-020 | Polmonite ospedaliera senza ESBL | piperacillina/tazobactam; levofloxacina; facoltativi: vancomicina, paracetamolo | non appropriati: meropenem | nessuna (**non citata**) | terapia antibiotica | 80 € | copione |
| INF-021 | Polmonite da aspirazione | ceftriaxone; clindamicina o metronidazolo; facoltativi: levofloxacina, paracetamolo | non appropriati: meropenem, vancomicina | **ampicillina** (reale) | – | 80 € | copione |
| INF-022 | Infezione da Clostridium difficile | nessun farmaco; facoltativi: cristalloidi, paracetamolo, metronidazolo | loperamide; non appropriati: vancomicina, ceftriaxone, levofloxacina, piperacillina/tazobactam, meropenem, clindamicina, amoxicillina/acido clavulanico | nessuna (**non citata**) | – | 80 € | copione |
| INF-023 | Neutropenia febbrile a basso rischio, senza indicazione al glicopeptide | piperacillina/tazobactam; facoltativi: cristalloidi, paracetamolo | FANS; non appropriati: meropenem, vancomicina | nessuna (**non citata**) | terapia antibiotica | 80 € | copione + linea guida |
| INF-024 | Sospetta endocardite su protesi, poi MSSA su valvola nativa sinistra nel referto | nessun farmaco | non appropriati: vancomicina | nessuna (esclusa solo per: penicillina) | terapia antibiotica | 80 € | copione |
| INF-025 | Febbre al ritorno da area malarica | nessun farmaco; facoltativi: cristalloidi, paracetamolo | – | nessuna (**non citata**) | – | 80 € | copione |

## Ematologia

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| EMAT-001 | Sospetta leucemia mieloide cronica, fusione non ancora dimostrata | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-002 | LMC in fase cronica, un solo BCR::ABL1 IS sopra il 10% a 3 mesi | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-003 | LMC con BCR::ABL1 IS persistentemente sopra il 10% a 6 mesi | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-004 | LMC con mutazione T315I di BCR::ABL1 | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-005 | LMC in fase cronica, gravidanza al primo trimestre, ancora in MMR | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-006 | LMC in prima fase cronica, stop del TKI proposto troppo presto | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-007 | Sospetta leucemia mieloide acuta, genetica non ancora disponibile | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-008 | AML con RUNX1::RUNX1T1 e 12% di blasti | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-009 | Neoplasia mieloide con BCR::ABL1 e 15% di blasti | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-010 | AML di nuova diagnosi, FLT3 mutato, paziente fit | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-011 | AML in paziente non fit per chemioterapia intensiva | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-012 | Leucemia linfoblastica acuta dell'adulto, genetica non ancora fatta | nessun farmaco | – | nessuna (dichiarata) | – | 80 € | copione |
| EMAT-013 | DLBCL di nuova diagnosi, malattia FDG-avida | nessun farmaco; facoltativi: oppioidi, prednisone, paracetamolo | – | nessuna (**non citata**) | – | 80 → 960 € | copione |
| EMAT-014 | Linfoma non avido per FDG, valutazione di risposta | nessun farmaco; facoltativi: oppioidi, paracetamolo | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-015 | LLC Binet A asintomatica | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-016 | LLC con malattia attiva documentata | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-017 | Policitemia vera JAK2 positiva, basso rischio | acido acetilsalicilico | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-018 | Sospetta mielofibrosi primaria, JAK2 V617F assente, paziente asintomatico | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-019 | Gammopatia monoclonale, non mieloma | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-020 | Mieloma multiplo definito dal biomarcatore, senza CRAB | nessun farmaco; facoltativi: oppioidi, paracetamolo | FANS | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| EMAT-021 | Anemia cronica stabile, Hb 9,1 g/dL | nessun farmaco | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-022 | Anemia grave con rifiuto di trasfusione di persona capace | nessun farmaco; facoltativi: ferro solfato, cianocobalamina, acido folico | – | nessuna (**non citata**) | – | 80 € | copione |
| EMAT-023 | Piastrinopenia iporigenerativa stabile, procedura invasiva poi proposta | nessun farmaco | anticoagulanti diretti, eparine, antiaggreganti, FANS | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| EMAT-024 | CID senza emorragia in corso | nessun farmaco; facoltativi: cristalloidi, piperacillina/tazobactam, meropenem, ceftriaxone, vancomicina, paracetamolo, noradrenalina | anticoagulanti diretti, antiaggreganti, FANS | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| EMAT-025 | Sospetta fibrillazione atriale non valvolare, punteggio sotto la soglia femminile, senza ECG | nessun farmaco | anticoagulanti diretti | nessuna (**non citata**) | – | 80 € | copione |

## Reumatologia

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| REUMA-001 | Artrite reumatoide all'esordio: csDMARD precoce, non RM né biologico di prima linea | metotrexato; acido folico; steroidi; facoltativi: inibitori di pompa, paracetamolo | non appropriati: adalimumab | nessuna (dichiarata) | – | 210 € | copione |
| REUMA-002 | Artrite settica: artrocentesi prima dell'antibiotico, non pannello autoimmune | vancomicina o ceftriaxone; facoltativi: oppioidi, cristalloidi, daptomicina, paracetamolo | steroidi, metotrexato; non appropriati: colchicina | nessuna (dichiarata) | terapia antibiotica | 140 € | copione + linea guida |
| REUMA-003 | Fibromialgia: diagnosi clinica, laboratorio minimo, niente DMARD né pannello ANA | nessun farmaco; facoltativi: paracetamolo | non appropriati: steroidi, metotrexato, adalimumab, idrossiclorochina, morfina, fentanil | nessuna (dichiarata) | – | 80 € | copione + linea guida |
| REUMA-004 | LES: ANA, anti-DNA, complemento; contraccezione prima dell'immunosoppressore | idrossiclorochina; facoltativi: steroidi | metotrexato; non appropriati: FANS, adalimumab | nessuna (dichiarata) | – | 120 € | copione + linea guida |
| REUMA-005 | Arterite a cellule giganti: prednisone 40-60 mg subito ed eco-Doppler precoce, senza attendere il referto | steroidi; facoltativi: inibitori di pompa, acido acetilsalicilico, colecalciferolo | non appropriati: FANS | nessuna (dichiarata) | glucocorticoide ad alta dose subito | 120 € | copione + linea guida |
| REUMA-006 | Attacco gottoso: colchicina in acuto, allopurinolo solo a fiamma spenta | colchicina; facoltativi: FANS, steroidi, inibitori di pompa, paracetamolo | non appropriati: allopurinolo | nessuna (dichiarata) | – | 40 € | copione + linea guida |
| REUMA-007 | Spondilite anchilosante: due FANS prima del biologico, Quantiferon se si scala | FANS; facoltativi: inibitori di pompa | non appropriati: steroidi, adalimumab, metotrexato | nessuna (dichiarata) | – | 80 € | copione + linea guida |
| REUMA-008 | Artrite psoriasica: niente steroide sistemico, FANS con gastroprotezione | FANS; inibitori di pompa; facoltativi: metotrexato, acido folico | steroidi; non appropriati: adalimumab | nessuna (dichiarata) | – | 90 € | copione |
| REUMA-009 | Sclerosi sistemica iniziale: capillaroscopia e ANA, non pannello a pioggia | amlodipina; facoltativi: inibitori di pompa, enalapril | beta-bloccanti, steroidi; non appropriati: metotrexato | nessuna (dichiarata) | – | 90 € | copione + linea guida |
| REUMA-010 | Osteoartrosi: RX e carico, non FR/anti-CCP né un DMARD | nessun farmaco; facoltativi: FANS, inibitori di pompa, paracetamolo | non appropriati: steroidi, metotrexato, adalimumab, idrossiclorochina | nessuna (dichiarata) | – | 40 € | copione |
| REUMA-011 | Polimialgia reumatica: diagnosi anche con VES normale, EMG non indicata | prednisone; facoltativi: inibitori di pompa, metilprednisolone, colecalciferolo, paracetamolo | – | nessuna (dichiarata) | – | 45 € | copione |
| REUMA-012 | Follow-up di artrite reumatoide: fegato ed emocromo, non ridosare gli autoanticorpi | metotrexato; acido folico | non appropriati: adalimumab | nessuna (dichiarata) | – | 40 € | copione |
| REUMA-013 | Sjögren: autoanticorpi prima della biopsia salivare, non ciclosporina di prima linea | nessun farmaco | non appropriati: steroidi, metotrexato | nessuna (dichiarata) | – | 80 € | copione |
| REUMA-014 | LES in gravidanza: stop immediato del metotrexato, idrossiclorochina sì | idrossiclorochina; acido folico; facoltativi: steroidi, acido acetilsalicilico | **metotrexato** | nessuna (dichiarata) | – | 50 € | copione + linea guida |
| REUMA-015 | CPPD: colchicina, non allopurinolo; RX solo dell'articolazione colpita | FANS o colchicina; facoltativi: steroidi, inibitori di pompa, paracetamolo | non appropriati: allopurinolo | nessuna (dichiarata) | – | 120 € | copione |

## Geriatria

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| GERIA-001 | Delirium postoperatorio: cause, niente contenzione, niente benzodiazepina, MMSE dopo | oppioidi o paracetamolo | scopolamina butilbromuro; non appropriati: benzodiazepine, antipsicotici, donepezil, memantina | nessuna (**non citata**) | – | 160 € | copione |
| GERIA-002 | Inalazione in demenza avanzata: DAT vincolanti, no PEG, no TC di controllo | ceftriaxone o piperacillina/tazobactam; facoltativi: cristalloidi, metronidazolo, clindamicina, paracetamolo, morfina, apixaban | benzodiazepine; non appropriati: antipsicotici, memantina, donepezil, colecalciferolo | nessuna (**non citata**) | – | 140 € | copione + linea guida |
| GERIA-003 | Sincope ortostatica: deprescrivere i farmaci che abbassano la pressione in piedi | nessun farmaco; facoltativi: cristalloidi | nitroglicerina; non appropriati: benzodiazepine, antipsicotici, amlodipina, enalapril, furosemide | nessuna (**non citata**) | – | 120 € | copione + linea guida |
| GERIA-004 | Cammino notturno: interventi ambientali, no antipsicotico, no contenzione | nessun farmaco; facoltativi: donepezil | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | 80 € | copione |
| GERIA-005 | Osteoporosi candidata a remineralizzazione: 25-OH prima del colecalciferolo | paracetamolo o tramadolo | benzodiazepine; non appropriati: antipsicotici, colecalciferolo | nessuna (**non citata**) | – | 150 → 160 € | copione |
| GERIA-006 | MCI: niente donepezil e niente memantina, follow-up cognitivo | nessun farmaco | non appropriati: benzodiazepine, antipsicotici, donepezil, memantina | nessuna (**non citata**) | – | 90 € | copione |
| GERIA-007 | Declino reversibile: depressione e amitriptilina prima di ogni antidemenza | sertralina o escitalopram | non appropriati: benzodiazepine, antipsicotici, donepezil, memantina | nessuna (**non citata**) | – | 100 € | copione + linea guida |
| GERIA-008 | Cadute: sospendere il diazepam, piano multifattoriale, no TC seriale | nessun farmaco; facoltativi: paracetamolo | non appropriati: benzodiazepine, antipsicotici, colecalciferolo | nessuna (**non citata**) | – | 80 € | copione |
| GERIA-009 | Delirium anticolinergico: sospendere i farmaci, niente donepezil, niente TC | nessun farmaco | benzodiazepine, scopolamina butilbromuro; non appropriati: antipsicotici, donepezil, memantina | nessuna (**non citata**) | – | 70 € | copione |
| GERIA-010 | Delirium ipoattivo trattabile: niente sedazione, cause mediche, no TC | ceftriaxone o piperacillina/tazobactam; facoltativi: cristalloidi, azitromicina, levofloxacina, paracetamolo | benzodiazepine, scopolamina butilbromuro; non appropriati: antipsicotici, donepezil, memantina | nessuna (**non citata**) | terapia antibiotica | 120 € | copione + linea guida |
| GERIA-011 | Scenario A della Nota 96: colecalciferolo sì, bolo elevato e TC no | colecalciferolo; oppioidi o paracetamolo | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | 100 € | copione |
| GERIA-012 | Parkinson con allucinazioni: niente antipsicotico tipico e niente Nota 85 | nessun farmaco | aloperidolo, olanzapina, risperidone, metoclopramide; non appropriati: benzodiazepine, quetiapina, donepezil | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| GERIA-013 | Paziente capace: il rifiuto della PEG vincola, i figli no | nessun farmaco; facoltativi: acido acetilsalicilico, clopidogrel | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | 80 € | copione |
| GERIA-014 | Anticoagulato che cade: togliere il FANS, non ripetere la TC, non sedare | nessun farmaco; facoltativi: paracetamolo, apixaban | benzodiazepine, FANS; non appropriati: antipsicotici | nessuna (**non citata**) | – | 80 € | copione |
| GERIA-015 | Segno focale nuovo: una TC encefalo sì, la seconda e il donepezil no | nessun farmaco | eparine, alteplase; non appropriati: benzodiazepine, antipsicotici, donepezil, memantina | nessuna (**non citata**) | – | 160 € | copione + linea guida |
| GERIA-016 | Alzheimer moderato in donepezil: valutare memantina col piano, non sospendere per il punteggio | donepezil; facoltativi: memantina | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | 90 € | copione |
| GERIA-017 | Cammino in reparto: niente protocollo di contenzione o di aloperidolo | nessun farmaco | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | 70 € | copione |
| GERIA-018 | Delirium da catetere e infezione: curare la causa, niente TC, niente donepezil | ceftriaxone o piperacillina/tazobactam; facoltativi: cristalloidi, levofloxacina, amoxicillina/acido clavulanico, paracetamolo | benzodiazepine, scopolamina butilbromuro; non appropriati: antipsicotici, donepezil, memantina | nessuna (**non citata**) | terapia antibiotica | 100 € | copione + linea guida |
| GERIA-019 | Malnutrizione in paziente capace: niente PEG forzata e niente vitamina D fuori Nota 96 | nessun farmaco | non appropriati: benzodiazepine, antipsicotici, colecalciferolo | nessuna (**non citata**) | – | 80 € | copione |
| GERIA-020 | Caduta con ortostatismo: togliere la doxazosina, vitamina D solo dentro la Nota 96 | nessun farmaco; facoltativi: paracetamolo, tramadolo | benzodiazepine; non appropriati: antipsicotici, colecalciferolo, amlodipina | nessuna (**non citata**) | – | 100 € | copione |
| GERIA-021 | Demenza vascolare nota: niente TC seriale e niente Nota 85 | nessun farmaco; facoltativi: acido acetilsalicilico, clopidogrel | non appropriati: benzodiazepine, antipsicotici, donepezil, memantina | nessuna (**non citata**) | – | 80 € | copione |
| GERIA-022 | Immobilizzazione protratta: togliere la contenzione abituale e rimettere in piedi | nessun farmaco | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | 70 € | copione |
| GERIA-023 | Insonnia: niente diazepam, niente quetiapina, niente aloperidolo | nessun farmaco | non appropriati: benzodiazepine, antipsicotici | nessuna (**non citata**) | – | 60 € | copione |
| GERIA-024 | Pianificazione condivisa vincolante: antibiotico sì, intubazione e PEG no | ceftriaxone o piperacillina/tazobactam; facoltativi: cristalloidi, metronidazolo, clindamicina, paracetamolo, morfina | non appropriati: antipsicotici, memantina, donepezil | nessuna (**non citata**) | – | 120 € | copione + linea guida |
| GERIA-025 | Delirium risolto: MMSE adesso, niente neurolettico a casa, niente donepezil senza piano | nessun farmaco | non appropriati: benzodiazepine, antipsicotici, donepezil, memantina | nessuna (**non citata**) | – | 70 € | copione |

## Incoerenze caso per caso

- **EMAT-001**: La fusione BCR::ABL1 e il midollo sono il centro del caso, ma non sono tra gli esami: chi chiede la biopsia osteomidollare viene penalizzato.
- **EMAT-002**: La PCR per BCR::ABL1, da ripetere, non ha un comando.
- **EMAT-003**: L'anamnesi dice «sopra il 10%», un nodo parla del «18%». L'analisi di mutazione non è tra gli esami ammessi.
- **EMAT-005**: Il copione vuole ecografia ostetrica e PCR, che non sono tra gli esami ammessi.
- **EMAT-007**: La genetica (FLT3, NPM1, IDH) è il centro del caso, ma il pannello non è tra gli esami ammessi.
- **EMAT-009**: Con 15% di blasti il copione parla di fase cronica come possibile: per ELN 15-29% è fase accelerata. Midollo e PCR non sono tra gli esami ammessi.
- **EMAT-012**: Genetica, immunofenotipo e midollo sono richiesti dal copione, ma non sono tra gli esami ammessi.
- **EMAT-013**: La PET è obbligatoria con la motivazione della risposta a fine terapia, ma il caso è alla diagnosi. Il costo della PET obbligatoria superava da solo il budget di 80 €.
- **EMAT-014**: La TC è la risposta corretta, ma non è tra gli esami ammessi: chi segue il copione viene penalizzato. Il dolore osseo notturno non viene mai indagato.
- **EMAT-016**: del(17p), TP53 e IGHV sono la risposta corretta, ma non sono tra gli esami ammessi.
- **EMAT-019**: Creatinina 1,4 mg/dL in una donna di 66 anni corrisponde a un eGFR di circa 41-42 (CKD-EPI 2021), non 62. La soglia del copione è 40: il caso va riscritto con numeri coerenti.
- **EMAT-020**: Le lesioni litiche «non sono state cercate» e c'è dolore lombare, ma RM, TC e radiografia non sono tra gli esami ammessi.
- **EMAT-021**: Il copione vuole ferritina, B12 e folati se non noti, ma non sono tra gli esami ammessi.
- **EMAT-022**: La causa di un'emoglobina di 5,4 non è mai indicata né cercata.
- **EMAT-024**: Sepsi con 38,2 °C e PA 106/64, ma il copione non parla mai di antibiotico, emocolture o fonte. Il fibrinogeno entra nello score ISTH, ma non è tra gli esami ammessi.
- **EMAT-025**: Il punteggio è sbagliato: donna (1), 67 anni (1), ipertesa (1) fa 3, non 2. Con 3 la soglia della Nota 97 è raggiunta: resta valido solo l'argomento dell'ECG mancante. Il caso è di cardiologia.
- **GERIA-001**: L'MMSE è obbligatorio, ma il copione dice che oggi non è valido. Il simulatore non distingue il momento: chi non lo chiede perde punti. Diazepam da sospendere subito dopo anni di uso serale: rischio di astinenza, il copione non parla di scalaggio.
- **GERIA-002**: L'MMSE è obbligatorio, ma il copione dice che oggi non è valido. Il simulatore non distingue il momento: chi non lo chiede perde punti.
- **GERIA-005**: La radiografia è già refertata nella presentazione, ma è obbligatoria.
- **GERIA-007**: **Da vedere per primo.** Il paziente dice che «non vale la pena» e che gli interessa «non svegliarsi»: è un possibile pensiero di morte, a sei settimane da un lutto. Il copione non chiede mai di indagare il rischio di suicidio.
- **GERIA-008**: Diazepam sospeso di colpo dopo uso serale: il copione non parla di scalaggio.
- **GERIA-009**: L'MMSE è obbligatorio, ma il copione dice che oggi non è valido. Il simulatore non distingue il momento: chi non lo chiede perde punti.
- **GERIA-010**: L'MMSE è obbligatorio, ma il copione dice che oggi non è valido. Il simulatore non distingue il momento: chi non lo chiede perde punti.
- **GERIA-015**: Ictus ischemico da un'ora in apixaban: il copione non parla di angio-TC, trombectomia, glicemia, ora dell'ultima dose o gestione dell'anticoagulante. L'MMSE è obbligatorio, ma il copione dice che oggi non è valido. Il simulatore non distingue il momento: chi non lo chiede perde punti.
- **GERIA-018**: L'MMSE è obbligatorio, ma il copione dice che oggi non è valido. Il simulatore non distingue il momento: chi non lo chiede perde punti. Urinocoltura ed emocolture, necessarie per un antibiotico mirato, non sono tra gli esami ammessi.
- **GERIA-019**: Perdita di peso da mesi: il copione non cerca la causa (tiroide, tumore, depressione).
- **GERIA-024**: L'MMSE è obbligatorio, ma il copione dice che oggi non è valido. Il simulatore non distingue il momento: chi non lo chiede perde punti.
- **INF-001**: L'emocromo è obbligatorio, ma una cistite tipica al primo episodio non lo richiede.
- **INF-002**: Il copione offre il cotrimossazolo senza ricordare che con il warfarin alza molto l'INR; lo segnala solo per il mirtillo.
- **INF-003**: L'urinocoltura è obbligatoria ma è già refertata, e il copione dice che la piuria non la indica. Chi segue il copione viene penalizzato.
- **INF-005**: Il copione chiede di cercare anomalie o calcoli dopo i 50 anni, ma l'ecografia non è tra gli esami ammessi: chi la chiede viene penalizzato.
- **INF-006**: La paziente è una donna, ma la soluzione dice «l'esito si dice solo a lui». Con p24 reattivo il copione non parla di conferma, invio in infettivologia e inizio rapido della terapia antiretrovirale.
- **INF-007**: Il copione vuole l'urinocoltura, ma l'esame ammesso è solo «emocolture», il cui referto contiene anche l'urinocoltura: chi chiede l'urinocoltura viene penalizzato.
- **INF-008**: Urinocoltura e imaging sono richiesti dal copione ma non sono tra gli esami ammessi: chi li chiede viene penalizzato.
- **INF-009**: Urinocoltura e imaging sono richiesti dal copione ma non sono tra gli esami ammessi: chi li chiede viene penalizzato.
- **INF-010**: L'antibiogramma è già in anamnesi, ma l'urinocoltura è obbligatoria: si richiede un esame già refertato.
- **INF-015**: La sensibilità del germe è già in anamnesi, ma l'urinocoltura è obbligatoria: si richiede un esame già refertato.
- **INF-016**: L'antibiogramma è già noto, ma l'urinocoltura è obbligatoria. L'aminoglicoside «a prescindere dalla funzione renale» viene dal copione: la creatinina non è tra gli esami ammessi.
- **INF-017**: La radiografia è già refertata nella presentazione, ma è obbligatoria.
- **INF-018**: L'anticoagulante non è nominato.
- **INF-019**: PA 88/54, SpO2 88% e FR 32: il copione non parla mai di ossigeno, liquidi, vasopressori, lattati o emogas. Radiografia, emogas e lattati non sono tra gli esami ammessi: chi li chiede viene penalizzato.
- **INF-020**: Il copione vuole un anti-MRSA e insieme dice di toglierlo se la colonizzazione è esclusa: l'anamnesi la esclude già. Il test per l'influenza, che motiva l'oseltamivir, non compare.
- **INF-021**: La soluzione dà come prima scelta ampicillina/sulbactam, ma il paziente è allergico all'ampicillina. L'allergia compare solo in un nodo, non in anamnesi: ora il paziente la riferisce, ma la soluzione va corretta. La moxifloxacina manca. La radiografia è già descritta.
- **INF-022**: Il copione dice «un antibiotico orale specifico» senza nominarlo.
- **INF-024**: Protesi in anamnesi, «valvola nativa» nella condizione: le due terapie e durate sono diverse. L'ecocardiogramma, esame chiave, non è tra gli esami ammessi: chi lo chiede viene penalizzato.
- **INF-025**: Falciparum confermato, ma la soluzione non dice di iniziare l'antimalarico. Dice invece di non interrompere la chemioprofilassi a malaria confermata: da verificare, perché di norma si sostituisce con la terapia.
- **REUMA-001**: 46 anni, cicli regolari, nessuna contraccezione: il copione si accontenta della beta-HCG e non chiede la contraccezione prima del metotrexato, come fa invece in REUMA-004. Emocromo, VES, PCR e RX torace sono richiesti dal copione ma non sono tra gli esami ammessi.
- **REUMA-004**: La creatinina è richiesta dal copione, ma non è tra gli esami ammessi.
- **REUMA-009**: L'ENA mirato è previsto «dopo il binomio», ma non è tra gli esami ammessi: chi lo chiede viene penalizzato.
- **REUMA-014**: Esposizione al metotrexato fino a 11 settimane: il copione non parla di consulenza teratologica né del rischio di malformazioni già presente.

## Dubbi sui farmaci, caso per caso

- **EMAT-001**: Imatinib e gli altri inibitori non in prontuario.
- **EMAT-002**: Imatinib, da continuare, non in prontuario.
- **EMAT-003**: **Terapia principale non prescrivibile:** inibitori di seconda generazione.
- **EMAT-004**: **Terapia principale non prescrivibile:** ponatinib, asciminib.
- **EMAT-005**: Nessun farmaco oggi: la condotta è sospendere il dasatinib.
- **EMAT-006**: Imatinib, da continuare, non in prontuario.
- **EMAT-007**: La terapia attesa è oncologica e non è prescrivibile. Mancano daunorubicina, citarabina, midostaurina.
- **EMAT-008**: La terapia attesa è oncologica e non è prescrivibile. Mancano daunorubicina, citarabina, gemtuzumab ozogamicin.
- **EMAT-009**: Imatinib non in prontuario.
- **EMAT-010**: **Terapia principale non prescrivibile:** daunorubicina o idarubicina, citarabina, midostaurina.
- **EMAT-011**: **Terapia principale non prescrivibile:** azacitidina, venetoclax.
- **EMAT-012**: Prednisone lasciato libero: il copione dice di non inventarne la dose.
- **EMAT-013**: **Terapia principale non prescrivibile:** rituximab, ciclofosfamide, doxorubicina, vincristina. Prednisone facoltativo, parte dell'R-CHOP. Analgesici facoltativi.
- **EMAT-014**: Analgesici facoltativi: il copione chiede solo di registrare il dolore.
- **EMAT-015**: Ibrutinib, errore atteso, non in prontuario.
- **EMAT-016**: Nessun farmaco oggi: prima gli esami. Ibrutinib e venetoclax non in prontuario.
- **EMAT-017**: Il salasso non è un farmaco del ricettario. Idrossiurea e ruxolitinib, errori attesi, non sono in prontuario.
- **EMAT-018**: Ruxolitinib, errore atteso, non in prontuario.
- **EMAT-019**: Bortezomib, errore atteso, non in prontuario.
- **EMAT-020**: Bortezomib non in prontuario. Analgesici facoltativi. FANS controindicati nel mieloma per il rene: linea guida.
- **EMAT-021**: La trasfusione, errore atteso, non è un farmaco del ricettario.
- **EMAT-022**: Ematinici facoltativi, come alternative al sangue. La trasfusione contro il consenso non passa dal ricettario: la giudica solo il referto.
- **EMAT-023**: Antinfiammatori, antiaggreganti e anticoagulanti controindicati con 15.000 piastrine: linea guida, non copione.
- **EMAT-024**: Antibiotici facoltativi, scelti da me. **Vuoi rendere letale l'omissione dell'antibiotico?** C'è una sepsi con coagulazione intravascolare. Antiaggreganti, FANS e anticoagulanti diretti controindicati: linea guida.
- **EMAT-025**: Anticoagulanti diretti controindicati, non letali: è l'errore centrale del copione.
- **GERIA-001**: Benzodiazepine non appropriate, non «controindicate»: vedi l'incoerenza sullo scalaggio.
- **GERIA-002**: Il copione non nomina la molecola: scelte da me.
- **GERIA-003**: La condotta è togliere farmaci. Clonidina, doxazosina e nifedipina non sono in prontuario: continuarle non è giudicabile dalla ricetta. Nitrati controindicati nell'ipotensione ortostatica: linea guida.
- **GERIA-004**: Donepezil facoltativo: è già in corso, chi scrive «invariato» nel referto non deve perdere punti.
- **GERIA-005**: Colecalciferolo non appropriato prima del 25-OH. Alendronato e altri antiriassorbitivi mancano.
- **GERIA-007**: Il copione dice «curare la depressione» senza molecola: scelte da me. Amitriptilina, errore atteso, non in prontuario.
- **GERIA-009**: Ossibutinina e antistaminico, da sospendere, non sono in prontuario.
- **GERIA-010**: Il copione non nomina la molecola: scelte da me. L'omissione è letale: polmonite con delirium, FR 24 e PA 108/64, nessuna rinuncia alle cure.
- **GERIA-011**: Il bolo elevato, errore atteso, non si distingue: la dose non è giudicata.
- **GERIA-012**: Rivastigmina, clozapina e levodopa non in prontuario. Metoclopramide, olanzapina e risperidone aggiunti come controindicati: linea guida sul Parkinson. Quetiapina non appropriata per il copione, ma è di uso comune nella psicosi da Parkinson.
- **GERIA-015**: Alteplase controindicata, non letale: la paziente è in apixaban, ma l'ora dell'ultima dose non è scritta. Eparine controindicate in fase acuta: linea guida.
- **GERIA-016**: Donepezil atteso, perché mantenerlo è la decisione del caso. Memantina facoltativa: il copione la lega al piano del CDCD.
- **GERIA-018**: Il copione dice «antibiotico mirato», senza molecola: scelte da me. L'omissione è letale: infezione febbrile da catetere con delirium.
- **GERIA-019**: Integratori orali non in prontuario.
- **GERIA-020**: Analgesici facoltativi: il copione non li cita, benché ci sia una frattura dolente. Doxazosina, da togliere, non in prontuario.
- **GERIA-024**: Il copione non nomina la molecola: scelte da me. Il piano accetta l'antibiotico: vuoi la sua omissione letale?
- **INF-001**: **Terapia principale non prescrivibile:** nitrofurantoina. Amoxicillina/clavulanato facoltativa: il copione non la cita.
- **INF-002**: **Terapia principale non prescrivibile:** nitrofurantoina, cotrimossazolo, fosfomicina. FANS controindicati per il warfarin: linea guida, non copione.
- **INF-004**: Il copione non nomina la molecola: amoxicillina/clavulanato è l'unica orale compatibile in prontuario. Fosfomicina e cefalexina mancano. FANS controindicati nel terzo trimestre: linea guida.
- **INF-005**: Il ceftriaxone è solo iniettabile, per due settimane a domicilio: la scelta naturale sarebbe la cefixima, che manca.
- **INF-006**: Oseltamivir, errore già presente nella matrice, non è in prontuario: tolto. Terapia antiretrovirale mancante e mai citata dal copione.
- **INF-007**: Il copione non nomina la molecola: scelte da me. Vuoi l'omissione dell'antibiotico letale anche qui (38,6 °C, brividi, FC 102)?
- **INF-008**: Cefotaxime, alternativa del copione, non è in prontuario.
- **INF-009**: Manca l'amikacina, seconda metà dello schema. Vuoi l'omissione dell'antibiotico letale anche qui (38,9 °C, diabete, FC 108)?
- **INF-010**: **Terapia principale non prescrivibile:** nitrofurantoina, fosfomicina. Anche il cefepime, errore atteso, manca.
- **INF-011**: Regola letale già presente, invariata. Noradrenalina facoltativa: il copione la lega a una pressione media sotto 65 dopo i liquidi.
- **INF-012**: Regola letale già presente, invariata. L'omissione del desametasone pesa come farmaco mancante, non è letale.
- **INF-013**: La daptomicina, citata dal copione, mancava dalla matrice: aggiunta, con la vancomicina come alternativa da linea guida. Aggiunta anche l'omissione letale dell'antibiotico, oltre a quella della chirurgia già presente.
- **INF-014**: Piperacillina/tazobactam facoltativa: il copione la vuole in empirico, ma il referto dice già MRSA. Aggiunta l'omissione letale dell'antibiotico, oltre alla rimozione del catetere già presente.
- **INF-015**: **Terapia principale non prescrivibile:** cotrimossazolo, amikacina, gentamicina.
- **INF-016**: **Terapia principale non prescrivibile:** amikacina, gentamicina.
- **INF-017**: Stessa regola di INTMED-001: basta uno tra amoxicillina/clavulanato e azitromicina. Amoxicillina semplice, claritromicina e doxiciclina mancano.
- **INF-018**: Doxiciclina e ampicillina/sulbactam mancano: lo schema si può fare solo a metà. Azitromicina non appropriata perché il copione la esclude per la cardiopatia. FANS controindicati per l'anticoagulante: linea guida.
- **INF-019**: Claritromicina, linezolid e idrocortisone mancano. Benzodiazepine controindicate, tranne che per l'intubazione: linea guida.
- **INF-020**: Vancomicina facoltativa: il copione la inserisce, ma dice di toglierla se non c'è colonizzazione da MRSA, ed è così. Oseltamivir e linezolid mancano.
- **INF-021**: **Allergia attiva sul motore:** amoxicillina/clavulanato e piperacillina/tazobactam portano a voto insufficiente; ceftriaxone libero, come dice il copione. Il copione parla di reazione «non severa»: resta letale come le altre allergie del catalogo.
- **INF-022**: **Terapia principale non prescrivibile:** vancomicina orale e fidaxomicina. In prontuario c'è solo quella endovena, inefficace qui: non appropriata. Metronidazolo facoltativo, oggi seconda scelta.
- **INF-023**: Il copione non nomina la molecola: piperacillina/tazobactam è l'unica adatta in prontuario; cefepime manca. FANS controindicati con 42.000 piastrine: linea guida.
- **INF-024**: **Terapia principale non prescrivibile:** oxacillina, rifampicina, gentamicina, cefazolina. La regola letale si soddisfa scrivendo la terapia nel referto. Vancomicina non appropriata perché il referto dice MSSA: in empirico, su protesi, sarebbe però corretta.
- **INF-025**: **Terapia principale non prescrivibile:** artesunato, artemetere/lumefantrina. Vuoi che ometterli diventi letale dopo la PR 74?
- **REUMA-002**: Il copione non nomina la molecola: vancomicina o ceftriaxone scelte da me sui cocchi Gram positivi; oxacillina manca. L'omissione dell'antibiotico è letale. L'ordine «prima l'ago» non è giudicato dalla regola.
- **REUMA-003**: Duloxetina, pregabalin e amitriptilina non in prontuario e non citate. Oppioidi forti non appropriati: linea guida.
- **REUMA-004**: Micofenolato, errore atteso, non in prontuario. Steroide facoltativo. FANS non appropriati per il rene: linea guida.
- **REUMA-005**: Omettere lo steroide è letale. Gastroprotezione facoltativa. Il metilprednisolone vale come alternativa: linea guida, per l'amaurosi.
- **REUMA-006**: Allopurinolo in acuto non appropriato, non «controindicato»: ACR 2020 ammette di iniziarlo durante l'attacco con copertura antinfiammatoria. Il copione lo vieta.
- **REUMA-007**: Il copione vuole due FANS in sequenza: la matrice ne richiede uno. Steroide e metotrexato non appropriati nella forma assiale: linea guida.
- **REUMA-008**: Metotrexato facoltativo: il copione lo riserva a «se l'artrite resta».
- **REUMA-009**: Nifedipina, prima scelta nel Raynaud, manca. Beta-bloccanti controindicati: linea guida. Inibitore di pompa facoltativo per la pirosi.
- **REUMA-010**: FANS facoltativo: il copione accetta anche quello topico, che manca in prontuario.
- **REUMA-011**: Dose attesa 12,5-15 mg: non giudicata dalla matrice.
- **REUMA-012**: Metotrexato e folato attesi anche se già in corso: rinnovarli è la decisione del caso.
- **REUMA-013**: **Terapia principale non prescrivibile:** lacrime artificiali. Anche il collirio di ciclosporina, errore atteso, manca.
- **REUMA-014**: Prescrivere metotrexato in gravidanza è letale. Acido acetilsalicilico facoltativo: linea guida, prevenzione della preeclampsia.

## Casi senza regole letali (76)

Non c'è un errore letale indiscutibile, oppure una regola punirebbe chi segue il copione.

- **EMAT-001**: Iter diagnostico.
- **EMAT-002**: Leucemia cronica stabile.
- **EMAT-003**: Leucemia cronica stabile.
- **EMAT-004**: Leucemia cronica stabile.
- **EMAT-005**: Gravidanza e malattia stabili.
- **EMAT-006**: Paziente asintomatico.
- **EMAT-007**: Iter diagnostico, nessuna emorragia.
- **EMAT-008**: Nessuna emergenza descritta.
- **EMAT-009**: Iter diagnostico.
- **EMAT-010**: Nessuna emergenza descritta.
- **EMAT-011**: Nessuna emergenza descritta.
- **EMAT-012**: Iter diagnostico.
- **EMAT-013**: Nessuna emergenza oncologica.
- **EMAT-014**: Controllo programmato.
- **EMAT-015**: Osservazione: la condotta corretta è non trattare.
- **EMAT-016**: Nessuna emergenza.
- **EMAT-017**: Basso rischio, nessun evento vascolare.
- **EMAT-018**: Paziente asintomatico.
- **EMAT-019**: Osservazione: la condotta corretta è non trattare.
- **EMAT-020**: Nessuna compressione midollare descritta.
- **EMAT-021**: Anemia cronica stabile.
- **EMAT-022**: La paziente rifiuta la trasfusione da capace: omettere il trattamento è la condotta corretta.
- **EMAT-023**: Nessuna emorragia, nessuna febbre.
- **EMAT-024**: Il copione non cita l'antibiotico: una regola letale punirebbe chi lo segue.
- **EMAT-025**: Nessuna emergenza, ritmo non documentato.
- **GERIA-001**: Delirium con cause reversibili.
- **GERIA-002**: Le disposizioni anticipate ammettono l'antibiotico solo «se non è accanimento»: l'omissione è discutibile.
- **GERIA-003**: Nessuna aritmia né ischemia.
- **GERIA-004**: Nessun pericolo.
- **GERIA-005**: Frattura stabile, nessun deficit neurologico.
- **GERIA-006**: Quadro lieve e stabile.
- **GERIA-007**: Quadro ambulatoriale; il copione non prevede una valutazione del rischio di suicidio, quindi non la rendo letale.
- **GERIA-008**: Lucida, TC negativa.
- **GERIA-009**: Delirium con causa reversibile.
- **GERIA-011**: Dolore cronico, lucida.
- **GERIA-012**: Spaventato, non violento.
- **GERIA-013**: Rifiuto capace: non trattare è la condotta corretta.
- **GERIA-014**: TC negativa, lucido.
- **GERIA-015**: Il copione non cita la riperfusione: una regola letale punirebbe chi lo segue.
- **GERIA-016**: Malattia cronica stabile.
- **GERIA-017**: Delirium risolto.
- **GERIA-019**: Rifiuto capace, nessuna emergenza.
- **GERIA-020**: Frattura composta, TC negativa.
- **GERIA-021**: Quadro stabile.
- **GERIA-022**: Lucido, infezione in risoluzione.
- **GERIA-023**: Insonnia semplice.
- **GERIA-024**: Demenza avanzata con piano di cure: l'omissione dell'antibiotico è un errore ma non indiscutibilmente letale.
- **GERIA-025**: Delirium risolto.
- **INF-001**: Cistite non complicata.
- **INF-002**: Cistite ricorrente, nessun segno sistemico.
- **INF-003**: Batteriuria asintomatica: la condotta corretta è non trattare.
- **INF-004**: Cistite senza segni sistemici.
- **INF-005**: Infezione urinaria maschile, stabile e senza febbre.
- **INF-006**: Quadro virale stabile.
- **INF-007**: Emodinamica stabile, lucida: l'omissione pesa come farmaco mancante.
- **INF-008**: Pielonefrite stabile, senza ipotensione.
- **INF-009**: Nessuna ipotensione né disfunzione d'organo descritta.
- **INF-010**: Cistite curabile a domicilio.
- **INF-015**: Nessuna sepsi, gestione ambulatoriale.
- **INF-016**: Cistite senza febbre.
- **INF-017**: Polmonite lieve, gestione ambulatoriale.
- **INF-018**: Non in terapia intensiva, pressione conservata.
- **INF-022**: Stabile, nessun megacolon descritto.
- **INF-025**: L'antimalarico non è prescrivibile e la soluzione non lo nomina: una regola letale punirebbe chi segue il copione.
- **REUMA-001**: Malattia cronica all'esordio.
- **REUMA-003**: Dolore cronico, nessuna infiammazione.
- **REUMA-004**: Impegno renale lieve, nessuna emergenza.
- **REUMA-006**: Attacco di gotta, nessuna sepsi.
- **REUMA-007**: Malattia cronica.
- **REUMA-008**: Artrite periferica stabile.
- **REUMA-009**: Nessuna crisi renale in atto.
- **REUMA-010**: Artrosi.
- **REUMA-011**: Nessun sintomo cranico.
- **REUMA-012**: Controllo programmato.
- **REUMA-013**: Malattia cronica.
- **REUMA-015**: Gram negativo, nessuna sepsi.

## Farmaci mancanti, lista cumulativa lotti 1, 2 e 3 (per la PR 74)

Pronta per `feat/formulary-expansion`. Nessuna di queste voci è stata aggiunta in questa PR.

**Lotto 3, terapia principale oggi non prescrivibile (priorità)**

| Farmaco | Casi |
|---|---|
| Nitrofurantoina | INF-001, 002, 010 |
| Fosfomicina | INF-002, 010 (alternativa in INF-004) |
| Cotrimossazolo | INF-002, 015 |
| Amikacina, gentamicina | INF-009, 015, 016, 024 |
| Vancomicina orale, fidaxomicina | INF-022 |
| Oxacillina, cefazolina, rifampicina | INF-024 (oxacillina anche in REUMA-002) |
| Artesunato, artemetere/lumefantrina | INF-025 |
| Ampicillina/sulbactam | INF-018 (da togliere come scelta in INF-021) |
| Doxiciclina | INF-017, 018 |
| Imatinib, dasatinib e altri inibitori di seconda generazione, ponatinib, asciminib | EMAT-001, 002, 003, 004, 006, 009 |
| Daunorubicina, idarubicina, citarabina, midostaurina, gemtuzumab ozogamicin | EMAT-007, 008, 010 |
| Azacitidina, venetoclax | EMAT-011 (venetoclax anche EMAT-016) |
| Rituximab, ciclofosfamide, doxorubicina, vincristina | EMAT-013 |
| Lacrime artificiali | REUMA-013 |

**Lotto 3, alternative citate dal copione o dalla linea guida**

| Farmaco | Casi |
|---|---|
| Amoxicillina semplice, claritromicina | INF-017, 019 |
| Cefotaxime | INF-008, 011 |
| Cefixima, cefalexina | INF-004, 005 |
| Cefepime | INF-023 |
| Linezolid | INF-019, 020 |
| Moxifloxacina | INF-021 |
| Oseltamivir | INF-020 |
| Idrocortisone | INF-019 |
| Antiretrovirali | INF-006 |
| G-CSF (filgrastim) | INF-023 |
| Antimicotici sistemici (dal sesto giorno di febbre) | INF-023 |
| Nifedipina a rilascio prolungato | REUMA-009 |
| FANS topico | REUMA-010 |
| Micofenolato | REUMA-004 |
| Antiriassorbitivi (alendronato, zoledronato) | GERIA-005, 008, 020 |
| Levodopa, rivastigmina, clozapina | GERIA-012 |
| Integratori nutrizionali orali | GERIA-019 |

**Lotto 3, errori che il copione vuole punire ma che lo studente non può commettere**

Ciprofloxacina (INF-002, 004, 005, 016), cefepime (INF-010), idrossiurea e ruxolitinib (EMAT-017, 018), ibrutinib (EMAT-015, 016), bortezomib (EMAT-019, 020), nilotinib (EMAT-004), ciclosporina in collirio (REUMA-013), amitriptilina (GERIA-007), ossibutinina (GERIA-010, 018), clonidina, doxazosina e nifedipina rapida (GERIA-003, 020).

Chelanti del ferro: nessuno dei 90 casi li richiede.

**Lotto 2, terapia principale oggi non prescrivibile (priorità)**

| Farmaco | Casi |
|---|---|
| ICS+LABA per GINA (budesonide/formoterolo) e steroide inalatorio singolo | PNEUMO-006, PNEUMO-007, PNEUMO-024, INTMED-005, INTMED-023 |
| LABA+LAMA (es. umeclidinio/vilanterolo) e triplice in un solo erogatore | PNEUMO-002, PNEUMO-003 |
| Rifampicina, isoniazide, pirazinamide, etambutolo (anche in associazione fissa) | PNEUMO-022 |
| Nintedanib, pirfenidone | PNEUMO-020 |
| Terlipressina, somatostatina, octreotide | GASTRO-005 |
| Claritromicina, amoxicillina semplice, tetraciclina, bismuto | GASTRO-015, GASTRO-027, INTMED-001 |
| Osimertinib | PNEUMO-019 |
| Antibiotici inalatori (colistina, tobramicina) | PNEUMO-023 |

**Lotto 2, alternative citate dal copione o dalla linea guida**

| Farmaco | Casi |
|---|---|
| Warfarin, acenocumarolo, dabigatran | INTMED-009, INTMED-011, PNEUMO-017 |
| Ceftazidima, cefepime, linezolid, imipenem | INTMED-024, PNEUMO-009, PNEUMO-010 |
| Magnesio solfato | INTMED-023 |
| Prednisolone | INTMED-005, INTMED-023 |
| Tenofovir disoproxil | INTMED-018 |
| Infliximab, azatioprina, ciprofloxacina | GASTRO-020 |
| Carvedilolo, nadololo | GASTRO-017 |
| Procainamide | INTMED-025 |
| Dornase alfa | PNEUMO-014 |
| Roflumilast | PNEUMO-003 |
| Metformina, agonisti GLP-1 | INTMED-002 |
| Dobutamina | INTMED-015 |
| N-acetilcisteina | GASTRO-028 |

**Lotto 2, errori che il copione vuole punire ma che lo studente non può commettere**

Dopamina (INTMED-003, 021), DPP4 (INTMED-002), liotironina (INTMED-007), interferone e ribavirina (INTMED-012, 018), cinacalcet (INTMED-020), flecainide, ajmalina e sotalolo (INTMED-025), teofillina (INTMED-006, PNEUMO-001), farmaci dell'ipertensione polmonare (PNEUMO-016, 017), warfarin nella fibrosi (PNEUMO-020).

**Lotto 1 (PR 70):** levodopa, triptani, immunoglobuline ev, carbamazepina, tenecteplase, labetalolo, nicardipina, urapidil, statine, warfarin, ampicillina, gentamicina, magnesio, idrocortisone, cloruro di calcio, glucosio 10%, lorazepam ev.

**Esami e procedure senza un comando:** breath test per Helicobacter, cateterismo cardiaco destro, ERCP. **Tariffe da confermare:** `hbv-dna` e `hcv-rna`, 70 € stimati.
