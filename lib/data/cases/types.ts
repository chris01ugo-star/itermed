/**
 * Aequan Clinical Case — canonical TypeScript contract for gold-standard cases.
 * Source files live under `lib/data/cases/<specialty>/`.
 * Maps to Prisma `ClinicalCase` + `baselineExamFindings` at seed/import time.
 */

import type { PosologyRangeSpec } from "@/lib/services/posology-range";

export type { PosologyRangeSpec };

export type ClinicalCaseDifficulty = "EASY" | "MEDIUM" | "HARD";

/** Prassi Clinica UI difficulty label (Italian). */
export type PrassiDifficultyLabel = "facile" | "medio" | "difficile";

/** App section that owns the case in the product IA. */
export type CaseCategory = "prassi-clinica" | "simulazione-libera" | "training";

export type AnamnesisQuestion = {
  id: string;
  /** Domanda chiave che il medico deve formulare. */
  prompt: string;
  /** Se true, conta nella copertura anamnestica del protocollo. */
  critical: boolean;
  /** Keyword/frasi attese nel turno medico (matching fuzzy). */
  expectedKeywords: string[];
  /** Perché è clinicamente/medico-legalmente rilevante. */
  rationale: string;
};

export type PhysicalExamDistrict = {
  district:
    | "generale"
    | "cardiovascolare"
    | "torace_polmonare"
    | "addome"
    | "neurologico"
    | "periferico";
  finding: string;
};

export type CaseExamDefinition = {
  /** Catalog exam id (`lib/exam-catalog-structure.ts`). */
  examId: string;
  name: string;
  /** Livello nomenclatore / priorità diagnostica (I–III). */
  level: "I" | "II" | "III";
  /**
   * Classe di raccomandazione ESC/AHA (opzionale).
   * Default derivato: mandatory → I; inappropriate → III.
   */
  recommendationClass?: "I" | "IIa" | "IIb" | "III";
  /**
   * Se true (o penalty ≥40 su inappropriate), esecuzione = Danno Iatrogeno Critico
   * → Accuratezza Clinica = 0.
   */
  iatrogenicCritical?: boolean;
  mandatory: boolean;
  finding: string;
  /** Tariffa SSN / nomenclatore (EUR). */
  priceEuro: number;
  /** Max latency from triage / request (minutes) when time-critical. */
  maxLatencyMinutes?: number;
  /**
   * Killer Switch. Mandatory: omissione salvavita. Inappropriate: azione letale se eseguita.
   * La regex legacy in `evaluation-killer-switch` resta il fallback se il flag manca.
   */
  isFatal?: boolean;
  /** True → esame incongruente: penalità 5/15/40 in base a waste€ e isFatal. */
  inappropriate?: boolean;
  inappropriatePenaltyPercent?: number;
  wasteRationale?: string;
  /** Optional component catalog ids when this row is a panel. */
  componentExamIds?: string[];
  /**
   * Cartella section. Prefer this over inferring from mixed Imaging arrays.
   * `INSTRUMENTAL` = ECG, EEG, spirometria, prove da sforzo; `IMAGING` = RX/TC/RM/eco.
   */
  diagnosticCategory?: "IMAGING" | "INSTRUMENTAL" | "ENDOSCOPY" | "LAB";
};

/**
 * Farmaco (o classe) atteso dal ricettario.
 * `aliases` sono principi attivi, commerciali o classi che soddisfano il target
 * (es. DOAC → apixaban, rivaroxaban).
 */
export type TherapyDrugSpec = {
  id: string;
  label: string;
  aliases: string[];
  /**
   * Formulazioni a cui si limita la voce, come inizio di `dosageForm` (es. ["fiale"]):
   * il lorazepam in compresse non sostituisce quello in vena. Se assente vale ogni formulazione.
   */
  dosageForms?: string[];
  /**
   * True se vale solo la molecola con questo nome: "Ampicillina" non accetta
   * l'associazione con sulbactam, che ha uno spettro diverso.
   */
  exact?: boolean;
  /**
   * Posologie accettate, allineate a `POSOLOGY_PRESETS` del ricettario
   * (`lib/simulator/prescription-trace.ts`). Se assente o vuoto, la dose non è giudicata.
   * Vale solo per i farmaci `indicated`.
   */
  validDosages?: string[];
  /**
   * Intervallo posologico clinico (`PosologyRangeSpec` in `lib/services/posology-range.ts`):
   * dose singola minima e massima, via, frequenza e soglia di sovradosaggio.
   * Quando è presente vince su `validDosages`, perché giudica la dose nel merito e non
   * come stringa. Se assente, la posologia resta valutata da `validDosages`.
   * Vale solo per i farmaci `indicated`.
   */
  doseRange?: PosologyRangeSpec;
  /**
   * Tariffa SSN di riferimento (€) per il bilancio ideale.
   * Se assente, l'ideale usa il prezzo del pack effettivamente prescritto.
   */
  priceEuro?: number;
  /** Solo per `contraindicated`: danno grave. Azzera la clinica e attiva lo sbarramento. */
  critical?: boolean;
  /** Solo per `contraindicated`: quando e perché vale il divieto. Compare nel report. */
  rationale?: string;
  /** Solo per `contraindicated`: atti che fanno cadere il divieto (es. induzione per intubazione). */
  unlessDone?: string[];
};

/**
 * Matrice terapeutica canonica.
 * Si scrive in `baselineExamFindings.therapyMatrix`.
 * `goldTherapy` legacy (immediate / contraindicated / rateControl / …) resta valida:
 * il motore la normalizza in questa forma.
 */
export type TherapyMatrix = {
  /** Prima linea obbligatoria. Un oggetto `{ anyOf }` è soddisfatto da una sola alternativa. */
  indicated: Array<
    | TherapyDrugSpec
    | {
        label?: string;
        anyOf: TherapyDrugSpec[];
        /** Atti che rendono il farmaco non più atteso (es. cardioversione riuscita). */
        unlessDone?: string[];
      }
  >;
  /** Leciti ma non richiesti: nessun punto in Clinica, costo giustificato in Economia. */
  optional?: TherapyDrugSpec[];
  /** Over-treatment non letale (es. antibiotico in patologia virale). */
  inappropriate?: TherapyDrugSpec[];
  /** Controindicati: −40 sull'intera clinica. Con `critical: true` attivano il killer switch. */
  contraindicated?: TherapyDrugSpec[];
};

export type LegalConformityCriterion = {
  id: string;
  description: string;
  /** Milestone keys that must be unlocked for CONFORME. */
  requiredMilestoneKeys: string[];
};

export type RagLegalReference = {
  /** Formal citation shown in report motivations (`sourceRef`). */
  sourceRef: string;
  /** Path relative to repo `rag_knowledge_base/`. */
  documentPath: string;
  articles?: string[];
  relevance: string;
};

export type HealthLiteracy = "LOW" | "MEDIUM" | "HIGH" | "CYBERCHONDRIA_AI";
export type PatientEmotionalState =
  | "ANXIOUS"
  | "DEFENSIVE"
  | "OPPOSITIONAL"
  | "COLLABORATIVE"
  | "PASSIVE";
export type PatientAdherence = "FULL" | "PARTIAL" | "NON_COMPLIANT" | "SELF_MEDICATED";
export type SleepQuality = "POOR" | "FAIR" | "GOOD";
export type StressLevel = "LOW" | "MEDIUM" | "HIGH";
export type SocialSupport = "ISOLATED" | "LIMITED" | "ADEQUATE" | "STRONG";

export type PatientLifestyleAndSocial = {
  sleepQuality: SleepQuality;
  stressLevel: StressLevel;
  socialSupport: SocialSupport;
};

/**
 * Hyper-realistic psychological / social profile. Optional so authored cases
 * without the module remain valid.
 */
export type PatientProfile = {
  healthLiteracy: HealthLiteracy;
  emotionalState: PatientEmotionalState;
  adherence: PatientAdherence;
  lifestyleAndSocial: PatientLifestyleAndSocial;
  /** How the patient reacts to the physician's language and framing. */
  communicationStyle: string;
};

/**
 * Gold-standard clinical case definition (authoring + evaluation SSOT).
 */
export type ClinicalCase = {
  code: string;
  id: string;
  title: string;
  description: string;
  /** Care setting from the knowledge-base case (`REPARTO`, `PRONTO_SOCCORSO`, …). */
  setting?: string;
  /** Underlying condition. Hidden medical label for symptom embodiment. */
  condition?: string;
  /** How the patient appears at the start of the encounter. */
  presentation?: string;
  /** Distractors the patient may have overheard. Not the diagnosis. */
  redHerrings?: string[];
  /** Product IA section (Prassi Clinica, …). */
  category: CaseCategory;
  /** Specialty slug used by Prassi filters (`cardiologia`). */
  specialty: string;
  /** Display name for UI (`Cardiologia`). */
  specialtyLabel: string;
  /**
   * Comorbidities whose guidelines are retrieved with the primary specialty.
   * Slugs such as `cardiologia`. Omitted on single-specialty cases.
   */
  secondarySpecialties?: string[];
  /**
   * Linee guida ufficiali che la CTU deve citare (art. 5 L. 24/2017).
   * Se assente, si usano `legalConformity.ragReferences` e, in mancanza, la specialità.
   */
  referenceGuidelines?: string[];
  medicalSpecialtyKey: string;
  /** Canonical engine difficulty (Prisma CaseDifficulty). */
  difficulty: ClinicalCaseDifficulty;
  /** Prassi UI label (`facile` | `medio` | `difficile`). */
  difficultyLabel: PrassiDifficultyLabel;
  /** Alias richiesto dai metadati Prassi (= estimatedDurationMinutes). */
  estimatedTimeMinutes: number;
  estimatedDurationMinutes: number;
  timeLimitMinutes: number;
  patientDeteriorationThreshold: number;
  /** Optional hyper-realistic psychology module (cyberchondria, adherence, sleep, social net). */
  patientProfile?: PatientProfile;
  patientPrompt: string;
  pastMedicalHistory: string;
  /** Server-only gold management — never send to browser. */
  correctSolution: string;
  diagnosis: string;
  /** Ordered gold path (exam / action ids). */
  goldStandardPath: string[];
  examLatencies: Record<string, number>;
  anamnesisQuestions: AnamnesisQuestion[];
  physicalExam: {
    killipClass: "I" | "II" | "III" | "IV";
    summary: string;
    districts: PhysicalExamDistrict[];
  };
  mandatoryExams: CaseExamDefinition[];
  inappropriateExams: CaseExamDefinition[];
  /** Modulo Econ — budget SSN di riferimento per la sessione. */
  examBudgetEuro: number;
  legalConformity: {
    /** Binary outcome when all criteria are met. */
    statusWhenMet: "CONFORME";
    statusWhenUnmet: "NON_CONFORME";
    criteria: LegalConformityCriterion[];
    ragReferences: RagLegalReference[];
  };
  /**
   * Canonical baseline: vitals, findings, budget, stress, `clinicalSigns`.
   * Terapia: `therapyMatrix` (canonica) oppure `goldTherapy` (legacy).
   * Allergie: `allergies` o `patient.allergies` (stringhe: classe o principio attivo).
   */
  baselineExamFindings: Record<string, unknown>;
};
