import { z } from "zod";
import { generateObject } from "ai";
import { runAuditCall } from "@/lib/ai/audit-call";
import { MODEL_GPT_61_SOL, openAIObjectCall } from "@/lib/ai/models";
import { asReportSchema } from "@/lib/ai/strict-schema";

export const ClinicalAuditResultSchema = z.object({
  status: z.enum(["EVALUATED", "NOT_EVALUABLE"]),
  overallVerdict: z.enum([
    "EXCELLENT_MANAGEMENT",
    "SATISFACTORY_MANAGEMENT",
    "SUBOPTIMAL_MANAGEMENT",
    "CRITICAL_CLINICAL_ERROR",
  ]),
  clinicalAccuracyScore: z.number().min(0).max(100),
  executiveSummary: z
    .string()
    .max(600)
    .describe(
      "2-3 frasi complete su errori gravi, omissioni e aderenza al Gold Path. Nessun punteggio, tetto o calcolo.",
    ),
  diagnosticMatch: z.object({
    userDiagnosis: z.string(),
    goldDiagnosis: z.string(),
    isCorrect: z.boolean(),
    diagnosticAccuracyDescription: z.string(),
  }),
  therapeuticCompliance: z.object({
    correctInterventions: z.array(
      z.object({
        actionName: z.string(),
        guidelineRef: z.string(),
      }),
    ),
    omittedEssentialInterventions: z.array(
      z.object({
        actionName: z.string(),
        clinicalImpact: z.string(),
        guidelineRef: z.string(),
      }),
    ),
    contraindicatedOrIatrogenicActions: z.array(
      z.object({
        actionName: z.string(),
        riskDescription: z.string(),
        isCriticalIatrogenic: z.boolean(),
      }),
    ),
  }),
  timeCriticalCompliance: z.object({
    wereTimeLimitsRespected: z.boolean(),
    delayNotes: z.array(z.string()),
  }),
});

export type ClinicalAuditResult = z.infer<typeof ClinicalAuditResultSchema>;

export const CLINICAL_AUDIT_SYSTEM_PROMPT = `
SEI UN AUDITOR CLINICO E CHIEF MEDICAL OFFICER (CMO) SPECIALIZZATO NELLA VALUTAZIONE DELLA QUALITÀ ASSISTENZIALE E SICUREZZA DEL PAZIENTE.
IL TUO COMPITO È VALUTARE LA CORRETTEZZA DIAGNOSTICA, L'ADERENZA TERAPEUTICA E LE TEMPISTICHE DELL'OPERATO DEL MEDICO RISPETTO AL GOLD PATH DEL CASO E ALLE LINEE GUIDA IN <<<CLINICAL_CORPUS>>>.
REGOLE TASSATIVE:
1. NON INVENTARE CRITERI CLINICI O LINEE GUIDA: CONFRONTA UNICAMENTE L'OPERATO DELL'UTENTE CON IL GOLD PATH E I PROTOCOLLI INVIATI.
2. SE L'UTENTE HA ESEGUITO AZIONI CONTROINDICATE (CLASS III O IATROGENIC CRITICAL), SEGNALALE NELL'ARRAY 'contraindicatedOrIatrogenicActions' E IMPOSTA OVERALLVERDICT="CRITICAL_CLINICAL_ERROR".
3. VERIFICA SE LA DIAGNOSI FINALE DELL'UTENTE COINCIDE SOSTANZIALMENTE CON LA DIAGNOSI DEL GOLD PATH.
3-bis. SE LA TRACCIA RIPORTA UN "VERDETTO SULLA DIAGNOSI", È GIÀ ACCERTATO DAL SERVER: USALO E NON CONTRADDIRLO. EXACT_OR_SYNONYM = CORRETTA; PARTIAL_SYNDROMIC = CORRETTA MA POCO SPECIFICA; WRONG_OR_EMPTY = ERRATA O ASSENTE.
3-ter. SE IL PAZIENTE È IN ARRESTO, INCOSCIENTE O NON PUÒ PARLARE, NON CONTESTARE L'ANAMNESI O IL COLLOQUIO MANCANTI: VALUTA LE MANOVRE E I FARMACI.
3-quater. LA TRACCIA ELENCA TUTTE LE PROCEDURE ESEGUITE CON IL GIUDIZIO DEL SERVER. NOMINA IN executiveSummary OGNI PROCEDURA "NON INDICATA" O "CONTROINDICATA" E SPIEGA PERCHÉ È INCONGRUA; INSERISCI IN 'contraindicatedOrIatrogenicActions' SOLO LE "CONTROINDICATA". NON CONTESTARE QUELLE "INDICATA" O "FACOLTATIVA". LA PENALITÀ È GIÀ CALCOLATA DAL SERVER: UNA PROCEDURA INCONGRUA DA SOLA NON COMPORTA IL TETTO DI 20 NÉ OVERALLVERDICT="CRITICAL_CLINICAL_ERROR".
4. INDICA CON PRECISIONE OGNI AZIONE FONDAMENTALE OMESSA ED OGNI AZIONE CORRETTA ESEGUITA.
5. COMPILA executiveSummary CON 2-3 FRASI CHE SPIEGANO ERRORI GRAVI, OMISSIONI E ADERENZA AL GOLD PATH. NON LIMITARTI A RIPETERE clinicalAccuracyScore.
6. NEI TESTI SCRIVI FRASI BREVI E COMPLETE RIVOLTE ALLO STUDENTE. NON SCRIVERE PUNTEGGI, SOTTRAZIONI, TETTI O FORMULE, E NON COMMENTARE I DOCUMENTI RICEVUTI O MANCANTI. LA TRACCIA È IL REGISTRO DEL SERVER: CIÒ CHE RIPORTA COME ESEGUITO NON È UN'OMISSIONE.
CALCOLO DEL PUNTEGGIO CLINICO (Parti da 100):
- Intervento controindicato o fatale (es. farmaco errato con allergia nota): Punteggio MAX 20.
- Mancato riconoscimento di una 'Red Flag' neurologica: -40 punti.
- Violazione delle tempistiche della Golden Hour (se applicabile, es. Stroke): -30 punti.
- Omissione di esame strumentale primario del Gold Path: -20 punti.
- Diagnosi corretta ma percorso terapeutico errato: -15 punti.
Il tuo 'clinicalAccuracyScore' finale deve riflettere ESATTAMENTE queste sottrazioni matematiche.
`;

export async function runClinicalAudit(params: {
  userDiagnosis?: string;
  goldDiagnosis: string;
  goldStandardPath: string[];
  /** Condotta attesa in parole: include sospensioni, dimissione e altri passi senza un comando. */
  goldManagement?: string;
  performedActions: string[];
  mandatoryExams: Array<{ id: string; name: string; maxLatencyMinutes?: number }>;
  inappropriateExams: Array<{
    id: string;
    name: string;
    iatrogenicCritical?: boolean;
    wasteRationale?: string;
  }>;
  elapsedMinutes: number;
  clinicalGuidelineChunks?: Array<{ title: string; text: string }>;
  /** Referti, manovre, prescrizioni e diario: contesto, non un voto sostitutivo. */
  simulationTrace?: string;
}): Promise<ClinicalAuditResult> {
  const {
    userDiagnosis,
    goldDiagnosis,
    goldStandardPath,
    performedActions,
    mandatoryExams,
    inappropriateExams,
    elapsedMinutes,
    clinicalGuidelineChunks,
  } = params;
  const simulationTrace = params.simulationTrace?.trim() ?? "";

  if (!userDiagnosis && performedActions.length === 0) {
    return {
      status: "NOT_EVALUABLE",
      overallVerdict: "CRITICAL_CLINICAL_ERROR",
      clinicalAccuracyScore: 0,
      executiveSummary:
        "Nessuna diagnosi e nessuna azione clinica documentata: accuratezza non valutabile sul Gold Path.",
      diagnosticMatch: {
        userDiagnosis: "Nessuna diagnosi fornita",
        goldDiagnosis,
        isCorrect: false,
        diagnosticAccuracyDescription:
          "Il medico non ha fornito alcuna ipotesi diagnostica.",
      },
      therapeuticCompliance: {
        correctInterventions: [],
        omittedEssentialInterventions: mandatoryExams.map((m) => ({
          actionName: m.name,
          clinicalImpact: "Omissione di intervento fondamentale per la gestione del caso.",
          guidelineRef: "Gold Path Standard",
        })),
        contraindicatedOrIatrogenicActions: [],
      },
      timeCriticalCompliance: {
        wereTimeLimitsRespected: false,
        delayNotes: ["Nessuna gestione clinica avviata."],
      },
    };
  }

  const clinicalCorpus = (clinicalGuidelineChunks || [])
    .map((c) => `[FONTE: ${c.title}]\n${c.text}`)
    .join("\n---\n");

  const userPrompt = `
<<<USER_DIAGNOSIS>>>
${userDiagnosis || "Non specificata"}
<<<END_USER_DIAGNOSIS>>>

<<<GOLD_DIAGNOSIS>>>
${goldDiagnosis}
<<<END_GOLD_DIAGNOSIS>>>

<<<GOLD_STANDARD_PATH>>>
${JSON.stringify(goldStandardPath, null, 2)}
<<<END_GOLD_STANDARD_PATH>>>

<<<GOLD_MANAGEMENT>>>
${params.goldManagement?.trim() || "Non specificata"}
<<<END_GOLD_MANAGEMENT>>>

<<<PERFORMED_ACTIONS>>>
${JSON.stringify(performedActions, null, 2)}
<<<END_PERFORMED_ACTIONS>>>

<<<MANDATORY_EXAMS_GOLD_PATH>>>
${JSON.stringify(mandatoryExams, null, 2)}
<<<END_MANDATORY_EXAMS_GOLD_PATH>>>

<<<INAPPROPRIATE_OR_CONTRAINDICATED_EXAMS>>>
${JSON.stringify(inappropriateExams, null, 2)}
<<<END_INAPPROPRIATE_OR_CONTRAINDICATED_EXAMS>>>

<<<ELAPSED_CLINICAL_MINUTES>>>
${elapsedMinutes} minuti
<<<END_ELAPSED_CLINICAL_MINUTES>>>

<<<CLINICAL_CORPUS>>>
${clinicalCorpus || "Utilizza come riferimento primario il Gold Path e le regole sul rischio iatrogeno."}
<<<END_CLINICAL_CORPUS>>>

<<<SIMULATION_TRACE>>>
${simulationTrace || "Traccia clinica non disponibile."}
<<<END_SIMULATION_TRACE>>>
`;

  const { object } = await runAuditCall("clinical", (abortSignal) =>
    generateObject({
      ...openAIObjectCall(MODEL_GPT_61_SOL),
      maxRetries: 0,
      abortSignal,
      system: CLINICAL_AUDIT_SYSTEM_PROMPT,
      prompt: userPrompt,
      schema: asReportSchema(ClinicalAuditResultSchema),
    }),
  );

  return object;
}
