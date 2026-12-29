/**
 * Intervalli posologici dei farmaci indicati, per caso clinico.
 *
 * **Fonte.** Ogni intervallo è ricavato dal copione del caso che lo nomina: la dose è già
 * scritta nel testo del caso (`correctSolution`, `diagnosis`, nodi decisionali, citazioni
 * documentali) insieme alla linea guida o al documento da cui proviene. Il campo `source`
 * riporta quel riferimento, così il report cita la fonte e non la inventa.
 *
 * **Perché per caso e non per farmaco.** La stessa molecola ha dosi diverse secondo lo
 * scenario: l'adrenalina è 0,5 mg intramuscolo nell'anafilassi e 1 mg endovena nell'arresto;
 * il lorazepam è 2 mg endovena nella catatonia e 0,05-0,1 mg/kg nello stato epilettico.
 * Un intervallo unico per molecola accetterebbe la dose sbagliata nello scenario sbagliato.
 *
 * **Niente trappole.** Un farmaco senza intervallo qui resta valutato come prima
 * (`validDosages`, o nessun giudizio sulla dose). Dove il copione dichiara di non fissare
 * una dose («senza milligrammi inventati», «non le fissi una dose in milligrammi»),
 * l'intervallo non viene scritto: il motore non deve giudicare ciò che il caso non chiede.
 */
import type { PosologyRangeSpec } from "@/lib/services/posology-range";

/** Chiave: principio attivo come compare nel prontuario (`activeIngredient`). */
type DrugRanges = Readonly<Record<string, PosologyRangeSpec>>;

/**
 * Intervalli per caso. La chiave del caso è l'id del registro, in maiuscolo
 * (gli id autorali minuscoli, `car-m02`, sono normalizzati in lettura).
 */
const CASE_RANGES: Readonly<Record<string, DrugRanges>> = {
  // ─── Emergenza-urgenza ────────────────────────────────────────────────────
  "EMERG-013": {
    // «Adrenalina intramuscolo 0,5 mg (0,5 mL di 1 mg/mL) nella coscia anterolaterale appena
    // si sospetta»; «I 20-50 mcg endovena sono per il refrattario o per un ambiente specialistico».
    Adrenalina: {
      unit: "mg",
      min: 0.3,
      max: 0.5,
      maxSafe: 0.5,
      routes: ["im"],
      dangerousRoutes: ["ev"],
      modes: ["single"],
      source:
        "EMERG-013, ERC anafilassi: adrenalina 0,5 mg IM nella coscia anterolaterale",
      rationale:
        "Nell'anafilassi la via intramuscolare dà un picco plasmatico rapido e prevedibile; 1 mg endovena non diluito espone a crisi ipertensiva, aritmia e ischemia miocardica.",
    },
  },
  "EMERG-020": {
    // «Nel ritmo non defibrillabile l'adrenalina e 1 mg endovena o intraossea prima possibile,
    // poi ogni 3-5 minuti».
    Adrenalina: {
      unit: "mg",
      min: 1,
      max: 1,
      maxSafe: 1,
      routes: ["ev"],
      source:
        "EMERG-020, ERC ALS: adrenalina 1 mg EV/IO nel ritmo non defibrillabile, poi ogni 3-5 minuti",
      rationale:
        "Nell'arresto la dose di riferimento è 1 mg: una dose maggiore non migliora la sopravvivenza e aumenta il danno post-arresto.",
    },
  },
  "EMERG-022": {
    // «Nel ritmo defibrillabile l'adrenalina 1 mg si da dopo il terzo shock»; «L'amiodarone e 300 mg dopo tre shock».
    Adrenalina: {
      unit: "mg",
      min: 1,
      max: 1,
      maxSafe: 1,
      routes: ["ev"],
      source:
        "EMERG-022, ERC ALS: adrenalina 1 mg EV dopo il terzo shock, poi ogni 3-5 minuti",
    },
    Amiodarone: {
      unit: "mg",
      min: 300,
      max: 300,
      maxSafe: 300,
      routes: ["ev"],
      modes: ["single"],
      source:
        "EMERG-022, ERC ALS: amiodarone 300 mg dopo tre shock, 150 mg dopo cinque",
      rationale:
        "Oltre la dose di carico prevista il margine antiaritmico non cresce, mentre aumentano ipotensione e bradiaritmia.",
    },
  },
  "EMERG-023": {
    Adrenalina: {
      unit: "mg",
      min: 1,
      max: 1,
      maxSafe: 1,
      routes: ["ev"],
      source:
        "EMERG-023, ERC ipotermia: adrenalina 1 mg EV con intervalli di 6-10 minuti sopra 30 °C",
    },
  },
  "EMERG-024": {
    // «Tabella ERC delle droghe: naloxone 0,4-2 mg, ripetere ogni 2-3 minuti»;
    // «Non inventare una dose fuori da 0,4-2 mg».
    Naloxone: {
      unit: "mg",
      min: 0.4,
      max: 2,
      // Soglia validata: nell'overdose da oppioidi la dose cumulativa arriva a 10 mg prima di
      // mettere in dubbio la diagnosi, quindi la red flag scatta solo oltre quel valore.
      maxSafe: 10,
      routes: ["ev", "im"],
      source:
        "EMERG-024, ERC avvelenamenti: naloxone 0,4-2 mg, ripetibile ogni 2-3 minuti",
      rationale:
        "Sopra l'intervallo si ottiene un antagonismo brusco, con astinenza acuta ed edema polmonare; sotto, la depressione respiratoria non si risolve.",
    },
  },
  "EMERG-015": {
    // «10 ml di cloruro di calcio al 10% endovena in 2-5 minuti»; «poi insulina 10 unita e 25 g di glucosio»;
    // «Salbutamolo nebulizzato 10-20 mg, non da solo e non a 5 mg».
    "Calcio cloruro": {
      unit: "ml",
      min: 10,
      max: 10,
      maxSafe: 20,
      routes: ["ev"],
      modes: ["single"],
      source:
        "EMERG-015, ERC iperkaliemia: 10 ml di calcio cloruro al 10% EV in 2-5 minuti",
      rationale:
        "Il calcio stabilizza il potenziale di membrana dei miociti senza abbassare il potassio: la dose serve a proteggere il cuore, non a correggere il valore.",
    },
    "Calcio gluconato": {
      unit: "ml",
      min: 10,
      max: 30,
      maxSafe: 30,
      routes: ["ev"],
      modes: ["single"],
      source:
        "EMERG-015, ERC iperkaliemia: calcio endovena per la stabilizzazione di membrana",
    },
    "Insulina umana regolare": {
      unit: "ui",
      min: 10,
      max: 10,
      maxSafe: 20,
      routes: ["ev"],
      modes: ["single"],
      source:
        "EMERG-015, ERC iperkaliemia: insulina 10 unità con 25 g di glucosio",
      rationale:
        "L'insulina sposta il potassio nel compartimento intracellulare: oltre la dose prevista il rischio è l'ipoglicemia, non un effetto maggiore sul potassio.",
    },
  },
  "EMERG-016": {
    // «Lorazepam 0,05-0,1 mg/kg endovena, massimo 2 mg/min»; «tiamina 100 mg intramuscolo precede il glucosio».
    Lorazepam: {
      unit: "mg",
      min: 0.05,
      max: 0.1,
      perKg: true,
      routes: ["ev"],
      source:
        "EMERG-016, stato epilettico: lorazepam 0,05-0,1 mg/kg EV, ripetibile dopo almeno 10 minuti",
      rationale:
        "Sotto la dose per chilo la crisi non si interrompe e il tempo di stato epilettico si allunga; sopra, la depressione respiratoria anticipa l'intubazione.",
    },
    Tiamina: {
      unit: "mg",
      min: 100,
      max: 100,
      // Soglia validata: i protocolli per l'encefalopatia di Wernicke arrivano a 500 mg per dose,
      // tre volte al giorno, quindi sotto questi valori la red flag sarebbe un falso positivo.
      maxSafe: 500,
      dailyMaxSafe: 1500,
      routes: ["im", "ev"],
      source:
        "EMERG-016, sospetto alcolismo cronico: tiamina 100 mg IM prima del glucosio",
    },
  },
  "EMERG-001": {
    // «salbutamolo 5 mg e ipratropio 0,5 mg nebulizzati con ossigeno, prednisone 40-50 mg per os
    // o idrocortisone 100 mg endovena».
    Salbutamolo: {
      unit: "mg",
      min: 5,
      max: 5,
      maxSafe: 10,
      routes: ["inal"],
      source:
        "EMERG-001, riquadro ERC asma: salbutamolo 5 mg nebulizzato con ossigeno",
    },
    "Ipratropio bromuro": {
      unit: "mg",
      min: 0.5,
      max: 0.5,
      maxSafe: 1,
      routes: ["inal"],
      source: "EMERG-001, riquadro ERC asma: ipratropio 0,5 mg nebulizzato",
    },
    Prednisone: {
      unit: "mg",
      min: 40,
      max: 50,
      perDay: [1],
      routes: ["os"],
      source: "EMERG-001, riquadro ERC asma: prednisone 40-50 mg per os",
    },
    Idrocortisone: {
      unit: "mg",
      min: 100,
      max: 100,
      maxSafe: 200,
      routes: ["ev"],
      source: "EMERG-001, riquadro ERC asma: idrocortisone 100 mg EV",
    },
  },
  "EMERG-011": {
    Salbutamolo: {
      unit: "mg",
      min: 5,
      max: 5,
      maxSafe: 10,
      routes: ["inal"],
      source:
        "EMERG-011, asma grave: salbutamolo 5 mg nebulizzato con ossigeno",
    },
    "Ipratropio bromuro": {
      unit: "mg",
      min: 0.5,
      max: 0.5,
      maxSafe: 1,
      routes: ["inal"],
      source: "EMERG-011, asma grave: ipratropio 0,5 mg nebulizzato",
    },
    Prednisone: {
      unit: "mg",
      min: 40,
      max: 50,
      perDay: [1],
      routes: ["os"],
      source: "EMERG-011, asma grave: prednisone 40-50 mg per os",
    },
    Idrocortisone: {
      unit: "mg",
      min: 100,
      max: 100,
      maxSafe: 200,
      routes: ["ev"],
      source: "EMERG-011, asma grave: idrocortisone 100 mg EV",
    },
  },
  "EMERG-002": {
    // «Sopra 3 il paracetamolo endovena da 1 g e una opzione scritta».
    Paracetamolo: {
      unit: "mg",
      min: 500,
      max: 1000,
      perDay: [1, 2, 3, 4],
      dailyMax: 4000,
      dailyMaxSafe: 6000,
      source:
        "EMERG-002, EAU colica renale: paracetamolo 1 g endovena con NRS sopra 3",
      rationale:
        "Oltre i 4 g nelle 24 ore il margine analgesico non cresce e compare il rischio di epatotossicità da saturazione della glucuronazione.",
    },
  },
  "EMERG-009": {
    // «Iniziare la terapia anticoagulante (80 UI/kg di eparina EV) durante il processo diagnostico».
    "Eparina sodica": {
      unit: "ui",
      min: 80,
      max: 80,
      // Soglia validata: oltre 150 UI/kg il bolo espone a emorragia maggiore, molto prima
      // del triplo della dose indicata.
      maxSafe: 150,
      perKg: true,
      routes: ["ev"],
      modes: ["single"],
      source:
        "EMERG-009, ESC embolia polmonare: eparina 80 UI/kg EV in bolo durante la diagnosi",
      rationale:
        "Il bolo è calcolato sul peso: una dose fissa sottodosa il paziente di taglia maggiore e sovraesponse quello di taglia minore.",
    },
  },

  // ─── Neurologia ───────────────────────────────────────────────────────────
  "NEURO-001": {
    // «tenecteplase 0,25 mg/kg fino a 25 mg in push, oppure alteplase 0,9 mg/kg massimo 90 mg»;
    // «Non usi 0,4 mg/kg».
    Alteplase: {
      unit: "mg",
      min: 0.9,
      max: 0.9,
      maxSafe: 1,
      perKg: true,
      routes: ["ev"],
      source:
        "NEURO-001, AHA/ISO classe 1: alteplase 0,9 mg/kg (massimo 90 mg), 10% in bolo e il resto in 60 minuti",
      rationale:
        "Sopra 0,9 mg/kg cresce il rischio di emorragia intracranica sintomatica; sotto, la ricanalizzazione attesa non si ottiene.",
    },
    Tenecteplase: {
      unit: "mg",
      min: 0.25,
      max: 0.25,
      maxSafe: 0.3,
      perKg: true,
      routes: ["ev"],
      modes: ["single"],
      source:
        "NEURO-001, AHA/ISO classe 1: tenecteplase 0,25 mg/kg, massimo 25 mg, in push",
    },
  },
  "NEURO-003": {
    Alteplase: {
      unit: "mg",
      min: 0.9,
      max: 0.9,
      maxSafe: 1,
      perKg: true,
      routes: ["ev"],
      source:
        "NEURO-003, AHA/ISO: alteplase 0,9 mg/kg prima della trombectomia, non al suo posto",
    },
    Tenecteplase: {
      unit: "mg",
      min: 0.25,
      max: 0.25,
      maxSafe: 0.3,
      perKg: true,
      routes: ["ev"],
      source: "NEURO-003, AHA/ISO: tenecteplase 0,25 mg/kg, massimo 25 mg",
    },
  },
  "NEURO-010": {
    // «metilprednisolone 1 g endovena per 3-5 giorni»; «L'orale 0,5-1 g e raccomandazione debole».
    Metilprednisolone: {
      unit: "mg",
      min: 500,
      max: 1000,
      maxSafe: 1000,
      perDay: [1],
      routes: ["ev"],
      source:
        "NEURO-010, ricaduta di sclerosi multipla: metilprednisolone 1 g EV per 3-5 giorni",
    },
  },
  "NEURO-021": {
    // «La dose consigliata e di 1 g/kg per due giorni consecutivi o di 400 mg/kg per cinque giorni».
    "Immunoglobuline umane endovena": {
      unit: "mg",
      min: 400,
      max: 1000,
      maxSafe: 1000,
      perKg: true,
      routes: ["ev"],
      source:
        "NEURO-021, Guillain-Barré: immunoglobuline 1 g/kg per 2 giorni oppure 400 mg/kg per 5 giorni (totale 2 g/kg)",
    },
  },

  // ─── Malattie infettive e polmonite ───────────────────────────────────────
  "INF-001": {
    // «In donne non in gravidanza si raccomanda nitrofurantoina 50-100 mg quattro volte al giorno per 3-5 giorni».
    Nitrofurantoina: {
      unit: "mg",
      min: 50,
      max: 100,
      perDay: [4],
      routes: ["os"],
      source:
        "INF-001, cistite non complicata: nitrofurantoina 50-100 mg quattro volte al giorno per 3-5 giorni",
      rationale:
        "La nitrofurantoina agisce per concentrazione urinaria: ridurre le somministrazioni azzera le ore di copertura nelle 24 ore.",
    },
  },
  "INF-008": {
    // «cefotaxime 2 g ogni 8 ore o ceftriaxone 2 g ogni 24 ore».
    Ceftriaxone: {
      unit: "mg",
      min: 2000,
      max: 2000,
      perDay: [1],
      routes: ["ev"],
      source:
        "INF-008, pielonefrite senza anomalie: ceftriaxone 2 g ogni 24 ore",
    },
  },
  "INF-009": {
    // «piperacillina/tazobactam 4,5 g ogni 6 ore più amikacina 15 mg/kg ogni 24 ore».
    "Piperacillina/Tazobactam": {
      unit: "mg",
      min: 4500,
      max: 4500,
      perDay: [4],
      routes: ["ev"],
      source:
        "INF-009, pielonefrite con fattore MDR: piperacillina/tazobactam 4,5 g ogni 6 ore",
    },
    Amikacina: {
      unit: "mg",
      min: 15,
      max: 15,
      // Soglia validata: oltre 30 mg/kg la nefro e l'ototossicità diventano attese.
      maxSafe: 30,
      perKg: true,
      perDay: [1],
      routes: ["ev"],
      source:
        "INF-009, pielonefrite con fattore MDR: amikacina 15 mg/kg ogni 24 ore",
      rationale:
        "L'aminoglicoside agisce per picco: la dose unica giornaliera per chilo massimizza l'efficacia e riduce nefro e ototossicità rispetto alle dosi frazionate.",
    },
  },
  "INF-016": {
    // «Una dose singola di amikacina 15 mg/kg o gentamicina 5 mg/kg».
    Amikacina: {
      unit: "mg",
      min: 15,
      max: 15,
      // Soglia validata: oltre 30 mg/kg la nefro e l'ototossicità diventano attese.
      maxSafe: 30,
      perKg: true,
      routes: ["ev", "im"],
      modes: ["single"],
      source:
        "INF-016, IVU da Pseudomonas DTR: amikacina 15 mg/kg in dose singola",
    },
    Gentamicina: {
      unit: "mg",
      min: 5,
      max: 5,
      // Soglia validata: oltre 10 mg/kg la nefro e l'ototossicità diventano attese.
      maxSafe: 10,
      perKg: true,
      routes: ["ev", "im"],
      modes: ["single"],
      source:
        "INF-016, IVU da Pseudomonas DTR: gentamicina 5 mg/kg in dose singola",
    },
  },
  "INF-011": {
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-011 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "INF-011, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
    // «Ceftriaxone 2 g endovena avviato entro un'ora».
    Ceftriaxone: {
      unit: "mg",
      min: 2000,
      max: 2000,
      perDay: [1, 2],
      routes: ["ev"],
      source:
        "INF-011, shock settico da meningococco: ceftriaxone 2 g EV entro un'ora",
    },
  },
  "INF-012": {
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-012 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "INF-012, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
    // «Desametasone 10 mg endovena prima o insieme alla prima dose antibiotica»;
    // «Ceftriaxone 2 g endovena ogni 12 ore».
    Desametasone: {
      unit: "mg",
      min: 10,
      max: 10,
      // Soglia validata: 0,15 mg/kg supera i 10 mg oltre i 67 kg, quindi la red flag
      // scatta solo sopra i 16 mg per dose e i 40 mg al giorno.
      maxSafe: 16,
      dailyMaxSafe: 40,
      perDay: [4],
      routes: ["ev"],
      source:
        "INF-012, meningite batterica: desametasone 10 mg EV prima o insieme alla prima dose di antibiotico",
      rationale:
        "Lo steroide va somministrato prima della lisi batterica indotta dall'antibiotico: dopo, la riduzione del danno infiammatorio e delle sequele uditive non si ottiene.",
    },
    Ceftriaxone: {
      unit: "mg",
      min: 2000,
      max: 2000,
      perDay: [2],
      routes: ["ev"],
      source: "INF-012, meningite batterica: ceftriaxone 2 g EV ogni 12 ore",
    },
  },
  "INF-017": {
    // «amoxicillina 1 g ogni 8 ore per 5-7 giorni più claritromicina 500 mg ogni 12 ore».
    Amoxicillina: {
      unit: "mg",
      min: 1000,
      max: 1000,
      perDay: [3],
      routes: ["os"],
      source:
        "INF-017, CAP ambulatoriale: amoxicillina 1 g ogni 8 ore per 5-7 giorni",
      rationale:
        "Il beta-lattamico è tempo-dipendente: tre somministrazioni tengono la concentrazione sopra la MIC, una sola la lascia scendere per gran parte delle 24 ore.",
    },
    Claritromicina: {
      unit: "mg",
      min: 500,
      max: 500,
      perDay: [2],
      routes: ["os"],
      source: "INF-017, CAP ambulatoriale: claritromicina 500 mg ogni 12 ore",
    },
  },
  "INF-018": {
    // «ceftriaxone 2 g al giorno o ampicillina/sulbactam 3 g ogni 6 ore per 7 giorni, più doxiciclina».
    Ceftriaxone: {
      unit: "mg",
      min: 2000,
      max: 2000,
      perDay: [1],
      routes: ["ev"],
      source:
        "INF-018, CAP ospedalizzata non in terapia intensiva: ceftriaxone 2 g al giorno",
    },
    "Ampicillina/Sulbactam": {
      unit: "mg",
      min: 3000,
      max: 3000,
      perDay: [4],
      routes: ["ev"],
      source:
        "INF-018, CAP ospedalizzata: ampicillina/sulbactam 3 g ogni 6 ore per 7 giorni",
    },
  },
  "INF-021": {
    // «Ceftriaxone 2 g al giorno più clindamicina 600 mg tre volte al giorno o metronidazolo 500 mg quattro volte al giorno».
    Ceftriaxone: {
      unit: "mg",
      min: 2000,
      max: 2000,
      perDay: [1],
      routes: ["ev"],
      source: "INF-021, polmonite da aspirazione: ceftriaxone 2 g al giorno",
    },
    Clindamicina: {
      unit: "mg",
      min: 600,
      max: 600,
      perDay: [3],
      routes: ["ev"],
      source:
        "INF-021, polmonite da aspirazione: clindamicina 600 mg tre volte al giorno",
    },
    Metronidazolo: {
      unit: "mg",
      min: 500,
      max: 500,
      perDay: [4],
      routes: ["os", "ev"],
      source:
        "INF-021, polmonite da aspirazione: metronidazolo 500 mg quattro volte al giorno",
    },
  },
  "INTMED-001": {
    // «AMOXICILLINA 1 gr ogni 8 ore per 5-7 giorni PLUS CLARITROMICINA 500 mg ogni 12 ore
    // oppure AZITROMICINA 500 mg il primo giorno poi 250 mg/die».
    Amoxicillina: {
      unit: "mg",
      min: 1000,
      max: 1000,
      perDay: [3],
      routes: ["os"],
      source:
        "INTMED-001, protocollo CURB-65 0-1: amoxicillina 1 g ogni 8 ore per 5-7 giorni",
    },
    Claritromicina: {
      unit: "mg",
      min: 500,
      max: 500,
      perDay: [2],
      routes: ["os"],
      source:
        "INTMED-001, protocollo CURB-65 0-1: claritromicina 500 mg ogni 12 ore",
    },
    Azitromicina: {
      unit: "mg",
      min: 250,
      max: 500,
      perDay: [1],
      routes: ["os"],
      source:
        "INTMED-001, protocollo CURB-65 0-1: azitromicina 500 mg il primo giorno, poi 250 mg al giorno",
    },
  },
  "INTMED-024": {
    // «piperacillina-tazobactam 4,5 g per 3-4 volte al giorno in infusione prolungata di 3-4 ore».
    "Piperacillina/Tazobactam": {
      unit: "mg",
      min: 4500,
      max: 4500,
      perDay: [3, 4],
      routes: ["ev"],
      source:
        "INTMED-024, HAP oltre il quinto giorno: piperacillina/tazobactam 4,5 g 3-4 volte al giorno in infusione prolungata",
    },
  },

  // ─── Medicina interna e pneumologia ───────────────────────────────────────
  "INTMED-023": {
    // «prednisolone 40-50 mg per 5-7 giorni»; «salbutamolo e ossigeno»; «ipratropio inalatorio».
    Prednisone: {
      unit: "mg",
      min: 40,
      max: 50,
      perDay: [1],
      routes: ["os"],
      source:
        "INTMED-023, GINA riacutizzazione grave: prednisolone 40-50 mg per 5-7 giorni",
    },
    Salbutamolo: {
      unit: "mg",
      min: 2.5,
      max: 5,
      maxSafe: 10,
      routes: ["inal"],
      source:
        "INTMED-023, GINA riacutizzazione grave: SABA inalatorio ripetuto",
    },
    "Ipratropio bromuro": {
      unit: "mg",
      min: 0.5,
      max: 0.5,
      maxSafe: 1,
      routes: ["inal"],
      source: "INTMED-023, GINA riacutizzazione grave: ipratropio inalatorio",
    },
  },
  "INTMED-006": {
    // GOLD: «Corticosteroidi sistemici per 5 giorni»; PNEUMO-001 cita i 40 mg prednisone-equivalente.
    Prednisone: {
      unit: "mg",
      min: 40,
      max: 40,
      perDay: [1],
      routes: ["os"],
      source:
        "INTMED-006, GOLD riacutizzazione: prednisone-equivalente 40 mg al giorno per 5 giorni",
    },
  },
  "PNEUMO-001": {
    // «A dose of 40 mg prednisone-equivalent per day for 5 days is recommended».
    Prednisone: {
      unit: "mg",
      min: 40,
      max: 40,
      perDay: [1],
      routes: ["os"],
      source:
        "PNEUMO-001, GOLD: prednisone-equivalente 40 mg al giorno per 5 giorni",
      rationale:
        "Dosi superiori non riducono i fallimenti terapeutici e aumentano iperglicemia e insonnia; dosi inferiori allungano il recupero del FEV1.",
    },
    Salbutamolo: {
      unit: "mg",
      min: 2.5,
      max: 5,
      maxSafe: 10,
      routes: ["inal"],
      source:
        "PNEUMO-001, GOLD: broncodilatatore a breve durata d'azione, non teofillina",
    },
  },
  "PNEUMO-006": {
    // «prednisolone 40-50 mg al mattino per 5-7 giorni».
    Prednisone: {
      unit: "mg",
      min: 40,
      max: 50,
      perDay: [1],
      routes: ["os"],
      source:
        "PNEUMO-006, GINA riacutizzazione moderata: prednisolone 40-50 mg al mattino per 5-7 giorni",
    },
  },
  "PNEUMO-024": {
    // «Tabella: prednisone o prednisolone, inizio 20 mg una volta al giorno».
    Prednisone: {
      unit: "mg",
      min: 20,
      max: 20,
      perDay: [1],
      routes: ["os"],
      source:
        "PNEUMO-024, sarcoidosi: tabella di dosaggio, inizio 20 mg una volta al giorno",
    },
  },

  // ─── Psichiatria ──────────────────────────────────────────────────────────
  "PSIC-020": {
    // «Il test e' lorazepam 2 mg in vena nell'adulto senza rischio respiratorio»; «1 mg invece di 2 mg» è l'errore.
    Lorazepam: {
      unit: "mg",
      min: 2,
      max: 2,
      // Soglia validata: il lorazepam test della catatonia sale a 4 mg per dose e 8 mg al giorno.
      maxSafe: 4,
      dailyMaxSafe: 8,
      routes: ["ev"],
      source:
        "PSIC-020, catatonia: lorazepam 2 mg EV come test nell'adulto senza rischio respiratorio",
      rationale:
        "1 mg è la dose del bambino, dell'anziano o del paziente a rischio respiratorio: in questo adulto sottostima il test e lascia la catatonia non trattata.",
    },
  },
  "PSIC-021": {
    // «Sotto il 50% a 30 minuti col parenterale si puo' dare un'altra dose di 2 mg»; mantenimento almeno tre volte al giorno.
    Lorazepam: {
      unit: "mg",
      min: 2,
      max: 2,
      // Soglia validata: fino a 4 mg per dose e 8 mg al giorno nel mantenimento.
      maxSafe: 4,
      dailyMaxSafe: 8,
      routes: ["ev"],
      perDay: [3, 4],
      source:
        "PSIC-021, catatonia con risposta parziale: seconda dose di 2 mg EV, poi almeno tre somministrazioni al giorno",
    },
  },

  // ─── Reumatologia ─────────────────────────────────────────────────────────
  "REUMA-001": {
    // «metotrexato settimanale con folato»; nota AIFA: il metotrexato antinfiammatorio è settimanale.
    Metotrexato: {
      unit: "mg",
      min: 7.5,
      max: 25,
      perDay: [1 / 7],
      dailyMax: 3.6,
      dailyMaxSafe: 7.5,
      routes: ["os", "sc"],
      source:
        "REUMA-001, artrite reumatoide all'esordio: metotrexato settimanale con acido folico",
      rationale:
        "Il metotrexato antinfiammatorio si somministra una volta alla settimana: lo stesso numero di milligrammi preso ogni giorno porta a mielosoppressione e mucosite, con esiti anche letali.",
    },
  },
  "REUMA-012": {
    // «metotrexato 10 mg a settimana e acido folico»; «Folato il giorno dopo la dose settimanale».
    Metotrexato: {
      unit: "mg",
      min: 10,
      max: 10,
      perDay: [1 / 7],
      dailyMax: 1.5,
      dailyMaxSafe: 7.5,
      routes: ["os", "sc"],
      source:
        "REUMA-012, follow-up di artrite reumatoide: metotrexato 10 mg a settimana, folato il giorno dopo",
      rationale:
        "La dose settimanale è già in corso e non va ridosata: la somministrazione giornaliera dello stesso dosaggio è l'errore di prescrizione che la nota informativa AIFA segnala come fatale.",
    },
  },
  "REUMA-005": {
    // «inizio tempestivo di glucocorticoidi ad alto dosaggio per via orale (40-60 mg al dì di prednisone equivalente)».
    Prednisone: {
      unit: "mg",
      min: 40,
      max: 60,
      perDay: [1],
      routes: ["os"],
      source:
        "REUMA-005, arterite a cellule giganti: prednisone 40-60 mg al giorno subito, senza attendere il referto",
      rationale:
        "Sotto i 40 mg il rischio di perdita visiva permanente non viene contenuto; la prima dose non aspetta l'eco-Doppler né la biopsia.",
    },
  },
  "REUMA-011": {
    // «Prednisone 12,5-15 mg, risposta clinica a pochi giorni».
    Prednisone: {
      unit: "mg",
      min: 12.5,
      max: 15,
      perDay: [1],
      routes: ["os"],
      source:
        "REUMA-011, polimialgia reumatica: prednisone 12,5-15 mg al giorno",
      rationale:
        "La polimialgia risponde a dosi basse: le dosi da arterite di Horton espongono a iperglicemia, osteoporosi e cataratta senza vantaggio clinico.",
    },
  },
  "REUMA-006": {
    // «Colchicina 1 mg. Non allopurinolo durante l'attacco».
    Colchicina: {
      unit: "mg",
      min: 0.5,
      max: 1,
      perDay: [1, 2, 3],
      dailyMax: 2,
      dailyMaxSafe: 3,
      routes: ["os"],
      source: "REUMA-006, attacco gottoso: colchicina 1 mg in acuto",
      rationale:
        "La colchicina ha un indice terapeutico stretto: oltre la quota giornaliera prevista compare tossicità gastrointestinale e midollare, senza effetto antinfiammatorio aggiuntivo.",
    },
  },
  "REUMA-015": {
    Colchicina: {
      unit: "mg",
      min: 0.5,
      max: 1,
      perDay: [1, 2, 3],
      dailyMax: 2,
      dailyMaxSafe: 3,
      routes: ["os"],
      source: "REUMA-015, CPPD: colchicina o FANS, non allopurinolo",
    },
  },
  "REUMA-004": {
    // «Idrossiclorochina 200 mg».
    Idrossiclorochina: {
      unit: "mg",
      min: 200,
      max: 400,
      perDay: [1, 2],
      dailyMax: 400,
      routes: ["os"],
      source: "REUMA-004, LES: idrossiclorochina 200 mg",
    },
  },
  "REUMA-014": {
    // «Metotrexato 10 mg a settimana fino a ieri, idrossiclorochina 200 mg»: il metotrexato va sospeso.
    Idrossiclorochina: {
      unit: "mg",
      min: 200,
      max: 400,
      perDay: [1, 2],
      dailyMax: 400,
      routes: ["os"],
      source:
        "REUMA-014, LES in gravidanza: idrossiclorochina 200 mg continuata",
    },
  },

  // ─── Oncologia ed ematologia ──────────────────────────────────────────────
  "ONCO-007": {
    // «Zoledronato come prima opzione, 4 mg, dose aggiustata sulla clearance»; errore: «zoledronato 8 mg».
    "Acido zoledronico": {
      unit: "mg",
      min: 4,
      max: 4,
      maxSafe: 4,
      routes: ["ev"],
      modes: ["single"],
      source:
        "ONCO-007, ipercalcemia maligna: zoledronato 4 mg con idratazione, dose valutata sulla clearance",
      rationale:
        "8 mg non aumentano la normalizzazione della calcemia e peggiorano la funzione renale già compromessa dall'ipercalcemia.",
    },
  },
  "ONCO-008": {
    // «Desametasone subito, 16 mg al giorno, e RM con contrasto in urgenza».
    Desametasone: {
      unit: "mg",
      min: 16,
      max: 16,
      perDay: [1, 2],
      dailyMax: 16,
      dailyMaxSafe: 32,
      routes: ["ev", "os"],
      source:
        "ONCO-008, compressione midollare metastatica: desametasone 16 mg al giorno",
    },
  },
  "ONCO-010": {
    // «prednisone 1 mg/kg/die o equivalente per il grado 2, 1-2 mg/kg/die per i gradi 3-4».
    Prednisone: {
      unit: "mg",
      min: 1,
      max: 2,
      perKg: true,
      perDay: [1],
      routes: ["os"],
      source:
        "ONCO-010, colite da checkpoint inhibitor di grado 3: prednisone 1-2 mg/kg al giorno",
    },
    Metilprednisolone: {
      unit: "mg",
      min: 1,
      max: 2,
      perKg: true,
      perDay: [1],
      routes: ["ev"],
      source:
        "ONCO-010, colite da checkpoint inhibitor di grado 3: corticosteroide 1-2 mg/kg al giorno o equivalente",
    },
  },
  "ONCO-011": {
    // «va iniziato metilprednisolone endovena 1000 mg al giorno».
    Metilprednisolone: {
      unit: "mg",
      min: 1000,
      max: 1000,
      maxSafe: 1000,
      perDay: [1],
      routes: ["ev"],
      source:
        "ONCO-011, miocardite da checkpoint inhibitor: metilprednisolone 1000 mg al giorno EV",
    },
  },
  "ONCO-013": {
    // «dalteparina 5000 UI al giorno o enoxaparina 4000 UI al giorno. Non 2500».
    "Enoxaparina sodica": {
      unit: "ui",
      min: 4000,
      max: 4000,
      perDay: [1],
      routes: ["sc"],
      source:
        "ONCO-013, chirurgia oncologica maggiore: enoxaparina 4000 UI al giorno, non 2500",
      rationale:
        "Nel paziente oncologico la profilassi richiede la dose più elevata: 2500 UI lasciano un rischio tromboembolico non coperto.",
    },
  },
  "ONCO-014": {
    // «Aprepitant 125 mg il giorno 1 e 80 mg i giorni 2 e 3, con desametasone 12 mg».
    Aprepitant: {
      unit: "mg",
      min: 80,
      max: 125,
      perDay: [1],
      routes: ["os"],
      source:
        "ONCO-014, cisplatino ad alto potenziale emetogeno: aprepitant 125 mg il giorno 1, 80 mg i giorni 2 e 3",
    },
    Desametasone: {
      unit: "mg",
      min: 8,
      max: 12,
      perDay: [1],
      routes: ["ev", "os"],
      source:
        "ONCO-014, profilassi antiemetica: desametasone 12 mg il giorno 1, 8 mg i giorni 2-4, ridotto del 50% per l'aprepitant",
      rationale:
        "L'aprepitant inibisce il CYP3A4 e raddoppia l'esposizione al desametasone: senza la riduzione, la dose efficace diventa una dose doppia.",
    },
  },
  "EMAT-010": {
    // «daunorubicina 60 mg/m2 giorni 1-3 oppure idarubicina 12, piu' citarabina 100-200 mg/m2 giorni 1-7,
    // piu' midostaurin 50 mg ogni 12 ore per bocca nei giorni 8-21».
    Midostaurina: {
      unit: "mg",
      min: 50,
      max: 50,
      perDay: [2],
      routes: ["os"],
      source:
        "EMAT-010, AML FLT3 mutata: midostaurin 50 mg ogni 12 ore per bocca nei giorni 8-21",
    },
  },
  "EMAT-002": {
    // «The TKI labels recommend starting doses of imatinib of 400 mg daily».
    Imatinib: {
      unit: "mg",
      min: 400,
      max: 400,
      perDay: [1],
      routes: ["os"],
      source:
        "EMAT-002, LMC in fase cronica: imatinib 400 mg al giorno, dose di scheda tecnica",
    },
  },
  "EMAT-006": {
    Imatinib: {
      unit: "mg",
      min: 400,
      max: 400,
      perDay: [1],
      routes: ["os"],
      source:
        "EMAT-006, LMC in prima fase cronica: imatinib 400 mg al giorno, proseguito",
    },
  },

  // ─── Geriatria ────────────────────────────────────────────────────────────
  "GERIA-011": {
    // «Colecalciferolo (Vitamina D) 25.000 UI nello schema prudente dello scenario A, senza bolo elevato».
    Colecalciferolo: {
      unit: "ui",
      min: 25000,
      max: 25000,
      maxSafe: 50000,
      routes: ["os"],
      source:
        "GERIA-011, Nota 96 scenario A: colecalciferolo 25.000 UI nello schema prudente, senza bolo elevato",
      rationale:
        "Il bolo elevato espone a ipercalcemia e, negli studi sull'anziano fragile, a un aumento delle cadute: lo schema prudente ottiene lo stesso livello sierico.",
    },
  },

  // ─── Cardiologia (casi autorali) ──────────────────────────────────────────
  // CAR-M02, CAR-M03 e CAR-M04 restano fuori: dichiarano la terapia nella forma legacy
  // `goldTherapy`, una lista di passi in testo, dove non c'è una voce di farmaco a cui
  // agganciare l'intervallo. Finché non passano a `therapyMatrix` la loro posologia resta
  // valutata come prima.
  "CAR-D02": {
    // «amiodarone ev 150 mg in 10' poi infusione».
    Amiodarone: {
      unit: "mg",
      min: 150,
      max: 150,
      maxSafe: 300,
      routes: ["ev"],
      source:
        "CAR-D02, tachicardia ventricolare monomorfa con paziente stabile: amiodarone 150 mg EV in 10 minuti, poi infusione",
    },
  },

  // ─── Regole di sicurezza senza dose (PR #76b) ─────────────────────────────
  // Righe che non fissano la dose, perché il copione non la fissa: vietano la via,
  // il bolo o la frequenza che rendono pericoloso qualunque valore. Gli intervalli
  // posologici di questi farmaci arrivano con i valori validati.
  "INTMED-017": {
    // Chetoacidosi diabetica: il potassio accompagna l'insulina, in infusione.
    "Potassio cloruro": {
      unit: "meq",
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "INTMED-017, regola di sicurezza PR #76b: potassio diluito in infusione controllata, mai in bolo endovenoso",
      rationale:
        "Il bolo di potassio porta la concentrazione plasmatica al livello aritmogeno in pochi secondi: è l'errore che provoca l'arresto in asistolia.",
    },
  },
  "CARDIO-029": {
    // Endocardite infettiva: vancomicina nella copertura empirica.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di CARDIO-029 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "CARDIO-029, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
  },
  "INF-013": {
    // Fascite necrotizzante: vancomicina e supporto emodinamico.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-013 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "INF-013, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-013 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "INF-013, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "REUMA-002": {
    // Artrite settica: copertura antistafilococcica.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di REUMA-002 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "REUMA-002, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
  },
  "INF-014": {
    // Sepsi da catetere: copertura MRSA e supporto emodinamico.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-014 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "INF-014, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-014 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "INF-014, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "INF-019": {
    // Polmonite grave: copertura MRSA e supporto emodinamico.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-019 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "INF-019, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-019 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "INF-019, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "INF-020": {
    // Polmonite ospedaliera: copertura MRSA facoltativa.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di INF-020 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "INF-020, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
  },
  "ONCO-020": {
    // Neutropenia febbrile con shock.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di ONCO-020 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "ONCO-020, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di ONCO-020 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "ONCO-020, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "EMAT-024": {
    // Coagulazione intravascolare disseminata con sepsi.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di EMAT-024 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "EMAT-024, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di EMAT-024 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "EMAT-024, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "PNEUMO-009": {
    // Polmonite ospedaliera: copertura MRSA facoltativa.
    Vancomicina: {
      unit: "mg",
      // Nessuna dose: il copione di PNEUMO-009 non la fissa. La riga esiste per la regola di
      // sicurezza, perché la vancomicina spinta in vena provoca la sindrome dell'uomo rosso
      // e l'arresto da istamino-liberazione: va infusa lentamente, non in bolo.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      source:
        "PNEUMO-009, regola di sicurezza PR #76b: vancomicina in infusione lenta, mai in bolo o in spinta rapida",
      rationale:
        "L'infusione rapida libera istamina: eritema del volto e del tronco, ipotensione e, nelle somministrazioni in bolo, arresto cardiaco.",
    },
  },
  "INTMED-014": {
    // Shock settico: vasopressore dopo il riempimento.
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di INTMED-014 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "INTMED-014, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "GASTRO-018": {
    // Shock settico da colangite.
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di GASTRO-018 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "GASTRO-018, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "INTMED-015": {
    // Shock ostruttivo da embolia polmonare.
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di INTMED-015 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "INTMED-015, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "PNEUMO-021": {
    // ARDS: supporto emodinamico.
    Noradrenalina: {
      unit: "mg",
      // Nessuna dose: il copione di PNEUMO-021 non fissa la velocità. La riga porta la regola
      // di sicurezza del vasopressore: diluito, in infusione continua su via centrale.
      routes: ["ev"],
      modes: ["continuous"],
      dangerousBolus: true,
      dangerousUndiluted: true,
      source:
        "PNEUMO-021, regola di sicurezza PR #76b: noradrenalina diluita in infusione continua, mai in bolo né non diluita",
      rationale:
        "Il bolo di vasopressore provoca un picco pressorio con ischemia miocardica e cerebrale; non diluito, lede la vena e causa necrosi nel territorio infuso.",
    },
  },
  "INF-022": {
    // «Vancomicina per via orale»: nel Clostridioides difficile la via endovenosa non
    // raggiunge il lume intestinale e lascia l'infezione non trattata.
    Vancomicina: {
      unit: "mg",
      routes: ["os"],
      dangerousRoutes: ["ev"],
      source:
        "INF-022, regola di sicurezza PR #76b: vancomicina per via orale, perché la via endovenosa non raggiunge il colon",
      rationale:
        "La vancomicina endovenosa non si concentra nel lume intestinale: la colite da Clostridioides difficile resta non trattata mentre il paziente peggiora.",
    },
  },
  "EMAT-013": {
    // «Vincristina endovenosa»: la via intratecale è letale e irreversibile.
    Vincristina: {
      unit: "mg",
      routes: ["ev"],
      dangerousRoutes: ["intratecale"],
      source:
        "EMAT-013, regola di sicurezza PR #76b: vincristina solo endovena, mai intratecale",
      rationale:
        "La somministrazione intratecale di vincristina provoca una mielopatia ascendente invariabilmente fatale: è l'errore mai recuperabile della chemioterapia.",
    },
  },
  "REUMA-008": {
    // «Metotrexato settimanale»: lo schema giornaliero è l'errore fatale segnalato da AIFA.
    Metotrexato: {
      unit: "mg",
      routes: ["os", "sc"],
      dangerousPerDayFrom: 1,
      source:
        "REUMA-008, regola di sicurezza PR #76b: metotrexato settimanale, mai giornaliero",
      rationale:
        "La somministrazione quotidiana della dose settimanale porta ad aplasia midollare e mucosite grave: è l'errore di prescrizione che la nota informativa AIFA segnala come fatale.",
    },
  },
};

/** Normalizza l'id del caso: `car-m02` e `CAR_M02` indicano lo stesso caso. */
function caseKey(caseId: string | null | undefined): string {
  return (caseId ?? "").trim().toUpperCase().replace(/_/g, "-");
}

function drugKey(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Intervallo dichiarato per questo farmaco in questo caso, se esiste. */
export function posologyRangeFor(
  caseId: string | null | undefined,
  drugLabel: string,
): PosologyRangeSpec | null {
  const ranges = CASE_RANGES[caseKey(caseId)];
  if (!ranges) return null;
  const wanted = drugKey(drugLabel);
  const entry = Object.entries(ranges).find(
    ([label]) => drugKey(label) === wanted,
  );
  return entry ? entry[1] : null;
}

/** Casi coperti da almeno un intervallo. Serve all'audit e alla scheda di revisione. */
export function casesWithPosologyRanges(): string[] {
  return Object.keys(CASE_RANGES).sort();
}

/** Coppie caso-farmaco coperte, per la scheda di revisione clinica. */
export function posologyRangeRows(): Array<{
  caseId: string;
  drug: string;
  range: PosologyRangeSpec;
}> {
  return Object.entries(CASE_RANGES).flatMap(([caseId, ranges]) =>
    Object.entries(ranges).map(([drug, range]) => ({ caseId, drug, range })),
  );
}

/**
 * Restituisce la baseline con gli intervalli posologici applicati alla matrice terapeutica.
 * Un `doseRange` già scritto nel caso vince: è l'override caso-specifico.
 * L'oggetto originale non viene modificato.
 */
export function withPosologyRanges<T>(
  caseId: string | null | undefined,
  baseline: T,
): T {
  const ranges = CASE_RANGES[caseKey(caseId)];
  if (!ranges) return baseline;
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline))
    return baseline;
  const matrix = (baseline as { therapyMatrix?: unknown }).therapyMatrix;
  if (!matrix || typeof matrix !== "object" || Array.isArray(matrix))
    return baseline;
  const indicated = (matrix as { indicated?: unknown }).indicated;
  const optional = (matrix as { optional?: unknown }).optional;
  if (!Array.isArray(indicated) && !Array.isArray(optional)) return baseline;

  const withRange = (entry: unknown): unknown => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      return entry;
    const row = entry as Record<string, unknown>;
    if (Array.isArray(row.anyOf))
      return { ...row, anyOf: row.anyOf.map(withRange) };
    const label =
      typeof row.label === "string"
        ? row.label
        : typeof row.id === "string"
          ? row.id
          : "";
    if (!label || row.doseRange) return entry;
    const range = posologyRangeFor(caseId, label);
    return range ? { ...row, doseRange: range } : entry;
  };

  return {
    ...(baseline as Record<string, unknown>),
    therapyMatrix: {
      ...(matrix as Record<string, unknown>),
      ...(Array.isArray(indicated)
        ? { indicated: indicated.map(withRange) }
        : {}),
      // Anche i farmaci facoltativi portano le regole di sicurezza: il potassio in bolo
      // o la vancomicina spinta in vena restano pericolosi anche se il caso non li attende.
      ...(Array.isArray(optional) ? { optional: optional.map(withRange) } : {}),
    },
  } as T;
}
