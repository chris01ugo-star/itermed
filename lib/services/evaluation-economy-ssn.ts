/**
 * Pilastro 4 — Sostenibilità ed Economia SSN
 * Nomenclatore Tariffario SSN × Note AIFA × Art. 13 CdM (appropriatezza prescrittiva).
 * Rigore matematico: zero divisioni per zero, clamp [0, 100] su efficienza/scostamento.
 */

import type { CaseExamDefinition, RagLegalReference } from "@/lib/data/cases/types";
import { classifyExamRole, examRoleRules, isPenalisedRole } from "@/lib/services/exam-role";
import { getCachedCaseById } from "@/lib/data/cases/registry-store";
import { equivalentExamIds, examIdSatisfies, isOrderableExam, isPerformableAction } from "@/lib/exam-aliases";
import { isActionIdExecuted } from "@/lib/services/evaluation-clinical-esc";
import { EXAM_DEFAULT_VALUES, type ExamClinicalMeta } from "@/lib/exam-default-values";
import { summarizeMedicationEconomics } from "@/lib/services/evaluation-medications";
import { resolveSsnTariffEuro } from "@/lib/services/exam-ssn-tariff-resolver";
import { classifyIncongruentExamPenalty } from "@/lib/services/exam-incongruence-penalty";
import { requiresInformedConsent } from "@/lib/services/informed-consent-policy";

export type EconomyScoreMotivation = {
  id: string;
  type: "positive" | "negative" | "neutral";
  text: string;
  sourceRef?: string;
  scoreImpact: number;
};

export type EconomyPrescriptionItem = {
  examId: string;
  name: string;
  costEuro: number;
  kind: "virtuous" | "inappropriate" | "omission";
  sourceRef: string;
};

export type EconomySsnResult = {
  score: number;
  qualitativeLabel: string;
  expertAnalysis: string;
  framework: "economy-ssn-hta";
  /** Spesa effettiva utente: esami + farmaci (€). */
  actualSpendEuro: number;
  /** Quota esami diagnostici della spesa effettiva (€). */
  examSpendEuro: number;
  /** Procedure invasive ed esami ad altissimo costo, indicati ed eseguiti, fuori dal bilancio (€). */
  excludedProcedureEuro: number;
  /** Farmaci da 200 € in su non da evitare, fuori dal bilancio (€). */
  excludedMedicationEuro: number;
  /** Quota farmaci della spesa effettiva (€). */
  medicationSpendEuro: number;
  /** Spesa ideale Gold Standard: esami + farmaci indicati (€). */
  idealSpendEuro: number;
  /** Delta = effettiva − ideale (€). */
  deltaSpendEuro: number;
  /** Budget sessione / difficoltà (€) — riferimento operativo. */
  budgetEuro: number;
  /** Scostamento % vs ideale — sempre in [0, 100]. */
  scostamentoPercent: number;
  /** Efficienza prescrittiva % — sempre in [0, 100]. */
  efficiencyPercent: number;
  wasteEuro: number;
  virtuousSpendEuro: number;
  omissionEuro: number;
  prescriptions: {
    virtuous: EconomyPrescriptionItem[];
    inappropriate: EconomyPrescriptionItem[];
    omissions: EconomyPrescriptionItem[];
  };
  motivations: EconomyScoreMotivation[];
  primarySourceRef: string;
  appropriatenessCouplingApplied: boolean;
  underPrescriptionApplied: boolean;
};

export const ECONOMY_RAG_REFS = {
  nomenclatore: (examId: string) =>
    `Rif. Nomenclatore Tariffario SSN - Codice Prestazione [${examId || "n/d"}]`,
  nomenclatoreGeneric: "Rif. Nomenclatore Tariffario SSN - Codice Prestazione",
  noteAifa: (nota?: string) =>
    nota
      ? `Rif. Note AIFA / Regolamento di Prescrittività Farmacologica [Nota ${nota}]`
      : "Rif. Note AIFA / Regolamento di Prescrittività Farmacologica",
  art13:
    "Rif. CODICE-DEONTOLOGIA-MEDICA-2014.pdf - Art. 13 (Appropriatezza prescrittiva)",
} as const;

/** Clamp percentuale/score al range chiuso [0, 100]. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function safeEuro(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v) || v < 0) return 0;
  return v;
}

/**
 * Scostamento % = |effettiva − ideale| / ideale × 100.
 * Guard: entrambe 0 → 0%. Ideale 0 e effettiva > 0 → 100% (deviazione totale).
 */
export function computeScostamentoPercent(actualEuro: number, idealEuro: number): number {
  const actual = safeEuro(actualEuro);
  const ideal = safeEuro(idealEuro);
  if (actual === 0 && ideal === 0) return 0;
  if (ideal === 0) return actual > 0 ? 100 : 0;
  return clampPercent((Math.abs(actual - ideal) / ideal) * 100);
}

/**
 * Efficienza prescrittiva %.
 * Guard: entrambe 0 → 100%. Effettiva 0 e ideale > 0 → 0%.
 * Altrimenti 100 − scostamento, clamp [0, 100].
 */
export function computeEfficiencyPercent(actualEuro: number, idealEuro: number): number {
  const actual = safeEuro(actualEuro);
  const ideal = safeEuro(idealEuro);
  if (actual === 0 && ideal === 0) return 100;
  if (actual === 0 && ideal > 0) return 0;
  if (ideal === 0 && actual > 0) return 0;
  return clampPercent(100 - computeScostamentoPercent(actual, ideal));
}

function basenameFromPath(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || path;
}

function extractAifaNota(refs: RagLegalReference[]): string | undefined {
  for (const ref of refs) {
    const hay = `${ref.sourceRef} ${ref.documentPath} ${(ref.articles ?? []).join(" ")}`;
    const m = hay.match(/nota[\s_-]*(\d+)/i);
    if (m?.[1]) return m[1];
  }
  return undefined;
}

function pickEconomySourceRef(params: {
  examId: string;
  ragRefs: RagLegalReference[];
  kind: "virtuous" | "inappropriate" | "omission";
}): string {
  const aifa = extractAifaNota(params.ragRefs);
  if (params.kind === "inappropriate" && aifa) {
    return ECONOMY_RAG_REFS.noteAifa(aifa);
  }
  if (params.kind === "inappropriate" || params.kind === "omission") {
    const art13 = params.ragRefs.find((r) =>
      /art\.?\s*13|deontologia|appropriatezza/i.test(
        `${r.sourceRef} ${(r.articles ?? []).join(" ")}`,
      ),
    );
    if (art13) {
      const title = basenameFromPath(art13.documentPath) || art13.sourceRef;
      const art = art13.articles?.[0] ?? "Art. 13";
      return `[${title}] - ${art}`;
    }
    return ECONOMY_RAG_REFS.art13;
  }
  return ECONOMY_RAG_REFS.nomenclatore(params.examId);
}

function resolveIdealCatalog(
  registered:
    | {
        mandatoryExams?: CaseExamDefinition[];
        inappropriateExams?: CaseExamDefinition[];
        goldStandardPath?: string[];
      }
    | undefined,
  mandatoryExams?: CaseExamDefinition[] | null,
  inappropriateExams?: CaseExamDefinition[] | null,
  goldStandardPath?: string[] | null,
  examCatalog?: Record<string, ExamClinicalMeta> | null,
): CaseExamDefinition[] {
  const mandatory = mandatoryExams ?? registered?.mandatoryExams ?? [];
  const inappropriate = inappropriateExams ?? registered?.inappropriateExams ?? [];
  const gold = goldStandardPath ?? registered?.goldStandardPath ?? [];
  const byId = new Map<string, CaseExamDefinition>();

  for (const exam of mandatory) {
    const inTariff = Boolean(EXAM_DEFAULT_VALUES[exam.examId]);
    const authored = typeof exam.priceEuro === "number" ? exam.priceEuro : 0;
    // Azioni cliniche a costo zero (visita, farmaco già nel therapyMatrix) non sono voci SSN.
    if (!inTariff && authored <= 0 && commandsFor(exam, []).length === 0) continue;
    const priceEuro = resolveSsnTariffEuro({
      examId: exam.examId,
      catalog: examCatalog,
      authoredPriceEuro: exam.priceEuro,
    });
    byId.set(exam.examId, { ...exam, priceEuro });
  }

  for (const step of gold) {
    const id = String(step).trim();
    if (!id || byId.has(id)) continue;
    if (/consenso|anamnesi|diagnosi|piano|stabilizz/i.test(id)) continue;
    // Farmaci e azioni (fosfomicina, sbrigliamento) non sono voci del nomenclatore.
    // Restano nel therapyMatrix / nel copione, senza diventare omissioni di esame.
    if (!EXAM_DEFAULT_VALUES[id] && !isOrderableExam(id)) continue;
    const fromInapp = inappropriate.find((e) => e.examId === id);
    if (fromInapp) continue;
    byId.set(id, {
      examId: id,
      name: id,
      level: "I",
      mandatory: true,
      finding: "",
      priceEuro: resolveSsnTariffEuro({
        examId: id,
        catalog: examCatalog,
      }),
    });
  }

  return [...byId.values()];
}

/** Comandi del catalogo che eseguono la voce: quello usato in sessione, altrimenti il primo. */
function commandsFor(def: CaseExamDefinition, executedIds: readonly string[]): string[] {
  const commandOf = (id: string): string | null =>
    executedIds.find((done) => examIdSatisfies(done, id)) ??
    (isOrderableExam(id)
      ? equivalentExamIds(id).find((candidate) => Boolean(EXAM_DEFAULT_VALUES[candidate]))
      : undefined) ??
    null;
  const whole = commandOf(def.examId);
  if (whole) return [whole];
  return (def.componentExamIds ?? []).map(commandOf).filter((id): id is string => id !== null);
}

/**
 * Costo ideale alla stessa tariffa addebitata in sessione. Il prezzo scritto nel caso può
 * differire dal listino del simulatore: vale solo per le voci senza un comando.
 * Due voci coperte dallo stesso comando si pagano una volta.
 */
function idealExamCosts(
  defs: readonly CaseExamDefinition[],
  orderedCostById: ReadonlyMap<string, number>,
): Array<{ examId: string; name: string; costEuro: number; commands: string[] }> {
  const executedIds = [...orderedCostById.keys()];
  const paid = new Set<string>();
  return defs.map((def) => {
    const commands = commandsFor(def, executedIds);
    // Una visita si esegue senza ordine e senza addebito: non alza la spesa ideale.
    const bedside = commands.length === 0 && isPerformableAction(def.examId);
    const costEuro = bedside
      ? 0
      : commands.length === 0
        ? safeEuro(def.priceEuro)
        : commands
            .filter((id) => !paid.has(id) && Boolean(paid.add(id)))
            .reduce((sum, id) => sum + safeEuro(orderedCostById.get(id) ?? EXAM_DEFAULT_VALUES[id]?.price), 0);
    return { examId: def.examId, name: def.name || def.examId, costEuro, commands };
  });
}

/** Da questa tariffa una procedura invasiva pesa più del resto della diagnostica. */
const COSTLY_PROCEDURE_EURO = 100;

/** Da questa tariffa un esame non invasivo (PET, medicina nucleare, pannello genetico) coprirebbe da solo tutto il bilancio. */
export const HIGH_COST_DIAGNOSTIC_EURO = 400;

/**
 * Coronarografia, endoscopie, biopsie, PET: non sono spesa diagnostica da ottimizzare.
 * L'omissione pesa su Clinica ed Esami; in Economia contano solo se inappropriate.
 */
function isOutOfBudgetExam(examId: string): boolean {
  return equivalentExamIds(examId).some(
    (id) =>
      // Solo la tariffa esatta: per un nome composto come `angio-tc` il risolutore somma più voci.
      (EXAM_DEFAULT_VALUES[id]?.price ?? 0) >= HIGH_COST_DIAGNOSTIC_EURO ||
      (requiresInformedConsent(id) && resolveSsnTariffEuro({ examId: id }) >= COSTLY_PROCEDURE_EURO),
  );
}

function isExecuted(
  actionId: string,
  executed: ReadonlySet<string>,
  catalog: CaseExamDefinition[],
): boolean {
  return isActionIdExecuted(actionId, executed, catalog);
}

function buildExpertAnalysis(params: {
  caseTitle: string;
  score: number;
  actual: number;
  ideal: number;
  delta: number;
  efficiency: number;
  scostamento: number;
  waste: number;
  omission: number;
  virtuous: EconomyPrescriptionItem[];
  inappropriate: EconomyPrescriptionItem[];
  omissions: EconomyPrescriptionItem[];
  primarySourceRef: string;
}): string {
  const parts: string[] = [];
  parts.push(
    `Giudizio di Direzione Sanitaria / HTA sul caso «${params.caseTitle}». ` +
      `Spesa effettiva €${params.actual.toFixed(2)} vs spesa ideale Gold Standard €${params.ideal.toFixed(2)} ` +
      `(Δ €${params.delta >= 0 ? "+" : ""}${params.delta.toFixed(2)}; scostamento ${params.scostamento}%; ` +
      `efficienza prescrittiva ${params.efficiency}%) → score sostenibilità ${params.score}/100.`,
  );

  if (params.virtuous.length > 0) {
    parts.push(
      `Prescrizioni virtuose (I/II livello allineate a LG): ${params.virtuous
        .slice(0, 5)
        .map((p) => `«${p.name}» €${p.costEuro.toFixed(2)}`)
        .join(" · ")}.`,
    );
  }

  if (params.inappropriate.length > 0) {
    parts.push(
      `Medicina difensiva / inappropriatezza: spreco stimato €${params.waste.toFixed(2)} — ` +
        `${params.inappropriate
          .slice(0, 4)
          .map((p) => `«${p.name}» €${p.costEuro.toFixed(2)}`)
          .join("; ")}.`,
    );
  }

  if (params.omissions.length > 0) {
    parts.push(
      `Omissioni diagnostiche per falso risparmio (€${params.omission.toFixed(2)} mancati): ` +
        `${params.omissions
          .slice(0, 4)
          .map((p) => `«${p.name}»`)
          .join(" · ")}.`,
    );
  }

  if (params.inappropriate.length === 0 && params.omissions.length === 0 && params.actual > 0) {
    parts.push(
      "Profilo prescrittivo sostenibile: nessun spreco incongruente né omissione di prestazioni ad alta resa/basso costo rilevata rispetto al Gold Standard.",
    );
  }

  parts.push(`Ancoraggio tariffario/deontologico: ${params.primarySourceRef}.`);
  return parts.join(" ");
}

function qualitativeLabel(params: {
  score: number;
  underRx: boolean;
  waste: number;
  efficiency: number;
}): string {
  if (params.underRx && params.waste > 0) {
    return "Economia SSN critica — spreco e sotto-prescrizione concomitanti";
  }
  if (params.underRx) return "Falso risparmio — omissioni diagnostiche a bassa spesa/alta resa";
  if (params.waste > 0) return "Medicina difensiva — spreco di risorse SSN";
  if (params.score >= 85 && params.efficiency >= 85) {
    return "Sostenibilità eccellente — appropriatezza prescrittiva e rispetto tariffario";
  }
  if (params.score >= 60) return "Sostenibilità accettabile — margini di ottimizzazione HTA";
  return "Sostenibilità insufficiente rispetto al Nomenclatore / Gold Standard";
}

/**
 * Valutazione economico-prescrittiva SSN (HTA).
 * Effettiva = esami + farmaci. Ideale = esami Gold Standard + farmaci indicated.
 * Score = efficienza (vs ideale) − penalità spreco (esami e farmaci non indicati/controindicati) − penalità omissioni.
 */
export function computeEconomySsnScore(params: {
  caseId?: string | null;
  caseTitle?: string | null;
  totalCostEuro: number;
  budgetEuro: number;
  orderedExams?: Array<{ id?: string | null; name?: string | null; cost?: number | null }> | null;
  goldStandardPath?: string[] | null;
  mandatoryExams?: CaseExamDefinition[] | null;
  inappropriateExams?: CaseExamDefinition[] | null;
  examsAppropriatenessScore?: number | null;
  ragReferences?: RagLegalReference[] | null;
  baselineExamFindings?: unknown;
  prescribedMedications?: Array<{
    id: string;
    commercialName: string;
    activeIngredient: string;
    price: number;
  }> | null;
}): EconomySsnResult {
  const registered = params.caseId ? getCachedCaseById(params.caseId) : undefined;
  const ragRefs =
    params.ragReferences ?? registered?.legalConformity?.ragReferences ?? [];
  const idealDefs = resolveIdealCatalog(
    registered,
    params.mandatoryExams,
    params.inappropriateExams,
    params.goldStandardPath,
  );
  const inappropriateDefs =
    params.inappropriateExams ?? registered?.inappropriateExams ?? [];
  const catalog = [...idealDefs, ...inappropriateDefs];
  const budgetedDefs = idealDefs.filter((def) => !isOutOfBudgetExam(def.examId));

  const ordered = Array.isArray(params.orderedExams) ? params.orderedExams : [];
  const orderedCostById = new Map<string, number>();
  const executedIds: string[] = [];
  for (const exam of ordered) {
    const id = typeof exam.id === "string" ? exam.id.trim() : "";
    if (!id) continue;
    executedIds.push(id);
    orderedCostById.set(id, safeEuro(exam.cost));
  }
  const executed = new Set(executedIds);

  const rules = examRoleRules({
    mandatoryExams: params.mandatoryExams ?? registered?.mandatoryExams,
    goldStandardPath: params.goldStandardPath ?? registered?.goldStandardPath,
    inappropriateExams: inappropriateDefs,
    baselineExamFindings: params.baselineExamFindings ?? registered?.baselineExamFindings,
  });
  const isExcludedOrder = (id: string) => isOutOfBudgetExam(id) && !isPenalisedRole(classifyExamRole(id, rules));
  const excludedProcedureEuro = [...orderedCostById].reduce(
    (sum, [id, cost]) => (isExcludedOrder(id) ? sum + cost : sum),
    0,
  );
  const examSpendEuro = Math.max(0, Math.round((safeEuro(params.totalCostEuro) - excludedProcedureEuro) * 100) / 100);
  const medications = summarizeMedicationEconomics({
    baselineExamFindings: params.baselineExamFindings ?? registered?.baselineExamFindings,
    prescriptions: params.prescribedMedications,
  });
  const { medicationSpendEuro, excludedMedicationEuro } = medications;
  const actualSpendEuro = examSpendEuro + medicationSpendEuro;
  const budgetEuro = safeEuro(params.budgetEuro) || safeEuro(registered?.examBudgetEuro);

  // Spesa ideale = tariffe Gold / mandatorie + farmaci indicated
  const idealItems = idealExamCosts(budgetedDefs, orderedCostById);
  // Un esame ragionevole ma non obbligatorio è spesa giustificata, non scostamento.
  const alreadyIdeal = new Set(idealItems.flatMap((item) => item.commands));
  const acceptableEuro =
    rules.indicated.length === 0
      ? 0
      : ordered.reduce(
          (sum, exam) =>
            exam.id && !alreadyIdeal.has(exam.id) && !isExcludedOrder(exam.id) && classifyExamRole(exam.id, rules) === "appropriato"
              ? sum + safeEuro(exam.cost) : sum,
          0,
        );
  const idealExamEuro = idealItems.reduce((sum, item) => sum + item.costEuro, acceptableEuro);
  const idealSpendEuro = idealExamEuro + medications.idealMedicationEuro;

  // If ideal still 0 but we have budget and gold path length, do not invent — keep 0
  const deltaSpendEuro = actualSpendEuro - idealSpendEuro;
  // Senza matrice terapeutica nel caso, i farmaci non hanno un ideale con cui confrontarsi.
  const comparableSpendEuro = medications.hasTherapyMatrix ? actualSpendEuro : examSpendEuro;
  const scostamentoPercent = computeScostamentoPercent(comparableSpendEuro, idealSpendEuro);
  const efficiencyPercent = computeEfficiencyPercent(comparableSpendEuro, idealSpendEuro);

  const virtuous: EconomyPrescriptionItem[] = [];
  const inappropriate: EconomyPrescriptionItem[] = [];
  const omissions: EconomyPrescriptionItem[] = [];

  for (const exam of ordered) {
    const id = typeof exam.id === "string" ? exam.id.trim() : "";
    if (!id || isExcludedOrder(id)) continue;
    const kind = isPenalisedRole(classifyExamRole(id, rules)) ? "inappropriate" : "virtuous";
    (kind === "virtuous" ? virtuous : inappropriate).push({
      examId: id,
      name: (typeof exam.name === "string" && exam.name.trim()) || id,
      costEuro: safeEuro(exam.cost),
      kind,
      sourceRef: pickEconomySourceRef({ examId: id, ragRefs, kind }),
    });
  }

  for (const def of budgetedDefs) {
    if (isExecuted(def.examId, executed, catalog)) continue;
    const cost = idealItems.find((item) => item.examId === def.examId)?.costEuro ?? 0;
    omissions.push({
      examId: def.examId,
      name: def.name || def.examId,
      costEuro: cost,
      kind: "omission",
      sourceRef: pickEconomySourceRef({
        examId: def.examId,
        ragRefs,
        kind: "omission",
      }),
    });
  }

  for (const line of medications.lines) {
    if (line.role !== "inappropriate" && line.role !== "contraindicated") continue;
    inappropriate.push({
      examId: line.id,
      name: line.name,
      costEuro: line.costEuro,
      kind: "inappropriate",
      sourceRef: ECONOMY_RAG_REFS.noteAifa(),
    });
  }
  for (const line of medications.lines) {
    if (line.role !== "indicated") continue;
    virtuous.push({
      examId: line.id,
      name: line.name,
      costEuro: line.costEuro,
      kind: "virtuous",
      sourceRef: ECONOMY_RAG_REFS.noteAifa(),
    });
  }
  for (const line of medications.omittedIndicated) {
    omissions.push({
      examId: line.id,
      name: line.name,
      costEuro: line.costEuro,
      kind: "omission",
      sourceRef: ECONOMY_RAG_REFS.art13,
    });
  }

  const wasteEuro = inappropriate.reduce((s, p) => s + p.costEuro, 0);
  const virtuousSpendEuro = virtuous.reduce((s, p) => s + p.costEuro, 0);
  const omissionEuro = omissions.reduce((s, p) => s + p.costEuro, 0);

  // Score: start from efficiency, apply HTA penalties
  let score = efficiencyPercent;
  const motivations: EconomyScoreMotivation[] = [];
  let appropriatenessCouplingApplied = false;
  let underPrescriptionApplied = false;

  const primarySourceRef =
    ECONOMY_RAG_REFS.nomenclatoreGeneric +
    ` · ${ECONOMY_RAG_REFS.art13}` +
    (extractAifaNota(ragRefs) ? ` · ${ECONOMY_RAG_REFS.noteAifa(extractAifaNota(ragRefs))}` : "");

  motivations.push({
    id: "eco_balance",
    type: "neutral",
    text: `Bilancio SSN: esami €${examSpendEuro.toFixed(2)} + farmaci €${medicationSpendEuro.toFixed(2)} = effettiva €${actualSpendEuro.toFixed(2)} · ideale GS €${idealSpendEuro.toFixed(2)} (farmaci indicati €${medications.idealMedicationEuro.toFixed(2)}) · Δ €${deltaSpendEuro >= 0 ? "+" : ""}${deltaSpendEuro.toFixed(2)} · scostamento ${scostamentoPercent}% · efficienza ${efficiencyPercent}%`,
    sourceRef: primarySourceRef,
    scoreImpact: 0,
  });

  if (excludedProcedureEuro > 0) {
    motivations.push({
      id: "eco_procedures_excluded",
      type: "neutral",
      text: `Procedure invasive ed esami ad altissimo costo indicati (€${excludedProcedureEuro.toFixed(2)}) fuori dal bilancio: valutati in Clinica ed Esami`,
      sourceRef: ECONOMY_RAG_REFS.nomenclatoreGeneric,
      scoreImpact: 0,
    });
  }

  if (excludedMedicationEuro > 0) {
    motivations.push({
      id: "eco_high_cost_drugs_excluded",
      type: "neutral",
      text: `Farmaci ad alto costo (€${excludedMedicationEuro.toFixed(2)}) fuori dal bilancio: valutati in Clinica`,
      sourceRef: ECONOMY_RAG_REFS.noteAifa(),
      scoreImpact: 0,
    });
  }

  if (actualSpendEuro === 0 && idealSpendEuro === 0) {
    motivations.push({
      id: "eco_zero_zero",
      type: "positive",
      text: "Spesa effettiva e ideale nulle — scostamento 0%, efficienza prescrittiva 100%",
      sourceRef: ECONOMY_RAG_REFS.nomenclatoreGeneric,
      scoreImpact: 100,
    });
  }

  if (virtuous.length > 0) {
    motivations.push({
      id: "eco_virtuous",
      type: "positive",
      text: `Prescrizioni virtuose: ${virtuous.length} (€${virtuousSpendEuro.toFixed(2)})`,
      sourceRef: ECONOMY_RAG_REFS.nomenclatore(virtuous[0]!.examId),
      scoreImpact: Math.round((virtuous.length / Math.max(1, budgetedDefs.length || virtuous.length)) * 20),
    });
  }

  if (wasteEuro > 0 || inappropriate.length > 0) {
    let wastePenalty = 0;
    for (const item of inappropriate) {
      const def = inappropriateDefs.find((exam) => exam.examId === item.examId);
      const decision = classifyIncongruentExamPenalty({
        wasteEuro: item.costEuro,
        isFatal: def?.isFatal,
        name: item.name,
        description: `${def?.finding ?? ""} ${def?.wasteRationale ?? ""}`,
      });
      wastePenalty += decision.percent;
    }
    score -= wastePenalty;
    appropriatenessCouplingApplied = true;
    motivations.push({
      id: "eco_waste",
      type: "negative",
      text: `Spreco / medicina difensiva: ${inappropriate.length} voci (€${wasteEuro.toFixed(2)}), penalità a fasce −${wastePenalty}% (5% basso costo, 15% costoso, 40% controindicato)`,
      sourceRef: pickEconomySourceRef({
        examId: inappropriate[0]?.examId ?? "n/d",
        ragRefs,
        kind: "inappropriate",
      }),
      scoreImpact: -wastePenalty,
    });
  }

  if (omissions.length > 0) {
    const omissionPenalty = Math.min(50, 25 + omissions.length * 8);
    score = Math.min(score, 100 - omissionPenalty);
    underPrescriptionApplied = true;
    motivations.push({
      id: "eco_omission",
      type: "negative",
      text: `Omissioni per falso risparmio: ${omissions.length} (€${omissionEuro.toFixed(2)} mancati)`,
      sourceRef: ECONOMY_RAG_REFS.art13,
      scoreImpact: -omissionPenalty,
    });
  }

  // Budget overrun vs session budget (operational HTA gate)
  if (budgetEuro > 0 && actualSpendEuro > budgetEuro) {
    const overrunPenalty = Math.min(
      25,
      Math.round(25 * (1 - budgetEuro / actualSpendEuro)),
    );
    score -= overrunPenalty;
    motivations.push({
      id: "eco_budget_overrun",
      type: "negative",
      text: `Sforamento budget sessione: €${actualSpendEuro.toFixed(2)} > €${budgetEuro.toFixed(2)}`,
      sourceRef: ECONOMY_RAG_REFS.nomenclatoreGeneric,
      scoreImpact: -overrunPenalty,
    });
  } else if (budgetEuro > 0 && actualSpendEuro > 0 && actualSpendEuro <= budgetEuro) {
    motivations.push({
      id: "eco_budget_ok",
      type: "positive",
      text: `Budget sessione rispettato (€${actualSpendEuro.toFixed(2)} ≤ €${budgetEuro.toFixed(2)})`,
      sourceRef: ECONOMY_RAG_REFS.nomenclatoreGeneric,
      scoreImpact: 10,
    });
  }

  const examsScore = params.examsAppropriatenessScore;
  if (
    typeof examsScore === "number" &&
    Number.isFinite(examsScore) &&
    examsScore < 60 &&
    !appropriatenessCouplingApplied
  ) {
    const gap = 60 - examsScore;
    score -= gap;
    appropriatenessCouplingApplied = true;
    motivations.push({
      id: "eco_approp_coupling",
      type: "negative",
      text: `Coupling appropriatezza esami ${Math.round(examsScore)}% < 60% — spesa non etica (Art. 13)`,
      sourceRef: ECONOMY_RAG_REFS.art13,
      scoreImpact: -gap,
    });
  }

  let final = clampPercent(score);
  if (underPrescriptionApplied && final >= 100) {
    final = clampPercent(100 - 35);
  }

  const caseTitle =
    params.caseTitle || registered?.title || registered?.code || "Caso clinico";
  const label = qualitativeLabel({
    score: final,
    underRx: underPrescriptionApplied,
    waste: wasteEuro,
    efficiency: efficiencyPercent,
  });

  const expertAnalysis = buildExpertAnalysis({
    caseTitle,
    score: final,
    actual: actualSpendEuro,
    ideal: idealSpendEuro,
    delta: deltaSpendEuro,
    efficiency: efficiencyPercent,
    scostamento: scostamentoPercent,
    waste: wasteEuro,
    omission: omissionEuro,
    virtuous,
    inappropriate,
    omissions,
    primarySourceRef,
  });

  return {
    score: final,
    qualitativeLabel: label,
    expertAnalysis,
    framework: "economy-ssn-hta",
    actualSpendEuro,
    examSpendEuro,
    excludedProcedureEuro,
    excludedMedicationEuro,
    medicationSpendEuro,
    idealSpendEuro,
    deltaSpendEuro,
    budgetEuro,
    scostamentoPercent,
    efficiencyPercent,
    wasteEuro,
    virtuousSpendEuro,
    omissionEuro,
    prescriptions: { virtuous, inappropriate, omissions },
    motivations,
    primarySourceRef,
    appropriatenessCouplingApplied,
    underPrescriptionApplied,
  };
}
