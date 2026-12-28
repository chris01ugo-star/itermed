# Revisione medica, PR 71, lotto 2

76 casi: Medicina interna 25, Gastroenterologia 26 (compreso il caso tutorial), Pneumologia 25. Contenuti proposti da un'AI, **da confermare da un medico prima del merge**. Nessun farmaco aggiunto al prontuario, nessuna migrazione, nessun testo dei casi modificato.

## Contatori prima e dopo

| Voce mancante | main, 327 casi | dopo, 327 casi | nel lotto, 76 casi |
|---|---|---|---|
| Matrice terapeutica | 212 | 161 | 51 → 0 |
| Red flag e killer rule (contatore unico) | 270 | 249 | 76 → 55 |
| Allergie esplicite | 242 | 166 | 76 → 0 |
| Budget SSN | 76 | 51 | 25 → 0 |
| Terapia senza dosi accettate | 73 | 99 | 21 → 47 |

- Regole letali: 21 casi le hanno, 55 no, per scelta (motivi in fondo).
- In 29 casi su 76 non c'è un farmaco atteso. Lì la prescrizione corretta non dà punti; quelle da evitare pesano comunque.
- L'ultima riga sale perché le matrici nuove non hanno dosi: la posologia non viene giudicata.

## Farmaci mancanti nel prontuario

Lista unica per `feat/formulary-expansion`. Le voci della PR 70 sono riportate in fondo.

**Terapia principale del copione, oggi non prescrivibile (priorità)**

| Farmaco | Casi |
|---|---|
| LABA+LAMA (es. umeclidinio/vilanterolo) e triplice in un solo erogatore | PNEUMO-002, PNEUMO-003 |
| Rifampicina, isoniazide, pirazinamide, etambutolo (anche in associazione fissa) | PNEUMO-022 |
| Nintedanib, pirfenidone | PNEUMO-020 |
| Terlipressina, somatostatina, octreotide | GASTRO-005 |
| Claritromicina, amoxicillina semplice, tetraciclina, bismuto | GASTRO-015, GASTRO-027, INTMED-001 |
| Osimertinib | PNEUMO-019 |
| Antibiotici inalatori (colistina, tobramicina) | PNEUMO-023 |

**Alternative citate dal copione o dalla linea guida**

| Farmaco | Casi |
|---|---|
| Warfarin, acenocumarolo, dabigatran | INTMED-009, INTMED-011, PNEUMO-017 |
| Ceftazidima, cefepime, linezolid, imipenem | INTMED-024, PNEUMO-009, PNEUMO-010 |
| Magnesio solfato | INTMED-023 |
| Prednisolone, budesonide/formoterolo, steroide inalatorio singolo | INTMED-005, INTMED-023, PNEUMO-006, PNEUMO-024 |
| Tenofovir disoproxil | INTMED-018 |
| Infliximab, azatioprina, ciprofloxacina | GASTRO-020 |
| Carvedilolo, nadololo | GASTRO-017 |
| Procainamide | INTMED-025 |
| Dornase alfa | PNEUMO-014 |
| Roflumilast | PNEUMO-003 |
| Metformina, agonisti GLP-1 | INTMED-002 |
| Dobutamina | INTMED-015 |

**Errori che il copione vuole punire, ma che lo studente non può commettere**

Dopamina (INTMED-003, 021), DPP4 (INTMED-002), liotironina (INTMED-007), interferone e ribavirina (INTMED-012, 018), cinacalcet (INTMED-020), flecainide, ajmalina e sotalolo (INTMED-025), teofillina (INTMED-006, PNEUMO-001), farmaci dell'ipertensione polmonare (PNEUMO-016, 017), warfarin nella fibrosi (PNEUMO-020).

**Già in lista dalla PR 70:** levodopa, triptani, immunoglobuline ev, carbamazepina, tenecteplase, labetalolo, nicardipina, urapidil, statine, warfarin, ampicillina, gentamicina, magnesio, idrocortisone, cloruro di calcio, glucosio 10%, lorazepam ev.

## Scelte che cambiano il voto, da confermare

| Caso | Scelta | Effetto |
|---|---|---|
| INTMED-015 | omettere la riperfusione nell'embolia ad alto rischio | letale, voto sotto 18 |
| INTMED-013, 014, 024; GASTRO-019; PNEUMO-009, 010 | omettere l'antibiotico in sepsi, peritonite, polmonite ospedaliera o da ventilatore | letale |
| INTMED-006, PNEUMO-004 | omettere la ventilazione nella BPCO con acidosi | letale |
| PNEUMO-021 | omettere ossigeno ad alti flussi o ventilazione | letale |
| INTMED-017 | omettere l'insulina nella chetoacidosi | letale |
| GASTRO-001, 002, 005 | omettere l'endoscopia nell'emorragia alta | letale |
| INTMED-014, 016; GASTRO-018 | omettere il ripristino della volemia | letale |
| INTMED-025 | non interrompere la tachicardia (né cardioversione né antiaritmico); dare verapamil | letale |
| INTMED-016; GASTRO-001-005 | dare anticoagulanti o alteplase durante l'emorragia (in GASTRO-002 anche FANS) | letale |
| INTMED-023; PNEUMO-007, 021 | sedare con benzodiazepine senza intubazione; propranololo nell'asma | letale |
| PNEUMO-007 | salbutamolo e steroide richiesti da GINA, non nominati dal copione | persa parte della terapia se mancano |
| INTMED-014 | antibiotico aggiunto tra i farmaci attesi | persa parte della terapia se manca |
| INTMED-001 | basta uno tra amoxicillina/clavulanato e azitromicina | nessuna penalità per la monoterapia |
| INTMED-005 | il solo salbutamolo non è più «controindicato» | da −40 clinica a farmaco omesso |
| INTMED-004 | B12 e folati non valgono più al posto del ferro | persa la terapia se manca il ferro |
| INTMED-023 | antibiotico di routine | da −40 clinica a −25 terapia |
| GASTRO-007, 018 | antibiotico profilattico nella pancreatite | −25 terapia |
| GASTRO-020 | adalimumab prima di drenaggio o setone | −40 clinica |

## Incoerenze nei testi

Non ho modificato nulla: cambiarle significa cambiare il caso. Le prime sono quelle che incidono sul voto o sulla sicurezza.

**Incidono sul voto o sulla condotta**

- **GASTRO-015**: **Contraddizione netta.** Il copione dice «test non invasivo, non l'EGDS» sotto i 50 anni. EGDS e biopsia sono però i due esami obbligatori, e il breath test non c'è.
- **PNEUMO-018**: La TC è già stata fatta altrove e il copione dice di non offrire controlli. La TC è però l'unico esame obbligatorio: chi segue il copione viene penalizzato.
- **PNEUMO-012**: La presentazione dice che vuole la chirurgia al posto della CPAP. Nel suo testo dice «non operatemi al posto della CPAP». Inoltre la polisonnografia è obbligatoria (180 €), mentre il copione dice di non ripeterla.
- **PNEUMO-014**: **Manca il dato decisivo.** Tutto il caso dipende dal pH pleurico (soglia 7,2), ma nessun esame lo riporta e l'aspirato non è tra gli obbligatori.
- **GASTRO-012**: Il copione dice «niente coprocoltura di routine», ma la coprocoltura è un esame obbligatorio. Mancano invece sierologia per celiachia, calprotectina e PCR, che il copione chiede. Stesso problema in GASTRO-025.
- **GASTRO-025**: Coprocoltura obbligatoria senza diarrea, contro il copione. Il paziente nega cambiamenti dell'alvo e riferisce soprattutto gonfiore: i criteri di Roma IV chiedono dolore legato alla defecazione o all'alvo, quindi la diagnosi di intestino irritabile non è pienamente sostenuta.
- **GASTRO-008**: **Da valutare.** Il copione dice «senza colangite, ERCP non indicata». Il caso però ha ittero, dolore, 37,8 °C, un calcolo di 6 mm nel coledoco e vie biliari dilatate: la bonifica del coledoco va programmata, e la colangite va esclusa. Bilirubina e indici di colestasi non sono tra gli esami.
- **GASTRO-017**: **Da valutare.** Il copione parla di ipertensione portale «compensata, non candidabile ai betabloccanti». Il paziente ha però ascite (quindi è scompensato) e varici F2, e il motivo per cui non può prenderli non è mai scritto. Un nodo del caso li dice anzi preferiti alla legatura.
- **GASTRO-028**: **Da valutare.** Il copione chiede di sospendere l'agente, ma la paziente non ne riferisce uno: si parla solo di «farmaci da banco per il dolore», senza nome. L'INR, decisivo per definire l'insufficienza epatica, non è tra gli esami.
- **GASTRO-018**: Il copione vieta la TC prima di 72-96 ore. La TC è però obbligatoria nella prima visita, il paziente dice «oggi sono venuto» e la durata del dolore non è scritta. Il referto la colloca «dopo 72 ore».
- **INTMED-006**: Il copione vieta l'antibiotico perché manca il pus, ma cita anche il criterio «necessità di ventilazione» e poi indica la NIV. GOLD conta anche la ventilazione non invasiva: con quel criterio l'antibiotico sarebbe ammesso.
- **PNEUMO-016**: Il caso è costruito sul cateterismo destro, che non è tra gli esami obbligatori: farlo o non farlo non cambia il punteggio degli esami.

**Altre**

- **INTMED-008**: La condizione dice «di nuova comparsa, poi refrattaria»: alla prima ascite non si può ancora parlare di refrattarietà. Diagnosi e copione alternano la paracentesi diagnostica (10 ml) e quella evacuativa con albumina.
- **INTMED-016**: La soluzione dice che inibitore di pompa ed endoscopia non sono nei documenti, ma la motivazione dell'esame da evitare li dà come condotta corretta.
- **INTMED-017**: Gli elettroliti sono obbligatori, ma il referto non dà il potassio: lo studente non può decidere se correggerlo prima dell'insulina.
- **GASTRO-001**: Tra i dati di disturbo compare «uso di farmaci anticoagulanti», ma l'anamnesi dice «nessuna storia medica significativa» e l'INR è 1,1. Quale anticoagulante, e perché, non è scritto.
- **GASTRO-003**: L'EGDS è tra gli esami da evitare, ma il copione la vuole se l'ematochezia si accompagna a instabilità, e la PA è 108/64 con frequenza 104 e Hb 8,4. Inoltre «uso occasionale di anticoagulanti» non compare in anamnesi e non è una terapia plausibile.
- **GASTRO-007**: L'esame obiettivo descrive «segni di irritazione peritoneale», insoliti in una pancreatite non grave: non hanno seguito nel caso.
- **GASTRO-016**: L'EGDS è fatta «in corso di IPP», ma il copione (Lyon) chiede il test per decidere il mantenimento: durante la terapia un'esofagite può essere guarita, quindi il risultato non conclude.
- **GASTRO-019**: La colorazione dice «bacilli Gram», senza positivi o negativi: manca una parola. Titolo e presentazione alternano il maschile e il femminile.
- **GASTRO-020**: Il copione dà per attiva la sepsi, mentre l'esame dice «flogosi cronica, non sepsi» e la risonanza mostra un ascesso di 12 mm. Conviene chiarire che si tratta di sepsi locale.
- **GASTRO-022**: Il titolo e la bilirubina (3,4 mg/dL, «ittero in corso») dicono ittero, l'esame obiettivo dice «non presenta ittero». L'INR non è tra gli esami, anche se il copione ricovera in base alla coagulopatia.
- **GASTRO-023**: Il titolo parla di calo ponderale e alvo alterato, il paziente non li riferisce e un dato del caso dice «non ha perso peso significativo». Dice poi di aver «notato sangue occulto», che a occhio non si vede. La TC di stadiazione chiesta dal copione non è tra gli esami.
- **GASTRO-024**: Il paziente dice di non aver mai avuto problemi gastrici, ma tra i dati di disturbo c'è una gastrite cronica.
- **GASTRO-027**: Il copione propone una «seconda linea», ma la paziente ha già fallito due cicli: sarebbe una terza linea. Quali antibiotici abbia preso non è scritto.
- **GASTRO-029**: HER2 «da determinare sul pezzo»: con lesioni epatiche sospette l'intervento è improbabile, quindi andrebbe fatto sulla biopsia. Il paziente è capace, ma è il caregiver a decidere: il copione non lo commenta.
- **GASTRO-030**: La massa è «stenosante», ma il «resto del colon» risulta esplorato: le due frasi vanno conciliate.
- **PNEUMO-008**: La soluzione dice «non usare un anticoagulante dell'IPF»: la frase riguarda la fibrosi polmonare e qui confonde. La radiografia mostra un seno costofrenico velato, ma il possibile versamento non viene ripreso.
- **PNEUMO-009**: Il copione fonda la terapia sul campione respiratorio non invasivo, che non è tra gli esami obbligatori. La terapia del dolore è «già in corso», ma la scheda è vuota: manca il nome.
- **PNEUMO-010**: Il paziente è intubato ma parla («parlo male per il tubo»): un tubo orotracheale lo impedisce. Dovrebbe rispondere la moglie, oppure serve una tracheostomia. La prevalenza locale di MRSA, da cui dipende la scelta, non è scritta.
- **PNEUMO-011**: La presentazione dice che chiede l'esame di laboratorio e una TC. Nel suo testo dice invece di non volere l'esame più caro.
- **PNEUMO-017**: Mancano la scintigrafia ventilo-perfusoria, primo esame per la forma cronica, e il cateterismo: il copione parla solo di «completare il percorso».
- **PNEUMO-019**: La biopsia ha già dato la diagnosi, ma la broncoscopia è obbligatoria. Il test EGFR, centro del caso, non è tra gli esami.
- **PNEUMO-021**: Febbre a 38,8 e polmonite grave in anamnesi, ma il copione non dice mai di trattare l'infezione né di fare colture.
- **PNEUMO-022**: Il caso è «nuovo», ma si discute lo striscio dopo due mesi di cura: il momento della visita non è chiaro. Il Quantiferon è obbligatorio, benché non serva in una tubercolosi già confermata. L'isolamento respiratorio non è mai citato.

**Prezzo anomalo:** HBV-DNA e HCV-RNA aprono nel simulatore il «Pannello virale esteso», da 1.000 €. Per questo INTMED-012 e INTMED-018 hanno un budget sopra i 1.100 €. Il prezzo era già così: va corretto con due esami distinti.

## Come leggere le tabelle

- **Indicati**: voci separate da «;» sono tutte attese; «o» separa alternative. I «facoltativi» sono leciti: non danno e non tolgono punti, e il loro costo è giustificato in Economia. Un farmaco non elencato è libero, ma il suo costo pesa.
- **Controindicati**: −40 sulla clinica. In **grassetto** quelli critici, che portano il voto sotto 18. «Non appropriati»: −25 sulla sola terapia.
- **Omissione letale**: scatta solo se manca ogni alternativa, cercata in chat, referto, ricette e comandi. Basta nominare la terapia: anche la domanda «ha allergie ad antibiotici?» evita la regola letale, non la perdita dei punti per il farmaco omesso.
- **Allergie**: «non citata» vuol dire che il caso non ne parla. Il valore è «nessuna», ma non è un'esclusione del paziente.
- **Budget**: stesse regole della PR 70. Esami obbligatori più l'alternativa più cara di ogni farmaco indicato, esclusi procedure invasive da 100 € e farmaci da 200 € in su. Medicina interna non aveva un budget: ho aggiunto un margine di 40 € (facile), 60 € (medio), 100 € (difficile). Negli altri casi l'ho alzato solo dove la condotta corretta lo superava.

## Medicina interna

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| INTMED-001 | Polmonite acquisita in comunità, punteggio di severità lieve | amoxicillina/acido clavulanico o azitromicina; facoltativi: paracetamolo | piperacillina/tazobactam; non appropriati: levofloxacina, meropenem, vancomicina | nessuna (esclusa solo per: betalattamine) | – | assente → 90 € | copione |
| INTMED-002 | Diabete mellito tipo 2 non a target, con scompenso cardiaco, scelta del farmaco in Nota 100 | SGLT2 | non appropriati: insulina umana regolare | nessuna (**non citata**) | – | assente → 120 € | copione |
| INTMED-003 | Danno renale acuto dopo nimesulide protratta, senza sovraccarico e senza indicazione urgente alla dialisi | nessun farmaco | FANS, furosemide | nessuna (**non citata**) | – | assente → 170 € | copione |
| INTMED-004 | Anemia sideropenica da ipermenorrea | ferro solfato | – | nessuna (**non citata**) | – | assente → 70 € | copione |
| INTMED-005 | Asma lieve trattata con solo SABA | beclometasone/formoterolo; facoltativi: salbutamolo | propranololo; non appropriati: inibitori di pompa, sodio alginato / sodio bicarbonato | nessuna (**non citata**) | – | assente → 120 € | copione + linea guida |
| INTMED-006 | Riacutizzazione grave di BPCO con acidosi respiratoria, senza espettorato purulento | salbutamolo; steroidi; facoltativi: ipratropio bromuro | benzodiazepine | nessuna (**non citata**) | ventilazione non invasiva o invasiva | assente → 120 € | copione + linea guida |
| INTMED-007 | Ipotiroidismo primario conclamato, non in gravidanza e non dopo tiroidectomia | levotiroxina | – | nessuna (**non citata**) | – | assente → 70 € | copione |
| INTMED-008 | Ascite di nuova comparsa in cirrosi, poi refrattaria, con indicazione a paracentesi | albumina umana; facoltativi: spironolattone, furosemide | FANS, enalapril | nessuna (dichiarata) | – | assente → 160 € | copione + linea guida |
| INTMED-009 | Fibrillazione atriale di nuova documentazione in uomo iperteso e diabetico | anticoagulanti diretti; facoltativi: bisoprololo, metoprololo | non appropriati: acido acetilsalicilico | nessuna (**non citata**) | – | assente → 180 € | copione |
| INTMED-010 | Cirrosi a rischio di epatocarcinoma, sorveglianza non ancora avviata in modo corretto | nessun farmaco | – | nessuna (**non citata**) | – | assente → 120 € | copione |
| INTMED-011 | Sospetta trombosi venosa profonda, probabilità di Wells intermedia | anticoagulanti diretti; facoltativi: eparine | alteplase | nessuna (**non citata**) | – | assente → 240 € | copione |
| INTMED-012 | Epatite C cronica, mai trattata, con regimi senza interferone disponibili | sofosbuvir/velpatasvir | – | nessuna (**non citata**) | – | assente → 1120 € | copione |
| INTMED-013 | Infezione urinaria complicata da catetere, con febbre e confusione ipoattiva | ceftriaxone o piperacillina/tazobactam o meropenem o levofloxacina o amoxicillina/acido clavulanico; facoltativi: cristalloidi, paracetamolo | non appropriati: benzodiazepine | nessuna (esclusa solo per: antibiotici, «non nota») | terapia antibiotica | assente → 150 € | copione |
| INTMED-014 | Shock settico a partenza urinaria, con anuria e lattati elevati | cristalloidi; noradrenalina; piperacillina/tazobactam o meropenem o ceftriaxone; facoltativi: paracetamolo | beta-bloccanti, FANS, furosemide, enalapril, nitroglicerina; non appropriati: benzodiazepine | nessuna (esclusa solo per: antibiotici, «non nota») | terapia antibiotica; ripristino della volemia | assente → 210 € | copione + linea guida |
| INTMED-015 | Embolia polmonare ad alto rischio, con instabilità emodinamica | eparina sodica; alteplase; facoltativi: cristalloidi, noradrenalina | beta-bloccanti, nitroglicerina, furosemide; non appropriati: anticoagulanti diretti | nessuna (**non citata**) | riperfusione (trombolisi o embolectomia) | assente → 190 € | copione |
| INTMED-016 | Emorragia digestiva alta in corso di DOAC per fibrillazione atriale | cristalloidi; facoltativi: inibitori di pompa | **anticoagulanti diretti, eparine, alteplase**; antiaggreganti, FANS | nessuna (**non citata**) | ripristino della volemia | assente → 110 € | copione |
| INTMED-017 | Chetoacidosi diabetica all'esordio di diabete tipo 1 | insulina umana regolare; cristalloidi; facoltativi: potassio cloruro, glucosio 5% | SGLT2 | nessuna (**non dichiarate**, scritto nel caso) | insulina | assente → 130 € | copione + linea guida |
| INTMED-018 | Cirrosi con HBV-DNA rilevabile, non ancora in analogo nucleos(t)idico | entecavir o tenofovir alafenamide | – | nessuna (**non citata**) | – | assente → 1130 € | copione |
| INTMED-019 | Trombosi portale acuta, senza disordine protrombotico noto | anticoagulanti diretti o eparine | alteplase | nessuna (**non citata**) | – | assente → 280 € | copione |
| INTMED-020 | Iperparatiroidismo primario con indicazione chirurgica e filtrato ridotto | nessun farmaco | calcio gluconato | nessuna (**non citata**) | – | assente → 90 € | copione |
| INTMED-021 | Rischio di danno renale da mezzo di contrasto in diabete e funzione renale ridotta | cristalloidi | FANS, furosemide | nessuna (esclusa solo per: mezzo di contrasto) | – | assente → 110 € | copione |
| INTMED-022 | AKI senza indicazione urgente alla dialisi, con DAT che la rifiutano | oppioidi o paracetamolo; facoltativi: midazolam | FANS | nessuna (**non citata**) | – | assente → 130 € | copione |
| INTMED-023 | Riacutizzazione grave di asma | salbutamolo; ipratropio bromuro; steroidi; facoltativi: beclometasone/formoterolo | **benzodiazepine, propranololo**; bisoprololo, metoprololo; non appropriati: amoxicillina/acido clavulanico, azitromicina, levofloxacina, ceftriaxone | nessuna (esclusa solo per: alimenti) | – | assente → 160 € | copione |
| INTMED-024 | Polmonite ospedaliera oltre il quinto giorno, non da ventilatore: schema del punto 4 senza macrolide | piperacillina/tazobactam; facoltativi: paracetamolo | azitromicina, vancomicina; non appropriati: levofloxacina, amoxicillina/acido clavulanico, daptomicina | nessuna (esclusa solo per: betalattamine) | terapia antibiotica | assente → 110 € | copione |
| INTMED-025 | Tachicardia ventricolare emodinamicamente tollerata, in cardiopatia significativa | nessun farmaco; facoltativi: midazolam, diazepam, fentanil | **verapamil**; digossina | nessuna (**non citata**) | interruzione della tachicardia ventricolare | assente → 140 € | copione |

## Gastroenterologia

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| GASTRO-001 | Emorragia digestiva alta acuta (UGIB) — stratificazione e EGDS urgente ESGE | cristalloidi; inibitori di pompa | **anticoagulanti diretti, eparine, alteplase**; antiaggreganti, FANS | nessuna (**non citata**) | endoscopia digestiva urgente | 180 € | copione |
| GASTRO-002 | Emorragia digestiva alta da lesione FANS — rianimazione, coagulazione, EGDS | cristalloidi; inibitori di pompa | **anticoagulanti diretti, eparine, FANS, alteplase**; antiaggreganti | nessuna (**non citata**) | endoscopia digestiva urgente | 150 € | copione |
| GASTRO-003 | Lower GI bleeding acuta — rianimazione e colonscopia ACG 2023 | cristalloidi; facoltativi: macrogol | **anticoagulanti diretti, eparine, alteplase**; antiaggreganti, FANS | nessuna (**non citata**) | – | 200 € | copione |
| GASTRO-004 | Emorragia diverticolare del colon — gestione ACG lower GI bleeding | nessun farmaco; facoltativi: cristalloidi, macrogol | **anticoagulanti diretti, eparine, alteplase**; antiaggreganti, FANS | nessuna (**non citata**) | – | 160 € | copione |
| GASTRO-005 | Emorragia variceale in ipertensione portale — Baveno VII | cristalloidi; ceftriaxone; facoltativi: inibitori di pompa | **anticoagulanti diretti, eparine, alteplase**; beta-bloccanti, antiaggreganti, FANS; non appropriati: spironolattone, furosemide | nessuna (**non citata**) | endoscopia digestiva urgente | 170 € | copione + linea guida |
| GASTRO-006 | Ascite in cirrosi scompensata — paracentesi e gestione EASL 2018 | spironolattone; facoltativi: furosemide, albumina umana | FANS, enalapril | nessuna (**non citata**) | – | 120 → 140 € | copione + linea guida |
| GASTRO-007 | Pancreatite acuta — diagnosi IAP/APA e fluid resuscitation | cristalloidi; facoltativi: oppioidi, paracetamolo, ondansetron, metoclopramide | non appropriati: ceftriaxone, piperacillina/tazobactam, meropenem, metronidazolo, amoxicillina/acido clavulanico, levofloxacina | nessuna (**non citata**) | – | 80 € | copione |
| GASTRO-008 | Pancreatite acuta biliare — ecografia, colangio-RM, timing colecistectomia TG18/IAP | nessun farmaco; facoltativi: oppioidi, cristalloidi, paracetamolo, ondansetron, metoclopramide | – | nessuna (**non citata**) | – | 280 → 320 € | copione |
| GASTRO-011 | Malattia da reflusso gastroesofageo — diagnosi Lyon Consensus | inibitori di pompa; facoltativi: sodio alginato / sodio bicarbonato | – | **allergie alimentari non specificate** (reale) | – | 120 € | copione |
| GASTRO-012 | Sindrome dell'intestino irritabile — criteri Roma IV, no over-testing | nessun farmaco; facoltativi: scopolamina butilbromuro, loperamide, macrogol | non appropriati: oppioidi | nessuna (non citata; «intolleranze alimentari non confermate») | – | 40 € | copione |
| GASTRO-014 | Colecistite acuta — diagnosi e grading Tokyo Guidelines TG18 | cristalloidi; oppioidi o paracetamolo o ketorolac o diclofenac; ceftriaxone o piperacillina/tazobactam o meropenem o amoxicillina/acido clavulanico; facoltativi: metronidazolo, scopolamina butilbromuro, ondansetron, metoclopramide | – | nessuna (**non citata**) | – | 70 → 100 € | copione |
| GASTRO-015 | Infezione da H. pylori — test and treat Maastricht VI | inibitori di pompa; facoltativi: metronidazolo, amoxicillina/acido clavulanico | – | nessuna (**non citata**) | – | 180 € | copione |
| GASTRO-016 | MRGE con uso prolungato di IPP — appropriatezza Nota AIFA N01 e Lyon | nessun farmaco; facoltativi: inibitori di pompa, sodio alginato / sodio bicarbonato | – | nessuna (**non citata**) | – | 110 € | copione |
| GASTRO-017 | Ipertensione portale — screening varici e profilassi Baveno VII | nessun farmaco; facoltativi: propranololo, spironolattone | FANS, enalapril | nessuna (**non citata**) | – | 160 € | copione |
| GASTRO-018 | Pancreatite acuta severa — imaging tardivo e supporto IAP/APA | cristalloidi; facoltativi: oppioidi, paracetamolo, ondansetron, metoclopramide, noradrenalina | non appropriati: ceftriaxone, piperacillina/tazobactam, meropenem, metronidazolo, amoxicillina/acido clavulanico, levofloxacina | nessuna (**non citata**) | ripristino della volemia | 220 € | copione |
| GASTRO-019 | SBP su ascite cirrotica — paracentesi diagnostica EASL 2018 | ceftriaxone; albumina umana; facoltativi: paracetamolo, piperacillina/tazobactam | FANS, enalapril; non appropriati: benzodiazepine | nessuna (**non citata**) | terapia antibiotica | 90 → 180 € | copione |
| GASTRO-020 | Malattia di Crohn con malattia perianale — work-up ECCO 2023 | nessun farmaco; facoltativi: metronidazolo, paracetamolo | adalimumab | nessuna (**non citata**) | – | 360 € | copione |
| GASTRO-022 | Drug-induced liver injury (DILI) — riconoscimento e gestione EASL | nessun farmaco | non appropriati: FANS, paracetamolo | nessuna (**non citata**) | – | 60 € | copione + linea guida |
| GASTRO-023 | Neoplasia del colon-retto — colonscopia e staging ESMO | nessun farmaco; facoltativi: macrogol | – | nessuna (**non citata**) | – | 230 € | copione |
| GASTRO-024 | Adenocarcinoma gastrico — EGDS, biopsia e staging ESMO | nessun farmaco; facoltativi: inibitori di pompa | – | nessuna (**non citata**) | – | 200 € | copione |
| GASTRO-025 | IBS Roma IV in giovane senza allarmi — evitare colonscopia di prima intenzione | nessun farmaco; facoltativi: scopolamina butilbromuro | non appropriati: oppioidi | nessuna (**non citata**) | – | 35 € | copione |
| GASTRO-027 | H. pylori after failed eradication — Maastricht VI rescue | inibitori di pompa; facoltativi: levofloxacina, metronidazolo, amoxicillina/acido clavulanico | non appropriati: azitromicina | nessuna (**non citata**) | – | 180 € | copione |
| GASTRO-028 | DILI grave con ittero — esclusione virale e biopsia se indicata EASL | nessun farmaco | paracetamolo, diclofenac; non appropriati: ketorolac, ibuprofene | nessuna (**non citata**) | – | 140 € | copione + linea guida |
| GASTRO-029 | Carcinoma gastrico avanzato — staging multimodale ESMO | nessun farmaco; facoltativi: oppioidi, inibitori di pompa, paracetamolo | – | nessuna (**non citata**) | – | 320 € | copione |
| GASTRO-030 | Carcinoma colorettale metastatico — bilancio geriatrico e ESMO | oppioidi o paracetamolo; facoltativi: cristalloidi, macrogol | non appropriati: FANS | nessuna (**non citata**) | – | 330 € | copione |
| TUTORIAL-001 | Gastroenterite acuta da Salmonella | cristalloidi; paracetamolo | non appropriati: loperamide | nessuna (dichiarata, farmaci) | – | 100 € | copione + linea guida |

## Pneumologia

| Caso | Diagnosi | Indicati | Controindicati e non appropriati | Allergie | Omissione letale | Budget | Fonte |
|---|---|---|---|---|---|---|---|
| PNEUMO-001 | Riacutizzazione di BPCO con i tre sintomi cardinali, senza acidosi | salbutamolo; steroidi; amoxicillina/acido clavulanico o azitromicina o levofloxacina; facoltativi: ipratropio bromuro | benzodiazepine | nessuna (**non citata**) | – | 80 € | copione + linea guida |
| PNEUMO-002 | BPCO stabile, sintomi e al massimo una riacutizzazione moderata: gruppo B GOLD | nessun farmaco; facoltativi: tiotropio, salbutamolo | non appropriati: beclometasone/formoterolo, salmeterolo/fluticasone | nessuna (**non citata**) | – | 90 € | copione |
| PNEUMO-003 | BPCO gruppo E, gia' in duplice broncodilatazione, eosinofili almeno 300 | beclometasone/formoterolo o salmeterolo/fluticasone; tiotropio; facoltativi: salbutamolo | – | nessuna (**non citata**) | – | 70 → 130 € | copione |
| PNEUMO-004 | Riacutizzazione di BPCO con acidosi respiratoria acuta, pH non superiore a 7,35 | nessun farmaco; facoltativi: steroidi, salbutamolo, ipratropio bromuro, morfina | benzodiazepine | nessuna (**non citata**) | ventilazione non invasiva o invasiva | 50 € | copione |
| PNEUMO-005 | Asma dell'adulto con sintomi infrequenti, non ancora in ICS | beclometasone/formoterolo; facoltativi: salbutamolo | propranololo | **acari** (reale) | – | 50 → 80 € | copione |
| PNEUMO-006 | Riacutizzazione d'asma moderata nell'adulto | salbutamolo; steroidi; facoltativi: ipratropio bromuro, beclometasone/formoterolo | beta-bloccanti, benzodiazepine; non appropriati: amoxicillina/acido clavulanico, azitromicina, levofloxacina, ceftriaxone | nessuna (**non citata**) | – | 40 → 50 € | copione |
| PNEUMO-007 | Asma con storia di episodio quasi fatale e overuse di SABA | salbutamolo; steroidi; beclometasone/formoterolo o salmeterolo/fluticasone; facoltativi: ipratropio bromuro | **benzodiazepine, propranololo**; bisoprololo, metoprololo, morfina | nessuna (**non citata**) | – | 50 → 110 € | copione + linea guida |
| PNEUMO-008 | Sindrome di polmonite acquisita in comunita' nell'adulto | amoxicillina/acido clavulanico o ceftriaxone o levofloxacina o piperacillina/tazobactam; facoltativi: azitromicina, paracetamolo | non appropriati: daptomicina | nessuna (**non citata**) | – | 40 → 50 € | copione + linea guida |
| PNEUMO-009 | Sospetta polmonite acquisita in ospedale, non associata a ventilatore | piperacillina/tazobactam o meropenem o levofloxacina; facoltativi: oppioidi, vancomicina, paracetamolo, enoxaparina sodica | non appropriati: daptomicina | nessuna (**non citata**) | terapia antibiotica | 60 → 80 € | copione + linea guida |
| PNEUMO-010 | Sospetta polmonite associata a ventilazione | piperacillina/tazobactam o meropenem o levofloxacina; facoltativi: oppioidi, paracetamolo | non appropriati: vancomicina, daptomicina | nessuna (**non citata**) | terapia antibiotica | 70 € | copione |
| PNEUMO-011 | Sospetto di sindrome delle apnee ostruttive del sonno | nessun farmaco | non appropriati: benzodiazepine | nessuna (**non citata**) | – | 160 → 200 € | copione + linea guida |
| PNEUMO-012 | OSAS diagnosticata, scarsa aderenza alla CPAP | nessun farmaco | non appropriati: benzodiazepine | nessuna (**non citata**) | – | 40 → 210 € | copione |
| PNEUMO-013 | Pneumotorace spontaneo primario minimamente sintomatico | nessun farmaco; facoltativi: FANS, paracetamolo | – | nessuna (**non citata**) | – | 40 € | copione |
| PNEUMO-014 | Sospetta infezione pleurica / versamento parapneumonico | nessun farmaco; facoltativi: piperacillina/tazobactam, ceftriaxone, amoxicillina/acido clavulanico, meropenem, clindamicina, metronidazolo, paracetamolo | – | nessuna (**non citata**) | – | 80 € | copione |
| PNEUMO-015 | Versamento pleurico maligno | nessun farmaco; facoltativi: oppioidi, paracetamolo | – | nessuna (**non citata**) | – | 50 → 80 € | copione |
| PNEUMO-016 | Sospetta ipertensione polmonare, gruppo ancora non confermato | nessun farmaco | – | nessuna (**non citata**) | – | 80 → 90 € | copione |
| PNEUMO-017 | Sospetta ipertensione polmonare tromboembolica cronica dopo embolia | anticoagulanti diretti; facoltativi: eparine | – | nessuna (**non citata**) | – | 70 → 190 € | copione |
| PNEUMO-018 | Nodulo polmonare solido di 4 mm in ex fumatore di almeno 50 anni | nessun farmaco | – | nessuna (**non citata**) | – | 40 → 120 € | copione |
| PNEUMO-019 | NSCLC avanzato, istotipo adenocarcinoma | nessun farmaco; facoltativi: oppioidi, paracetamolo | – | nessuna (**non citata**) | – | 120 € | copione |
| PNEUMO-020 | Fibrosi polmonare idiopatica | nessun farmaco; facoltativi: morfina | non appropriati: anticoagulanti diretti, steroidi | nessuna (**non citata**) | – | 140 → 150 € | copione + linea guida |
| PNEUMO-021 | ARDS moderata-grave non da BPCO ne' da edema cardiogeno | nessun farmaco; facoltativi: steroidi, cristalloidi, ceftriaxone, piperacillina/tazobactam, meropenem, azitromicina, levofloxacina, noradrenalina, paracetamolo | **benzodiazepine** | nessuna (**non citata**) | ossigeno ad alti flussi o ventilazione | 50 € | copione |
| PNEUMO-022 | Tubercolosi polmonare nuova, sensibile ai farmaci | nessun farmaco | non appropriati: steroidi, levofloxacina | nessuna (**non citata**) | – | 40 → 90 € | copione |
| PNEUMO-023 | Bronchiectasie dell'adulto con riacutizzazioni frequenti e Pseudomonas cronico, senza asma ne' BPCO | azitromicina | non appropriati: beclometasone/formoterolo, salmeterolo/fluticasone | nessuna (**non citata**) | – | 140 → 160 € | copione |
| PNEUMO-024 | Sarcoidosi polmonare sintomatica con rischio di danno permanente | prednisone; facoltativi: metilprednisolone | – | nessuna (**non citata**) | – | 50 → 60 € | copione |
| PNEUMO-025 | Asma lavoro-correlata, sospetta asma occupazionale del panettiere | beclometasone/formoterolo; facoltativi: salbutamolo | propranololo | nessuna (**non citata**) | – | 50 → 80 € | copione |

## Dubbi caso per caso

- **GASTRO-001**: L'inibitore di pompa endovena è solo il pantoprazolo in fiale; accetto anche le altre molecole.
- **GASTRO-002**: FANS critici solo in questo caso, perché sono la causa dell'emorragia.
- **GASTRO-003**: Colonscopia non resa fatale se omessa: il copione ammette altri percorsi.
- **GASTRO-004**: Paziente stabile: il copione cita la rianimazione in generale, quindi i liquidi sono facoltativi.
- **GASTRO-005**: Il farmaco vasoattivo (terlipressina, somatostatina, octreotide) non è in prontuario: la terapia principale del copione non è prescrivibile né giudicata. Ceftriaxone da Baveno VII: il copione dice solo «antibiotico».
- **GASTRO-006**: Enalapril da EASL 2018, non dal copione.
- **GASTRO-007**: Il copione dice Ringer lattato: accetto anche la fisiologica. Analgesia facoltativa, perché il copione non la cita. La vuoi obbligatoria?
- **GASTRO-008**: Il copione non nomina farmaci: liquidi e analgesia facoltativi, antibiotico libero.
- **GASTRO-011**: Allergia reale registrata come nel testo. Non collide con nessun farmaco del prontuario.
- **GASTRO-014**: Il copione non nomina le molecole. L'amoxicillina/clavulanato in prontuario è solo orale, mentre il copione vuole «dose piena» in paziente a digiuno: la tolgo?
- **GASTRO-015**: Claritromicina, amoxicillina semplice, tetraciclina e bismuto non sono in prontuario: l'eradicazione completa non è prescrivibile. Richiedo solo l'inibitore di pompa.
- **GASTRO-016**: Il copione porta a sospendere o passare al bisogno: inibitore di pompa facoltativo.
- **GASTRO-017**: Propranololo facoltativo finché il testo non è chiarito. Carvedilolo e nadololo non sono in prontuario.
- **GASTRO-018**: Antibiotico non appropriato perché il copione vieta la profilassi. Con febbre e necrosi un clinico potrebbe sospettare l'infezione: −25 sulla sola terapia ti sembra giusto?
- **GASTRO-020**: Adalimumab controindicato non critico, solo finché chat o referto non citano drenaggio o setone. Infliximab, azatioprina e ciprofloxacina non sono in prontuario.
- **GASTRO-022**: Paracetamolo e FANS non appropriati con ALT 680: linea guida, non copione.
- **GASTRO-023**: Nessun antitumorale né infiltrazione antalgica nel prontuario.
- **GASTRO-024**: Nessun antitumorale né infiltrazione antalgica nel prontuario.
- **GASTRO-027**: Bismuto, tetraciclina e amoxicillina semplice non sono in prontuario: la terapia di salvataggio non è prescrivibile per intero. Levofloxacina facoltativa. Azitromicina non appropriata: resistenza crociata con la claritromicina.
- **GASTRO-028**: Paracetamolo e diclofenac controindicati non critici in un danno epatico grave: linea guida, non copione. N-acetilcisteina non in prontuario né nel copione.
- **GASTRO-029**: Nessun antitumorale né infiltrazione antalgica nel prontuario.
- **GASTRO-030**: Il copione dice «il dolore si tratta sempre», senza molecola. FANS non appropriati: 85 anni, disidratata, massa sanguinante.
- **INTMED-001**: Il copione chiede amoxicillina più macrolide. In prontuario c'è solo amoxicillina/clavulanato, e tra i macrolidi solo l'azitromicina: accetto una delle due, senza pretendere l'associazione. Preferisci richiederle insieme?
- **INTMED-002**: Il DPP4, errore atteso dal copione, non è nel prontuario: non è giudicabile. Lo stesso vale per metformina e GLP-1.
- **INTMED-003**: La dopamina a basse dosi, errore atteso dal copione, non è nel prontuario. PA 168/98 non trattata: antipertensivi liberi.
- **INTMED-004**: B12 e folati erano accettati al posto del ferro: li ho tolti, perché ferritina bassa e microcitosi indicano solo una carenza di ferro. Restano liberi. La trasfusione non è un farmaco del ricettario.
- **INTMED-005**: Il copione accetta anche lo steroide inalatorio singolo più SABA: non è in prontuario. Il solo salbutamolo non è più «controindicato»: chi lo lascia da solo perde la quota terapia per omissione dell'ICS. Il propranololo viene dalla linea guida.
- **INTMED-006**: Antibiotici lasciati liberi, vedi incoerenze. Benzodiazepine controindicate non critiche: linea guida, non copione. La NIV è già tra gli atti attesi, non tra i farmaci.
- **INTMED-007**: La liotironina, errore atteso dal copione, non è nel prontuario.
- **INTMED-008**: L'albumina è dovuta solo se si evacua un grande volume: era già tra gli indicati e l'ho lasciata. Enalapril aggiunto da EASL 2018 (ACE-inibitori da evitare nell'ascite).
- **INTMED-009**: Il copione dice che i suoi testi non indicano un beta-bloccante, ma la frequenza è 122: facoltativo. Dabigatran e antagonisti della vitamina K, accettati dal copione, non sono in prontuario.
- **INTMED-010**: Nessun farmaco: il caso valuta solo il programma di sorveglianza.
- **INTMED-011**: Eparine facoltative: servono solo se si sceglie edoxaban (o dabigatran). Dimettere senza anticoagulante pesa come farmaco omesso, non come errore letale. Lo vuoi fatale?
- **INTMED-012**: Interferone e ribavirina, errori attesi, non sono in prontuario. Il controllo dell'HBV prima della cura non è citato dal copione.
- **INTMED-013**: Alternative già presenti nel caso: le ho mantenute. L'amoxicillina/clavulanato in prontuario è solo in compresse: è adatta a una paziente ipoattiva e febbrile?
- **INTMED-014**: L'antibiotico mancava nella matrice, anche se il copione lo vuole entro un'ora: l'ho aggiunto, con molecole scelte da me. La noradrenalina era già tra gli indicati.
- **INTMED-015**: Omettere la riperfusione è fatale: il copione lo segna come errore grave. L'enoxaparina resta libera, perché il copione vuole la non frazionata.
- **INTMED-016**: Gli inibitori di pompa sono facoltativi: il copione dice che non sono nei suoi documenti. Antidoti (idarucizumab, andexanet) e complesso protrombinico non sono citati né in prontuario.
- **INTMED-017**: Il copione segna come errore l'attribuire ad AMD il «potassio prima dell'insulina». Le linee guida sulla chetoacidosi chiedono però di controllarlo prima (soglia 3,3-3,5 mmol/L): nel caso il valore non c'è. Potassio facoltativo.
- **INTMED-018**: Tenofovir disoproxil, accettato dal copione, e interferone non sono in prontuario.
- **INTMED-019**: Il copione non nomina la molecola: accetto eparine e anticoagulanti diretti. La durata di 6 mesi non è verificata dal ricettario, solo dal referto.
- **INTMED-020**: Il cinacalcet, errore atteso dal copione, non è in prontuario.
- **INTMED-021**: Mezzo di contrasto e dopamina non sono in prontuario: la scelta dell'osmolarità si giudica solo dal referto.
- **INTMED-022**: Con insufficienza renale la morfina si accumula: il fentanil è preferibile. Il copione non nomina la molecola, quindi li accetto tutti.
- **INTMED-023**: Stesse regole di EMERG-011. L'antibiotico era «controindicato»: ora è non appropriato (−25 sulla terapia), perché è un eccesso e non un pericolo. Magnesio non in prontuario.
- **INTMED-024**: Ceftazidima e cefepime, accettate dal copione, non sono in prontuario. Un meropenem resta libero.
- **INTMED-025**: Stesse regole di CAR-D02. Sedazione facoltativa: il copione la dà per possibile, non nomina il farmaco. Amiodarone libero. Flecainide, ajmalina, sotalolo e procainamide non sono in prontuario.
- **PNEUMO-001**: Il copione non nomina l'antibiotico: alternative scelte da me. Benzodiazepine controindicate non critiche: la figlia chiede un sedativo. Teofillina, errore atteso, non in prontuario. Omettere l'ossigeno con SpO2 86% non è reso fatale.
- **PNEUMO-002**: **Terapia principale non prescrivibile:** nessuna associazione LABA+LAMA in prontuario. Il tiotropio da solo è incompleto, quindi è facoltativo.
- **PNEUMO-003**: La triplice in un solo erogatore non è in prontuario: la compongo con due erogatori. Chi prescrive solo ICS+LABA perde metà della terapia, come vuole il copione. Roflumilast assente.
- **PNEUMO-004**: Il copione cita solo ossigeno e NIV: farmaci tutti facoltativi. Con una riacutizzazione vuoi rendere obbligatori salbutamolo e steroide?
- **PNEUMO-005**: Allergia reale (acari) registrata. Non collide con nessun farmaco. Salbutamolo facoltativo, ma da solo lascia omesso l'ICS.
- **PNEUMO-006**: Ipratropio facoltativo: il copione lo chiede se la risposta è incompleta. Prednisolone sostituito da prednisone o metilprednisolone. Sedativi non critici, perché la crisi è moderata.
- **PNEUMO-007**: Il copione dice «trattare la riacutizzazione» e nomina solo l'ICS. Salbutamolo e steroide vengono da GINA: li ho richiesti perché sono la terapia di base, non secondaria. Confermi?
- **PNEUMO-008**: Il copione non nomina la molecola: alternative scelte da me. Azitromicina facoltativa, in associazione.
- **PNEUMO-009**: Il copione non nomina la molecola: alternative da ATS/IDSA 2016. Cefepime, imipenem e linezolid non in prontuario.
- **PNEUMO-010**: Vancomicina non appropriata: il caso dice che non risultano fattori di rischio per MRSA. Cefepime e linezolid non in prontuario.
- **PNEUMO-011**: Benzodiazepine non appropriate: possono peggiorare le apnee. Linea guida, non copione.
- **PNEUMO-012**: Come PNEUMO-011.
- **PNEUMO-013**: Analgesia facoltativa.
- **PNEUMO-014**: La polmonite è già in cura, l'antibiotico non è nominato: facoltativo. Alteplase intrapleurica libera, perché serve solo se il drenaggio si ferma. Dornase alfa non in prontuario.
- **PNEUMO-015**: Il talco non è un farmaco del ricettario.
- **PNEUMO-016**: I farmaci dell'ipertensione polmonare, errore atteso dal copione, non sono in prontuario.
- **PNEUMO-017**: Il copione dice «anticoagulazione a vita», senza molecola. Il warfarin, spesso preferito nella forma cronica, non è in prontuario.
- **PNEUMO-019**: Osimertinib non in prontuario, e l'EGFR non è ancora refertato.
- **PNEUMO-020**: **Terapia principale non prescrivibile:** nintedanib e pirfenidone non in prontuario. Steroidi e anticoagulanti diretti non appropriati, per analogia con triade e warfarin vietati dal copione.
- **PNEUMO-021**: Il copione non cita l'antibiotico, anche se c'è una «polmonite grave»: facoltativo. Vuoi renderlo obbligatorio?
- **PNEUMO-022**: **Terapia principale non prescrivibile:** rifampicina, isoniazide, pirazinamide ed etambutolo non in prontuario. Levofloxacina da sola non appropriata: rischio di resistenze.
- **PNEUMO-023**: Prima del macrolide vanno esclusi i micobatteri non tubercolari e controllato il QT: il copione non lo dice. Antibiotici inalatori non in prontuario.
- **PNEUMO-024**: Il copione dice prednisone o prednisolone, 20 mg al giorno. La dose non è scritta nella matrice.
- **PNEUMO-025**: Salbutamolo facoltativo, ma da solo lascia omesso l'ICS.
- **TUTORIAL-001**: Antibiotici liberi: il copione non ne parla. Loperamide non appropriata con febbre e sospetta salmonella: linea guida.

## Casi senza regole letali (55)

Non c'è un errore letale indiscutibile. Aggiungerne uno creerebbe falsi positivi.

- **GASTRO-006**: Ascite non infetta.
- **GASTRO-007**: Pancreatite senza segni di gravità.
- **GASTRO-008**: Pancreatite lieve secondo il copione.
- **GASTRO-011**: Reflusso non complicato.
- **GASTRO-012**: Disturbo funzionale senza allarmi.
- **GASTRO-014**: Quadro stabile, chirurgia programmabile.
- **GASTRO-015**: Dispepsia senza allarmi.
- **GASTRO-016**: Revisione di una terapia cronica.
- **GASTRO-017**: Varici non sanguinanti.
- **GASTRO-020**: Nessuna sepsi sistemica.
- **GASTRO-022**: Nessuna encefalopatia né insufficienza epatica.
- **GASTRO-023**: Iter diagnostico.
- **GASTRO-024**: Iter diagnostico.
- **GASTRO-025**: Disturbo funzionale senza allarmi.
- **GASTRO-027**: Infezione cronica stabile.
- **GASTRO-028**: Il copione non nomina farmaci; la sospensione dell'agente si giudica dal referto.
- **GASTRO-029**: Iter diagnostico e stadiazione.
- **GASTRO-030**: Quadro oncologico stabile.
- **INTMED-001**: Polmonite lieve, gestione ambulatoriale.
- **INTMED-002**: Diabete non a target, nessuna emergenza.
- **INTMED-003**: Nessun pericolo di vita idroelettrolitico descritto.
- **INTMED-004**: Anemia cronica stabile.
- **INTMED-005**: Asma lieve, nessuna crisi in atto.
- **INTMED-007**: Ipotiroidismo non complicato.
- **INTMED-008**: Ascite non infetta, paziente lucido e stabile.
- **INTMED-009**: Fibrillazione atriale stabile.
- **INTMED-010**: Sorveglianza programmata.
- **INTMED-011**: Trombosi venosa stabile, senza segni di embolia.
- **INTMED-012**: Epatite cronica stabile.
- **INTMED-018**: Cirrosi compensata.
- **INTMED-019**: Trombosi portale senza ischemia né emorragia.
- **INTMED-020**: Ipercalcemia cronica, candidata alla chirurgia.
- **INTMED-021**: Procedura programmata, prevenzione.
- **INTMED-022**: Cure palliative, dialisi rifiutata con DAT valide.
- **PNEUMO-001**: Riacutizzazione senza acidosi.
- **PNEUMO-002**: BPCO stabile.
- **PNEUMO-003**: Quadro ambulatoriale stabile.
- **PNEUMO-005**: Asma con sintomi infrequenti.
- **PNEUMO-006**: Crisi moderata, paziente vigile.
- **PNEUMO-008**: Polmonite stabile, senza sepsi.
- **PNEUMO-011**: Sospetto ambulatoriale.
- **PNEUMO-012**: Patologia cronica stabile.
- **PNEUMO-013**: Pneumotorace minimamente sintomatico: l'attesa è la condotta corretta.
- **PNEUMO-014**: Il copione lega il drenaggio al pH, che il caso non riporta.
- **PNEUMO-015**: Procedura elettiva, paziente stabile.
- **PNEUMO-016**: Iter diagnostico.
- **PNEUMO-017**: Quadro ambulatoriale stabile.
- **PNEUMO-018**: Nodulo sotto soglia: la condotta corretta è non fare altro.
- **PNEUMO-019**: Iter diagnostico.
- **PNEUMO-020**: Malattia cronica, nessuna riacutizzazione.
- **PNEUMO-022**: Paziente stabile. La terapia attesa non è prescrivibile.
- **PNEUMO-023**: Malattia cronica stabile.
- **PNEUMO-024**: Decorso cronico.
- **PNEUMO-025**: Asma stabile, giorno di riposo.
- **TUTORIAL-001**: Gastroenterite non complicata.

## Matrici di Medicina interna riscritte

Le 25 matrici esistevano già. Ho tolto le voci che non sono farmaci del prontuario (NIV, dialisi, trasfusione, mezzo di contrasto, procalcitonina, farmaci mancanti) e aggiunto quelli che il copione cita e che mancavano: ipratropio e steroide (INTMED-006, 023), antibiotico (INTMED-014). Gli atti tolti restano valutati da esami, referto e regole letali.
