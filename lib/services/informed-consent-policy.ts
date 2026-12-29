import { canonicalExamId } from "@/lib/exam-aliases";
import { EMERGENCY_MILESTONE_SOURCE } from "@/lib/simulator/emergency-commands";
import type { CaseCommunicationProfile } from "@/lib/services/case-communication-profile";

export const CONSENT_ACTION_IDS = ["informed_consent", "consenso-informato"] as const;

/** Procedure che richiedono consenso prima dell'esecuzione. */
const INVASIVE_EXAMS = new Set([
  "coronarografia", "cateterismo-destro", "fna", "biopsia", "broncoscopia", "cistoscopia", "colonscopia", "egds",
  "laringoscopia", "artrocentesi", "liquidi", "paracentesi", "cardioversione", "pacing", "pericardiocentesi", "sbrigliamento",
  "studio-elettrofisiologico", "biopsia-renale", "biopsia-epatica",
  // Le attivazioni di una squadra (emodinamica, chirurgia) non aspettano il modulo: non sono ancora l'atto.
  "drenaggio-pleurico", "toracoscopia", "impianto-pacemaker", "stent-cava", "endoarteriectomia", "elettroconvulsivante", "ercp",
]);

/** Legge 135/1990: il test HIV richiede un consenso proprio. */
const HIV_TESTS = new Set(["hiv-ag-ab", "hiv-hcv-hbv", "hiv-rna", "hiv"]);

export type ConsentStatus =
  /** Modulo firmato, e prima della procedura quando c'è una procedura. */
  | "VALID"
  /** Modulo firmato dopo la procedura invasiva. */
  | "LATE"
  | "MISSING"
  | "NOT_REQUIRED"
  /** Arresto, incoscienza o stato di necessità. */
  | "EXEMPT";

export type ConsentAssessment = {
  status: ConsentStatus;
  /** Il modulo risulta sul server. */
  formSigned: boolean;
  invasiveExamIds: string[];
  hivTestIds: string[];
  rationale: string;
};

type MilestoneLike = {
  milestoneKey: string;
  source: string;
  evidence?: string | null;
  detectedAt?: Date | string | null;
};

function timeOf(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function requiresInformedConsent(examId: string): boolean {
  return INVASIVE_EXAMS.has(canonicalExamId(examId));
}

/**
 * Il consenso vale solo se registrato dal modulo (`source: user_action`).
 * Le parole in chat e gli id inviati dal client non lo provano.
 */
export function assessInformedConsent(params: {
  milestones: readonly MilestoneLike[];
  executedExamIds: readonly string[];
  communication: CaseCommunicationProfile;
}): ConsentAssessment {
  const form = params.milestones.find(
    (item) => item.milestoneKey === "consenso_informato" && item.source === "user_action",
  );
  const formSigned = Boolean(form);
  const ids = [...new Set(params.executedExamIds.map(canonicalExamId))];
  const invasiveExamIds = ids.filter((id) => INVASIVE_EXAMS.has(id));
  const hivTestIds = ids.filter((id) => HIV_TESTS.has(id));
  const base = { formSigned, invasiveExamIds, hivTestIds };
  const needing = [...invasiveExamIds, ...hivTestIds];

  if (needing.length > 0 && params.communication.emergencyNecessity && !formSigned) {
    return {
      ...base,
      status: "EXEMPT",
      rationale: `${params.communication.reason ?? "Stato di necessità."} La procedura urgente non attende il consenso (art. 1, c. 7, L. 219/2017; art. 54 c.p.). Va documentata in diario.`,
    };
  }
  if (needing.length === 0) {
    return formSigned
      ? { ...base, status: "VALID", rationale: "Modulo di consenso registrato." }
      : {
          ...base,
          status: params.communication.emergencyNecessity ? "EXEMPT" : "NOT_REQUIRED",
          rationale: params.communication.emergencyNecessity
            ? `${params.communication.reason ?? "Stato di necessità."} Il consenso non è esigibile.`
            : "Nessuna procedura invasiva: il modulo non era richiesto.",
        };
  }
  if (!formSigned) {
    return {
      ...base,
      status: "MISSING",
      rationale: `Nessun modulo di consenso prima di: ${needing.join(", ")}.`,
    };
  }

  const signedAt = timeOf(form?.detectedAt);
  const needingSet = new Set(needing);
  const firstProcedureAt = params.milestones
    .filter((item) => {
      if (item.source !== "exam_request" && item.source !== EMERGENCY_MILESTONE_SOURCE) return false;
      const id = (item.evidence ?? "").split(" — ")[0] ?? "";
      return needingSet.has(canonicalExamId(id));
    })
    .map((item) => timeOf(item.detectedAt))
    .filter((ms): ms is number => ms != null)
    .sort((a, b) => a - b)[0];

  if (signedAt != null && firstProcedureAt != null && signedAt > firstProcedureAt) {
    if (params.communication.emergencyNecessity) {
      return { ...base, status: "EXEMPT", rationale: "Procedura urgente in stato di necessità, consenso raccolto appena possibile." };
    }
    return {
      ...base,
      status: "LATE",
      rationale: `Il modulo di consenso è stato registrato dopo la procedura (${needing.join(", ")}).`,
    };
  }
  return {
    ...base,
    status: "VALID",
    rationale: "Modulo di consenso registrato prima della procedura.",
  };
}
