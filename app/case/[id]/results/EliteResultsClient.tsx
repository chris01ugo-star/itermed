"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  Euro,
  HeartHandshake,
  Scale,
  Stethoscope,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type {
  ClinicalDeltaRow,
  CoachingFeedback,
  EconomicAnalysis,
  EmpathyCoachingNotes,
} from "@/lib/services/evaluation-report-types";
import { cn } from "@/app/utils/cn";
import { SafeLlmText } from "@/components/ui/safe-llm-content";
import type { CaseSolutionPayload } from "@/lib/reports/case-solution-builder";
import { ResultsRadarClient, type RadarDatum } from "./ResultsRadarClient";
import { AiTransparencyBadge } from "@/components/legal/AiTransparencyBadge";
import {
  CLINICAL_PASS_TRENTESIMI,
  clampPercentScore,
  safeDisplayTrentesimi,
} from "@/lib/scoring/trentesimi";
import {
  MACRO_AREA_MAX_TRENTESIMI,
  MACRO_AREA_WEIGHTS,
  dimensionContributionTrentesimi,
  type EmpathyBehavioralBreakdown,
  type ScoreBreakdown,
  type ScoreMotivation,
  type BlockingFail,
} from "@/lib/services/evaluation-scoring";
import type { KillerSwitchTrace } from "@/lib/services/simulation-report-data";
import type { TherapyEvaluation } from "@/lib/services/evaluation-medications";
import { ReportShareBarcode } from "@/components/report/ReportShareBarcode";
import { LegalAuditSection } from "@/components/report/LegalAuditSection";
import {
  ClinicalMatrixPanel,
  GuidelineEvidenceBox,
  WaterfallSteps,
  type ClinicalMatrixView,
  type WaterfallStepView,
} from "@/components/report/ReportMathPanels";
import { reportAccessionCode, reportShareUrl } from "@/lib/reports/share-link";
import {
  isLabEvaluationCase,
  labPillarCopy,
  labPillarLabel,
} from "@/lib/reports/lab-evaluation-labels";
import { economyComment, examsComment, sumContributions } from "@/lib/reports/pillar-comments";
import { buildCoachingDebrief } from "@/lib/reports/coaching-debrief";
import { decodeHtmlEntities, dropSentences, shortSummary, stripMissingPrice } from "@/lib/text/report-text";
import { LEGAL_AUDIT_UNAVAILABLE_TEXT } from "@/lib/reports/legal-audit-marker";
import { RetryReportButton } from "@/components/report/RetryReportButton";
import type { CriticalPillar } from "@/lib/services/simulation-grading";
import {
  coerceLegalReportDto,
  type FormattedLegalReportDTO,
} from "@/lib/mappers/legal-audit-mapper";
import type { LegalAuditResult } from "@/lib/services/legal-audit-service";
import type { DiagnosisLevel } from "@/lib/services/semantic-diagnosis-aligner";
import type { ClinicalAuditResult } from "@/lib/services/clinical-audit-service";
import type { EconomicAuditResult } from "@/lib/services/economic-audit-service";
import {
  clinicalNarrativeFromAudit,
} from "@/lib/mappers/clinical-audit-mapper";
import { economicNarrativeFromAudit } from "@/lib/mappers/economic-audit-mapper";

type RadarDatumWithKey = RadarDatum & { key?: string };

type FatalErrorUi = {
  code: string;
  description: string;
};

type EliteResultsClientProps = {
  totalScore: number;
  radarData: RadarDatumWithKey[];
  caseTitle?: string | null;
  currentCaseId?: string | null;
  specialty?: string | null;
  sessionId?: string | null;
  shareUrl?: string | null;
  accessionCode?: string | null;
  dismissed?: boolean;
  strengths?: string[];
  weaknesses?: string[];
  correctSolution?: string;
  caseSolution?: CaseSolutionPayload | null;
  clinicalDeltaTable?: ClinicalDeltaRow[];
  economicAnalysis?: EconomicAnalysis;
  coachingFeedback?: CoachingFeedback;
  killerSwitch?: KillerSwitchTrace;
  failedByCap?: boolean;
  blockingFails?: BlockingFail[];
  fatalErrors?: FatalErrorUi[];
  empathyBreakdown?: EmpathyBehavioralBreakdown | null;
  scoreBreakdown?: ScoreBreakdown | null;
  legalReport?: FormattedLegalReportDTO | LegalAuditResult | null;
  clinicalAudit?: ClinicalAuditResult | null;
  economicAudit?: EconomicAuditResult | null;
  /** Diario clinico / relazione di dimissione scritta dallo studente. */
  clinicalSummary?: string | null;
  /** When true, pillar scores and feedback come from the document-bound examiner. */
  ragAuthoritative?: boolean;
  scoreWaterfall?: Record<string, WaterfallStepView[]> | null;
  clinicalMatrix?: ClinicalMatrixView | null;
  guidelineEvidence?: Array<{ pillar: string; text: string; sources?: string[] }> | null;
  helpTelemetry?: { helpRequested?: boolean; helpRequestCount?: number; note?: string } | null;
  /** Data di emissione salvata con il report (ISO). */
  completedAt?: string | null;
  /** Un audit critico non è riuscito: nessun voto finale. */
  partial?: { failedPillars: CriticalPillar[]; labels: string[]; canRetry?: boolean } | null;
  empathyCoaching?: EmpathyCoachingNotes | null;
  /** Versione del motore che ha prodotto il report. */
  engineVersion?: string | null;
  diagnosisVerdict?: { level: DiagnosisLevel | null; entered?: string; rationale?: string } | null;
};

const DIAGNOSIS_LABEL: Record<DiagnosisLevel, string> = {
  EXACT_OR_SYNONYM: "Diagnosi corretta",
  PARTIAL_SYNDROMIC: "Inquadramento corretto, diagnosi non specifica",
  WRONG_OR_EMPTY: "Diagnosi errata o assente",
};

const PILLARS: Array<{
  key: string;
  label: string;
  icon: LucideIcon;
  fallbackIndex: number;
  gradeWeight: number;
  maxTrentesimi: number;
  coachKey?: keyof CoachingFeedback;
  breakdownKey?: keyof Pick<
    ScoreBreakdown,
    "clinical" | "legal" | "exams" | "economy" | "empathy"
  >;
}> = [
  {
    key: "clinicalAccuracy",
    label: "Clinica",
    icon: Stethoscope,
    fallbackIndex: 0,
    gradeWeight: MACRO_AREA_WEIGHTS.clinicalDiagnostic,
    maxTrentesimi: MACRO_AREA_MAX_TRENTESIMI.clinicalDiagnostic,
    coachKey: "accuratezza",
    breakdownKey: "clinical",
  },
  {
    key: "legalComplianceGelliBianco",
    label: "Tutela",
    icon: Scale,
    fallbackIndex: 1,
    gradeWeight: MACRO_AREA_WEIGHTS.legalCompliance,
    maxTrentesimi: MACRO_AREA_MAX_TRENTESIMI.legalCompliance,
    breakdownKey: "legal",
  },
  {
    key: "prescribingAppropriateness",
    label: "Esami",
    icon: Activity,
    fallbackIndex: 2,
    gradeWeight: MACRO_AREA_WEIGHTS.examAppropriateness,
    maxTrentesimi: MACRO_AREA_MAX_TRENTESIMI.examAppropriateness,
    breakdownKey: "exams",
  },
  {
    key: "economicSustainability",
    label: "Economia",
    icon: Euro,
    fallbackIndex: 3,
    gradeWeight: MACRO_AREA_WEIGHTS.economicSustainability,
    maxTrentesimi: MACRO_AREA_MAX_TRENTESIMI.economicSustainability,
    coachKey: "economicita",
    breakdownKey: "economy",
  },
  {
    key: "empathy",
    label: "Empatia",
    icon: HeartHandshake,
    fallbackIndex: 4,
    gradeWeight: MACRO_AREA_WEIGHTS.empathy,
    maxTrentesimi: MACRO_AREA_MAX_TRENTESIMI.empathy,
    coachKey: "empatia",
    breakdownKey: "empathy",
  },
];

const COACH_ROWS: Array<{ key: keyof CoachingFeedback; label: string }> = [
  { key: "accuratezza", label: "Clinica" },
  { key: "economicita", label: "Economia" },
  { key: "empatia", label: "Empatia" },
];

function formatPoints(value: number): string {
  return String(value).replace(".", ",");
}

function pickMotivationText(motivations: ScoreMotivation[] | undefined): string | null {
  if (!motivations?.length) return null;
  const negative = motivations.find((m) => m.type === "negative" && m.text?.trim());
  if (negative?.text?.trim()) return negative.text.trim();
  const any = motivations.find((m) => m.text?.trim());
  return any?.text?.trim() || null;
}

function resolvePillarInsight(
  pillar: (typeof PILLARS)[number],
  coachingFeedback: CoachingFeedback | undefined,
  scoreBreakdown: ScoreBreakdown | null | undefined,
  empathyNote: string | null,
  auditNarratives: {
    clinical?: string | null;
    exams?: string | null;
    economic?: string | null;
    legal?: string | null;
  },
  ragAuthoritative?: boolean,
): string | null {
  // Esami ed Economia hanno due commenti distinti: il primo sulla scelta, il secondo sulla spesa.
  if (pillar.key === "prescribingAppropriateness" && auditNarratives.exams) return auditNarratives.exams;
  if (pillar.key === "economicSustainability" && auditNarratives.economic && !ragAuthoritative) {
    return auditNarratives.economic;
  }
  if (ragAuthoritative) {
    if (pillar.key === "legalComplianceGelliBianco") {
      return coachingFeedback?.tutelaLegale?.trim() || null;
    }
    if (pillar.key === "economicSustainability") {
      return coachingFeedback?.economicita?.trim() || null;
    }
  } else {
    // Tutela narrative is executiveSummary, rendered next to the score — not coaching dumps.
    if (pillar.key === "legalComplianceGelliBianco") {
      return (
        coachingFeedback?.tutelaLegale?.trim() ||
        auditNarratives?.legal?.trim() ||
        null
      );
    }
    if (pillar.key === "clinicalAccuracy" && auditNarratives?.clinical) {
      return auditNarratives.clinical;
    }
  }

  if (pillar.coachKey) {
    const coach = coachingFeedback?.[pillar.coachKey]?.trim();
    if (coach) return coach;
  }

  const slice = pillar.breakdownKey ? scoreBreakdown?.[pillar.breakdownKey] : null;
  if (slice && "expertAnalysis" in slice) {
    const expert = (slice as { expertAnalysis?: string }).expertAnalysis?.trim();
    if (expert) return expert;
  }
  if (slice && "qualitativeLabel" in slice) {
    const label = (slice as { qualitativeLabel?: string }).qualitativeLabel?.trim();
    if (label) return label;
  }
  const fromMotivations = pickMotivationText(
    slice && "motivations" in slice
      ? (slice as { motivations?: ScoreMotivation[] }).motivations
      : undefined,
  );
  if (fromMotivations) return fromMotivations;

  if (pillar.key === "empathy" && empathyNote?.trim()) return empathyNote.trim();
  return null;
}

function resolvePillarScore(radarData: RadarDatumWithKey[], pillar: (typeof PILLARS)[number]) {
  const byKey = radarData.find((d) => d.key === pillar.key);
  const raw = byKey?.score ?? radarData[pillar.fallbackIndex]?.score ?? 0;
  return clampPercentScore(raw);
}

const STATUS_WASH = {
  safe:
    "border-[color-mix(in_srgb,var(--aequan-status-safe)_30%,white)] bg-[color-mix(in_srgb,var(--aequan-brand-secondary)_12%,white)] text-[var(--aequan-status-safe)]",
  warn: "border-[#FFE08A] bg-[#FFF8E1] text-[#D97706]",
  risk: "border-[#FFC0CD] bg-[#FFEBEF] text-[#E11D48]",
  brand:
    "border-[color-mix(in_srgb,var(--aequan-brand-primary)_30%,white)] bg-[color-mix(in_srgb,var(--aequan-brand-primary)_10%,white)] text-[var(--aequan-brand-primary)]",
} as const;

function verdictForScore(score: number, dismissed?: boolean, killer?: boolean) {
  if (dismissed) {
    return {
      label: "Interrotto",
      detail: "Simulazione interrotta dall'utente prima del completamento.",
      tone: "warn" as const,
      scoreClass: "text-[#D97706]",
      badgeClass: STATUS_WASH.warn,
      barClass: "bg-[#FFE08A]",
    };
  }
  if (killer || score < CLINICAL_PASS_TRENTESIMI) {
    return {
      label: "Non sufficiente",
      detail: "Sotto la soglia di idoneità clinica (18/30).",
      tone: "risk" as const,
      scoreClass: "text-[#E11D48]",
      badgeClass: STATUS_WASH.risk,
      barClass: "bg-[#FFC0CD]",
    };
  }
  if (score < 22) {
    return {
      label: "Sufficiente",
      detail: "Idoneità raggiunta, con margini di miglioramento.",
      tone: "ok" as const,
      scoreClass: "text-[var(--aequan-brand-primary)]",
      badgeClass: STATUS_WASH.brand,
      barClass: "bg-[color-mix(in_srgb,var(--aequan-brand-primary)_45%,white)]",
    };
  }
  if (score < 26) {
    return {
      label: "Buono",
      detail: "Gestione solida e allineata ai pilastri AEQUAN.",
      tone: "ok" as const,
      scoreClass: "text-[var(--aequan-brand-primary)]",
      badgeClass: STATUS_WASH.brand,
      barClass: "bg-[color-mix(in_srgb,var(--aequan-brand-secondary)_50%,white)]",
    };
  }
  return {
    label: "Ottimo",
    detail: "Prestazione di alto livello su clinica, tutela ed empatia.",
    tone: "ok" as const,
    scoreClass: "text-[var(--aequan-status-safe)]",
    badgeClass: STATUS_WASH.safe,
    barClass: "bg-[color-mix(in_srgb,var(--aequan-status-safe)_50%,white)]",
  };
}

const PARTIAL_VERDICT = {
  label: "Voto non disponibile",
  detail: "Una parte della valutazione non è riuscita. Nessun voto è stato assegnato.",
  scoreClass: "text-[#D97706]",
  badgeClass: STATUS_WASH.warn,
  barClass: "bg-[#FFE08A]",
};

const UNAVAILABLE_FLAG = {
  label: "Non valutato",
  tone: "text-[var(--aequan-text-secondary)]",
  badge: STATUS_WASH.warn,
};

function pillarFlag(score: number) {
  if (score < 50) {
    return {
      label: "Critico",
      tone: "text-[#E11D48]",
      badge: STATUS_WASH.risk,
    };
  }
  if (score < 70) {
    return {
      label: "Alterato",
      tone: "text-[#D97706]",
      badge: STATUS_WASH.warn,
    };
  }
  return {
    label: "Nei limiti",
    tone: "text-[var(--aequan-status-safe)]",
    badge: STATUS_WASH.safe,
  };
}

function TherapyRow({
  title,
  tone,
  items,
  empty,
}: {
  title: string;
  tone: string;
  items: Array<{
    id: string;
    label: string;
    matchedPrescription?: string;
    prescribedPosology?: string;
    validDosages?: string[];
    posologyStatusLabel?: string;
    posologyFeedback?: string;
    expectedPosology?: string;
    posologySource?: string;
  }>;
  empty: string;
}) {
  return (
    <div>
      <p className={`text-[11px] font-bold uppercase tracking-wide ${tone}`}>{title}</p>
      {items.length === 0 ? (
        <p className="mt-1 text-xs text-[var(--aequan-text-secondary)]">{empty}</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {items.map((item) => (
            <li key={`${title}-${item.id}`} className="text-[13px] leading-snug text-[var(--aequan-brand-primary)]">
              <span className="font-medium">{item.label}</span>
              {item.matchedPrescription ? (
                <span className="text-[var(--aequan-text-secondary)]"> · {item.matchedPrescription}</span>
              ) : null}
              {item.prescribedPosology ? (
                <span className="block text-[12px] text-[var(--aequan-text-secondary)]">
                  Prescritto: {item.prescribedPosology}
                  {item.expectedPosology
                    ? ` · Atteso: ${item.expectedPosology}`
                    : item.validDosages && item.validDosages.length > 0
                      ? ` · Atteso: ${item.validDosages.join(" · ")}`
                      : ""}
                  {item.posologyStatusLabel ? ` · ${item.posologyStatusLabel}` : ""}
                </span>
              ) : null}
              {item.posologyFeedback ? (
                <span className="mt-1 block text-[12px] leading-snug text-[var(--aequan-text-secondary)]">
                  {item.posologyFeedback}
                  {item.posologySource ? ` (${item.posologySource})` : ""}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TherapyFeedback({ therapy }: { therapy: TherapyEvaluation }) {
  const wrongDosage = therapy.wrongDosage ?? [];
  const dangerousDosage = therapy.dangerousDosage ?? [];
  const issues =
    therapy.omitted.length +
    wrongDosage.length +
    dangerousDosage.length +
    therapy.inappropriate.length +
    therapy.contraindicated.length;
  return (
    <Accordion title="Appropriatezza terapeutica" count={issues} defaultOpen>
      <p className="text-sm leading-relaxed text-[var(--aequan-text-secondary)]">{therapy.summary}</p>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--aequan-text-secondary)]">{therapy.formula}</p>
      {wrongDosage.length > 0 ? (
        <p className="mt-3 border border-[#FFE08A] bg-[#FFF8E1] px-3 py-2 text-[13px] font-medium text-[#92400E]">
          Farmaco corretto ma posologia errata/inefficace
        </p>
      ) : null}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <TherapyRow
          title="Farmaci corretti"
          tone="text-[var(--aequan-status-safe)]"
          items={therapy.correct}
          empty="Nessun farmaco di prima linea con posologia accettata."
        />
        <TherapyRow
          title="Farmaco corretto ma posologia errata/inefficace"
          tone="text-[#D97706]"
          items={wrongDosage}
          empty="Nessuna posologia fuori schema."
        />
        <TherapyRow
          title="Sovradosaggio o via pericolosa"
          tone="text-[#E11D48]"
          items={dangerousDosage}
          empty="Nessuna posologia pericolosa."
        />
        <TherapyRow
          title="Terapia essenziale omessa"
          tone="text-[#D97706]"
          items={therapy.omitted}
          empty="Nessuna omissione."
        />
        <TherapyRow
          title="Farmaci non indicati"
          tone="text-[#E11D48]"
          items={therapy.inappropriate}
          empty="Nessun over-treatment."
        />
        <TherapyRow
          title="Controindicati non letali"
          tone="text-[#E11D48]"
          items={therapy.contraindicated}
          empty="Nessuna controindicazione violata."
        />
      </div>
    </Accordion>
  );
}

function Accordion({
  title,
  count,
  children,
  defaultOpen = true,
}: {
  title: string;
  count?: number;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <details
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
      className="group bg-[var(--aequan-panel-bg)]"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 marker:content-none [&::-webkit-details-marker]:hidden sm:px-7">
        <span className="flex items-center gap-2.5">
          <span className="text-[13px] font-semibold text-[var(--aequan-brand-primary)]">{title}</span>
          {typeof count === "number" ? (
            <span className="border border-[var(--aequan-border)] bg-[var(--aequan-ui-bg)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--aequan-brand-primary)]">
              {count}
            </span>
          ) : null}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--aequan-text-secondary)] transition duration-200 group-open:rotate-180" />
      </summary>
      <div className="border-t border-[var(--aequan-border)] px-5 py-4 sm:px-7">{children}</div>
    </details>
  );
}

function euroAmount(value: number): string {
  return `${value.toFixed(2).replace(".", ",")} €`;
}

function DebriefPart({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-bold text-[var(--aequan-brand-primary)]">{title}</p>
      <ul className="mt-1 space-y-1 text-sm leading-relaxed text-[var(--aequan-text-primary)]">
        {items.map((item) => (
          <li key={item}>
            <SafeLlmText as="span">{item}</SafeLlmText>
          </li>
        ))}
      </ul>
    </div>
  );
}

function statusMeta(status: ClinicalDeltaRow["status"]) {
  switch (status) {
    case "MET":
      return { label: "Allineato", className: STATUS_WASH.safe };
    case "PARTIAL":
      return { label: "Parziale", className: STATUS_WASH.warn };
    case "DELAYED":
      return { label: "Ritardato", className: STATUS_WASH.warn };
    default:
      return { label: "Mancato", className: STATUS_WASH.risk };
  }
}

export function EliteResultsClient({
  totalScore,
  radarData,
  caseTitle,
  currentCaseId,
  specialty = null,
  sessionId,
  shareUrl,
  accessionCode,
  dismissed,
  strengths = [],
  weaknesses = [],
  correctSolution,
  caseSolution = null,
  clinicalDeltaTable = [],
  economicAnalysis,
  coachingFeedback,
  killerSwitch,
  failedByCap = false,
  blockingFails = [],
  fatalErrors = [],
  empathyBreakdown = null,
  scoreBreakdown = null,
  legalReport = null,
  clinicalAudit = null,
  economicAudit = null,
  clinicalSummary = null,
  ragAuthoritative = false,
  scoreWaterfall = null,
  clinicalMatrix = null,
  guidelineEvidence = null,
  helpTelemetry = null,
  completedAt = null,
  partial = null,
  diagnosisVerdict = null,
  empathyCoaching = null,
  engineVersion = null,
}: EliteResultsClientProps) {
  const [openPillar, setOpenPillar] = useState<string | null>(null);
  const legalDto = coerceLegalReportDto(legalReport);
  const clinicalNarrative = clinicalNarrativeFromAudit(clinicalAudit);
  const economicNarrative = economicNarrativeFromAudit(economicAudit);
  const isLab = isLabEvaluationCase({ specialty, caseId: currentCaseId });
  // Unica fonte dei punteggi: quelli salvati con il voto. Gli audit danno solo testo.
  const resolvedRadarData = isLab
    ? radarData.map((point) => ({ ...point, metric: labPillarLabel(point.key, point.metric) }))
    : radarData;
  const isPartial = partial !== null;
  // I casi di laboratorio hanno pilastri diversi e conservano il proprio commento.
  const debrief = isLab
    ? []
    : buildCoachingDebrief({
        clinicalAudit: partial?.failedPillars.includes("clinical") ? null : clinicalAudit,
        exams: clinicalMatrix?.diagnosticExams,
        procedures: clinicalMatrix?.procedures,
        economicAnalysis,
        economy: scoreBreakdown?.economy,
        empathy: empathyCoaching,
      });
  const unavailable = new Set(partial?.failedPillars ?? []);
  // Senza il verdetto sulla diagnosi la clinica non è completa.
  const isUnavailable = (key: string) =>
    (key === "clinicalAccuracy" && (unavailable.has("clinical") || unavailable.has("diagnosis"))) ||
    (key === "legalComplianceGelliBianco" && unavailable.has("legal"));
  const contributionSum = sumContributions(
    PILLARS.map((pillar) =>
      dimensionContributionTrentesimi(resolvePillarScore(resolvedRadarData, pillar), pillar.gradeWeight),
    ),
  );
  const appliedStressPenalty = scoreWaterfall
    ? Math.max(0, -(scoreWaterfall.empathy?.find((step) => step.label === "Stress del paziente")?.delta ?? 0))
    : (scoreBreakdown?.communication?.stressPenalty ?? 0);

  const normalizedScore = safeDisplayTrentesimi(totalScore);
  const showKillerSwitchBanner =
    !isPartial &&
    (killerSwitch?.applied === true ||
      (!dismissed && normalizedScore < CLINICAL_PASS_TRENTESIMI && fatalErrors.length > 0));
  const killerCap = killerSwitch?.cap ?? 17.9;
  const verdict = isPartial
    ? PARTIAL_VERDICT
    : verdictForScore(normalizedScore, dismissed, showKillerSwitchBanner);

  const economy = scoreBreakdown?.economy;
  const examSpendLabel = economy?.examSpendEuro;
  const medicationSpendLabel = economy?.medicationSpendEuro;
  const outOfBalanceEuro = (economy?.excludedProcedureEuro ?? 0) + (economy?.excludedMedicationEuro ?? 0);
  const hasDeterministicSpend = examSpendLabel != null && medicationSpendLabel != null;
  const spentEuro = hasDeterministicSpend
    ? (economy?.totalCostEuro ?? 0)
    : (economicAnalysis?.actualSpent ?? 0);
  const budgetEuro = hasDeterministicSpend
    ? (economy?.budgetEuro ?? 0)
    : (economicAnalysis?.targetBudget ?? 0);
  const wastedEuro = hasDeterministicSpend
    ? (economy?.overPrescriptionWasteEuro ?? 0)
    : economicAnalysis
      ? economicAnalysis.unnecessaryExpenses.reduce((sum, item) => sum + (item.cost ?? 0), 0)
      : 0;
  const overspend = budgetEuro > 0 && spentEuro > budgetEuro ? spentEuro - budgetEuro : 0;
  const budgetRatio = budgetEuro > 0 ? Math.min(100, (spentEuro / budgetEuro) * 100) : 0;
  const showBudget = hasDeterministicSpend || economicAnalysis != null;

  const empathyNote =
    empathyBreakdown?.qualitativeLabel ||
    scoreBreakdown?.empathy?.qualitativeLabel ||
    null;

  const accession = accessionCode || (sessionId ? reportAccessionCode(sessionId) : "");
  const [resolvedShareUrl, setResolvedShareUrl] = useState(shareUrl?.trim() || "");
  useEffect(() => {
    if (shareUrl?.trim()) {
      setResolvedShareUrl(shareUrl.trim());
      return;
    }
    if (!sessionId || typeof window === "undefined") return;
    setResolvedShareUrl(reportShareUrl(sessionId, window.location.origin));
  }, [shareUrl, sessionId]);

  const dateFormat = new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Rome",
  });
  const emittedAt = completedAt ? new Date(completedAt) : null;
  const dateLabel =
    emittedAt && !Number.isNaN(emittedAt.getTime()) ? dateFormat.format(emittedAt) : "data non disponibile";
  const scoreDisplay = isPartial ? "n.d." : normalizedScore.toFixed(1).replace(".", ",");
  const scoreScale = isPartial ? null : "/30";
  const barPct = isPartial ? 0 : Math.min(100, Math.max(0, (normalizedScore / 30) * 100));

  return (
    <div id="aequan-results-print" className="space-y-8">
      <style>{`
        @media print {
          @page { size: A4; margin: 14mm; }
          html, body { background: #fff !important; color: #1e293b !important; }
          .no-print { display: none !important; }
          #aequan-results-print { max-width: none !important; }
          #aequan-results-print article,
          #aequan-results-print section,
          #aequan-results-print li { break-inside: avoid; page-break-inside: avoid; }
          #aequan-results-print .print-header { display: block !important; }
        }
        .print-header { display: none; }
      `}</style>
      <div className="no-print flex justify-end">
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-full bg-[#1E324E] px-4 py-2 text-xs font-semibold text-white"
        >
          Scarica Report PDF
        </button>
      </div>
      <article className="overflow-hidden border border-[var(--aequan-border)] bg-[var(--aequan-panel-bg)] shadow-[0_14px_40px_-20px_rgba(30,50,78,0.28)]">
        <header className="border-b-[6px] border-[var(--aequan-brand-primary)] bg-[var(--aequan-ui-bg)] px-5 py-4 sm:px-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-[var(--aequan-text-secondary)]">
                AEQUAN · Simulazione clinica
              </p>
              <h1 className="mt-1 font-display text-[1.65rem] font-semibold tracking-tight text-[var(--aequan-brand-primary)] sm:text-[1.85rem]">
                Referto di valutazione
              </h1>
              <p className="print-header mt-2 text-sm text-slate-700">
                {caseTitle?.trim() || "Caso clinico"}
                {specialty ? ` · ${specialty}` : ""} · {dateLabel} · {isPartial ? "voto non disponibile" : `${scoreDisplay}/30`}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-[var(--aequan-text-secondary)]">
                Emesso {dateLabel}
                {sessionId ? ` · Sessione ${sessionId.slice(0, 8).toUpperCase()}` : null}
              </p>
            </div>
            {accession && resolvedShareUrl ? (
              <ReportShareBarcode accession={accession} shareUrl={resolvedShareUrl} />
            ) : null}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[var(--aequan-border)] pt-3 text-[12px] sm:grid-cols-4">
            <div>
              <dt className="text-[9px] font-bold uppercase tracking-wider text-[var(--aequan-text-secondary)]">Caso</dt>
              <dd className="mt-0.5 font-semibold leading-snug text-[var(--aequan-brand-primary)]">
                {caseTitle?.trim() || "Sessione valutata"}
              </dd>
            </div>
            <div>
              <dt className="text-[9px] font-bold uppercase tracking-wider text-[var(--aequan-text-secondary)]">Scala</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-[var(--aequan-brand-primary)]">Trentesimi (0–30)</dd>
            </div>
            <div>
              <dt className="text-[9px] font-bold uppercase tracking-wider text-[var(--aequan-text-secondary)]">
                Soglia idoneità
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-[var(--aequan-brand-primary)]">
                {CLINICAL_PASS_TRENTESIMI}/30
              </dd>
            </div>
            <div>
              <dt className="text-[9px] font-bold uppercase tracking-wider text-[var(--aequan-text-secondary)]">Esito</dt>
              <dd className={cn("mt-0.5 font-bold uppercase tracking-wide", verdict.scoreClass)}>
                {verdict.label}
              </dd>
            </div>
          </dl>
        </header>

        <section className="border-b border-[var(--aequan-border)] px-5 py-6 sm:px-7">
          <p className="text-center text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--aequan-text-secondary)]">
            Punteggio complessivo
          </p>
          <div className="mt-3 border border-[var(--aequan-border)] sm:hidden">
            <div className="bg-[var(--aequan-brand-primary)] px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-white">
              Voto finale
            </div>
            <div className="px-4 py-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <p
                  className={cn(
                    "font-display text-[2.75rem] font-semibold leading-none tabular-nums",
                    verdict.scoreClass,
                  )}
                >
                  {scoreDisplay}
                  <span className="ml-1 align-baseline text-lg font-medium text-[var(--aequan-text-secondary)]">{scoreScale}</span>
                </p>
                <span
                  className={cn(
                    "inline-block border-2 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em]",
                    verdict.badgeClass,
                  )}
                >
                  {verdict.label}
                </span>
              </div>
              <p className="mt-3 text-xs leading-snug text-[var(--aequan-text-secondary)]">
                {verdict.detail} · Idoneità ≥ {CLINICAL_PASS_TRENTESIMI}/30
              </p>
            </div>
          </div>
          <div className="mt-3 hidden overflow-hidden border border-[var(--aequan-border)] sm:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--aequan-brand-primary)] text-[10px] font-bold uppercase tracking-wider text-white">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Indagine</th>
                  <th className="px-4 py-2.5 font-semibold">Risultato</th>
                  <th className="px-4 py-2.5 font-semibold">Valore di riferimento</th>
                  <th className="px-4 py-2.5 font-semibold">Valutazione</th>
                </tr>
              </thead>
              <tbody>
                <tr className="align-middle">
                  <td className="border-t border-[var(--aequan-border)] px-4 py-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--aequan-text-secondary)]">
                      Performance clinica
                    </p>
                    <p className="mt-0.5 font-display text-lg font-semibold text-[var(--aequan-brand-primary)]">Voto finale</p>
                  </td>
                  <td className="border-t border-[var(--aequan-border)] px-4 py-5">
                    <p
                      className={cn(
                        "font-display text-5xl font-semibold leading-none tabular-nums",
                        verdict.scoreClass,
                      )}
                    >
                      {scoreDisplay}
                      <span className="ml-1 align-baseline text-lg font-medium text-[var(--aequan-text-secondary)]">{scoreScale}</span>
                    </p>
                  </td>
                  <td className="border-t border-[var(--aequan-border)] px-4 py-5">
                    <p className="text-sm font-medium tabular-nums text-[var(--aequan-brand-primary)]">
                      Idoneità ≥ {CLINICAL_PASS_TRENTESIMI},00 / 30
                    </p>
                    <p className="mt-1 text-xs leading-snug text-[var(--aequan-text-secondary)]">{verdict.detail}</p>
                  </td>
                  <td className="border-t border-[var(--aequan-border)] px-4 py-5">
                    <span
                      className={cn(
                        "inline-block border-2 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em]",
                        verdict.badgeClass,
                      )}
                    >
                      {verdict.label}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-4 h-2.5 overflow-hidden bg-[var(--aequan-border)]">
            <div className={cn("h-full", verdict.barClass)} style={{ width: `${barPct}%` }} />
          </div>
          {dismissed ? (
            <p className={cn("mt-3 inline-flex items-center gap-2 border px-3 py-1.5 text-[11px] font-semibold", STATUS_WASH.warn)}>
              <AlertTriangle className="h-3.5 w-3.5" />
              Simulazione interrotta dall&apos;utente prima del completamento
            </p>
          ) : null}
          {clinicalSummary?.trim() ? (
            <div className="mt-4 border border-[var(--aequan-border)] bg-[var(--aequan-panel-bg)] px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--aequan-text-secondary)]">
                Diario clinico / Relazione di dimissione
              </p>
              <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--aequan-brand-primary)]">
                {clinicalSummary.trim()}
              </p>
            </div>
          ) : null}
        </section>

        {partial ? (
          <section role="status" className="border-b border-[#FFE08A] bg-[#FFF8E1] px-5 py-4 sm:px-7">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
              <div className="space-y-1.5 text-xs leading-relaxed text-[#92400E]">
                <p className="font-extrabold uppercase tracking-wider">Report parziale · nessun voto assegnato</p>
                <p>
                  Non completato per un problema tecnico: {partial.labels.join(", ")}. I pilastri disponibili restano
                  consultabili.{partial.canRetry ? " Finché non c'è un voto, questa simulazione non entra nelle medie." : ""}
                </p>
                {partial.canRetry && sessionId ? (
                  <RetryReportButton reportId={sessionId} />
                ) : (
                  <p>Per ottenere un voto, ripeti la simulazione: questo report non conserva i dati per rivalutarla.</p>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {diagnosisVerdict?.level ? (
          <section className="border-b border-[var(--aequan-border)] px-5 py-4 sm:px-7">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--aequan-text-secondary)]">
              Diagnosi finale
            </p>
            <p
              className={cn(
                "mt-1 text-sm font-semibold",
                diagnosisVerdict.level === "EXACT_OR_SYNONYM"
                  ? "text-[var(--aequan-status-safe)]"
                  : diagnosisVerdict.level === "PARTIAL_SYNDROMIC"
                    ? "text-[#D97706]"
                    : "text-[#E11D48]",
              )}
            >
              {DIAGNOSIS_LABEL[diagnosisVerdict.level]}
            </p>
            <p className="mt-0.5 text-[13px] text-[var(--aequan-text-secondary)]">
              Inserita: {diagnosisVerdict.entered?.trim() || "nessuna"}
              {diagnosisVerdict.rationale ? ` · ${diagnosisVerdict.rationale}` : ""}
            </p>
          </section>
        ) : null}

        {showKillerSwitchBanner ? (
          <section className="border-b border-[#FFC0CD] bg-[#FFEBEF] px-5 py-4 sm:px-7">
            <div className="flex items-start gap-2.5">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" />
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48]">
                  Valore critico · Bocciatura d&apos;ufficio · tetto {killerCap}/30
                </p>
                <p className="text-xs leading-relaxed text-[#E11D48]">
                  Rilevati errori clinici o legali fatali.
                  {killerSwitch?.applied &&
                  typeof killerSwitch.rawTotalTrentesimi === "number" &&
                  typeof killerSwitch.finalTotalTrentesimi === "number"
                    ? ` Grezzo ${killerSwitch.rawTotalTrentesimi}/30 → finale ${killerSwitch.finalTotalTrentesimi}/30.`
                    : null}
                </p>
                {fatalErrors.length > 0 ? (
                  <ul className="space-y-1 pt-1">
                    {fatalErrors.map((error) => (
                      <li key={error.code} className="text-xs leading-relaxed text-[#E11D48]">
                        · {error.description}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {failedByCap && blockingFails.length > 0 ? (
          <section className="border-b border-[#FFC0CD] bg-[#FFEBEF] px-5 py-4 sm:px-7">
            <div className="flex items-start gap-2.5">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" />
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48]">
                  Sbarramento non compensativo · tetto 17,9/30
                </p>
                <p className="text-xs leading-relaxed text-[#E11D48]">
                  Il voto finale non supera 17,9/30. Un referto invalido o una tutela legale sotto 40/100 porta Esami ed Economia a un massimo di 15/100. Una clinica sotto 40/100 blocca il totale anche con empatia o economia a 100.
                </p>
                <ul className="space-y-1 pt-1">
                  {blockingFails.map((fail) => (
                    <li key={fail.pillar} className="text-xs leading-relaxed text-[#E11D48]">
                      · {fail.reason}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ) : null}

        <section className="border-b border-[var(--aequan-border)] px-5 py-6 sm:px-7">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--aequan-text-secondary)]">
            Cinque pilastri · contribuzione al voto
          </h2>
          <div className="mt-3 overflow-x-auto border border-[var(--aequan-border)]">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="bg-[var(--aequan-brand-primary)] text-[10px] font-bold uppercase tracking-wider text-white">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Pilastro</th>
                  <th className="px-3 py-2.5 font-semibold">Risultato</th>
                  <th className="px-3 py-2.5 font-semibold">Contributo</th>
                  <th className="px-3 py-2.5 font-semibold">Riferimento</th>
                  <th className="px-3 py-2.5 font-semibold">Esito</th>
                </tr>
              </thead>
              <tbody>
                {PILLARS.map((pillar, i) => {
                  const score = resolvePillarScore(resolvedRadarData, pillar);
                  const maxPts = pillar.maxTrentesimi;
                  const contribution = dimensionContributionTrentesimi(
                    score,
                    pillar.gradeWeight,
                  );
                  const insight = resolvePillarInsight(
                    pillar,
                    coachingFeedback,
                    scoreBreakdown,
                    empathyNote,
                    {
                      clinical: clinicalNarrative,
                      exams: examsComment(clinicalMatrix?.diagnosticExams, clinicalMatrix?.procedures),
                      economic: economyComment(scoreBreakdown?.economy) ?? economicNarrative,
                      legal: legalDto?.executiveSummary,
                    },
                    ragAuthoritative,
                  );
                  const missing = isUnavailable(pillar.key);
                  const shortInsight = missing
                    ? "Valutazione non completata per un problema tecnico."
                    : shortSummary(dropSentences(insight, (sentence) => /^Fonti:/.test(sentence)));
                  const flag = missing ? UNAVAILABLE_FLAG : pillarFlag(score);
                  const Icon = pillar.icon;
                  const labCopy = isLab ? labPillarCopy(pillar.key) : null;
                  const pillarLabel = labCopy?.label ?? pillar.label;
                  const waterfallKey =
                    pillar.key === "clinicalAccuracy"
                      ? "clinical"
                      : pillar.key === "legalComplianceGelliBianco"
                        ? "legal"
                        : pillar.key === "prescribingAppropriateness"
                          ? "exams"
                          : pillar.key === "economicSustainability"
                            ? "economy"
                            : "empathy";
                  const steps = scoreWaterfall?.[waterfallKey] ?? [];
                  const opened = openPillar === pillar.key && steps.length > 0;
                  return (
                    <Fragment key={pillar.key}>
                    <tr className={i % 2 === 0 ? "bg-[var(--aequan-panel-bg)]" : "bg-[var(--aequan-border-subtle)]"}>
                      <td className="border-t border-[var(--aequan-border)] px-3 py-3 align-top">
                        <button
                          type="button"
                          onClick={() => setOpenPillar(opened ? null : pillar.key)}
                          className="flex items-center gap-2 text-left font-semibold text-[var(--aequan-brand-primary)]"
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--aequan-text-secondary)]" strokeWidth={1.75} />
                          {pillarLabel}
                          {steps.length > 0 ? (
                            <ChevronDown className={cn("h-3.5 w-3.5 transition", opened && "rotate-180")} />
                          ) : null}
                        </button>
                        {labCopy ? (
                          <p className="mt-1 max-w-md text-[12px] leading-snug text-[var(--aequan-text-secondary)]">
                            {labCopy.description}
                          </p>
                        ) : null}
                        {shortInsight ? (
                          <p className="mt-1 max-w-md text-[13px] leading-snug text-[var(--aequan-text-secondary)]">
                            <SafeLlmText as="span">{shortInsight}</SafeLlmText>
                          </p>
                        ) : null}
                        {pillar.key === "empathy" && appliedStressPenalty > 0 ? (
                          <p
                            className={cn(
                              "mt-1.5 max-w-sm text-[12px] font-semibold leading-snug",
                              scoreBreakdown?.communication?.criticalPatientStress
                                ? "text-[#E11D48]"
                                : "text-[#D97706]",
                            )}
                          >
                            {isLab
                              ? `Penalità di comunicazione: la notifica al reparto non è stata tempestiva (-${appliedStressPenalty} punti)`
                              : `Penalità per stress: il paziente ha terminato la visita in stato di agitazione (-${appliedStressPenalty} punti)`}
                          </p>
                        ) : null}
                      </td>
                      <td
                        className={cn(
                          "border-t border-[var(--aequan-border)] px-3 py-3 align-top font-display text-2xl font-semibold tabular-nums",
                          flag.tone,
                        )}
                      >
                        {missing ? "n.d." : Math.round(score)}
                        {missing ? null : (
                          <span className="ml-0.5 text-sm font-medium text-[var(--aequan-text-secondary)]">/100</span>
                        )}
                      </td>
                      <td className="border-t border-[var(--aequan-border)] px-3 py-3 align-top text-[13px] tabular-nums text-[var(--aequan-brand-primary)]">
                        {`${missing ? "n.d." : formatPoints(contribution)}/${formatPoints(maxPts)}`}
                      </td>
                      <td className="border-t border-[var(--aequan-border)] px-3 py-3 align-top text-[12px] text-[var(--aequan-text-secondary)]">
                        ≥ 70/100 nei limiti
                      </td>
                      <td className="border-t border-[var(--aequan-border)] px-3 py-3 align-top">
                        <span
                          className={cn(
                            "inline-block border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider",
                            flag.badge,
                          )}
                        >
                          {flag.label}
                        </span>
                      </td>
                    </tr>
                    {opened ? (
                      <tr className="bg-[var(--aequan-panel-bg)]">
                        <td colSpan={5} className="border-t border-[var(--aequan-border)] px-4 py-3">
                          <WaterfallSteps steps={steps} />
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
              {isPartial ? null : (
                <tfoot>
                  <tr className="font-semibold text-[var(--aequan-brand-primary)]">
                    <td className="border-t-2 border-[var(--aequan-brand-primary)] px-3 py-3" colSpan={2}>
                      Somma dei contributi
                    </td>
                    <td className="border-t-2 border-[var(--aequan-brand-primary)] px-3 py-3 tabular-nums">
                      {formatPoints(contributionSum)}/30
                    </td>
                    <td
                      className="border-t-2 border-[var(--aequan-brand-primary)] px-3 py-3 text-[12px] font-medium"
                      colSpan={2}
                    >
                      {Math.abs(contributionSum - normalizedScore) < 0.05
                        ? `Voto finale ${scoreDisplay}/30`
                        : `Voto finale ${scoreDisplay}/30, dopo lo sbarramento`}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {clinicalMatrix ? (
            <div className="mt-6">
              <h3 className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--aequan-text-secondary)]">
                Matrice clinica
              </h3>
              <div className="mt-3">
                <ClinicalMatrixPanel matrix={clinicalMatrix} />
              </div>
            </div>
          ) : null}
          <GuidelineEvidenceBox items={guidelineEvidence ?? []} />
          {helpTelemetry?.note ? (
            <p className="mt-3 text-xs text-[var(--aequan-text-secondary)]">{helpTelemetry.note}</p>
          ) : null}
        </section>

        <section className="border-b border-[var(--aequan-border)] px-5 py-6 sm:px-7">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--aequan-text-secondary)]">
            Indicatori accessori
          </h2>
          <div className="mt-3 overflow-hidden border border-[var(--aequan-border)]">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--aequan-ui-bg)] text-[10px] font-bold uppercase tracking-wider text-[var(--aequan-text-secondary)]">
                <tr>
                  <th className="px-4 py-2 font-semibold">Indicatore</th>
                  <th className="px-4 py-2 font-semibold">Risultato</th>
                  <th className="px-4 py-2 font-semibold">Note</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border-t border-[var(--aequan-border)] px-4 py-3 font-semibold text-[var(--aequan-brand-primary)]">
                    Bilancio SSN
                  </td>
                  <td className="border-t border-[var(--aequan-border)] px-4 py-3">
                    {showBudget ? (
                      <>
                        <p
                          className={cn(
                            "font-display text-2xl font-semibold tabular-nums",
                            overspend > 0 ? "text-[#E11D48]" : "text-[var(--aequan-brand-primary)]",
                          )}
                        >
                          €{spentEuro.toFixed(0)}
                          <span className="ml-1 text-sm font-medium text-[var(--aequan-text-secondary)]">
                            / €{budgetEuro.toFixed(0)}
                          </span>
                        </p>
                        <div className="mt-2 h-1.5 overflow-hidden bg-[var(--aequan-border)]">
                          <div
                            className={cn("h-full", overspend > 0 ? "bg-[#FFC0CD]" : "bg-[var(--aequan-brand-primary)]")}
                            style={{ width: `${budgetRatio}%` }}
                          />
                        </div>
                        {hasDeterministicSpend ? (
                          <p className="mt-2 text-[12px] leading-snug text-[var(--aequan-text-secondary)]">
                            Spesa Esami: {(examSpendLabel ?? 0).toFixed(0)} € | Spesa Farmaci:{" "}
                            {(medicationSpendLabel ?? 0).toFixed(0)} € | Spreco Totale:{" "}
                            {wastedEuro.toFixed(0)} €
                          </p>
                        ) : null}
                        {outOfBalanceEuro > 0 ? (
                          <p className="mt-1 text-[12px] leading-snug text-[var(--aequan-text-secondary)]">
                            Fuori bilancio (procedure, esami e farmaci ad alto costo): {outOfBalanceEuro.toFixed(0)} €
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-xs text-[var(--aequan-text-secondary)]">Non disponibile</span>
                    )}
                  </td>
                  <td className="border-t border-[var(--aequan-border)] px-4 py-3 text-[13px] leading-snug text-[var(--aequan-text-secondary)]">
                    {showBudget
                      ? `${overspend > 0 ? `Sforamento +€${overspend.toFixed(0)}` : "Budget entro soglia di appropriatezza"}${
                          wastedEuro > 0 ? ` · sprechi €${wastedEuro.toFixed(0)}` : ""
                        }`
                      : "Bilancio non calcolato per questa sessione."}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="border-t border-[var(--aequan-border)]">
          {unavailable.has("legal") ? (
            <div className="px-5 py-5 sm:px-7">
              <h2 className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--aequan-text-secondary)]">
                Tutela legale
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--aequan-text-primary)]">{LEGAL_AUDIT_UNAVAILABLE_TEXT}</p>
            </div>
          ) : (
            <LegalAuditSection legalReport={legalReport ?? legalDto} className="border-0" />
          )}
        </section>

        <section>
          <div className="border-b border-[var(--aequan-border)] bg-[var(--aequan-ui-bg)] px-5 py-3 sm:px-7">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--aequan-text-secondary)]">
              Debrief clinico
            </p>
          </div>
          <div className="divide-y divide-[var(--aequan-border)]">
            {scoreBreakdown?.clinical?.criticalTimeDelay ? (
              <div className="bg-[#FFF8E1] px-5 py-4 sm:px-7">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                  <p className="text-xs font-semibold leading-relaxed text-[#D97706]">
                    Gestione del tempo critica: il grave ritardo diagnostico-terapeutico ha compromesso la sicurezza del paziente.
                  </p>
                </div>
              </div>
            ) : null}
            {(scoreBreakdown?.clinical?.failedDiagnosisCount ?? 0) > 0 ? (
              <div className="bg-[#FFF8E1] px-5 py-4 sm:px-7">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                  <p className="text-xs font-semibold leading-relaxed text-[#D97706]">
                    Penalità per errori diagnostici: {scoreBreakdown?.clinical?.failedDiagnosisCount}{" "}
                    {(scoreBreakdown?.clinical?.failedDiagnosisCount ?? 0) === 1
                      ? "tentativo fallito"
                      : "tentativi falliti"}
                  </p>
                </div>
              </div>
            ) : null}
            {scoreBreakdown?.clinical?.therapy?.applicable ? (
              <TherapyFeedback therapy={scoreBreakdown.clinical.therapy} />
            ) : null}
            {clinicalDeltaTable.length > 0 ? (
              <Accordion title="Confronto Gold Standard" count={clinicalDeltaTable.length} defaultOpen>
                <ul className="space-y-2.5">
                  {clinicalDeltaTable.map((row, idx) => {
                    const meta = statusMeta(row.status);
                    return (
                      <li
                        key={`${row.protocolAction}-${idx}`}
                        className="border border-[var(--aequan-border)] bg-[var(--aequan-border-subtle)] px-3.5 py-3"
                      >
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-semibold text-[var(--aequan-brand-primary)]">{decodeHtmlEntities(row.protocolAction)}</p>
                          <span
                            className={cn(
                              "border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider",
                              meta.className,
                            )}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--aequan-text-secondary)]">
                          <SafeLlmText as="span">{row.userAction}</SafeLlmText>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </Accordion>
            ) : null}

            {economicAnalysis &&
            (economicAnalysis.unnecessaryExpenses.length > 0 ||
              economicAnalysis.missedRequiredExams.length > 0) ? (
              <Accordion
                title="Spese e omissioni"
                count={
                  economicAnalysis.unnecessaryExpenses.length +
                  economicAnalysis.missedRequiredExams.length
                }
                defaultOpen
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#E11D48]">
                      Superflue
                    </p>
                    {economicAnalysis.unnecessaryExpenses.length === 0 ? (
                      <p className="text-xs text-[var(--aequan-text-secondary)]">Nessuna.</p>
                    ) : (
                      economicAnalysis.unnecessaryExpenses.map((item, i) => (
                        <div key={i} className="border border-[#FFC0CD] bg-[#FFEBEF] px-3 py-2.5">
                          <div className="flex justify-between gap-2 text-[13px]">
                            <span className="font-medium text-[var(--aequan-brand-primary)]">{decodeHtmlEntities(item.examName)}</span>
                            {item.cost > 0 ? (
                              <span className="font-semibold tabular-nums text-[#E11D48]">{euroAmount(item.cost)}</span>
                            ) : null}
                          </div>
                          {stripMissingPrice(decodeHtmlEntities(item.reason)) ? (
                            <p className="mt-1 text-[11px] leading-relaxed text-[var(--aequan-text-secondary)]">
                              {stripMissingPrice(decodeHtmlEntities(item.reason))}
                            </p>
                          ) : null}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#D97706]">
                      Mancati
                    </p>
                    {economicAnalysis.missedRequiredExams.length === 0 ? (
                      <p className="text-xs text-[var(--aequan-text-secondary)]">Nessuno.</p>
                    ) : (
                      economicAnalysis.missedRequiredExams.map((item, i) => (
                        <div key={i} className="border border-[#FFE08A] bg-[#FFF8E1] px-3 py-2.5">
                          <div className="flex justify-between gap-2 text-[13px]">
                            <span className="font-medium text-[var(--aequan-brand-primary)]">{decodeHtmlEntities(item.examName)}</span>
                            {item.cost > 0 ? (
                              <span className="font-semibold tabular-nums text-[#D97706]">{euroAmount(item.cost)}</span>
                            ) : null}
                          </div>
                          {stripMissingPrice(decodeHtmlEntities(item.reason)) ? (
                            <p className="mt-1 text-[11px] leading-relaxed text-[var(--aequan-text-secondary)]">
                              {stripMissingPrice(decodeHtmlEntities(item.reason))}
                            </p>
                          ) : null}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </Accordion>
            ) : null}

            {debrief.length > 0 || coachingFeedback || clinicalNarrative || economicNarrative ? (
              <Accordion title="Coaching clinico" defaultOpen>
                {debrief.length > 0 ? (
                  <div className="space-y-3">
                    {debrief.map((item) => (
                      <section
                        key={item.key}
                        className="space-y-3 border border-[var(--aequan-border)] bg-[var(--aequan-border-subtle)] px-3.5 py-3"
                      >
                        <h3 className="text-[13px] font-bold text-[var(--aequan-brand-primary)]">{item.label}</h3>
                        <DebriefPart title="Cosa è successo" items={item.whatHappened} />
                        <DebriefPart title="Perché conta" items={item.whyItMatters} />
                        <DebriefPart title="Cosa fare la prossima volta" items={item.nextTime} />
                      </section>
                    ))}
                  </div>
                ) : (
                <dl className="space-y-3">
                  {COACH_ROWS.map(({ key, label }) => {
                    const text = ragAuthoritative
                      ? coachingFeedback?.[key]
                      : key === "accuratezza" && clinicalNarrative
                        ? clinicalNarrative
                        : key === "economicita" && economicNarrative
                          ? economicNarrative
                          : coachingFeedback?.[key];
                    if (!text?.trim()) return null;
                    const rowLabel = isLab ? labPillarLabel(key, label) : label;
                    return (
                      <div
                        key={key}
                        className={cn(
                          "border border-[var(--aequan-border)] bg-[var(--aequan-border-subtle)] px-3.5 py-3 sm:grid sm:gap-3",
                          isLab ? "sm:grid-cols-[14rem_1fr]" : "sm:grid-cols-[6rem_1fr]",
                        )}
                      >
                        <dt className="text-[11px] font-bold uppercase tracking-wide text-[var(--aequan-brand-primary)]">
                          {rowLabel}
                        </dt>
                        <dd className="mt-1 text-sm leading-relaxed text-[var(--aequan-text-primary)] sm:mt-0">
                          <SafeLlmText as="span" className="whitespace-pre-line">
                            {text}
                          </SafeLlmText>
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                )}
              </Accordion>
            ) : null}

            {strengths.length > 0 || weaknesses.length > 0 ? (
              <Accordion
                title="Forze e miglioramenti"
                count={strengths.length + weaknesses.length}
                defaultOpen
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="border border-[var(--aequan-border)] bg-[color-mix(in_srgb,var(--aequan-brand-secondary)_12%,white)] p-3.5">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--aequan-brand-primary)]">
                      Forze
                    </p>
                    {strengths.length === 0 ? (
                      <p className="text-xs text-[var(--aequan-text-secondary)]">Nessun punto evidenziato.</p>
                    ) : (
                      <ul className="space-y-2">
                        {strengths.map((item, idx) => (
                          <li key={idx} className="text-sm leading-relaxed text-[var(--aequan-text-primary)]">
                            <SafeLlmText as="span">{item}</SafeLlmText>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="border border-[#FFE08A] bg-[#FFF8E1] p-3.5">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#D97706]">
                      Miglioramenti
                    </p>
                    {weaknesses.length === 0 ? (
                      <p className="text-xs text-[var(--aequan-text-secondary)]">Nessuna criticità evidenziata.</p>
                    ) : (
                      <ul className="space-y-2">
                        {weaknesses.map((item, idx) => (
                          <li key={idx} className="text-sm leading-relaxed text-[var(--aequan-text-primary)]">
                            <SafeLlmText as="span">{item}</SafeLlmText>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </Accordion>
            ) : null}

            {caseSolution ? (
              <Accordion title="Soluzione del Caso & Gestione Esperta di Riferimento" defaultOpen>
                <div className="space-y-3 text-sm leading-relaxed text-[var(--aequan-text-primary)]">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--aequan-brand-primary)]">
                      Diagnosi / condizione di riferimento
                    </p>
                    <p className="mt-1">{decodeHtmlEntities(caseSolution.diagnosis)}</p>
                  </div>
                  {caseSolution.rationale ? (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--aequan-brand-primary)]">
                        Razionale e percorso gold standard
                      </p>
                      <SafeLlmText as="p" className="mt-1 whitespace-pre-line">
                        {decodeHtmlEntities(caseSolution.rationale)}
                      </SafeLlmText>
                    </div>
                  ) : null}
                  {caseSolution.goldSteps.length > 0 ? (
                    <ol className="list-decimal space-y-1 pl-5">
                      {caseSolution.goldSteps.map((step) => (
                        <li key={step}>{decodeHtmlEntities(step)}</li>
                      ))}
                    </ol>
                  ) : null}
                  {caseSolution.keyExams.length > 0 ? (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--aequan-brand-primary)]">
                        Esami chiave attesi
                      </p>
                      <p className="mt-1">{decodeHtmlEntities(caseSolution.keyExams.join(" · "))}</p>
                    </div>
                  ) : null}
                  {caseSolution.therapy ? (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--aequan-brand-primary)]">
                        Condotta e terapia di riferimento
                      </p>
                      <p className="mt-1">{decodeHtmlEntities(caseSolution.therapy)}</p>
                    </div>
                  ) : null}
                  {caseSolution.legalReferences.length > 0 ? (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--aequan-brand-primary)]">
                        Riferimenti clinici e presidi medico-legali
                      </p>
                      <ul className="mt-1 list-disc space-y-1 pl-5">
                        {caseSolution.legalReferences.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </Accordion>
            ) : correctSolution ? (
              <Accordion title="Gestione esperta di riferimento" defaultOpen>
                <p className="text-sm leading-relaxed text-[var(--aequan-text-primary)]">
                  <SafeLlmText as="span" className="whitespace-pre-line">
                    {correctSolution}
                  </SafeLlmText>
                </p>
              </Accordion>
            ) : null}

            <div>
              <div className="border-b border-[var(--aequan-border)] px-5 py-3.5 sm:px-7">
                <h2 className="text-[13px] font-semibold text-[var(--aequan-brand-primary)]">Radar competenze</h2>
              </div>
              <div className="h-72 w-full bg-[var(--aequan-border-subtle)] p-3 sm:p-4">
                <ResultsRadarClient data={resolvedRadarData} />
              </div>
            </div>
          </div>
          <footer className="border-t-4 border-[var(--aequan-brand-primary)] bg-[var(--aequan-ui-bg)] px-5 py-3 text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--aequan-text-secondary)] sm:px-7">
            Fine referto
            {engineVersion ? <span className="ml-2 font-mono normal-case tracking-normal">· motore {engineVersion}</span> : null}
          </footer>
        </section>
      </article>

      <AiTransparencyBadge
        variant="report"
        className="border border-[var(--aequan-border)] bg-[var(--aequan-panel-bg)] px-3.5 py-2 text-[11px] text-[var(--aequan-text-secondary)]"
      />
    </div>
  );
}
