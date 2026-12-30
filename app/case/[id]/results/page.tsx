import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "../../../../lib/prisma";
import { getSessionUserId } from "../../../../lib/api-session";
import { isDevAuthBypass } from "../../../../lib/require-user";
import { getCaseById, decodeCaseParam, normalizeCaseLookupKey } from "@/lib/data/cases/registry";
import type {
  ClinicalDeltaRow,
  CoachingFeedback,
  EconomicAnalysis,
  EmpathyCoachingNotes,
  FatalError,
  LegalProtectionStatus,
} from "@/lib/services/evaluation-report-types";
import type { LegalAuditResult } from "@/lib/services/legal-audit-service";
import type { ClinicalAuditResult } from "@/lib/services/clinical-audit-service";
import type { EconomicAuditResult } from "@/lib/services/economic-audit-service";
import { readPartialReport, type KillerSwitchTrace } from "@/lib/services/simulation-report-data";
import { CRITICAL_PILLAR_LABEL } from "@/lib/services/simulation-grading";
import { buildReportAnnexes, recapInputFromTrace } from "@/lib/reports/report-annexes";
import { loadSessionRecap } from "@/lib/services/session-recap-service";
import { readStoredRecap, type SessionRecap } from "@/lib/simulator/session-recap";
import type { DiagnosisLevel } from "@/lib/services/semantic-diagnosis-aligner";
import { buildResultsRadar, readRagAuthoritative } from "@/lib/reports/pillar-radar";
import { buildCaseSolutionPayload } from "@/lib/reports/case-solution-builder";
import type {
  BlockingFail,
  EmpathyBehavioralBreakdown,
  ScoreBreakdown,
} from "@/lib/services/evaluation-scoring";
import { AequanLogo } from "@/components/AequanLogo";
import { EliteResultsClient } from "./EliteResultsClient";
import type { ClinicalMatrixView, WaterfallStepView } from "@/components/report/ReportMathPanels";
import { OfflineResultsGate } from "./OfflineResultsGate";
import { config } from "@/lib/config";
import { reportAccessionCode, reportShareUrl } from "@/lib/reports/share-link";

type ResultsPageProps = {
  params: Promise<{ id: string }> | { id: string };
  searchParams: Promise<{ sessionId?: string }> | { sessionId?: string };
};

/** Trace shape persisted by simulation-report-worker → buildSessionReportData. */
type SessionTrace = {
  feedback?: {
    strengths?: string[];
    weaknesses?: string[];
    correctSolution?: string;
  };
  dismissed?: boolean;
  diagnosisVerdict?: { level: DiagnosisLevel | null; entered?: string; rationale?: string } | null;
  evidence?: { legalSources?: string[] };
  analytical?: {
    legalProtectionStatus?: LegalProtectionStatus;
    clinicalDeltaTable?: ClinicalDeltaRow[];
    economicAnalysis?: EconomicAnalysis;
    coachingFeedback?: CoachingFeedback;
    fatalErrors?: FatalError[];
    empathyCoaching?: EmpathyCoachingNotes | null;
  };
  engineVersion?: string | null;
  killerSwitch?: KillerSwitchTrace;
  fatalErrors?: FatalError[];
  failedByCap?: boolean;
  blockingFails?: BlockingFail[];
  empathyBreakdown?: EmpathyBehavioralBreakdown | null;
  scoreBreakdown?: ScoreBreakdown | null;
  legalAudit?: LegalAuditResult;
  clinicalAudit?: ClinicalAuditResult;
  economicAudit?: EconomicAuditResult;
  clinicalSummary?: string | null;
  scoreWaterfall?: Record<string, WaterfallStepView[]> | null;
  clinicalMatrix?: ClinicalMatrixView | null;
  guidelineEvidence?: Array<{ pillar: string; text: string; sources?: string[] }> | null;
  helpTelemetry?: { helpRequested?: boolean; helpRequestCount?: number; note?: string } | null;
};

function normalizeFatalErrorsForUi(
  errors: FatalError[] | undefined,
): Array<{ code: string; description: string }> {
  if (!Array.isArray(errors) || errors.length === 0) return [];
  return errors
    .filter((e) => typeof e?.description === "string" && e.description.trim().length > 0)
    .map((e, index) => ({
      code: `FATAL_${index + 1}`,
      description: e.description.trim(),
    }));
}

function safeNum(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export default async function CaseResultsPage({ params, searchParams }: ResultsPageProps) {
  try {
    const resolvedParams = "then" in params ? await params : params;
    const resolvedSearch =
      searchParams && "then" in searchParams ? await searchParams : searchParams;

    const sessionId = resolvedSearch?.sessionId?.trim() || "";
    const caseId = decodeCaseParam(resolvedParams.id);
    const registered = await getCaseById(caseId);
    const caseKey = normalizeCaseLookupKey(caseId);

    const userId = await getSessionUserId();

    let session: Awaited<ReturnType<typeof prisma.sessionReport.findUnique>> | null = null;
    if (sessionId && !sessionId.startsWith("local-")) {
      try {
        session = await prisma.sessionReport.findUnique({
          where: { id: sessionId },
        });
      } catch (err) {
        console.error("[CaseResultsPage] Prisma SessionReport lookup failed — using local fallback", err);
        session = null;
      }
    }

    const caseMatches =
      Boolean(session) &&
      normalizeCaseLookupKey(session!.caseId) === caseKey;

    const ownerOk =
      Boolean(session) && (isDevAuthBypass() || !userId || session!.userId === userId);

    if (!session || !caseMatches || !ownerOk) {
      if (!registered && !sessionId) {
        return notFound();
      }
      return (
        <div className="min-h-screen bg-[var(--aequan-ui-bg)] text-[var(--aequan-text-primary)]">
          <div className="pointer-events-none fixed inset-0 bg-[var(--aequan-ui-bg)]" aria-hidden />
          <div className="relative mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
            <div className="no-print mb-5 flex items-center justify-between gap-3">
              <Link
                href="/dashboard/prassi"
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--aequan-panel-bg)]/80 px-3 py-1.5 text-xs font-medium text-[var(--aequan-text-secondary)] shadow-sm ring-1 ring-[var(--aequan-border)] transition hover:text-[var(--aequan-brand-secondary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Casi Clinici
              </Link>
              <Link href="/dashboard" aria-label="Vai alla dashboard">
                <AequanLogo height={28} />
              </Link>
            </div>
            <OfflineResultsGate
              caseId={caseId}
              sessionId={sessionId}
              caseTitle={registered?.title}
              correctSolution={registered?.correctSolution}
              legalSources={registered?.legalConformity.ragReferences.map((r) => r.sourceRef)}
            />
          </div>
        </div>
      );
    }

    const trace = (session.rawTrace ?? {}) as SessionTrace;

    const readPartial = readPartialReport(trace);
    // Un vecchio report completato non si può rivalutare: la riga ha già un voto salvato.
    const partial = readPartial
      ? { ...readPartial, canRetry: readPartial.canRetry && session.status === "FAILED" }
      : null;
    const killerSwitch = trace.killerSwitch;
    const failedByCap = trace.failedByCap === true;
    const blockingFails = Array.isArray(trace.blockingFails) ? trace.blockingFails : [];
    const fatalErrors = normalizeFatalErrorsForUi(
      trace.fatalErrors ?? trace.analytical?.fatalErrors,
    );
    const ragAuthoritative = readRagAuthoritative(trace);

    const radarData = buildResultsRadar({
      specialty: registered?.specialty,
      caseId,
      ragAuthoritative,
      scores: {
        clinical: safeNum(session.clinicalAccuracy),
        legal: safeNum(session.legalComplianceGelliBianco),
        exams: safeNum(session.prescribingAppropriateness),
        economy: safeNum(session.economicSustainability),
        empathy: safeNum(session.empathy),
      },
      clinicalAudit: trace.clinicalAudit,
      legalAudit: trace.legalAudit,
      economicAudit: trace.economicAudit,
    });

    // Report chiusi prima del Recap: la sessione, se esiste ancora, ha gli orari di quasi tutto.
    let rebuiltRecap: SessionRecap | null = null;
    // La trascrizione e le note sono personali: solo il proprietario le riceve.
    const isOwner = isDevAuthBypass() || (Boolean(userId) && session.userId === userId);
    if (isOwner && !readStoredRecap((session.rawTrace as { recap?: unknown } | null)?.recap) && session.liveSessionId) {
      try {
        const { exams, physicalExams, finalDiagnosis } = recapInputFromTrace(session.rawTrace);
        const source = await loadSessionRecap(session.liveSessionId, {
          closedAt: session.completedAt,
          exams,
          physicalExams,
          finalDiagnosis,
        });
        rebuiltRecap = source?.recap ?? null;
      } catch (err) {
        console.error("[CaseResultsPage] recap rebuild failed: using the saved trace", err);
      }
    }
    const annexes = !isOwner ? null : buildReportAnnexes(session.rawTrace, {
      openedAt: session.startedAt,
      closedAt: session.completedAt,
      rebuiltRecap,
    });

    const economicAnalysis = trace.analytical?.economicAnalysis ?? null;
    const clinicalDeltaTable = Array.isArray(trace.analytical?.clinicalDeltaTable)
      ? trace.analytical!.clinicalDeltaTable!
      : [];

    return (
      <div className="min-h-screen bg-[var(--aequan-ui-bg)] text-[var(--aequan-text-primary)]">
        <div className="pointer-events-none fixed inset-0 bg-[var(--aequan-ui-bg)]" aria-hidden />
        <div className="relative mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="no-print mb-5 flex items-center justify-between gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--aequan-panel-bg)]/80 px-3 py-1.5 text-xs font-medium text-[var(--aequan-text-secondary)] shadow-sm ring-1 ring-[var(--aequan-border)] transition hover:text-[var(--aequan-brand-secondary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Dashboard
            </Link>
            <Link href="/dashboard" aria-label="Vai alla dashboard">
              <AequanLogo height={28} />
            </Link>
          </div>

          <EliteResultsClient
            totalScore={safeNum(session.totalScore)}
            radarData={radarData}
            caseTitle={registered?.title}
            currentCaseId={caseId}
            specialty={registered?.specialty}
            sessionId={session.id}
            shareUrl={reportShareUrl(session.id, config.APP_URL)}
            accessionCode={reportAccessionCode(session.id)}
            dismissed={Boolean(trace.dismissed)}
            strengths={
              Array.isArray(trace.feedback?.strengths) ? trace.feedback!.strengths! : []
            }
            weaknesses={
              Array.isArray(trace.feedback?.weaknesses) ? trace.feedback!.weaknesses! : []
            }
            correctSolution={trace.feedback?.correctSolution}
            caseSolution={buildCaseSolutionPayload(registered, trace.feedback?.correctSolution)}
            clinicalDeltaTable={clinicalDeltaTable}
            economicAnalysis={economicAnalysis ?? undefined}
            coachingFeedback={trace.analytical?.coachingFeedback}
            empathyCoaching={trace.analytical?.empathyCoaching ?? null}
            engineVersion={trace.engineVersion ?? null}
            killerSwitch={killerSwitch}
            failedByCap={failedByCap}
            blockingFails={blockingFails}
            fatalErrors={fatalErrors}
            empathyBreakdown={trace.empathyBreakdown ?? trace.scoreBreakdown?.empathy ?? null}
            scoreBreakdown={trace.scoreBreakdown ?? null}
            legalReport={trace.legalAudit ?? null}
            clinicalAudit={trace.clinicalAudit ?? null}
            economicAudit={trace.economicAudit ?? null}
            clinicalSummary={trace.clinicalSummary ?? null}
            ragAuthoritative={ragAuthoritative}
            scoreWaterfall={trace.scoreWaterfall ?? null}
            clinicalMatrix={trace.clinicalMatrix ?? null}
            guidelineEvidence={trace.guidelineEvidence ?? null}
            helpTelemetry={trace.helpTelemetry ?? null}
            completedAt={session.completedAt?.toISOString() ?? null}
            partial={
              partial
                ? { ...partial, labels: partial.failedPillars.map((pillar) => CRITICAL_PILLAR_LABEL[pillar]) }
                : null
            }
            diagnosisVerdict={trace.diagnosisVerdict ?? null}
            annexes={annexes}
          />
        </div>
      </div>
    );
  } catch (err) {
    console.error("[CaseResultsPage] Server-side exception while rendering report:", err);
    throw err;
  }
}
