/** Static exam catalog structure (ids + names). Costs/timings from ExamMetadata DB. */
export type CatalogExam = { id: string; name: string; cost: number; timeMinutes: number };
export type CatalogGroup = { id: string; label: string; exams: CatalogExam[] };
export type CatalogMacroCategory = { id: string; label: string; groups: CatalogGroup[] };

export const EXAM_CATALOG_STRUCTURE: CatalogMacroCategory[] = [
  {
    id: "lab",
    label: "Laboratorio",
    groups: [
      {
        id: "chimica",
        label: "Chimica Clinica e Indici di Flogosi",
        exams: [
          { id: "lattati", name: "Acido lattico (Lattati)", cost: 0, timeMinutes: 0 },
          { id: "ammoniemia", name: "Ammoniemia", cost: 0, timeMinutes: 0 },
          { id: "alcolemia", name: "Alcolemia", cost: 0, timeMinutes: 0 },
          { id: "digossinemia", name: "Digossinemia", cost: 0, timeMinutes: 0 },
          { id: "indici-siero", name: "Indici del siero (emolisi, ittero, lipemia)", cost: 0, timeMinutes: 0 },
          { id: "sflc", name: "Catene leggere libere sieriche (kappa, lambda, rapporto)", cost: 0, timeMinutes: 0 },
          { id: "litiemia", name: "Litiemia", cost: 0, timeMinutes: 0 },
          { id: "cpk", name: "Creatinchinasi (CPK)", cost: 0, timeMinutes: 0 },
          { id: "amilasi-lipasi", name: "Amilasemia e Lipasemia", cost: 0, timeMinutes: 0 },
          { id: "assetto-lipidico", name: "Assetto lipidico (Col Tot, HDL, LDL, TG)", cost: 0, timeMinutes: 0 },
          { id: "bilirubina", name: "Bilirubina (Totale e Frazionata)", cost: 0, timeMinutes: 0 },
          { id: "creat-urea-gfr", name: "Creatinina e Urea (Azotemia) con stima GFR", cost: 0, timeMinutes: 0 },
          { id: "elettroliti", name: "Elettroliti sierici (Na, K, Ca, Mg, Cl, P)", cost: 0, timeMinutes: 0 },
          { id: "protidogramma", name: "Elettroforesi proteica (Protidogramma)", cost: 0, timeMinutes: 0 },
          { id: "hba1c", name: "Emoglobina Glicata (HbA1c)", cost: 0, timeMinutes: 0 },
          { id: "glicemia", name: "Glicemia basale", cost: 0, timeMinutes: 0 },
          { id: "enzimi-epatici", name: "Indici di citolisi e colestasi (AST, ALT, GGT, FA)", cost: 0, timeMinutes: 0 },
          { id: "ldh", name: "Lattato deidrogenasi (LDH)", cost: 0, timeMinutes: 0 },
          { id: "mioglobina", name: "Mioglobina", cost: 0, timeMinutes: 0 },
          { id: "nt-probnp", name: "NT-proBNP (o BNP)", cost: 0, timeMinutes: 0 },
          { id: "pcr-pct", name: "Proteina C Reattiva (PCR) e Procalcitonina (PCT)", cost: 0, timeMinutes: 0 },
          { id: "troponina-hs", name: "Troponina (alta sensibilità)", cost: 0, timeMinutes: 0 },
          { id: "uricemia", name: "Uricemia", cost: 0, timeMinutes: 0 },
          { id: "vitamine", name: "Vitamine (D, B12, Folati)", cost: 0, timeMinutes: 0 },
        ],
      },
      {
        id: "ematologia",
        label: "Ematologia e Coagulazione",
        exams: [
          { id: "antitrombina", name: "Antitrombina III", cost: 0, timeMinutes: 0 },
          { id: "ddimero", name: "D-Dimero", cost: 0, timeMinutes: 0 },
          { id: "emocromo", name: "Emocromo completo con formula", cost: 0, timeMinutes: 0 },
          { id: "assetto-marziale", name: "Ferritina e assetto marziale", cost: 0, timeMinutes: 0 },
          { id: "fibrinogeno", name: "Fibrinogeno", cost: 0, timeMinutes: 0 },
          { id: "gruppo-rh", name: "Gruppo sanguigno e fattore Rh", cost: 0, timeMinutes: 0 },
          { id: "pt-ptt-inr", name: "Coagulazione (PT, PTT, INR)", cost: 0, timeMinutes: 0 },
          { id: "reticolociti", name: "Reticolociti", cost: 0, timeMinutes: 0 },
          { id: "ves", name: "VES", cost: 0, timeMinutes: 0 },
        ],
      },
      {
        id: "endocrino",
        label: "Endocrinologia e Marcatori",
        exams: [
          { id: "acth-cortisolo", name: "ACTH e Cortisolo", cost: 0, timeMinutes: 0 },
          { id: "aldosterone-renina", name: "Aldosterone e Renina (ARR)", cost: 0, timeMinutes: 0 },
          { id: "beta-hcg", name: "Beta-HCG (sierica/urinaria)", cost: 0, timeMinutes: 0 },
          { id: "catecolamine", name: "Catecolamine urinarie/plasmatiche", cost: 0, timeMinutes: 0 },
          { id: "fsh-lh-prl", name: "FSH, LH, Prolattina", cost: 0, timeMinutes: 0 },
          { id: "insulina-cpep", name: "Insulina e C-peptide", cost: 0, timeMinutes: 0 },
          { id: "gh-igf1", name: "GH e IGF-1", cost: 0, timeMinutes: 0 },
          { id: "tiroide", name: "Ormoni tiroidei (TSH, FT3, FT4)", cost: 0, timeMinutes: 0 },
          { id: "anti-tpo-tg", name: "Anticorpi anti-TPO e anti-Tireoglobulina (anti-Tg)", cost: 0, timeMinutes: 0 },
          { id: "trab", name: "Anticorpi anti-recettore del TSH (TRAb)", cost: 0, timeMinutes: 0 },
          { id: "pth", name: "Paratormone (PTH)", cost: 0, timeMinutes: 0 },
          { id: "ormoni-sessuali", name: "Testosterone, Estradiolo, Progesterone", cost: 0, timeMinutes: 0 },
        ],
      },
      {
        id: "immuno",
        label: "Immunologia e Sierologia",
        exams: [
          { id: "hiv-hcv-hbv", name: "Ab anti HIV, HCV, HBV", cost: 0, timeMinutes: 0 },
          { id: "hiv-ag-ab", name: "Test combinato HIV Ag/Ab di IV generazione", cost: 0, timeMinutes: 0 },
          { id: "sierologia-borrelia", name: "Sierologia Borrelia burgdorferi", cost: 0, timeMinutes: 0 },
          { id: "hbv-dna", name: "HBV-DNA quantitativo", cost: 0, timeMinutes: 0 },
          { id: "hcv-rna", name: "HCV-RNA quantitativo", cost: 0, timeMinutes: 0 },
          { id: "pannello-virale", name: "Pannello virale esteso", cost: 0, timeMinutes: 0 },
          { id: "anca", name: "ANCA (p-ANCA, c-ANCA)", cost: 0, timeMinutes: 0 },
          { id: "anti-ccp", name: "Anticorpi anti-CCP", cost: 0, timeMinutes: 0 },
          { id: "anti-dna", name: "Anti-DNA nativo", cost: 0, timeMinutes: 0 },
          { id: "ana", name: "ANA (Anticorpi anti-nucleo)", cost: 0, timeMinutes: 0 },
          { id: "ena", name: "ENA (Pannello anticorpi anti-antigeni nucleari estraibili)", cost: 0, timeMinutes: 0 },
          { id: "ana-ena", name: "Autoanticorpi (ANA, ENA panel)", cost: 0, timeMinutes: 0 },
          { id: "c3-c4", name: "Complemento (C3, C4)", cost: 0, timeMinutes: 0 },
          { id: "fr", name: "Fattore Reumatoide (FR)", cost: 0, timeMinutes: 0 },
          { id: "immunoglobuline", name: "Immunoglobuline sieriche (IgA, IgG, IgM, IgE)", cost: 0, timeMinutes: 0 },
          { id: "iga-totali", name: "IgA sieriche totali", cost: 0, timeMinutes: 0 },
          { id: "anti-ttg-iga", name: "Anticorpi anti-Transglutaminasi tissutale IgA (anti-tTG IgA)", cost: 0, timeMinutes: 0 },
          { id: "anti-ttg-igg", name: "Anticorpi anti-Transglutaminasi tissutale IgG (anti-tTG IgG)", cost: 0, timeMinutes: 0 },
          { id: "anti-ema", name: "Anticorpi anti-Endomisio IgA (anti-EMA)", cost: 0, timeMinutes: 0 },
          { id: "anti-dgp", name: "Anticorpi anti-Peptidi Deamidati della Gliadina (anti-DGP IgA/IgG)", cost: 0, timeMinutes: 0 },
          { id: "hla-dq2-dq8", name: "Tipizzazione genetica HLA-DQ2 / HLA-DQ8", cost: 0, timeMinutes: 0 },
          { id: "torch", name: "Monotest e sierologia TORCH", cost: 0, timeMinutes: 0 },
          { id: "quantiferon", name: "Quantiferon", cost: 0, timeMinutes: 0 },
          { id: "sifilide", name: "Sifilide (VDRL, TPHA)", cost: 0, timeMinutes: 0 },
        ],
      },
      {
        id: "micro",
        label: "Microbiologia, Urine e Tossicologia",
        exams: [
          { id: "coprocultura", name: "Coprocultura e ricerca parassiti/uova", cost: 0, timeMinutes: 0 },
          { id: "calprotectina-fecale", name: "Calprotectina fecale", cost: 0, timeMinutes: 0 },
          { id: "sof", name: "Ricerca sangue occulto fecale (SOF)", cost: 0, timeMinutes: 0 },
          { id: "hp-antigene-fecale", name: "Antigene fecale Helicobacter pylori", cost: 0, timeMinutes: 0 },
          { id: "elastasi-fecale", name: "Elastasi fecale pancreatica", cost: 0, timeMinutes: 0 },
          { id: "emocolture", name: "Emocoltura (da due o più siti)", cost: 0, timeMinutes: 0 },
          { id: "urine-sed", name: "Esame urine chimico-fisico e sedimento", cost: 0, timeMinutes: 0 },
          { id: "cdiff", name: "Ricerca Tossina Clostridium Difficile", cost: 0, timeMinutes: 0 },
          { id: "goccia-spessa", name: "Goccia spessa e striscio sottile (malaria)", cost: 0, timeMinutes: 0 },
          { id: "tox-screen", name: "Screening tossicologico (urine/sangue)", cost: 0, timeMinutes: 0 },
          { id: "tossicologico", name: "Screening tossicologico completo", cost: 0, timeMinutes: 0 },
          { id: "tamponi", name: "Specie microbiche da tampone", cost: 0, timeMinutes: 0 },
          { id: "urinocoltura", name: "Urinocoltura con antibiogramma", cost: 0, timeMinutes: 0 },
        ],
      },
      {
        id: "tumor",
        label: "Marcatori Tumorali",
        exams: [
          { id: "afp", name: "Alfa-fetoproteina (AFP)", cost: 0, timeMinutes: 0 },
          { id: "beta-hcg-onco", name: "Beta-HCG (marker oncologico)", cost: 0, timeMinutes: 0 },
          { id: "ca-markers", name: "CA 125, CA 15-3, CA 19-9", cost: 0, timeMinutes: 0 },
          { id: "cea", name: "CEA", cost: 0, timeMinutes: 0 },
          { id: "calcitonina", name: "Calcitonina", cost: 0, timeMinutes: 0 },
          { id: "nse", name: "Enolasi neurone-specifica (NSE)", cost: 0, timeMinutes: 0 },
          { id: "psa", name: "PSA (Totale, Libero e Ratio)", cost: 0, timeMinutes: 0 },
          { id: "ngs-panel", name: "Pannello genetico NGS", cost: 0, timeMinutes: 0 },
        ],
      },
    ],
  },
  {
    id: "img",
    label: "Immagini",
    /** Cartella tab «Imaging»: RX, eco, TC, RM, PET — never ECG/EEG/spirometria. */
    groups: [
      {
        id: "rad-eco",
        label: "Radiologia Tradizionale ed Ecografia",
        exams: [
          { id: "ecocolordoppler", name: "Ecocolordoppler (TSA, venoso/arterioso arti, aorta)", cost: 0, timeMinutes: 0 },
          { id: "ecografia", name: "Ecografia (addome, tiroide, mammella, muscolotendinea, pelvica)", cost: 0, timeMinutes: 0 },
          { id: "fast", name: "Ecografia FAST", cost: 0, timeMinutes: 0 },
          { id: "mammografia", name: "Mammografia", cost: 0, timeMinutes: 0 },
          { id: "moc", name: "MOC (DEXA)", cost: 0, timeMinutes: 0 },
          { id: "densitometria-ossea", name: "Densitometria Ossea (MOC)", cost: 0, timeMinutes: 0 },
          { id: "rx-addome", name: "RX Addome (diretta)", cost: 0, timeMinutes: 0 },
          { id: "rx-ossa", name: "RX Articolazioni e segmenti ossei", cost: 0, timeMinutes: 0 },
          { id: "rx-colonna", name: "RX Colonna vertebrale", cost: 0, timeMinutes: 0 },
          { id: "rx-torace", name: "RX Torace (2 proiezioni)", cost: 0, timeMinutes: 0 },
        ],
      },
      {
        id: "avanzate",
        label: "Tecniche Avanzate (TC, RM, Medicina Nucleare)",
        exams: [
          { id: "angio", name: "Angio-TC e Angio-RM", cost: 0, timeMinutes: 0 },
          { id: "colangio-rm", name: "Colangio-RM", cost: 0, timeMinutes: 0 },
          { id: "pet-tc", name: "PET-TC", cost: 0, timeMinutes: 0 },
          { id: "rm", name: "RM Addome/Pelvi/Encefalo/Colonna/Articolare", cost: 0, timeMinutes: 0 },
          { id: "rm-rachide", name: "RM Rachide / Whole Body", cost: 0, timeMinutes: 0 },
          { id: "rm-prostata", name: "RM Prostatica Multiparametrica", cost: 0, timeMinutes: 0 },
          { id: "scintigrafia", name: "Scintigrafia (ossea/miocardica/polmonare/tiroidea)", cost: 0, timeMinutes: 0 },
          { id: "tc", name: "TC Addome/Encefalo/Torace/Rachide (con-senza mdc)", cost: 0, timeMinutes: 0 },
          { id: "tc-cranio", name: "TC Cranio senza mezzo di contrasto", cost: 0, timeMinutes: 0 },
          { id: "tc-encefalo", name: "TC Encefalo senza m.d.c.", cost: 0, timeMinutes: 0 },
          { id: "rm-encefalo", name: "RM Encefalo", cost: 0, timeMinutes: 0 },
          { id: "tc-torace", name: "TC Torace con mezzo di contrasto", cost: 0, timeMinutes: 0 },
          { id: "tc-addome", name: "TC Addome con mezzo di contrasto", cost: 0, timeMinutes: 0 },
          { id: "uro-tc", name: "Uro-TC", cost: 0, timeMinutes: 0 },
        ],
      },
    ],
  },
  {
    id: "strum",
    label: "Strumentale",
    /** Cartella tab «Strumentale»: ECG, Holter, EEG, spirometria, prove da sforzo. */
    groups: [
      {
        id: "funzionale",
        label: "Diagnostica Strumentale e Funzionale",
        exams: [
          { id: "audiometria", name: "Audiometria", cost: 0, timeMinutes: 0 },
          { id: "capillaroscopia", name: "Capillaroscopia periungueale", cost: 0, timeMinutes: 0 },
          { id: "coronarografia", name: "Coronarografia (Invasiva)", cost: 0, timeMinutes: 0 },
          { id: "ecocardio", name: "Ecocardiografia (Transtoracica/Transesofagea)", cost: 0, timeMinutes: 0 },
          { id: "ecg", name: "ECG (riposo/sforzo/Holter)", cost: 0, timeMinutes: 0 },
          { id: "eeg", name: "Elettroencefalogramma (EEG)", cost: 0, timeMinutes: 0 },
          { id: "emg", name: "Elettromiografia (EMG)", cost: 0, timeMinutes: 0 },
          { id: "ega", name: "Emogasanalisi arteriosa (EGA)", cost: 0, timeMinutes: 0 },
          { id: "fundus", name: "Fundus Oculi", cost: 0, timeMinutes: 0 },
          { id: "abpm", name: "Monitoraggio pressorio 24h (ABPM)", cost: 0, timeMinutes: 0 },
          { id: "oct", name: "OCT (Tomografia Ottica)", cost: 0, timeMinutes: 0 },
          { id: "polisonnografia", name: "Polisonnografia", cost: 0, timeMinutes: 0 },
          { id: "pot-evocati", name: "Potenziali Evocati", cost: 0, timeMinutes: 0 },
          { id: "spirometria", name: "Spirometria (semplice/globale)", cost: 0, timeMinutes: 0 },
          { id: "6mwt", name: "Test del cammino (6MWT)", cost: 0, timeMinutes: 0 },
        ],
      },
      {
        id: "valutazioni-cliniche",
        label: "Valutazioni Cliniche",
        exams: [
          { id: "mmse", name: "Mini-Mental State Examination (MMSE)", cost: 0, timeMinutes: 0 },
          {
            id: "valutazione-geriatrica",
            name: "Valutazione Multidimensionale Geriatrica (ADL/IADL/MNA)",
            cost: 0,
            timeMinutes: 0,
          },
        ],
      },
    ],
  },
  {
    id: "endo",
    label: "Endoscopia",
    groups: [
      {
        id: "endo-biopsie",
        label: "Endoscopia, Biopsie e Liquidi",
        exams: [
          { id: "fna", name: "Agoaspirato (FNA)", cost: 0, timeMinutes: 0 },
          { id: "biopsia", name: "Biopsia (osteomidollare o tissutale mirata)", cost: 0, timeMinutes: 0 },
          { id: "broncoscopia", name: "Broncoscopia (e BAL)", cost: 0, timeMinutes: 0 },
          { id: "cistoscopia", name: "Cistoscopia", cost: 0, timeMinutes: 0 },
          { id: "colonscopia", name: "Colonscopia", cost: 0, timeMinutes: 0 },
          { id: "egds", name: "Esofagogastroduodenoscopia (EGDS)", cost: 0, timeMinutes: 0 },
          { id: "laringoscopia", name: "Laringoscopia", cost: 0, timeMinutes: 0 },
          { id: "artrocentesi", name: "Artrocentesi diagnostica e analisi liquido sinoviale", cost: 0, timeMinutes: 0 },
          { id: "liquidi", name: "Liquidi biologici (liquor/pleurico/ascitico/sinoviale)", cost: 0, timeMinutes: 0 },
          { id: "pap-test", name: "Pap-test e Citologia", cost: 0, timeMinutes: 0 },
        ],
      },
    ],
  },
];

export function flattenCatalogExams(): Array<{ id: string; name: string; category: string; subcategory: string }> {
  const rows: Array<{ id: string; name: string; category: string; subcategory: string }> = [];
  for (const macro of EXAM_CATALOG_STRUCTURE) {
    for (const group of macro.groups) {
      for (const exam of group.exams) {
        rows.push({
          id: exam.id,
          name: exam.name,
          category: macro.label,
          subcategory: group.label,
        });
      }
    }
  }
  return rows;
}
