import { z } from "zod";
import { generateObject } from "ai";
import { runAuditCall } from "@/lib/ai/audit-call";
import { MODEL_GPT_6_LUNA, openAIObjectCall } from "@/lib/ai/models";
import { asReportSchema } from "@/lib/ai/strict-schema";

export const EconomicAuditResultSchema = z.object({
  status: z.enum(["EVALUATED", "NOT_EVALUABLE"]),
  overallVerdict: z.enum([
    "OPTIMAL_EFFICIENCY",
    "MODERATE_OVERTESTING",
    "SEVERE_OVERTESTING",
    "CRITICAL_UNDERTESTING",
  ]),
  efficiencyScore: z.number().min(0).max(100),
  executiveSummary: z
    .string()
    .max(600)
    .describe(
      "2-3 frasi complete sulla spesa: esami inutili, spreco in euro e scarto dal budget. Nessun punteggio, penalità o calcolo.",
    ),
  financialSummary: z.object({
    totalSpentEuro: z.number(),
    idealCostEuro: z.number(),
    deltaEuro: z.number(),
    inappropriateSpendEuro: z.number(),
  }),
  inappropriateExams: z.array(
    z.object({
      examId: z.string(),
      examName: z.string(),
      costEuro: z.number(),
      reasonForInappropriateness: z.string(),
    }),
  ),
  omittedEssentialExams: z.array(
    z.object({
      examId: z.string(),
      examName: z.string(),
      costEuro: z.number(),
      clinicalImpactOfOmission: z.string(),
    }),
  ),
  appropriateExamsCount: z.number(),
});

export type EconomicAuditResult = z.infer<typeof EconomicAuditResultSchema>;

export const ECONOMIC_AUDIT_SYSTEM_PROMPT = `
SEI UN AUDITOR DI APPROPRIATEZZA PRESCRITTIVA E GOVERNANCE ECONOMICA SANITARIA (SSN).
IL TUO COMPITO È VALUTARE LA GIUSTIFICAZIONE CLINICA DEGLI ESAMI RICHIESTI DAL MEDICO RISPETTO AL PERCORSO DIAGNOSTICO IDEALE (GOLD PATH) E AI TARIFFARI/LINEE GUIDA FORNITE IN <<<ECONOMIC_CORPUS>>>.
REGOLE TASSATIVE:
1. NON INVENTARE TARIFFE O COSTI: USA ESCLUSIVAMENTE I VALORI IN EURO GIÀ PRESENTI NEL CONTESTO FORNITO.
2. SE UN ESAMEN NON È PRESENTE NEL GOLD PATH MA È CLINICAMENTE GIUSTIFICATO DAI SINTOMI DEL PAZIENTE, NON CLASSIFICARLO COME INAPPROPRIATO.
3. CLASSIFICA COME 'inappropriateExams' SOLO GLI ESAMI RIDONDANTI, PRECOCI O PRIVI DI QUALSIASI INDICAZIONE CLINICA.
4. CLASSIFICA COME 'omittedEssentialExams' GLI ESAMI FONDAMENTALI DEL GOLD PATH CHE IL MEDICO NON HA PRESCRITTO.
5. OGNI GIUDIZIO DI INAPPROPRIETÀ O OMISSIONE DEVE ESSERE MOTIVATO IN MODO SINTETICO E RIGOROSO.
6. COMPILA executiveSummary CON 2-3 FRASI SU APPROPRIATEZZA PRESCRITTIVA E SOSTENIBILITÀ ECONOMICA, CITANDO OMISSIONI, ESAMI INUTILI E SCARTO RISPETTO AL GOLD PATH. NON INVENTARE TARIFFE. PARLA SOLO DI SPESA E SPRECO: LA DIAGNOSI E LA SCELTA CLINICA SONO VALUTATE ALTROVE.
7. NEI TESTI SCRIVI FRASI BREVI E COMPLETE. NON SCRIVERE PUNTEGGI, PENALITÀ, TETTI O FORMULE, NON DIRE SE UNA PENALITÀ È STATA APPLICATA E NON COMMENTARE I DOCUMENTI RICEVUTI O MANCANTI. SE UN COSTO MANCA, NON MENZIONARLO.
CALCOLO DEL PUNTEGGIO DI APPROPRIATEZZA ED EFFICIENZA (Parti da 100):
- Pratica di palese Medicina Difensiva (esami costosi e inutili senza giustificazione clinica): -40 punti.
- Prescrizione di esami ridondanti (es. TC e RM contemporaneamente senza motivo): -25 punti.
- Sforamento ingiustificato del budget ideale del >50%: Punteggio MAX 40.
Il tuo 'efficiencyScore' finale deve riflettere ESATTAMENTE queste sottrazioni.
`;

export async function runEconomicAudit(params: {
  requestedExams: Array<{
    id: string;
    name: string;
    costEuro: number;
    isGoldPath: boolean;
  }>;
  goldPathExams: Array<{
    id: string;
    name: string;
    costEuro: number;
  }>;
  clinicalContext: string;
  economicGuidelineChunks?: Array<{
    title: string;
    text: string;
  }>;
  prescriptions?: Array<{
    commercialName: string;
    activeIngredient?: string;
    route: string;
    posology: string;
    price: number;
  }>;
}): Promise<EconomicAuditResult> {
  const { requestedExams, goldPathExams, clinicalContext, economicGuidelineChunks, prescriptions = [] } =
    params;

  // 1. Calcolo Deterministico Matematico Server-Side
  const prescriptionSpendEuro = prescriptions.reduce(
    (acc, rx) => acc + (Number.isFinite(rx.price) ? rx.price : 0),
    0,
  );
  const totalSpentEuro =
    requestedExams.reduce((acc, e) => acc + (e.costEuro || 0), 0) + prescriptionSpendEuro;
  const idealCostEuro = goldPathExams.reduce((acc, e) => acc + (e.costEuro || 0), 0);
  const deltaEuro = Number((totalSpentEuro - idealCostEuro).toFixed(2));

  if (!requestedExams || requestedExams.length === 0) {
    return {
      status: "EVALUATED",
      overallVerdict: "CRITICAL_UNDERTESTING",
      efficiencyScore: 0,
      executiveSummary:
        "Nessun esame prescritto: omissione totale del percorso diagnostico standard e sostenibilità non sostenibile.",
      financialSummary: {
        totalSpentEuro: Number(prescriptionSpendEuro.toFixed(2)),
        idealCostEuro,
        deltaEuro: Number((prescriptionSpendEuro - idealCostEuro).toFixed(2)),
        inappropriateSpendEuro: 0,
      },
      inappropriateExams: [],
      omittedEssentialExams: goldPathExams.map((g) => ({
        examId: g.id,
        examName: g.name,
        costEuro: g.costEuro,
        clinicalImpactOfOmission: "Omissione totale del protocollo diagnostico standard.",
      })),
      appropriateExamsCount: 0,
    };
  }

  const economicCorpus = (economicGuidelineChunks || [])
    .map((c) => `[FONTE: ${c.title}]\n${c.text}`)
    .join("\n---\n");

  const userPrompt = `
<<<CLINICAL_CONTEXT>>>
${clinicalContext}
<<<END_CLINICAL_CONTEXT>>>

<<<REQUESTED_EXAMS>>>
${JSON.stringify(requestedExams, null, 2)}
<<<END_REQUESTED_EXAMS>>>

<<<GOLD_PATH_EXAMS>>>
${JSON.stringify(goldPathExams, null, 2)}
<<<END_GOLD_PATH_EXAMS>>>

<<<PRESCRIPTIONS>>>
${JSON.stringify(prescriptions, null, 2)}
<<<END_PRESCRIPTIONS>>>

<<<ECONOMIC_CORPUS>>>
${economicCorpus || "Nessuna linea guida specifica fornita. Valuta sulla base del Gold Path."}
<<<END_ECONOMIC_CORPUS>>>
`;

  const { object } = await runAuditCall("economic", (abortSignal) =>
    generateObject({
      ...openAIObjectCall(MODEL_GPT_6_LUNA),
      maxRetries: 0,
      abortSignal,
      system: ECONOMIC_AUDIT_SYSTEM_PROMPT,
      prompt: userPrompt,
      schema: asReportSchema(EconomicAuditResultSchema),
    }),
  );

  // Enforce server-side euro totals and rebind SSN tariffs (no LLM zero/hallucination).
  const goldCostById = new Map(goldPathExams.map((g) => [g.id, g.costEuro] as const));
  const requestedCostById = new Map(requestedExams.map((e) => [e.id, e.costEuro] as const));

  const pickTariff = (examId: string, llmCost: number, prefer: "gold" | "requested") => {
    if (Number.isFinite(llmCost) && llmCost > 0) return llmCost;
    if (prefer === "gold") {
      return goldCostById.get(examId) ?? requestedCostById.get(examId) ?? 0;
    }
    return requestedCostById.get(examId) ?? goldCostById.get(examId) ?? 0;
  };

  const inappropriateExams = object.inappropriateExams.map((e) => ({
    ...e,
    costEuro: pickTariff(e.examId, Number(e.costEuro) || 0, "requested"),
  }));

  const omittedEssentialExams = object.omittedEssentialExams.map((o) => ({
    ...o,
    costEuro: pickTariff(o.examId, Number(o.costEuro) || 0, "gold"),
  }));

  const inappropriateSpendEuro = Number(
    inappropriateExams
      .reduce((acc, e) => acc + (Number(e.costEuro) || 0), 0)
      .toFixed(2),
  );

  return {
    ...object,
    inappropriateExams,
    omittedEssentialExams,
    financialSummary: {
      totalSpentEuro: Number(totalSpentEuro.toFixed(2)),
      idealCostEuro: Number(idealCostEuro.toFixed(2)),
      deltaEuro,
      inappropriateSpendEuro,
    },
  };
}
