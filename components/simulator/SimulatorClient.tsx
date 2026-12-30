"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useChat } from "ai/react";
import {
  ListChecks,
  Activity,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCheck,
  Compass,
  ClipboardList,
  FlaskConical,
  Clock,
  EuroIcon,
  FolderOpen,
  HelpCircle,
  HeartPulse,
  MessageCircle,
  FileText,
  Maximize2,
  Microscope,
  Pill,
  TestTube2,
  Pause,
  Play,
  Send,
  Server,
  Sparkles,
  User,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../app/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../app/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../app/ui/card";
import { Button } from "../../app/ui/button";
import { Textarea } from "../../app/ui/textarea";
import { clipText } from "@/lib/text/report-text";
import { pollReportUntilComplete } from "@/lib/client/report-polling";
import { handleTextareaEnterSubmit } from "@/lib/hooks/textarea-submit";
import { cn } from "@/app/utils/cn";
import { Badge } from "../../app/ui/badge";
import { AiTransparencyBadge } from "@/components/legal/AiTransparencyBadge";
import { ClinicalSimulationDisclaimer } from "@/components/legal/ClinicalSimulationDisclaimer";
import { SimulatorTutorialModal } from "@/components/simulator/SimulatorTutorialModal";
import {
  hasSeenLabSimulatorTutorial,
  hasSeenSimulatorTutorial,
  markLabSimulatorTutorialSeen,
  markSimulatorTutorialSeen,
} from "@/lib/simulator/onboarding-storage";
import { EmergencyPanel } from "./EmergencyPanel";
import { ProceduresPanel } from "./ProceduresPanel";
import { PhysicalExamTab } from "./PhysicalExamTab";
import { PatientStressBar } from "./PatientStressBar";
import { SkeletonChatBubble } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { usePendingNav } from "@/components/ui/PendingNav";
import { VitalSignsBoard } from "./VitalSignsBoard";
import { ExamReportRecap } from "./ExamReportRecap";
import { SessionNotesPanel, type SavedSessionNote } from "./SessionNotesPanel";
import { SessionRecapDialog } from "./SessionRecapDialog";
import { RecapOutbox, type RecapClientEvent } from "@/lib/simulator/recap-outbox";
import {
  RECAP_SOURCE,
  bedsideKind,
  buildSessionRecap,
  readStoredRecap,
  type RecapMilestoneRow,
} from "@/lib/simulator/session-recap";
import { ChartResult, ChartSplit, ClinicalChartDialog } from "./ClinicalChartDialog";
import type { ChartTab, ChartTabId } from "./clinical-chart";
import { CountBadge } from "./CountBadge";
import { MobileSimulationBar, type MobileDestination } from "./MobileSimulationBar";
import { PrescribedMedicationsCard, PrescribedMedicationsDialog } from "./PrescribedMedications";
import { isEmergencyProcedure } from "@/lib/simulator/emergency-commands";
import { DiagnosticCategoryPanel } from "./DiagnosticCategoryPanel";
import {
  StructuredExamReport,
  type ExamReportUiState,
} from "./StructuredExamReport";
import { PrescriptionPad, type ConfirmedPrescription } from "./PrescriptionPad";
import { SessionSideMetrics } from "./SessionSideMetrics";
import { PRASSI_TONE } from "@/lib/ui/prassi-pastels";
import {
  ClinicalDischargeReportPanel,
  composeClinicalReport,
  extractFinalDiagnosisFromReport,
  isClinicalReportComplete,
  type ClinicalReportSections,
} from "./ClinicalDischargeReportPanel";
import { MetricBar } from "@/app/case/[id]/results/MetricBar";
import { ScoreProgressRing } from "@/app/case/[id]/results/ScoreProgressRing";
import { anonymousPatientHeader } from "@/lib/cases/patient-anonymity";
import { resolvePatientProfile } from "@/lib/cases/resolve-patient-profile";
import { classifyVitals, maxVitalStatus } from "@/lib/clinical/vital-status";
import {
  formatBloodPressureFinding,
  resolveCaseVitalsForUi,
  serializeCanonicalVitalsJson,
} from "@/lib/clinical/case-vitals";
import {
  computePatientStress,
  CRITICAL_STRESS_THRESHOLD,
  isAcuteUntreated,
  pathologicalStressFloor,
  resolveCaseStressProfile,
  stressCoachCopy,
  temporalStressEvent,
  type StressTurnEvent,
} from "@/lib/simulator/patient-stress-engine";
import { parsePainNrs } from "@/lib/simulator/patientCaseContext";
import { isInvasiveExam } from "@/lib/simulator/exam-canonical-registry";
import {
  clearPinnedLiveSessionId,
  clearSessionIdFromUrl,
  pinLiveSessionId,
  readLiveSessionIdFromLocation,
  readPinnedLiveSessionId,
  resetLiveSessionForCase,
  resolveAnchoredLiveSessionId,
} from "@/lib/simulator/live-session-pin";
import {
  fetchChatWithTimeout,
  formatChatErrorCode,
  mapChatError,
  readChatHttpFailure,
  type ChatErrorPresentation,
  type ChatHttpFailure,
} from "@/lib/simulator/chat-error";
import { buildPatientChatRequestBody } from "@/lib/simulator/chat-request";
import { sanitizeLiveSessionId } from "@/lib/simulator/session-id";
import { pingReleaseShortSession } from "@/lib/billing/release-short-session-client";
import { clinicalNarrativeFromAudit } from "@/lib/mappers/clinical-audit-mapper";
import { economicNarrativeFromAudit } from "@/lib/mappers/economic-audit-mapper";
import { MEDICAL_DISCLAIMER_VERSION } from "@/lib/simulator/medical-disclaimer";
import { PATIENT_MAX_TURNS } from "@/lib/simulator/chat-context-window";
import { billingUnitLabel } from "@/lib/medications/billing-unit";
import {
  formatPrescriptionTrace,
  formatSsnPrice,
  formatSystemMedicationAction,
  isHiddenSystemActionLog,
  isPrescriptionTrace,
  type SessionPrescription,
} from "@/lib/simulator/prescription-trace";
import { resolveExamBudgetEuro } from "@/lib/services/evaluation-scoring";
import type { CaseDifficulty } from "@prisma/client";
import { EXAM_DEFAULT_VALUES, type ExamClinicalMeta } from "../../lib/exam-default-values";
import { EXAM_CATALOG_STRUCTURE } from "@/lib/exam-catalog-structure";
import {
  applyExamMeta,
  buildExamMacroCatalog,
  flattenExams,
  formatExamFinding,
  type ExamMacroCategory,
  type SimulatorExam,
} from "../../lib/simulator/exam-catalog";
import type { CaseExamOverride } from "../../lib/exam-values-meta";
import { formatAbnormalExamsFromBaseline } from "../../lib/simulator/patientCaseContext";
import {
  sanitizeExamFinding,
  toPlayerAnamnesisText,
  toPlayerCareSetting,
} from "../../lib/simulator/exam-finding-text";
import {
  isClinicalExamReport,
  isPlaceholderExamFinding,
} from "../../lib/simulator/exam-report";
import { partitionExamsByChartSection } from "@/lib/clinical/diagnostic-exam-category";
import { LaboratoryLisDashboard } from "./LaboratoryLisDashboard";
import { LaboratoryWorkbench } from "./LaboratoryWorkbench";
import type { LabWorkbenchClientBundle } from "@/lib/simulator/laboratory-workbench";
import type { LabFlowNode } from "@/lib/simulator/laboratory-lis";
import { labPillarCopy, labPillarLabel } from "@/lib/reports/lab-evaluation-labels";
import { parseClinicalSigns } from "@/lib/clinical/clinical-signs";

type Exam = SimulatorExam;

type ChatMessageLike = {
  id: string;
  role: string;
  content?: string | Array<{ type?: string; text?: string } | string>;
  parts?: Array<{ type?: string; text?: string }>;
};

/** Costs/timings resolved at runtime from ExamMetadata DB + case overrides. */
const RAW_EXAM_CATALOG_STRUCTURE: ExamMacroCategory[] = EXAM_CATALOG_STRUCTURE;

/** Valori esami salvati in creazione caso (`baselineExamFindings.advancedExams.values`) */
type CaseExamStoredValues = CaseExamOverride;

type InitialCaseData = {
  id: string;
  title: string;
  description: string;
  specialty: string | null;
  difficulty: string;
  estimatedDurationMinutes: number | null;
  patientPrompt: string;
  correctSolution?: string | null;
  demographics?: {
    age?: number | string | null;
    sex?: string | null;
    context?: string | null;
  };
  /** Da DB: include advancedExams.values compilati in creazione caso */
  baselineExamFindings?: Record<string, unknown>;
  timeLimitMinutes?: number | null;
  resolvedProfile?: {
    name: string;
    age: number | null;
    sex: "M" | "F" | null;
    displayTitle: string;
    triageAnamnesis: string;
    clinicalHistory: string;
    allergiesSummary: string;
    setting: string;
  };
  examLatencies?: Record<string, number> | null;
  goldStandardPath?: string[] | null;
  patientDeteriorationThreshold?: number | null;
  /** Decision tree for Medicina di Laboratorio v1. Absent for every other specialty. */
  labFlow?: LabFlowNode[];
  /** Banco LIS v2 sanitizzato. Assente sui casi v1 e sulle altre specialità. */
  labWorkbench?: LabWorkbenchClientBundle;
  /** Ticket v2 già sanitizzato. Se presente, il terminale v1 non va montato. */
  labBlueprintV2?: LabWorkbenchClientBundle["blueprint"];
};

type SimulatorClientProps = {
  initialCaseData: InitialCaseData;
  isVariant?: boolean;
  sessionId?: string;
  isAdmin?: boolean;
  /** Se false (casi demo senza DB), l’abbandono non crea SessionReport e torna solo al dashboard. */
  persistReports?: boolean;
  /** ExamMetadata catalog merged over static defaults. */
  examCatalog?: Record<string, ExamClinicalMeta>;
  /** Per-case exam values from CaseExamValue table + legacy JSON. */
  caseExamOverrides?: Record<string, CaseExamOverride>;
  /** Modalità embedded nella sezione Prassi (layout dashboard). */
  embedded?: boolean;
  /** Destinazione del pulsante di ritorno (default dashboard). */
  backHref?: string;
};

import type { EliteReportData } from "@/lib/services/simulation-report-data";

/** Canonical gold / ESC action id for informed consent (must match registry paths). */
const CONSENT_INFORMED_ACTION_ID = "consenso-informato";
const TIME_PENALTY_FEEDBACK_MS = 1_600;

/**
 * Keep `sessionId` in the address bar without Next.js navigation.
 * `router.replace` on the play page remounts SimulatorClient and wipes in-progress game state.
 */
function syncSessionIdInUrl(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("sessionId") === sessionId) return;
    url.searchParams.set("sessionId", sessionId);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* ignore malformed URL edge cases */
  }
}


/**
 * Caricamento completo della pagina: una scheda aperta prima di un rilascio
 * mostrerebbe il report nuovo con il codice vecchio.
 */
function openResults(caseId: string, reportId: string): void {
  window.location.assign(`/case/${encodeURIComponent(caseId)}/results?sessionId=${encodeURIComponent(reportId)}`);
}

function ReportGenerationProgress({
  progress,
  message,
}: {
  progress: number;
  message: string;
}) {
  const clampedProgress = Math.min(100, Math.max(0, progress));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 text-sm text-zinc-700">
        <span className="inline-flex items-center gap-2 min-w-0">
          <Activity className="h-4 w-4 shrink-0 animate-spin text-sky-600" />
          <span className="truncate">{message || "Generazione report in corso..."}</span>
        </span>
        <span className="shrink-0 text-xs tabular-nums text-zinc-500">{clampedProgress}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200">
        <div
          className="h-full rounded-full bg-[#345884] transition-all duration-500 ease-out"
          style={{ width: `${clampedProgress}%` }}
        />
      </div>
    </div>
  );
}

function SimulatorNavBar({
  dismissCase,
  backHref = "/dashboard",
  backLabel = "Dashboard",
  embedded = false,
  onBackClick,
}: {
  dismissCase?: { loading: boolean; onClick: () => void };
  backHref?: string;
  backLabel?: string;
  embedded?: boolean;
  onBackClick?: () => void;
}) {
  if (embedded) {
    return (
      <header className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white px-4 py-2.5 shadow-sm">
        <Link
          href={backHref}
          onClick={onBackClick}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
          {backLabel}
        </Link>
        {dismissCase ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-xs border-rose-200/80 text-rose-800 hover:bg-rose-50"
            disabled={dismissCase.loading}
            onClick={dismissCase.onClick}
            title="Dismiss case — all scores recorded as 0"
          >
            {dismissCase.loading ? "Uscita…" : "Abbandona caso"}
          </Button>
        ) : null}
      </header>
    );
  }

  return (
    <header className="fixed top-0 left-0 right-0 z-[100] flex h-12 items-center justify-between gap-3 border-b border-slate-100 bg-white/95 px-4 backdrop-blur-md shadow-sm">
      <Link
        href={backHref}
        onClick={onBackClick}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
      >
        <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
        {backLabel}
      </Link>
      {dismissCase ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-xs border-rose-200/80 text-rose-800 hover:bg-rose-50"
          disabled={dismissCase.loading}
          onClick={dismissCase.onClick}
          title="Dismiss case — all scores recorded as 0"
        >
          {dismissCase.loading ? "Uscita…" : "Abbandona caso"}
        </Button>
      ) : null}
    </header>
  );
}

const LIS_REPORT_PHASES = [
  "Connessione al server LIS in corso...",
  "Calcolo delle metriche di appropriatezza economica...",
  "Stesura del referto...",
] as const;

function LisReportGeneratingOverlay() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPhase((current) => (current + 1) % LIS_REPORT_PHASES.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/95 px-6"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-lg border border-slate-700 bg-slate-900 px-8 py-10 text-center shadow-2xl">
        <Server className="mx-auto h-10 w-10 animate-pulse text-emerald-400" strokeWidth={1.5} />
        <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.22em] text-slate-400">
          Laboratory Information System
        </p>
        <p className="mt-6 min-h-[3rem] font-mono text-sm leading-relaxed text-slate-100">
          {LIS_REPORT_PHASES[phase]}
        </p>
      </div>
    </div>
  );
}

function examCategoryHint(examId: string, catalog: ExamMacroCategory[]): string | undefined {
  if (examId === "ega" || examId === "ecg") return examId;
  for (const macro of catalog) {
    for (const group of macro.groups) {
      if (!group.exams.some((exam) => exam.id === examId)) continue;
      if (macro.id === "lab" && group.id === "micro") return "microbiology";
      if (macro.id === "lab") return "lab";
      if (macro.id === "img") return "imaging";
      return "other";
    }
  }
  return undefined;
}

const EXPANDED_PROCEDURES_ID = "aequan-chart-procedures";

export function SimulatorClient({
  initialCaseData,
  isVariant,
  sessionId,
  isAdmin = false,
  persistReports = true,
  examCatalog = EXAM_DEFAULT_VALUES,
  caseExamOverrides = {},
  embedded = false,
  backHref = "/dashboard",
}: SimulatorClientProps) {
  const router = useRouter();
  const { begin } = usePendingNav();

  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [disclaimerBusy, setDisclaimerBusy] = useState(false);
  const [disclaimerError, setDisclaimerError] = useState<string | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialHydrated, setTutorialHydrated] = useState(false);
  const lastActivityAtRef = useRef<number>(Date.now());
  const [activeTab, setActiveTab] = useState<ChartTabId>("history");
  const [isChartExpanded, setIsChartExpanded] = useState(false);
  /** Aperta dalla voce "Procedure" della barra: la finestra parte da quel riquadro. */
  const [chartScrollTarget, setChartScrollTarget] = useState<string | null>(null);
  const [isTherapyListOpen, setIsTherapyListOpen] = useState(false);
  const caseData = initialCaseData;
  const isLab =
    caseData?.specialty?.toLowerCase() === "medicina_laboratorio" ||
    caseData?.specialty?.toLowerCase() === "laboratorio" ||
    caseData?.specialty?.toLowerCase() === "medicina di laboratorio" ||
    Boolean(caseData?.id?.startsWith("LABO-"));
  const isLaboratoryCase = isLab;
  const isLabWorkbench = Boolean(caseData?.labBlueprintV2 && caseData?.labWorkbench);
  useEffect(() => {
    if (!isLaboratoryCase) return;
    if (activeTab === "exam") setActiveTab("labs");
  }, [isLaboratoryCase, activeTab]);
  const [sessionNotes, setSessionNotes] = useState("");
  const sessionNotesRef = useRef("");
  const [savedNotes, setSavedNotes] = useState<SavedSessionNote[]>([]);
  const savedNotesLoadedRef = useRef(false);
  const [isRecapOpen, setIsRecapOpen] = useState(false);
  /** Copia locale degli eventi del Recap: serve solo se il server non risponde. */
  const localRecapRef = useRef<RecapMilestoneRow[]>([]);
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);
  const selectedExamIdsRef = useRef<string[]>([]);
  const [examReports, setExamReports] = useState<
    Record<string, ExamReportUiState | undefined>
  >({});
  const examReportsRef = useRef(examReports);
  const [isPatientChartOpen, setIsPatientChartOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  /** User-initiated help/consult telemetry for evaluator autonomy tracking. */
  const [helpRequested, setHelpRequested] = useState(false);
  const [helpRequestCount, setHelpRequestCount] = useState(0);
  const helpRequestCountRef = useRef(0);
  /** Non-exam clinical actions (e.g. consenso-informato) for ESC executedActionIds. */
  const [extraExecutedActionIds, setExtraExecutedActionIds] = useState<string[]>([]);
  const extraExecutedActionIdsRef = useRef<string[]>([]);
  const physicalExamsRef = useRef<Array<{ id: string; name: string; finding: string }>>([]);
  const selectedOptionsRef = useRef<Array<{ id: string; label: string; nodeId?: string }>>([]);
  const [consentRequested, setConsentRequested] = useState(false);
  const [isConsentBusy, setIsConsentBusy] = useState(false);
  const [isPrescriptionPadOpen, setIsPrescriptionPadOpen] = useState(false);
  const [isPrescribeBusy, setIsPrescribeBusy] = useState(false);
  const [prescribedMedications, setPrescribedMedications] = useState<SessionPrescription[]>([]);
  const prescribedMedicationsRef = useRef<SessionPrescription[]>([]);
  const [isDischargeOpen, setIsDischargeOpen] = useState(false);
  const [patientChartTab, setPatientChartTab] = useState<"base" | "referto">("base");

  const [examFindings, setExamFindings] = useState<
    Record<string, { id: string; label: string; finding: string; numericValue: number | null; count?: number }>
  >({});

  type GameStatus =
    | "playing"
    | "checking_diagnosis"
    | "wrong_diagnosis"
    | "success"
    | "complication"
    | "showing_report";

  const [gameStatus, setGameStatus] = useState<GameStatus>("playing");
  const [diagnosisCheckError, setDiagnosisCheckError] = useState<string | null>(null);
  const [enableAiSurprises] = useState(false);
  const [forceAiSurprise, setForceAiSurprise] = useState(false);
  const [finalDiagnosis, setFinalDiagnosis] = useState("");
  const [reportSections, setReportSections] = useState<ClinicalReportSections>({
    anamnesisObjective: "",
    diagnosticFindings: "",
    diagnosisTreatment: "",
    dischargeNote: "",
    formalClosure: "",
  });
  const [debugTargetCondition, setDebugTargetCondition] = useState<string | null>(null);
  const [activeReportTab, setActiveReportTab] = useState<
    "clinical" | "legal" | "prescribing" | "empathy" | "economy"
  >("clinical");

  const [reportLoading, setReportLoading] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportProgress, setReportProgress] = useState(0);
  const [reportProgressMessage, setReportProgressMessage] = useState("");
  const [reportData] = useState<EliteReportData | null>(null);

  const [effectiveSessionId, setEffectiveSessionId] = useState<string | undefined>(() =>
    sanitizeLiveSessionId(sessionId),
  );
  /** False until the mount lookup of CaseSession finishes (pause/resume). */
  const [resumeSettled, setResumeSettled] = useState(!persistReports);
  const [isStartingEmergency, setIsStartingEmergency] = useState(false);
  const [dismissLoading, setDismissLoading] = useState(false);
  /** True while completing/abandoning so pagehide does not double-release. */
  const skipShortReleaseRef = useRef(false);
  /** 0–100: pressione temporale e carico simulato (chat, esami, errori, tempo). */
  const [patientStress, setPatientStress] = useState(0);
  const [stressCaption, setStressCaption] = useState("");
  const [stressDelta, setStressDelta] = useState<number | null>(null);
  const [stressCoach, setStressCoach] = useState("");
  const patientStressRef = useRef(patientStress);
  const deteriorationTriggeredRef = useRef(false);
  const stressBeforeRef = useRef(0);
  /** True while patientStress exceeds the critical deterioration threshold. */
  const [isCriticalDeterioration, setIsCriticalDeterioration] = useState(false);
  /** Brief exam-latency toast: "Tempo clinico trascorso..." */
  const [timePenaltyToast, setTimePenaltyToast] = useState<string | null>(null);
  const [workspaceShake, setWorkspaceShake] = useState(false);
  const timePenaltyClearRef = useRef<number | null>(null);
  /** Minuti clinici trascorsi (timer simulato + interazioni), esclusi i tempi degli esami. */
  const [clockMinutes, setClockMinutes] = useState(0);
  const clockMinutesRef = useRef(0);
  /** Wall-clock session elapsed seconds for MM:SS display. */
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  /** User-triggered pause ("Interruzione") — freezes clocks without ending the session. */
  const [isPaused, setIsPaused] = useState(false);
  const [bpMeasured, setBpMeasured] = useState(false);
  const effectiveSessionIdRef = useRef(effectiveSessionId);
  // Ref-only restore: safe during hydration because it does not change rendered state.
  // A later effect copies the same id back into React state.
  if (!effectiveSessionIdRef.current) {
    const restored = resolveAnchoredLiveSessionId(initialCaseData.id, null);
    if (restored) effectiveSessionIdRef.current = restored;
  }
  const sessionStartPromiseRef = useRef<Promise<string | null> | null>(null);
  const lastChatHttpRef = useRef<ChatHttpFailure | null>(null);
  const boundCaseIdRef = useRef(initialCaseData.id);
  const [chatFailure, setChatFailure] = useState<ChatErrorPresentation | null>(null);
  const [chatErrorDismissed, setChatErrorDismissed] = useState(false);

  const commitLiveSessionId = useCallback(
    (raw: string | null | undefined): string | undefined => {
      const id = pinLiveSessionId(initialCaseData.id, raw);
      if (!id) return undefined;
      effectiveSessionIdRef.current = id;
      setEffectiveSessionId((prev) => (prev === id ? prev : id));
      syncSessionIdInUrl(id);
      return id;
    },
    [initialCaseData.id],
  );
  const examIdsChargedForStressRef = useRef<Set<string>>(new Set());
  const stressInitializedRef = useRef(false);

  useEffect(() => {
    patientStressRef.current = patientStress;
  }, [patientStress]);

  useEffect(() => {
    clockMinutesRef.current = clockMinutes;
  }, [clockMinutes]);

  useEffect(() => {
    setIsCriticalDeterioration(patientStress >= CRITICAL_STRESS_THRESHOLD);
  }, [patientStress]);

  useEffect(() => {
    return () => {
      if (timePenaltyClearRef.current != null) {
        window.clearTimeout(timePenaltyClearRef.current);
      }
    };
  }, []);

  const flashTimePenaltyFeedback = useCallback(() => {
    setWorkspaceShake(true);
    setTimePenaltyToast("Tempo clinico trascorso...");
    if (timePenaltyClearRef.current != null) {
      window.clearTimeout(timePenaltyClearRef.current);
    }
    timePenaltyClearRef.current = window.setTimeout(() => {
      setWorkspaceShake(false);
      setTimePenaltyToast(null);
      timePenaltyClearRef.current = null;
    }, TIME_PENALTY_FEEDBACK_MS);
  }, []);

  // SSR-safe: read tutorial completion only after mount.
  useEffect(() => {
    setTutorialHydrated(true);
  }, []);

  // First visit only, after the medico-legal disclaimer, on every case including TUTORIAL-001.
  // The laboratory bench keeps its own flag, so a completed clinical guide still opens once.
  useEffect(() => {
    if (!tutorialHydrated || !disclaimerAccepted) return;
    if (isLabWorkbench ? hasSeenLabSimulatorTutorial() : hasSeenSimulatorTutorial()) return;
    setTutorialOpen(true);
  }, [tutorialHydrated, disclaimerAccepted, isLabWorkbench]);

  const markUserActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now();
  }, []);

  const closeSimulatorTutorial = useCallback(() => {
    if (isLabWorkbench) markLabSimulatorTutorialSeen();
    else markSimulatorTutorialSeen();
    setTutorialOpen(false);
    markUserActivity();
  }, [isLabWorkbench, markUserActivity]);

  const toggleSimulatorTutorial = useCallback(() => {
    setTutorialOpen((open) => {
      if (open) {
        if (isLabWorkbench) markLabSimulatorTutorialSeen();
        else markSimulatorTutorialSeen();
      }
      return !open;
    });
    markUserActivity();
  }, [isLabWorkbench, markUserActivity]);

  // Apply case baseline stress once (e.g. STEMI seed initialStress: 75).
  useEffect(() => {
    if (stressInitializedRef.current) return;
    const profile = resolveCaseStressProfile({
      id: initialCaseData.id,
      title: initialCaseData.resolvedProfile?.displayTitle ?? initialCaseData.title,
      description: initialCaseData.description,
      presentation: initialCaseData.resolvedProfile?.triageAnamnesis,
      setting: initialCaseData.resolvedProfile?.setting,
      baselineExamFindings: initialCaseData.baselineExamFindings as Record<string, unknown> | undefined,
    });
    stressInitializedRef.current = true;
    setPatientStress(profile.initialStress);
    patientStressRef.current = profile.initialStress;
    setStressCaption(profile.caseContext.baselineStatusLabel);
    setStressCoach(stressCoachCopy(profile));
  }, [
    initialCaseData.description,
    initialCaseData.baselineExamFindings,
    initialCaseData.goldStandardPath,
  ]);

  // Re-anchor a known id (prop, ref, sessionStorage, or URL) into all four stores.
  // An empty `effectiveSessionId` is ignored — it must not clear the ref or the pin.
  useEffect(() => {
    const resolved =
      resolveAnchoredLiveSessionId(initialCaseData.id, effectiveSessionIdRef.current) ??
      sanitizeLiveSessionId(effectiveSessionId);
    if (!resolved) return;
    commitLiveSessionId(resolved);
  }, [commitLiveSessionId, effectiveSessionId, initialCaseData.id]);

  // Changing case must never keep the previous case's session id in state or the URL.
  useEffect(() => {
    const propSessionId = sanitizeLiveSessionId(sessionId);
    const pinnedForCase = readPinnedLiveSessionId(initialCaseData.id);
    const urlSessionId = readLiveSessionIdFromLocation();
    const allowedSessionId = propSessionId ?? pinnedForCase;

    if (boundCaseIdRef.current !== initialCaseData.id) {
      boundCaseIdRef.current = initialCaseData.id;
      effectiveSessionIdRef.current = allowedSessionId;
      setEffectiveSessionId(allowedSessionId);
      setChatFailure(null);
      lastChatHttpRef.current = null;
      if (allowedSessionId) syncSessionIdInUrl(allowedSessionId);
      else clearSessionIdFromUrl();
      return;
    }

    if (urlSessionId && allowedSessionId && urlSessionId !== allowedSessionId) {
      clearSessionIdFromUrl();
      syncSessionIdInUrl(allowedSessionId);
    } else if (urlSessionId && !allowedSessionId) {
      const anchored = resolveAnchoredLiveSessionId(initialCaseData.id, null);
      if (anchored !== urlSessionId) {
        clearSessionIdFromUrl();
        if (effectiveSessionIdRef.current === urlSessionId) {
          effectiveSessionIdRef.current = undefined;
          setEffectiveSessionId(undefined);
        }
      }
    }
  }, [initialCaseData.id, sessionId]);

  useEffect(() => {
    selectedExamIdsRef.current = selectedExamIds;
  }, [selectedExamIds]);

  useEffect(() => {
    extraExecutedActionIdsRef.current = extraExecutedActionIds;
  }, [extraExecutedActionIds]);

  useEffect(() => {
    prescribedMedicationsRef.current = prescribedMedications;
  }, [prescribedMedications]);

  useEffect(() => {
    const onClinicalAction = (event: Event) => {
      const action = (event as CustomEvent<{ action?: string }>).detail?.action;
      if (action === "prescribe") setActiveTab("labs");
      if (action === "consult") setActiveTab("history");
      if (action === "diagnose") {
        /* scroll handled by workspace shell */
      }
    };
    window.addEventListener("aequan-clinical-action", onClinicalAction);
    return () => window.removeEventListener("aequan-clinical-action", onClinicalAction);
  }, []);

  const advanceClock = useCallback((deltaMinutes = 1) => {
    if (deltaMinutes <= 0) return;
    setClockMinutes((m) => m + deltaMinutes);
  }, []);

  const readStressTurn = useCallback(() => {
    const baseline = initialCaseData.baselineExamFindings as Record<string, unknown> | undefined;
    const profile = resolveCaseStressProfile({
      id: initialCaseData.id,
      title: initialCaseData.resolvedProfile?.displayTitle ?? initialCaseData.title,
      description: initialCaseData.description,
      presentation: initialCaseData.resolvedProfile?.triageAnamnesis,
      setting: initialCaseData.resolvedProfile?.setting,
      baselineExamFindings: baseline,
    });
    const vitals =
      baseline?.vitals && typeof baseline.vitals === "object"
        ? (baseline.vitals as Record<string, unknown>)
        : undefined;
    const spo2 = Number(vitals?.spo2);
    const respiratoryRate = Number(vitals?.respiratoryRate);
    const systolic = Number(String(vitals?.bloodPressure ?? "").split("/")[0]);
    return {
      profile,
      painNrs: parsePainNrs(baseline, initialCaseData.description),
      spo2: Number.isFinite(spo2) && spo2 > 0 ? spo2 : null,
      respiratoryRate: Number.isFinite(respiratoryRate) && respiratoryRate > 0 ? respiratoryRate : null,
      systolic: Number.isFinite(systolic) && systolic > 0 ? systolic : null,
      description: initialCaseData.description,
      requestedExamIds: selectedExamIdsRef.current,
    };
  }, [
    initialCaseData.baselineExamFindings,
    initialCaseData.description,
    initialCaseData.goldStandardPath,
  ]);

  const commitPatientStress = useCallback((next: number | StressTurnEvent) => {
    const event: StressTurnEvent =
      typeof next === "number"
        ? {
            stress: next,
            delta: next - patientStressRef.current,
            reason: "",
            category: "baseline",
            severity: next >= CRITICAL_STRESS_THRESHOLD ? "critical" : next >= 50 ? "elevated" : "calm",
          }
        : next;
    if (event.category === "deterioration") deteriorationTriggeredRef.current = true;
    const clamped = Math.max(0, Math.min(100, Math.round(event.stress)));
    patientStressRef.current = clamped;
    setPatientStress(clamped);
    if (event.reason) setStressCaption(event.reason);
    if (event.delta !== 0) setStressDelta(event.delta);
  }, []);

  // Timer clinico: +1 minuto simulato ogni 20s reali.
  // Lo stress segue timeDecayRate solo se la condizione acuta non è ancora trattata.
  useEffect(() => {
    if (!disclaimerAccepted || gameStatus !== "playing" || isPaused) return;
    const id = window.setInterval(() => {
      setClockMinutes((m) => m + 1);
      const turn = readStressTurn();
      const acute = isAcuteUntreated(turn);
      const floor = pathologicalStressFloor({ ...turn, treated: !acute });
      const event = temporalStressEvent(patientStressRef.current, turn.profile, 1, {
        acuteUntreated: acute,
        allianceStable: !acute,
        floor,
      });
      commitPatientStress(event);
    }, 20_000);
    return () => window.clearInterval(id);
  }, [disclaimerAccepted, gameStatus, isPaused, readStressTurn, commitPatientStress]);

  // Wall-clock MM:SS — increments every real second during active play.
  useEffect(() => {
    if (!disclaimerAccepted || gameStatus !== "playing" || isPaused) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1_000);
    return () => window.clearInterval(id);
  }, [disclaimerAccepted, gameStatus, isPaused]);

  const chartProfile = useMemo(
    () =>
      initialCaseData.resolvedProfile ??
      resolvePatientProfile({
        id: initialCaseData.id,
        title: initialCaseData.title,
        description: initialCaseData.description,
        patientPrompt: initialCaseData.patientPrompt,
        baselineExamFindings: initialCaseData.baselineExamFindings,
      }),
    [initialCaseData],
  );

  const monitorVitals = useMemo(
    () =>
      resolveCaseVitalsForUi(
        initialCaseData.baselineExamFindings as Record<string, unknown> | undefined,
      ),
    [initialCaseData.baselineExamFindings],
  );

  const vitalSignsForChat = useMemo(
    () =>
      serializeCanonicalVitalsJson(
        initialCaseData.baselineExamFindings as Record<string, unknown> | undefined,
      ),
    [initialCaseData.baselineExamFindings],
  );

  const clinicalSignsForExam = useMemo(
    () =>
      parseClinicalSigns(
        initialCaseData.baselineExamFindings as Record<string, unknown> | undefined,
      ),
    [initialCaseData.baselineExamFindings],
  );

  const abnormalExamsForChat = useMemo(
    () =>
      formatAbnormalExamsFromBaseline(
        initialCaseData.baselineExamFindings as Record<string, unknown> | undefined,
      ),
    [initialCaseData.baselineExamFindings],
  );

  const {
    messages,
    input,
    handleInputChange,
    isLoading: isChatLoading,
    setMessages,
    setInput,
    append,
    error: chatError,
    reload: reloadChat,
  } = useChat({
    id: initialCaseData.id,
    api: "/api/chat",
    streamProtocol: "data",
    experimental_throttle: 30,
    keepLastMessageOnError: true,
    fetch: async (input, init) => {
      lastChatHttpRef.current = null;
      const response = await fetchChatWithTimeout(input, init);
      lastChatHttpRef.current = await readChatHttpFailure(response);
      return response;
    },
    body: {
      casePrompt: initialCaseData.patientPrompt,
      caseId: initialCaseData.id,
      ...(chartProfile.age != null ? { patientAge: chartProfile.age } : {}),
      ...(chartProfile.sex ? { patientSex: chartProfile.sex } : {}),
      patientName: chartProfile.name,
      chiefComplaint: chartProfile.triageAnamnesis,
      vitalSigns: vitalSignsForChat,
      abnormalExams: abnormalExamsForChat,
      // Never send gold diagnosis from the browser — server loads it only for owned live sessions.
    },
    experimental_prepareRequestBody: ({ messages: chatMessages }) =>
      // useChat 4.3.19 passes only append() options.body here, and append() sends none.
      // Write caseId and the chart fields explicitly so turn 1 matches the opened case.
      buildPatientChatRequestBody({
        casePrompt: initialCaseData.patientPrompt,
        caseId: initialCaseData.id,
        patientAge: chartProfile.age,
        patientSex: chartProfile.sex,
        patientName: chartProfile.name,
        chiefComplaint: chartProfile.triageAnamnesis,
        vitalSigns: vitalSignsForChat,
        abnormalExams: abnormalExamsForChat,
        sessionId: effectiveSessionIdRef.current,
        patientStressBefore: stressBeforeRef.current,
        patientStress: patientStressRef.current,
        requestedExamIds: selectedExamIdsRef.current,
        messages: chatMessages,
      }),
    onResponse: async (response) => {
      const failure = await readChatHttpFailure(response);
      if (failure) lastChatHttpRef.current = failure;
      const raw = response.headers.get("x-aequan-stress");
      if (raw == null) return;
      const stress = Number(raw);
      if (!Number.isFinite(stress)) return;
      const delta = Number(response.headers.get("x-aequan-stress-delta") ?? "0");
      const reason = decodeURIComponent(response.headers.get("x-aequan-stress-reason") ?? "");
      const category = response.headers.get("x-aequan-stress-category") ?? "communication";
      commitPatientStress({
        stress,
        delta: Number.isFinite(delta) ? delta : 0,
        reason,
        category: category as StressTurnEvent["category"],
        severity: stress >= CRITICAL_STRESS_THRESHOLD ? "critical" : stress >= 50 ? "elevated" : "calm",
      });
    },
    onError: (error) => {
      const http = lastChatHttpRef.current;
      const mapped = mapChatError({
        status: http?.status,
        body: http?.body,
        message: error.message,
        timeout: error.name === "ChatTimeoutError",
        network: !http && /failed to fetch|networkerror|load failed/i.test(error.message),
      });
      setChatErrorDismissed(false);
      setChatFailure(mapped);
      if (mapped.kind === "forbidden_case") {
        resetLiveSessionForCase(initialCaseData.id);
        effectiveSessionIdRef.current = undefined;
        setEffectiveSessionId(undefined);
        sessionStartPromiseRef.current = null;
      }
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (!last || last.role !== "assistant") {
          return [
            ...prev,
            {
              id: `chat-error-${Date.now()}`,
              role: "assistant" as const,
              content: mapped.message,
            },
          ];
        }
        const existing =
          typeof last.content === "string" && last.content.length > 0
            ? last.content
            : mapped.message;
        return [...prev.slice(0, -1), { ...last, content: existing }];
      });
    },
  });

  useEffect(() => {
    if (!chatError) {
      setChatFailure(null);
      setChatErrorDismissed(false);
    }
  }, [chatError]);

  // Activity timestamp for session UX (no passive coaching nudges).
  const userMessageCount = useMemo(
    () =>
      messages.filter(
        (m) => m.role === "user" && !isHiddenSystemActionLog(getChatMessageText(m)),
      ).length,
    [messages],
  );
  const atTurnLimit = userMessageCount >= PATIENT_MAX_TURNS;

  useEffect(() => {
    markUserActivity();
  }, [userMessageCount, selectedExamIds.length, markUserActivity]);

  const ensureSessionId = useCallback(async (): Promise<string | null> => {
    const existing = resolveAnchoredLiveSessionId(
      initialCaseData.id,
      effectiveSessionIdRef.current,
    );
    if (existing) {
      commitLiveSessionId(existing);
      return existing;
    }
    if (sessionStartPromiseRef.current) return sessionStartPromiseRef.current;

    const startPromise = (async (): Promise<string | null> => {
      const raced = resolveAnchoredLiveSessionId(
        initialCaseData.id,
        effectiveSessionIdRef.current,
      );
      if (raced) return commitLiveSessionId(raced) ?? raced;

      try {
        const res = await fetch("/api/session/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            caseId: initialCaseData.id,
            mode: "original",
          }),
        });
        const data = await res.json().catch(() => null);
        const newSessionId = sanitizeLiveSessionId(
          typeof data?.sessionId === "string" ? data.sessionId : undefined,
        );
        if (newSessionId) {
          commitLiveSessionId(newSessionId);
          return newSessionId;
        }
        return null;
      } catch (err) {
        console.error("[SimulatorClient] ensureSessionId failed", err);
        return null;
      } finally {
        sessionStartPromiseRef.current = null;
      }
    })();

    sessionStartPromiseRef.current = startPromise;
    return startPromise;
  }, [commitLiveSessionId, initialCaseData.id]);

  const recapSendRef = useRef<ConstructorParameters<typeof RecapOutbox>[0]>(async () => false);
  useEffect(() => {
    recapSendRef.current = async (events) => {
      if (!persistReports) return false;
      const sid = effectiveSessionIdRef.current ?? (await ensureSessionId());
      if (!sid) return false;
      const res = await fetch("/api/session/recap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sid, caseId: initialCaseData.id, events }),
      });
      return res.ok;
    };
  }, [ensureSessionId, initialCaseData.id, persistReports]);
  const [recapOutbox] = useState(() => new RecapOutbox((events) => recapSendRef.current(events)));

  const logRecapEvent = useCallback(
    (event: Omit<RecapClientEvent, "id">): string => {
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      localRecapRef.current.push({
        milestoneKey: id,
        label: event.title,
        category: event.kind,
        source: RECAP_SOURCE,
        evidence: JSON.stringify({ ref: event.ref, text: event.text }),
        detectedAt: new Date().toISOString(),
      });
      recapOutbox.add({ ...event, id });
      return id;
    },
    [recapOutbox],
  );

  const updateSessionNotes = useCallback((value: string) => {
    sessionNotesRef.current = value;
    setSessionNotes(value);
  }, []);

  const saveSessionNote = useCallback(() => {
    const text = sessionNotesRef.current.trim();
    if (!text) return;
    const id = logRecapEvent({ kind: "nota", title: "Nota", text });
    setSavedNotes((prev) => [{ id, text }, ...prev]);
    updateSessionNotes("");
  }, [logRecapEvent, updateSessionNotes]);

  /** Prima di chiudere: la nota lasciata a metà e gli eventi in coda. Al massimo 4 secondi. */
  const settleRecap = useCallback(async () => {
    saveSessionNote();
    await Promise.race([
      recapOutbox.flush(),
      new Promise<void>((resolve) => window.setTimeout(resolve, 4000)),
    ]);
  }, [recapOutbox, saveSessionNote]);

  const fetchRecap = useCallback(async () => {
    const sid = effectiveSessionIdRef.current;
    if (!persistReports || !sid) return null;
    try {
      const res = await fetch(
        `/api/session/recap?sessionId=${encodeURIComponent(sid)}&caseId=${encodeURIComponent(initialCaseData.id)}`,
      );
      const data = (await res.json().catch(() => null)) as { recap?: unknown } | null;
      return res.ok ? readStoredRecap(data?.recap) : null;
    } catch {
      return null;
    }
  }, [initialCaseData.id, persistReports]);

  // Dopo un ricaricamento le note già salvate tornano nella scheda.
  useEffect(() => {
    if (activeTab !== "notes" || savedNotesLoadedRef.current) return;
    savedNotesLoadedRef.current = true;
    void fetchRecap().then((recap) => {
      const stored = (recap?.events ?? [])
        .filter((event) => event.kind === "nota")
        .map((event) => ({ id: event.id.replace(/^recap:nota:/, ""), text: event.title }))
        .reverse();
      if (stored.length === 0) return;
      setSavedNotes((prev) => {
        const known = new Set(prev.map((note) => note.id));
        return [...prev, ...stored.filter((note) => !known.has(note.id))];
      });
    });
  }, [activeTab, fetchRecap]);

  const startNewSessionForCurrentCase = useCallback(async () => {
    resetLiveSessionForCase(initialCaseData.id);
    effectiveSessionIdRef.current = undefined;
    setEffectiveSessionId(undefined);
    sessionStartPromiseRef.current = null;
    setChatFailure(null);
    setChatErrorDismissed(true);
    lastChatHttpRef.current = null;
    try {
      const res = await fetch("/api/session/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: initialCaseData.id,
          mode: "original",
          fresh: true,
        }),
      });
      const data = await res.json().catch(() => null);
      const sid = sanitizeLiveSessionId(
        typeof data?.sessionId === "string" ? data.sessionId : undefined,
      );
      if (!sid) return;
      commitLiveSessionId(sid);
      await reloadChat();
    } catch (err) {
      console.error("[SimulatorClient] startNewSessionForCurrentCase failed", err);
    }
  }, [commitLiveSessionId, initialCaseData.id, reloadChat]);

  const acceptMedicalDisclaimer = useCallback(async () => {
    if (disclaimerBusy || disclaimerAccepted) return;
    markUserActivity();
    if (!persistReports) {
      setDisclaimerAccepted(true);
      return;
    }

    setDisclaimerBusy(true);
    setDisclaimerError(null);
    try {
      let sid: string | null =
        sanitizeLiveSessionId(effectiveSessionIdRef.current) ?? (await ensureSessionId());
      if (!sid) {
        const startRes = await fetch("/api/session/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            caseId: initialCaseData.id,
            mode: "original",
          }),
        });
        const startData = (await startRes.json().catch(() => null)) as {
          sessionId?: string;
          error?: string;
          code?: string;
        } | null;
        sid = sanitizeLiveSessionId(startData?.sessionId) ?? null;
        if (sid) commitLiveSessionId(sid);
        if (!sid) {
          if (
            !startRes.ok &&
            startData?.code &&
            ["CREDITS_EXHAUSTED", "SUBSCRIPTION_REQUIRED", "DAILY_LIMIT", "TRIAL_EXHAUSTED"].includes(
              startData.code,
            )
          ) {
            setDisclaimerError(startData.error ?? "Impossibile avviare la simulazione.");
            return;
          }
          setDisclaimerAccepted(true);
          return;
        }
      }

      const res = await fetch("/api/session/accept-disclaimer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sid,
          disclaimerVersion: MEDICAL_DISCLAIMER_VERSION,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
        if (data?.code === "FORBIDDEN_SESSION" || res.status >= 500) {
          setDisclaimerAccepted(true);
          return;
        }
        throw new Error(data?.error ?? "accept");
      }
      setDisclaimerAccepted(true);
    } catch {
      setDisclaimerAccepted(true);
    } finally {
      setDisclaimerBusy(false);
    }
  }, [
    commitLiveSessionId,
    disclaimerAccepted,
    disclaimerBusy,
    ensureSessionId,
    initialCaseData.id,
    markUserActivity,
    persistReports,
  ]);

  const openHelpConsult = useCallback(() => {
    if (isPaused) return;
    markUserActivity();
    const nextCount = helpRequestCountRef.current + 1;
    helpRequestCountRef.current = nextCount;
    setHelpRequestCount(nextCount);
    setHelpRequested(true);
    setIsHelpOpen(true);

    void (async () => {
      const sid = effectiveSessionIdRef.current ?? (await ensureSessionId());
      if (!sid) return;
      try {
        await fetch("/api/session/help", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sid,
            helpRequestCount: nextCount,
          }),
        });
      } catch {
        // Telemetry best-effort — never block the help dialog.
      }
    })();
  }, [isPaused, ensureSessionId, markUserActivity]);

  const requestInformedConsent = useCallback(() => {
    console.log("[DEBUG CLICK] consenso-informato", initialCaseData.id);
    if (isPaused) return;
    markUserActivity();
    if (consentRequested || isConsentBusy) return;
    setIsConsentBusy(true);

    const consentMessage =
      "Le spiego ora la procedura proposta, i benefici attesi, i rischi principali e le alternative cliniche. " +
      "Le chiedo di confermare di aver compreso le informazioni e di prestare il consenso informato prima di procedere.";
    const consentPatientReply =
      "Ho capito i benefici, rischi e confermo di aver compreso le informazioni dando il consenso";

    const stamp = Date.now();
    setMessages((prev) => [
      ...prev,
      {
        id: `consent-user-${stamp}`,
        role: "user" as const,
        content: consentMessage,
      },
      {
        id: `consent-assistant-${stamp}`,
        role: "assistant" as const,
        content: consentPatientReply,
      },
    ]);

    setExtraExecutedActionIds((prev) => {
      const next = [...prev];
      for (const id of [CONSENT_INFORMED_ACTION_ID, "informed_consent"]) {
        if (!next.includes(id)) next.push(id);
      }
      extraExecutedActionIdsRef.current = next;
      return next;
    });
    setConsentRequested(true);

    void (async () => {
      try {
        const sid = effectiveSessionIdRef.current ?? (await ensureSessionId());
        if (!sid) return;
        await fetch("/api/session/consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: sid }),
        });
      } catch (err) {
        console.error("[SimulatorClient] consent telemetry failed", err);
      } finally {
        setIsConsentBusy(false);
      }
    })();
  }, [
    consentRequested,
    ensureSessionId,
    initialCaseData.id,
    isConsentBusy,
    isPaused,
    markUserActivity,
    setMessages,
  ]);

  const confirmPrescription = useCallback(
    async ({ medication, route, posology }: ConfirmedPrescription) => {
      if (isPaused) return;
      markUserActivity();
      setIsPrescribeBusy(true);
      try {
        const sid = effectiveSessionIdRef.current ?? (await ensureSessionId());
        let saved: SessionPrescription | null = null;

        if (sid) {
          const res = await fetch("/api/session/prescribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: sid,
              caseId: initialCaseData.id,
              medicationId: medication.id,
              route,
              posology,
            }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(
              typeof data?.error === "string" ? data.error : "Prescrizione non registrata.",
            );
          }
          if (Array.isArray(data?.prescribedMedications)) {
            setPrescribedMedications(data.prescribedMedications as SessionPrescription[]);
          }
          saved = (data?.prescription as SessionPrescription | undefined) ?? null;
          const systemLine = formatSystemMedicationAction(
            medication.commercialName,
            `${medication.dosageForm} ${posology}`.trim(),
          );
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last?.role === "user" && getChatMessageText(last) === systemLine) return prev;
            return [
              ...prev,
              {
                id: `rx-system-${Date.now()}`,
                role: "user" as const,
                content: systemLine,
              },
            ];
          });
        }

        const trace =
          saved?.trace ??
          formatPrescriptionTrace({
            commercialName: medication.commercialName,
            activeIngredient: medication.activeIngredient,
            dosageForm: medication.dosageForm,
            price: medication.price,
            route,
            posology,
            billingUnit: medication.billingUnit,
          });

        if (!saved) {
          const local: SessionPrescription = {
            id: medication.id,
            commercialName: medication.commercialName,
            activeIngredient: medication.activeIngredient,
            dosageForm: medication.dosageForm,
            price: medication.price,
            category: medication.category,
            aifaBand: medication.aifaBand,
            billingUnit: medication.billingUnit,
            route,
            posology,
            trace,
            prescribedAt: new Date().toISOString(),
          };
          setPrescribedMedications((prev) =>
            prev.some(
              (row) =>
                row.id === local.id &&
                row.route === local.route &&
                row.posology === local.posology,
            )
              ? prev
              : [...prev, local],
          );
        }

        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === "user" && getChatMessageText(last) === trace) return prev;
          return [
            ...prev,
            {
              id: `rx-user-${Date.now()}`,
              role: "user" as const,
              content: trace,
            },
          ];
        });

        const turn = readStressTurn();
        const nextStress = computePatientStress({
          currentStress: patientStressRef.current,
          ...turn,
          lastUserMessage: `${trace} ${route} ${posology}`,
          riskyPrescription: false,
        });
        commitPatientStress(nextStress);
        advanceClock(1);
        setIsPrescriptionPadOpen(false);
      } catch (err) {
        console.error("[SimulatorClient] prescription failed", err);
      } finally {
        setIsPrescribeBusy(false);
      }
    },
    [
      advanceClock,
      commitPatientStress,
      ensureSessionId,
      initialCaseData.baselineExamFindings,
      initialCaseData.description,
      initialCaseData.goldStandardPath,
      initialCaseData.id,
      isPaused,
      markUserActivity,
      readStressTurn,
      setMessages,
    ],
  );

  const releaseShortSessionOnLeave = useCallback(() => {
    if (!persistReports || skipShortReleaseRef.current) return;
    pingReleaseShortSession(effectiveSessionIdRef.current);
  }, [persistReports]);

  const handleDismissCase = async () => {
    const confirmed = window.confirm(
      "Vuoi abbandonare questo caso? Se hai già superato i 30 secondi verrà registrato come interrotto (punteggio 0).",
    );
    if (!confirmed) return;

    if (!persistReports) {
      clearPinnedLiveSessionId(initialCaseData.id);
      begin();
      router.push(backHref);
      router.refresh();
      return;
    }

    skipShortReleaseRef.current = true;
    setDismissLoading(true);
    try {
      await settleRecap();
      const liveId =
        sanitizeLiveSessionId(effectiveSessionIdRef.current) ??
        (await ensureSessionId()) ??
        undefined;
      const res = await fetch("/api/session/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: initialCaseData.id,
          ...(liveId ? { liveSessionId: liveId } : {}),
          clinicalSummary: reportSections.dischargeNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        sessionId?: string | null;
        released?: boolean;
      } | null;
      if (!res.ok || !data || (!data.released && !data.sessionId)) {
        throw new Error("dismiss failed");
      }
      clearPinnedLiveSessionId(initialCaseData.id);
      begin();
      if (data.released) {
        router.push(backHref);
      } else {
        openResults(initialCaseData.id, data.sessionId!);
        return;
      }
      router.refresh();
    } catch {
      skipShortReleaseRef.current = false;
      setDismissLoading(false);
    }
  };

  useEffect(() => {
    if (!persistReports) return;
    const onPageHide = () => {
      releaseShortSessionOnLeave();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [persistReports, releaseShortSessionOnLeave]);

  // Pause & resume: hydrate chat, exams and prescriptions from the active CaseSession.
  useEffect(() => {
    if (!persistReports) return;
    let cancelled = false;

    const applySnapshot = (data: {
      sessionId?: string | null;
      chatHistory?: Array<{ role?: string; content?: string }>;
      requestedExamIds?: string[];
      prescribedMedications?: SessionPrescription[];
      completedGoldSteps?: string[];
      elapsedMinutes?: number;
      disclaimerAcceptedAt?: string | null;
    }) => {
      const sid = sanitizeLiveSessionId(
        typeof data.sessionId === "string" ? data.sessionId : undefined,
      );
      if (sid) {
        commitLiveSessionId(sid);
      }
      if (typeof data.disclaimerAcceptedAt === "string" && data.disclaimerAcceptedAt.trim()) {
        setDisclaimerAccepted(true);
      }
      if (Array.isArray(data.requestedExamIds) && data.requestedExamIds.length > 0) {
        setSelectedExamIds((prev) => {
          if (prev.length > 0) return prev;
          selectedExamIdsRef.current = data.requestedExamIds ?? [];
          return data.requestedExamIds ?? [];
        });
      }
      if (Array.isArray(data.prescribedMedications) && data.prescribedMedications.length > 0) {
        setPrescribedMedications((prev) => (prev.length > 0 ? prev : data.prescribedMedications ?? []));
      }
      if (
        Array.isArray(data.completedGoldSteps) &&
        data.completedGoldSteps.some((step) => /consenso/i.test(step) || step === "informed_consent")
      ) {
        setConsentRequested(true);
        setExtraExecutedActionIds((prev) => {
          const next = [...prev];
          for (const id of [CONSENT_INFORMED_ACTION_ID, "informed_consent"]) {
            if (!next.includes(id)) next.push(id);
          }
          extraExecutedActionIdsRef.current = next;
          return next;
        });
      }
      if (typeof data.elapsedMinutes === "number" && data.elapsedMinutes > 0) {
        setClockMinutes((prev) => (prev > 0 ? prev : data.elapsedMinutes ?? 0));
      }
      const restored = Array.isArray(data.chatHistory)
        ? data.chatHistory.filter(
            (turn) =>
              (turn.role === "user" || turn.role === "assistant") &&
              typeof turn.content === "string" &&
              turn.content.trim().length > 0,
          )
        : [];
      if (restored.length > 0) {
        setMessages((prev) => {
          if (prev.length > 0) return prev;
          return restored.map((turn, index) => ({
            id: `resume-${index}-${turn.role}`,
            role: turn.role as "user" | "assistant",
            content: turn.content as string,
          }));
        });
      }
    };

    (async () => {
      try {
        const explicit = sanitizeLiveSessionId(effectiveSessionIdRef.current);
        const url = explicit
          ? `/api/session/state?sessionId=${encodeURIComponent(explicit)}&caseId=${encodeURIComponent(initialCaseData.id)}`
          : `/api/session/current?caseId=${encodeURIComponent(initialCaseData.id)}`;
        const res = await fetch(url);
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data && typeof data === "object") {
          applySnapshot(data);
        }
      } catch (err) {
        console.error("[SimulatorClient] session resume failed", err);
      } finally {
        if (!cancelled) setResumeSettled(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [commitLiveSessionId, persistReports, initialCaseData.id, setMessages]);

  // Single-flight session start — only after resume lookup and clinical disclaimer.
  useEffect(() => {
    if (!disclaimerAccepted || !persistReports || !resumeSettled) return;
    if (effectiveSessionIdRef.current) return;
    void ensureSessionId();
  }, [disclaimerAccepted, persistReports, resumeSettled, ensureSessionId]);

  useEffect(() => {
    if (!isAdmin || !effectiveSessionId) return;
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/session/state?sessionId=${encodeURIComponent(effectiveSessionId)}&caseId=${encodeURIComponent(initialCaseData.id)}`);
      const data = await res.json().catch(() => null);
      if (!cancelled && data?.targetCondition) {
        setDebugTargetCondition(String(data.targetCondition));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveSessionId, isAdmin]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPaused) return;
    const trimmed = input.trim();
    if (!trimmed || isChatLoading) return;

    markUserActivity();
    const turn = readStressTurn();
    stressBeforeRef.current = patientStressRef.current;
    const stressForRequest = computePatientStress({
      currentStress: patientStressRef.current,
      ...turn,
      lastUserMessage: trimmed,
      recentDoctorMessages: messages
        .filter((message) => message.role === "user")
        .map((message) => getChatMessageText(message))
        .slice(-4),
    });
    commitPatientStress(stressForRequest);
    advanceClock(1);

    // Capture text before clearing; ensure live session when possible (soft-fail OK).
    setInput("");
    void (async () => {
      try {
        await ensureSessionId();
      } catch {
        // Chat can proceed with caseId-only auth.
      }
      try {
        await append({ role: "user", content: trimmed });
      } catch (err) {
        console.error("[SimulatorClient] chat append failed", err);
        setInput(trimmed);
      }
    })();
  };

  const caseAdvancedExamValues = useMemo((): Record<string, CaseExamStoredValues> => {
    const bf = initialCaseData.baselineExamFindings as
      | { advancedExams?: { values?: Record<string, CaseExamStoredValues> } }
      | undefined;
    const legacy = bf?.advancedExams?.values ?? {};
    return { ...legacy, ...caseExamOverrides };
  }, [initialCaseData.baselineExamFindings, caseExamOverrides]);

  const examMacroCatalog = useMemo(
    () => buildExamMacroCatalog(RAW_EXAM_CATALOG_STRUCTURE, examCatalog),
    [examCatalog],
  );

  const availableExams = useMemo(() => flattenExams(examMacroCatalog), [examMacroCatalog]);

  const resolveExamForSelection = useCallback(
    (exam: Exam) => applyExamMeta(exam, examCatalog, caseAdvancedExamValues[exam.id]),
    [examCatalog, caseAdvancedExamValues],
  );

  const selectedExams = useMemo(
    () =>
      selectedExamIds
        .map((id) => availableExams.find((exam) => exam.id === id))
        .filter((exam): exam is Exam => Boolean(exam))
        .map(resolveExamForSelection),
    [selectedExamIds, availableExams, resolveExamForSelection],
  );
  const selectedExamsRecentFirst = useMemo(() => [...selectedExams].reverse(), [selectedExams]);
  const selectedExamsBySection = useMemo(
    () => partitionExamsByChartSection(selectedExamsRecentFirst, examMacroCatalog),
    [selectedExamsRecentFirst, examMacroCatalog],
  );
  const objectiveFindingsRecentFirst = useMemo(
    () => [...Object.values(examFindings)].reverse(),
    [examFindings],
  );

  const medicationCost = prescribedMedications.reduce((sum, rx) => sum + rx.price, 0);
  const totalCost = selectedExams.reduce((sum, exam) => sum + exam.cost, 0) + medicationCost;
  const examBudgetEuro = useMemo(
    () =>
      resolveExamBudgetEuro(
        initialCaseData.difficulty as CaseDifficulty,
        initialCaseData.baselineExamFindings,
      ),
    [initialCaseData.difficulty, initialCaseData.baselineExamFindings],
  );

  const loadRecap = useCallback(async () => {
    await Promise.race([
      recapOutbox.flush(),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
    ]);
    const stored = await fetchRecap();
    if (stored) {
      const costs = new Map(selectedExams.map((exam) => [exam.id, exam.cost]));
      return {
        partial: false,
        recap: {
          ...stored,
          events: stored.events.map((event) =>
            event.kind === "esame" && event.ref && costs.has(event.ref)
              ? { ...event, costEuro: costs.get(event.ref) }
              : event,
          ),
        },
      };
    }
    return {
      partial: true,
      recap: buildSessionRecap({
        chat: messages.map((message) => ({ role: message.role, content: getChatMessageText(message) })),
        milestones: localRecapRef.current,
        requestedExamIds: selectedExams.map((exam) => exam.id),
        exams: selectedExams.map((exam) => ({ id: exam.id, name: exam.name, costEuro: exam.cost })),
        examReports: Object.fromEntries(
          Object.entries(examReportsRef.current).map(([id, state]) => [
            id,
            state?.status === "ready" ? state.report : undefined,
          ]),
        ),
        prescriptions: prescribedMedications,
        consentSigned: consentRequested,
      }),
    };
  }, [consentRequested, fetchRecap, messages, prescribedMedications, recapOutbox, selectedExams]);

  const reportGenerationAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      reportGenerationAbortRef.current?.abort();
    };
  }, []);

  const generateReportAndNavigate = useCallback(async () => {
    reportGenerationAbortRef.current?.abort();
    const abortController = new AbortController();
    reportGenerationAbortRef.current = abortController;

    skipShortReleaseRef.current = true;
    setReportError(null);
    if (isLab) setIsGeneratingReport(true);
    setReportLoading(true);
    setReportProgress(10);
    setReportProgressMessage("Inizializzazione report...");

    try {
      const liveSessionId = await ensureSessionId();
      if (!liveSessionId) {
        throw new Error(
          "Sessione clinica non disponibile. Ricarica il caso e riprova senza avviare una nuova simulazione.",
        );
      }
      commitLiveSessionId(liveSessionId);
      await settleRecap();
      const diagnosisForEval =
        extractFinalDiagnosisFromReport(reportSections).trim() || finalDiagnosis.trim();
      const composedReport = composeClinicalReport(reportSections);

      if (liveSessionId) {
        setReportProgressMessage("Sincronizzazione milestone clinici...");
        const examLabels: Record<string, string> = {};
        for (const exam of selectedExams) {
          examLabels[exam.id] = exam.name;
        }
        const lastUserMessage = [...messages]
          .reverse()
          .find((m) => m.role === "user");
        await fetch("/api/session/sync-milestones", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: liveSessionId,
            caseId: initialCaseData.id,
            requestedExamIds: selectedExamIdsRef.current,
            examLabels,
            prescribedExams: selectedExams.map((e) => ({ id: e.id, name: e.name })),
            lastUserMessage: lastUserMessage
              ? getChatMessageText(lastUserMessage)
              : undefined,
          }),
          signal: abortController.signal,
        });
      }

      setReportProgressMessage("Inizializzazione report...");
      const nodeOptions = selectedOptionsRef.current;
      const selectedOptions = [...nodeOptions];
      for (const exam of selectedExams) {
        if (!selectedOptions.some((option) => option.id === exam.id)) {
          selectedOptions.push({ id: exam.id, label: exam.name });
        }
      }
      const payload = {
        caseId: initialCaseData.id,
        sessionId: liveSessionId,
        chatHistory: messages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => ({
            role: m.role as "user" | "assistant",
            content: getChatMessageText(m),
          })),
        selectedOptions,
        caseData: {
          id: initialCaseData.id,
          title: initialCaseData.title,
          specialty: initialCaseData.specialty ?? undefined,
          description: initialCaseData.description,
          patientPrompt: initialCaseData.patientPrompt,
          difficulty: initialCaseData.difficulty,
        },
        exams: selectedExams,
        reportText: composedReport,
        caseContext: initialCaseData.patientPrompt,
        finalDiagnosis: diagnosisForEval,
        requestedExamIds: selectedExamIdsRef.current ?? [],
        executedActionIds: [
          ...(selectedExamIdsRef.current ?? []),
          ...(extraExecutedActionIdsRef.current ?? []),
        ],
        physicalExams: physicalExamsRef.current,
        helpRequested: Boolean(helpRequested),
        helpRequestCount: helpRequestCountRef.current ?? 0,
        patientStress: patientStressRef.current,
        clinicalSummary: reportSections.dischargeNote.trim(),
      };
      const res = await fetch("/api/simulation/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: abortController.signal,
      });

      const data = await res.json().catch(() => null);

      if (res.status !== 202 && !res.ok) {
        throw new Error(
          (data && (data.error as string | undefined)) || "Errore nella generazione del report.",
        );
      }

      const reportId =
        data &&
        (typeof data.reportId === "string"
          ? data.reportId
          : typeof data.sessionId === "string"
            ? data.sessionId
            : null);

      if (!reportId) {
        throw new Error("ID report non disponibile.");
      }

      if (typeof data.progress === "number") {
        setReportProgress(data.progress);
      }
      if (typeof data.progressMessage === "string") {
        setReportProgressMessage(data.progressMessage);
      }

      const { reportId: completedReportId } = await pollReportUntilComplete(
        reportId,
        (progress, message) => {
          setReportProgress(progress);
          setReportProgressMessage(message);
        },
        { signal: abortController.signal },
      );

      clearPinnedLiveSessionId(initialCaseData.id);
      begin();
      openResults(initialCaseData.id, completedReportId);
    } catch (e) {
      if (abortController.signal.aborted) {
        return;
      }
      skipShortReleaseRef.current = false;
      const message =
        e instanceof Error ? e.message : "Errore nella generazione del report.";
      setReportError(message);
    } finally {
      if (reportGenerationAbortRef.current === abortController) {
        setReportLoading(false);
        setIsGeneratingReport(false);
        reportGenerationAbortRef.current = null;
      }
    }
  }, [
    commitLiveSessionId,
    ensureSessionId,
    finalDiagnosis,
    helpRequested,
    initialCaseData.id,
    initialCaseData.title,
    initialCaseData.specialty,
    initialCaseData.description,
    initialCaseData.patientPrompt,
    initialCaseData.difficulty,
    isLab,
    messages,
    reportSections,
    selectedExams,
    settleRecap,
    begin,
  ]);

  const demo = initialCaseData.demographics ?? {};
  const contextValue = chartProfile.setting || demo.context || initialCaseData.specialty || "Setting non indicato";

  const patient = {
    name: chartProfile.name,
    age: chartProfile.age,
    sex: chartProfile.sex,
    mainComplaint: chartProfile.triageAnamnesis,
    clinicalHistory: chartProfile.clinicalHistory,
    allergiesSummary: chartProfile.allergiesSummary,
    displayTitle: chartProfile.displayTitle,
    context: contextValue,
    id: `CASE-${String(initialCaseData.id ?? "").slice(0, 6).toUpperCase() || "DEMO"}`,
  };

  const handleExamFinding = (payload: {
    id: string;
    label: string;
    result: { finding: string; numericValue: number | null; count?: number };
  }) => {
    if (isPaused) return;
    if (payload.id === "blood-pressure") setBpMeasured(true);
    logRecapEvent({
      kind: bedsideKind(payload.id),
      ref: payload.id,
      title: clipText(payload.label, 240),
      text: clipText(payload.result.finding, 1500),
    });
    setExtraExecutedActionIds((prev) => {
      if (prev.includes(payload.id)) return prev;
      const next = [...prev, payload.id];
      extraExecutedActionIdsRef.current = next;
      return next;
    });
    physicalExamsRef.current = [
      ...physicalExamsRef.current.filter((exam) => exam.id !== payload.id),
      {
        id: payload.id,
        name: payload.label,
        finding: clipText(payload.result.finding, 500),
      },
    ];
    setExamFindings((prev) => ({
      ...prev,
      [payload.id]: {
        id: payload.id,
        label: payload.label,
        finding: payload.result.finding,
        numericValue: payload.result.numericValue,
        count: payload.result.count ?? (prev[payload.id]?.count ?? 0) + 1,
      },
    }));
    const lastUserTurn = [...messages].reverse().find((m) => m.role === "user");
    const lastDoctorLine = lastUserTurn ? getChatMessageText(lastUserTurn) : "";
    const maneuver = `${payload.id} ${payload.label} ${lastDoctorLine}`;
    const painful = /murphy|rettale|dolor/i.test(maneuver);
    const invasive = isInvasiveExam(payload.id, payload.label);
    if (invasive || painful) {
      const turn = readStressTurn();
      commitPatientStress(
        computePatientStress({
          currentStress: patientStressRef.current,
          ...turn,
          lastUserMessage: lastDoctorLine,
          newExamId: payload.id,
          newExamName: payload.label,
          painfulManeuver: painful,
        }),
      );
    }
    advanceClock(1);
  };

  const measureBloodPressureFromMonitor = () => {
    if (isPaused || bpMeasured) return;
    const fromBaseline = formatBloodPressureFinding(
      initialCaseData.baselineExamFindings as Record<string, unknown> | undefined,
    );
    handleExamFinding({
      id: "blood-pressure",
      label: "Pressione arteriosa",
      result: fromBaseline ?? {
        finding: "Pressione arteriosa non disponibile nel caso",
        numericValue: null,
      },
    });
  };

  const publishExamReport = useCallback((examId: string, next: ExamReportUiState) => {
    const merged = { ...examReportsRef.current, [examId]: next };
    examReportsRef.current = merged;
    setExamReports(merged);
  }, []);

  const examReportInflightRef = useRef(new Set<string>());

  const requestExamReport = useCallback(
    async (examId: string) => {
      const existing = examReportsRef.current[examId];
      if (existing?.status === "ready" || existing?.status === "fallback") return;
      if (examReportInflightRef.current.has(examId)) return;
      const exam = availableExams.find((item) => item.id === examId);
      if (!exam) {
        if (availableExams.length > 0) {
          publishExamReport(examId, { status: "fallback", text: "" });
        }
        return;
      }

      examReportInflightRef.current.add(examId);
      publishExamReport(examId, { status: "loading" });
      try {
        let sessionId = effectiveSessionIdRef.current;
        try {
          sessionId = (await ensureSessionId()) ?? sessionId;
        } catch {
          sessionId = effectiveSessionIdRef.current;
        }
        const response = await fetch("/api/session/exam-report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(sessionId ? { sessionId } : {}),
            caseId: initialCaseData.id,
            examId,
            examName: exam.name,
            examCategory: examCategoryHint(examId, examMacroCatalog),
            elapsedMinutes: clockMinutesRef.current,
            deteriorationLevel: patientStressRef.current,
            repeatCount: Math.max(
              0,
              selectedExamIdsRef.current.filter((id) => id === examId).length -
                (selectedExamIdsRef.current.includes(examId) ? 1 : 0),
            ),
            deteriorationTriggered: deteriorationTriggeredRef.current,
            prescribedDrugs: prescribedMedicationsRef.current.flatMap((rx) =>
              [rx.commercialName, rx.activeIngredient].filter((part) => part.trim().length > 0),
            ),
            executedInterventions: [
              ...extraExecutedActionIdsRef.current,
              ...physicalExamsRef.current.flatMap((exam) => [exam.id, exam.name]),
              ...selectedOptionsRef.current.flatMap((option) => [option.id, option.label]),
            ],
          }),
        });
        const data = (await response.json().catch(() => null)) as { report?: unknown } | null;
        if (!response.ok || !isClinicalExamReport(data?.report)) {
          throw new Error("exam report failed");
        }
        publishExamReport(examId, { status: "ready", report: data.report });
      } catch {
        const fallback = formatExamFinding(examId, examCatalog, caseAdvancedExamValues);
        publishExamReport(examId, {
          status: "fallback",
          text: isPlaceholderExamFinding(fallback) ? "" : fallback,
        });
      } finally {
        examReportInflightRef.current.delete(examId);
      }
    },
    [
      availableExams,
      caseAdvancedExamValues,
      ensureSessionId,
      examCatalog,
      examMacroCatalog,
      initialCaseData.id,
      publishExamReport,
    ],
  );

  useEffect(() => {
    for (const examId of selectedExamIds) {
      void requestExamReport(examId);
    }
  }, [requestExamReport, selectedExamIds]);

  const toggleExam = (examId: string) => {
    if (isPaused) return;
    markUserActivity();
    if (selectedExamIdsRef.current.includes(examId)) return;
    if (!examReportsRef.current[examId]) {
      publishExamReport(examId, { status: "loading" });
    }
    setSelectedExamIds((current) => {
      if (current.includes(examId)) {
        return current;
      }
      const charged = examIdsChargedForStressRef.current;
      let stressEvent: StressTurnEvent | null = null;
      if (!charged.has(examId)) {
        charged.add(examId);
        const examName = availableExams.find((e) => e.id === examId)?.name;
        const invasive = isInvasiveExam(examId, examName);
        const lastUserTurn = [...messages].reverse().find((m) => m.role === "user");
        const lastDoctorLine = lastUserTurn ? getChatMessageText(lastUserTurn) : "";
        const painful = /murphy|rettale|dolor/i.test(`${examId} ${examName ?? ""} ${lastDoctorLine}`);
        const turn = readStressTurn();
        stressEvent = computePatientStress({
          currentStress: patientStressRef.current,
          ...turn,
          lastUserMessage: lastDoctorLine,
          newExamId: examId,
          newExamName: examName,
          painfulManeuver: painful,
        });
        commitPatientStress(stressEvent);
        advanceClock(invasive ? 3 : 1);
        flashTimePenaltyFeedback();
      }
      const next = [...current, examId];
      void (async () => {
        const sid = effectiveSessionIdRef.current ?? (await ensureSessionId());
        if (!sid) return;
        const labelFor = (id: string) =>
          availableExams.find((e) => e.id === id)?.name ?? id;
        await fetch("/api/session/sync-milestones", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sid,
            caseId: initialCaseData.id,
            requestedExamIds: next,
            examLabels: Object.fromEntries(next.map((id) => [id, labelFor(id)])),
            prescribedExams: next.map((id) => ({ id, name: labelFor(id) })),
            ...(stressEvent
              ? {
                  stressEvent: {
                    atMinute: clockMinutesRef.current,
                    turn: messages.length,
                    stress: stressEvent.stress,
                    delta: stressEvent.delta,
                    reason: stressEvent.reason,
                    category: stressEvent.category,
                  },
                }
              : {}),
          }),
        }).catch(() => {
          /* non-blocking: evaluation will re-sync */
        });
      })();
      return next;
    });
  };

  const confirmDiagnosis = () => {
    const diagnosisText = extractFinalDiagnosisFromReport(reportSections).trim();
    setFinalDiagnosis(diagnosisText);
    setDiagnosisCheckError(null);
    setGameStatus("checking_diagnosis");

    window.setTimeout(async () => {
      try {
        const sid = effectiveSessionIdRef.current ?? (await ensureSessionId());
        const res = await fetch("/api/session/check-diagnosis", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            caseId: initialCaseData.id,
            sessionId: sid,
            diagnosisText,
            clinicalSummary: reportSections.dischargeNote.trim(),
          }),
        });

        if (!res.ok) {
          setDiagnosisCheckError(
            "Verifica diagnosi non riuscita (errore di rete o server). Puoi correggere il referto e riprovare.",
          );
          setGameStatus("playing");
          return;
        }

        const verdict = (await res.json().catch(() => null)) as
          | { isCorrect: boolean }
          | null;

        if (!verdict) {
          setDiagnosisCheckError(
            "Risposta di verifica non valida. Riprendi l’anamnesi o correggi la diagnosi e riprova.",
          );
          setGameStatus("playing");
          return;
        }

        const isCorrect = Boolean(verdict.isCorrect);

        if (isCorrect) {
          // Debug / QA: forza sempre l'imprevisto se richiesto
          if (forceAiSurprise) {
            setGameStatus("complication");
            return;
          }

          // Imprevisto: 20% se toggle attivo
          if (enableAiSurprises && Math.random() < 0.2) {
            setGameStatus("complication");
            return;
          }

          setGameStatus("success");

          if (sid) {
            await fetch("/api/session/outcome", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                sessionId: sid,
                caseId: initialCaseData.id,
                basePatientPrompt: initialCaseData.patientPrompt,
                outcome: "success",
              }),
            }).catch(() => {
              /* non-blocking */
            });
            // Sync sessionId in the URL without Next navigation — router.replace
            // remounts the play page and wipes gameStatus / report UI.
            syncSessionIdInUrl(sid);
          }
          return;
        }

        setGameStatus("wrong_diagnosis");
        const turn = readStressTurn();
        commitPatientStress(
          computePatientStress({
            currentStress: patientStressRef.current,
            ...turn,
            wrongDiagnosis: true,
            lastUserMessage: diagnosisText,
          }),
        );
        if (sid) {
          await fetch("/api/session/outcome", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: sid,
              caseId: initialCaseData.id,
              basePatientPrompt: initialCaseData.patientPrompt,
              outcome: "wrong_diagnosis",
            }),
          }).catch(() => {
            /* non-blocking */
          });
          syncSessionIdInUrl(sid);
        }
      } catch {
        setDiagnosisCheckError(
          "Impossibile verificare la diagnosi (timeout o errore di rete). Lo stato torna a «in corso» — correggi e riprova.",
        );
        setGameStatus("playing");
      }
    }, 2000);
  };

  const resumeAfterWrongDiagnosis = () => {
    setDiagnosisCheckError(null);
    setGameStatus("playing");
    setIsDischargeOpen(true);
    setPatientChartTab("referto");
  };

  if (gameStatus === "showing_report") {
    return (
      <div
        className={
          embedded
            ? "flex w-full min-w-0 flex-col bg-transparent text-text-primary"
            : "flex min-h-screen w-full items-stretch justify-center bg-ui-bg px-4 pb-10 pt-16 text-text-primary"
        }
      >
        {!embedded ? (
          <SimulatorNavBar
            backHref={backHref}
            backLabel="Torna alla Prassi"
            onBackClick={releaseShortSessionOnLeave}
          />
        ) : null}
        <div className="flex w-full min-w-0 flex-col gap-6 pb-12">
          <Card className="w-full rounded-xl border border-border bg-panel-bg shadow-aequan-panel">
            <CardHeader>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Report di performance
              </p>
              <CardTitle className="text-base font-semibold text-brand-primary">Report finale</CardTitle>
              <CardDescription>
                Naviga tra le sezioni del report per rivedere anamnesi, diagnostica e terapia.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="scrollbar-aequan flex items-center gap-2 overflow-x-auto pb-1">
                {(
                  [
                    { id: "clinical", key: "clinical", label: "Accuratezza clinica" },
                    { id: "legal", key: "legal", label: "Legal compliance" },
                    { id: "prescribing", key: "prescribing", label: "Appropriatezza prescrittiva" },
                    { id: "empathy", key: "empathy", label: "Empatia" },
                    { id: "economy", key: "economy", label: "Sostenibilità economica" },
                  ] as const
                ).map((t) => {
                  const isActive = t.id === activeReportTab;
                  const tabLabel = isLab ? labPillarLabel(t.key, t.label) : t.label;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveReportTab(t.id)}
                      className={
                        "relative -mb-px flex items-center gap-2 rounded-t-xl border px-4 py-2 text-[11px] font-medium transition-colors whitespace-nowrap " +
                        (isActive
                          ? "border-slate-200 bg-white text-slate-900 shadow-sm"
                          : "border-transparent bg-slate-50 text-slate-600 hover:bg-white hover:text-slate-900")
                      }
                    >
                      {tabLabel}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-6 rounded-b-2xl rounded-tr-2xl border border-slate-100 bg-white p-5">
                {reportLoading && (
                  <ReportGenerationProgress
                    progress={reportProgress}
                    message={reportProgressMessage}
                  />
                )}
                {!reportLoading && reportError && (
                  <div className="text-sm text-rose-700">{reportError}</div>
                )}
                {!reportLoading && reportData && (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-10 border-b border-slate-100 pb-6">
                      <ScoreProgressRing
                        score={reportData.scores.clinical}
                        label={isLab ? labPillarLabel("clinical", "Accuratezza clinica") : "Accuratezza clinica"}
                      />
                      <ScoreProgressRing
                        score={reportData.scores.legal}
                        label={isLab ? labPillarLabel("legal", "Tutela medico-legale") : "Tutela medico-legale"}
                      />
                    </div>
                    <div className="space-y-4">
                      {(
                        [
                          { key: "clinical", label: "Accuratezza clinica", score: reportData.scores.clinical },
                          { key: "legal", label: "Tutela medico-legale", score: reportData.scores.legal },
                          { key: "exams", label: "Appropriatezza esami", score: reportData.scores.exams },
                          { key: "empathy", label: "Empatia", score: reportData.scores.empathy },
                          { key: "economy", label: "Sostenibilità economica", score: reportData.scores.economy },
                        ] as const
                      ).map((row) => {
                        const copy = isLab ? labPillarCopy(row.key) : null;
                        return (
                          <div key={row.key}>
                            <MetricBar label={copy?.label ?? row.label} score={row.score} />
                            {copy ? (
                              <p className="mt-1 text-[11px] leading-snug text-slate-500">{copy.description}</p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    {activeReportTab === "clinical" && (
                      <div className="rounded-xl border border-slate-100 border-l-4 border-l-[#345884] bg-slate-50 p-4">
                        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Feedback clinico
                        </p>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {clinicalNarrativeFromAudit(reportData.clinicalAudit) ||
                            reportData.feedback?.clinicalNote ||
                            "—"}
                        </p>
                      </div>
                    )}
                    {activeReportTab === "legal" && (
                      <div className="rounded-xl border border-slate-100 border-l-4 border-l-[#345884] bg-slate-50 p-4">
                        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Feedback medico-legale
                        </p>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {reportData.coachingFeedback?.tutelaLegale ||
                            "La tutela medico-legale è valutata esclusivamente dall'audit Gelli-Bianco dedicato (citazioni dal corpus RAG)."}
                        </p>
                        {reportData.evidence?.legalSources?.length ? (
                          <div className="mt-3 text-xs text-slate-600">
                            <span className="font-medium">Fonti (tag: legale):</span>{" "}
                            {reportData.evidence.legalSources.join(" · ")}
                          </div>
                        ) : null}
                      </div>
                    )}
                    {activeReportTab === "prescribing" && (
                      <div className="rounded-xl border border-slate-100 border-l-4 border-l-[#345884] bg-slate-50 p-4">
                        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Feedback prescrittivo
                        </p>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {economicNarrativeFromAudit(reportData.economicAudit) ||
                            reportData.feedback?.prescribingNote ||
                            "—"}
                        </p>
                        {reportData.evidence?.protocolSources?.length ? (
                          <div className="mt-3 text-xs text-slate-600">
                            <span className="font-medium">Fonti (tag: protocolli):</span>{" "}
                            {reportData.evidence.protocolSources.join(" · ")}
                          </div>
                        ) : null}
                      </div>
                    )}
                    {activeReportTab === "empathy" && (
                      <div className="rounded-xl border border-slate-100 border-l-4 border-l-[#345884] bg-slate-50 p-4">
                        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Feedback empatia
                        </p>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {reportData.feedback?.empathyNote ?? "—"}
                        </p>
                      </div>
                    )}
                    {activeReportTab === "economy" && (
                      <div className="rounded-xl border border-slate-100 border-l-4 border-l-[#345884] bg-slate-50 p-4">
                        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Feedback economico
                        </p>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {economicNarrativeFromAudit(reportData.economicAudit) ||
                            reportData.feedback?.economyNote ||
                            "—"}
                        </p>
                      </div>
                    )}
                  </>
                )}
                {!reportLoading && !reportData && !reportError && (
                  <div className="text-sm text-slate-500">Report non disponibile.</div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const labSectionLabel = isLaboratoryCase ? "Gestione Campione e Refertazione" : "Esami";
  const procedureCount = Object.keys(examFindings).filter(isEmergencyProcedure).length;
  const chartTabs: ChartTab[] = [
    {
      id: "history",
      label: isLaboratoryCase ? "Richiesta Elettronica / Quesito Clinico" : "Anamnesi",
      count: 0,
      countLabel: "",
    },
    ...(isLaboratoryCase
      ? []
      : [
          {
            id: "exam" as const,
            label: "Esame obiettivo",
            count: objectiveFindingsRecentFirst.length,
            countLabel: "reperti",
            tour: "chart",
          },
        ]),
    {
      id: "labs",
      label: labSectionLabel,
      count: selectedExamsBySection.lab.length,
      countLabel: "richiesti",
      tour: "exams",
    },
    { id: "imaging", label: "Imaging", count: selectedExamsBySection.imaging.length, countLabel: "richiesti" },
    {
      id: "instrumental",
      label: "Strumentale",
      count: selectedExamsBySection.instrumental.length,
      countLabel: "richiesti",
    },
    { id: "notes", label: "Note", count: savedNotes.length, countLabel: "salvate" },
  ];
  const activeChartTab = chartTabs.find((tab) => tab.id === activeTab) ?? chartTabs[0]!;

  const openExpandedChart = (tab: ChartTabId, scrollTarget: string | null = null) => {
    setActiveTab(tab);
    setChartScrollTarget(scrollTarget);
    setIsChartExpanded(true);
  };

  const openMobileDestination = (destination: MobileDestination) => {
    if (destination === "chat") {
      document.getElementById("aequan-sim-chat")?.scrollIntoView({ behavior: "smooth", block: "end" });
    } else if (destination === "chart") openExpandedChart("history");
    else if (destination === "exams") openExpandedChart("labs");
    else if (destination === "procedures") openExpandedChart("exam", EXPANDED_PROCEDURES_ID);
    else if (destination === "therapy") setIsTherapyListOpen(true);
    else setIsDischargeOpen(true);
  };

  /** Contenuto della scheda attiva: compatto nel pannello, con i risultati accanto nella finestra ampia. */
  const renderChartSection = (expanded: boolean) => {
    const textSize = expanded ? "text-[15px]" : "text-sm";

    if (activeTab === "history") {
      return (
        <div className={cn("flex flex-col gap-3", expanded && "mx-auto max-w-4xl")}>
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-gradient-to-b from-[#F7F9FC] to-white">
            <div className="flex items-center gap-2.5 border-b border-slate-100 px-3.5 py-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#345884]/10 text-[#345884]">
                {isLaboratoryCase ? (
                  <TestTube2 className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <ClipboardList className="h-4 w-4" strokeWidth={1.75} />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  {isLaboratoryCase ? "Richiesta elettronica" : "Ingresso"}
                </p>
                <p className="text-sm font-semibold text-slate-900">
                  {isLaboratoryCase
                    ? "Richiesta Elettronica / Quesito Clinico"
                    : "Anamnesi iniziale"}
                </p>
              </div>
            </div>
            <p className={cn("px-3.5 py-3 leading-relaxed text-slate-700", textSize)}>
              {toPlayerAnamnesisText(reportSections.anamnesisObjective) ||
                toPlayerAnamnesisText(patient.mainComplaint) ||
                (isLaboratoryCase
                  ? "Quesito clinico della richiesta elettronica."
                  : "Usa il dialogo per raccogliere l'anamnesi.")}
            </p>
          </section>

          <div className={cn("grid gap-2.5", expanded ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2")}>
            <section className="rounded-2xl border border-slate-200/90 bg-white px-3.5 py-3 shadow-[0_1px_0_rgba(15,23,42,0.03)]">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                  {isLaboratoryCase ? (
                    <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} />
                  ) : (
                    <HeartPulse className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                </span>
                <p className="text-xs font-semibold text-slate-800">
                  {isLaboratoryCase ? "Quesito clinico" : "Storia clinica"}
                </p>
              </div>
              <p className={cn("mt-2 leading-relaxed text-slate-600", textSize)}>
                {patient.clinicalHistory}
              </p>
            </section>

            <section className="rounded-2xl border border-slate-200/90 bg-white px-3.5 py-3 shadow-[0_1px_0_rgba(15,23,42,0.03)]">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                  <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
                </span>
                <p className="text-xs font-semibold text-slate-800">Allergie</p>
              </div>
              <p className={cn("mt-2 leading-relaxed text-slate-600", textSize)}>
                {patient.allergiesSummary}
              </p>
            </section>
          </div>
        </div>
      );
    }

    if (activeTab === "notes") {
      return (
        <div className={expanded ? "mx-auto max-w-4xl" : undefined}>
          <SessionNotesPanel
            value={sessionNotes}
            onChange={updateSessionNotes}
            onSave={saveSessionNote}
            notes={savedNotes}
            disabled={isPaused}
            rows={expanded ? 9 : 5}
          />
        </div>
      );
    }

    if (activeTab === "exam") {
      const bedside = {
        sessionId: effectiveSessionId,
        resolveSessionId: ensureSessionId,
        patientPrompt: initialCaseData.patientPrompt,
        caseId: initialCaseData.id,
        performed: examFindings,
        disabled: isPaused,
      };
      const actions = (
        <div className="space-y-4">
          <EmergencyPanel {...bedside} onResult={handleExamFinding} />
          <ProceduresPanel
            {...bedside}
            onResult={handleExamFinding}
            id={expanded ? EXPANDED_PROCEDURES_ID : undefined}
            defaultOpen={expanded}
          />
          <PhysicalExamTab
            {...bedside}
            onExamResult={handleExamFinding}
            clinicalSigns={clinicalSignsForExam}
          />
        </div>
      );
      if (!expanded) return actions;
      return (
        <ChartSplit
          actions={actions}
          resultsTitle="Reperti rilevati"
          count={objectiveFindingsRecentFirst.length}
          countLabel="in totale"
          empty="Esegui una manovra o una procedura: il reperto compare qui."
        >
          {objectiveFindingsRecentFirst.map((item) => (
            <ChartResult key={item.id} title={item.label}>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {sanitizeExamFinding(item.id, item.finding) || "Nessun reperto registrato."}
              </p>
            </ChartResult>
          ))}
        </ChartSplit>
      );
    }

    const requested = selectedExamsBySection[activeTab === "labs" ? "lab" : activeTab];
    const catalogue = (
      <DiagnosticCategoryPanel
        key={activeTab}
        selectedExamIds={selectedExamIds}
        onToggleExam={toggleExam}
        caseExamValues={caseAdvancedExamValues}
        examReports={examReports}
        examCatalog={examCatalog}
        examMacroCatalog={examMacroCatalog}
        disabled={isPaused}
        {...(activeTab === "labs"
          ? { macroFilter: ["lab"], heading: isLaboratoryCase ? labSectionLabel : undefined }
          : { chartSection: activeTab })}
      />
    );
    if (!expanded) return catalogue;
    return (
      <ChartSplit
        actions={catalogue}
        resultsTitle="Referti"
        count={requested.length}
        countLabel="richiesti"
        empty="Nessun esame richiesto in questa sezione. I referti compaiono qui."
      >
        {requested.map((exam) => (
          <ChartResult key={exam.id} title={exam.name}>
            <StructuredExamReport state={examReports[exam.id]} />
          </ChartResult>
        ))}
      </ChartSplit>
    );
  };

  return (
    <div
      className={cn(
        embedded
          ? "flex h-full min-h-0 w-full min-w-0 flex-col overflow-x-hidden overflow-y-auto bg-transparent text-text-primary"
          : "flex min-h-dvh w-full items-stretch justify-center overflow-x-hidden bg-ui-bg px-4 pb-10 pt-16 text-text-primary",
        workspaceShake && "sim-workspace-shake",
      )}
    >
      <style>{`
        @keyframes sim-workspace-shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-4px); }
          40% { transform: translateX(4px); }
          60% { transform: translateX(-3px); }
          80% { transform: translateX(3px); }
        }
        .sim-workspace-shake {
          animation: sim-workspace-shake 0.45s ease-in-out;
        }
        @keyframes sim-deterioration-vignette {
          0%, 100% {
            box-shadow: inset 0 0 0 0 rgba(220, 38, 38, 0), 0 0 0 1px rgba(220, 38, 38, 0.28);
          }
          50% {
            box-shadow: inset 0 0 52px 10px rgba(220, 38, 38, 0.2), 0 0 0 2px rgba(239, 68, 68, 0.65);
          }
        }
        .sim-deterioration-vignette {
          animation: sim-deterioration-vignette 1.15s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .sim-workspace-shake { animation: none; }
          .sim-deterioration-vignette {
            animation: none;
            box-shadow: inset 0 0 28px 6px rgba(220, 38, 38, 0.16), 0 0 0 2px rgba(220, 38, 38, 0.5);
          }
        }
      `}</style>
      {timePenaltyToast ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-6 max-lg:bottom-20 left-1/2 z-[110] -translate-x-1/2 rounded-xl border border-red-500/40 bg-[#1E324E] px-4 py-2.5 text-sm font-semibold text-white shadow-lg"
        >
          {timePenaltyToast}
        </div>
      ) : null}
      {!embedded ? (
        <SimulatorNavBar
          backHref={backHref}
          backLabel={backHref.includes("prassi") ? "Torna alla Prassi" : "Dashboard"}
          onBackClick={releaseShortSessionOnLeave}
          dismissCase={
            persistReports && disclaimerAccepted
              ? { loading: dismissLoading, onClick: handleDismissCase }
              : undefined
          }
        />
      ) : null}
      <div
        className={
          embedded
            ? "flex min-h-full w-full min-w-0 flex-col gap-2.5 max-lg:pb-[calc(4rem+env(safe-area-inset-bottom))] font-[family-name:var(--font-inter)]"
            : "flex w-full min-w-0 flex-col gap-3 overflow-x-hidden font-[family-name:var(--font-inter)]"
        }
      >
          {embedded ? (
          <header className="sticky top-0 z-30 grid w-full min-w-0 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-3 lg:px-5">
            <div className="min-w-0">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <p className="truncate text-sm font-semibold text-slate-800">
                  {toPlayerCareSetting(patient.context) ?? "Ospedale San Carlo"}
                </p>
              <span className="inline-flex shrink-0 items-center rounded-md bg-[#345884]/10 px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-[#345884]">
                  {isLab ? "LIS" : "Pronto Soccorso"}
                </span>
              </div>
              <span className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#345884]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#345884]" />
                Sessione attiva
              </span>
            </div>

            <div className="flex shrink-0 flex-col items-center justify-center justify-self-center rounded-2xl border border-slate-200/80 bg-white px-3 py-1 lg:px-5 lg:py-2 shadow-[0_1px_0_rgba(15,23,42,0.04)]">
              <p className="text-[11px] font-medium text-slate-500">
                Tempo simulazione
              </p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums tracking-tight text-[#1E324E]">
                {formatElapsedClock(elapsedSeconds)}
              </p>
            </div>

            <div className="col-span-2 flex flex-wrap items-center gap-1 max-lg:-mx-2 max-sm:gap-0 max-sm:[&>*]:px-1.5! max-sm:[&>*]:text-xs! lg:col-span-1 lg:justify-self-end">
              {isLab ? null : (
                <button
                  type="button"
                  onClick={() => setIsRecapOpen(true)}
                  aria-haspopup="dialog"
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-800"
                >
                  <ListChecks className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Recap
                </button>
              )}
              <button
                type="button"
                onClick={toggleSimulatorTutorial}
                aria-pressed={tutorialOpen}
                aria-label={tutorialOpen ? "Chiudi tutorial" : "Apri tutorial"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition",
                  tutorialOpen
                    ? "bg-[#1E324E] text-white"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-800",
                )}
              >
                <Compass className="h-3.5 w-3.5" strokeWidth={1.75} />
                Tutorial
              </button>
              <button
                type="button"
                onClick={() => setIsPaused((v) => !v)}
                aria-pressed={isPaused}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition",
                  isPaused
                    ? "hover:brightness-[0.98]"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-800",
                )}
                style={
                  isPaused
                    ? {
                        backgroundColor: PRASSI_TONE.peach.fill,
                        color: PRASSI_TONE.peach.accent,
                      }
                    : undefined
                }
              >
                {isPaused ? (
                  <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                {isPaused ? "Riprendi" : "Interruzione"}
              </button>
              <span className="mx-0.5 hidden h-4 w-px bg-slate-200 sm:block" aria-hidden />
              {persistReports && disclaimerAccepted ? (
                <button
                  type="button"
                  data-tour="finish"
                  disabled={dismissLoading}
                  onClick={handleDismissCase}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition hover:brightness-[0.98] disabled:opacity-60"
                  style={{
                    backgroundColor: PRASSI_TONE.blush.fill,
                    color: PRASSI_TONE.blush.accent,
                  }}
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {dismissLoading ? "Uscita…" : "Termina caso"}
                </button>
              ) : (
                <Link
                  href={backHref}
                  onClick={releaseShortSessionOnLeave}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Esci
                </Link>
              )}
            </div>
          </header>
        ) : null}
        {isPaused ? (
          <div
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium"
            style={{
              backgroundColor: PRASSI_TONE.peach.fill,
              color: PRASSI_TONE.peach.accent,
            }}
          >
            <Pause className="h-4 w-4" strokeWidth={1.75} />
            Simulazione in pausa — chat, esami e consulto sono bloccati. Premi &quot;Riprendi&quot; per continuare.
          </div>
        ) : null}

        {isLab && isGeneratingReport ? <LisReportGeneratingOverlay /> : null}
        {isLab && initialCaseData.labBlueprintV2 && initialCaseData.labWorkbench ? (
          <LaboratoryWorkbench
            bundle={initialCaseData.labWorkbench}
            ensureSessionId={ensureSessionId}
            disabled={isPaused}
            completing={reportLoading}
            completeError={reportError}
            onSigned={() => void generateReportAndNavigate()}
          />
        ) : isLab && initialCaseData.labBlueprintV2 ? null : isLab ? (
          <LaboratoryLisDashboard
            caseId={initialCaseData.id}
            title={initialCaseData.title}
            requestText={initialCaseData.patientPrompt || initialCaseData.description}
            ward={toPlayerCareSetting(patient.context) ?? "Reparto"}
            labFlow={initialCaseData.labFlow ?? []}
            disabled={isPaused}
            completing={reportLoading}
            completeError={reportError}
            onCompleteCase={() => void generateReportAndNavigate()}
            onRecordOption={(option) => {
              setExtraExecutedActionIds((prev) => {
                if (prev.includes(option.id)) return prev;
                const next = [...prev, option.id];
                extraExecutedActionIdsRef.current = next;
                return next;
              });
              if (!selectedOptionsRef.current.some((item) => item.id === option.id)) {
                selectedOptionsRef.current = [
                  ...selectedOptionsRef.current,
                  { id: option.id, label: option.label, nodeId: option.nodeId },
                ];
              }
            }}
          />
        ) : (
        <>
        {!embedded ? (
          <>
            <VitalSignsBoard
              caseId={initialCaseData.id}
              title={initialCaseData.title}
              patientName={patient.name}
              age={patient.age}
              sex={patient.sex}
              vitals={monitorVitals}
              bpMeasured={bpMeasured}
              onMeasureBp={measureBloodPressureFromMonitor}
              measureDisabled={isPaused}
              className="w-full shrink-0 overflow-x-hidden rounded-xl shadow-md"
              deteriorating={isCriticalDeterioration}
            />
            <header className="flex w-full items-center justify-between gap-4 overflow-x-hidden px-0.5">
              <div className="min-w-0 space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                  Simulazione attiva
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-lg font-semibold tracking-tight text-brand-primary">
                    {patient.displayTitle}
                  </h1>
                  {isVariant ? (
                    <Badge className="inline-flex items-center gap-1 border-brand-secondary/30 bg-brand-secondary/10 text-[10px] text-brand-secondary">
                      <Sparkles className="h-3 w-3" />
                      Variante IA
                    </Badge>
                  ) : (
                    <Badge className="text-[10px]">Caso originale</Badge>
                  )}
                </div>
              </div>
              <div className="inline-flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSimulatorTutorial}
                  aria-pressed={tutorialOpen}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium shadow-sm transition",
                    tutorialOpen
                      ? "border-[#1E324E] bg-[#1E324E] text-white"
                      : "border-[#345884]/30 bg-white text-[#345884] hover:bg-[#EEF2F9]",
                  )}
                >
                  <Compass className="h-4 w-4" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Tutorial</span>
                </button>
                <button
                  type="button"
                  onClick={openHelpConsult}
                  disabled={isPaused}
                  aria-label="Aiuto / Richiesta consulto"
                  title={isPaused ? "Simulazione in pausa" : "Aiuto / Richiesta consulto"}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#345884]/30 bg-[#EEF2F9] px-2.5 py-2 text-xs font-medium text-[#345884] shadow-sm transition hover:bg-[#345884] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <HelpCircle className="h-4 w-4" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Aiuto</span>
                </button>
                <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-panel-bg px-3 py-1.5 text-xs text-slate-600 shadow-sm">
                  <Activity className="h-3.5 w-3.5 text-brand-secondary" />
                  <span>Sessione in corso</span>
                </div>
              </div>
            </header>
          </>
        ) : null}

        {/* Embedded: caso spans chat+recap; below chat | recap | cartella. Standalone: EHR 8 | diagnostic 4. */}
        <div
          className={
            embedded
              ? `grid w-full min-w-0 grid-cols-1 gap-2.5 lg:flex-1 lg:min-h-[28rem] lg:grid-cols-[minmax(0,1.45fr)_minmax(13rem,0.7fr)_minmax(17rem,1fr)] lg:grid-rows-[auto_minmax(16rem,1fr)] lg:items-stretch${isPaused ? " pointer-events-none select-none opacity-60" : ""}`
              : `grid w-full min-w-0 grid-cols-1 gap-6 overflow-x-hidden lg:grid-cols-12 lg:items-start${isPaused ? " pointer-events-none select-none opacity-60" : ""}`
          }
        >
          {embedded ? (
            <div className="flex w-full min-w-0 shrink-0 flex-col gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm lg:col-span-2 lg:col-start-1 lg:row-start-1">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    Caso clinico attivo
                  </p>
                  <h1 className="mt-0.5 truncate font-display text-base font-bold tracking-tight text-[#345884] sm:text-lg">
                    {anonymousPatientHeader({ initials: patient.name, sex: patient.sex, age: patient.age })}
                  </h1>
                  <p className="mt-1 truncate text-xs text-slate-500">
                    {patient.displayTitle}
                    <span className="mx-1.5 text-slate-300">·</span>
                    {initialCaseData.specialty?.trim() || patient.context}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {maxVitalStatus(
                    classifyVitals(monitorVitals)
                      .filter((v) => bpMeasured || v.id !== "bp")
                      .map((v) => v.status),
                  ) !== "stable" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider text-red-600">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
                      Instabile
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#345884]" />
                      Stabile
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={openHelpConsult}
                    disabled={isPaused}
                    aria-label="Aiuto / Richiesta consulto"
                    title={isPaused ? "Simulazione in pausa" : "Aiuto / Richiesta consulto"}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#345884]/30 bg-[#EEF2F9] px-2.5 py-1.5 text-[11px] font-medium text-[#345884] transition hover:bg-[#345884] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Aiuto
                  </button>
                </div>
              </div>

              <VitalSignsBoard
                caseId={initialCaseData.id}
                title={initialCaseData.title}
                patientName={patient.name}
                age={patient.age}
                sex={patient.sex}
                vitals={monitorVitals}
                showHeader={false}
                bpMeasured={bpMeasured}
                onMeasureBp={measureBloodPressureFromMonitor}
                measureDisabled={isPaused}
                deteriorating={isCriticalDeterioration}
                className="w-full shrink-0"
              />
            </div>
          ) : null}

          {embedded ? (
            <div
              id="aequan-sim-chat"
              className={cn(
                "relative z-0 flex h-[max(24rem,68dvh)] scroll-mb-20 min-w-0 flex-col overflow-hidden lg:col-start-1 lg:row-start-2 lg:h-auto lg:min-h-0",
                isCriticalDeterioration && "sim-deterioration-vignette rounded-xl",
              )}
            >
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-4 py-2.5 max-sm:flex-col max-sm:items-start">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#345884]/10 text-[#345884]">
                      {isLaboratoryCase ? (
                        <TestTube2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ) : (
                        <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                        {isLaboratoryCase ? "Richiesta elettronica" : "Dialogo clinico"}
                      </p>
                      <p className="text-sm font-semibold text-slate-900">
                        {isLaboratoryCase
                          ? "Richiesta Elettronica / Quesito Clinico"
                          : "Anamnesi con il paziente"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <p
                      className={cn(
                        "text-[11px] font-semibold tabular-nums",
                        atTurnLimit
                          ? "text-rose-700"
                          : userMessageCount >= PATIENT_MAX_TURNS - 10
                            ? "text-amber-700"
                            : "text-slate-600",
                      )}
                      aria-label={
                        atTurnLimit
                          ? `Turno ${userMessageCount}. Tetto di sicurezza raggiunto`
                          : `Turno ${userMessageCount}`
                      }
                    >
                      {atTurnLimit
                        ? `Turno ${userMessageCount}`
                        : userMessageCount >= PATIENT_MAX_TURNS - 10
                          ? `Turno ${userMessageCount} · tetto di sicurezza vicino`
                          : `Turno ${userMessageCount}`}
                    </p>
                    <AiTransparencyBadge variant="workspace" />
                  </div>
                </div>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
                  <HistoryChat
                    messages={messages}
                    input={input}
                    onInputChange={handleInputChange}
                    onSubmit={handleSubmit}
                    isLoading={isChatLoading}
                    chatError={chatErrorDismissed ? undefined : chatError}
                    chatFailure={chatFailure}
                    onRetryChat={() => void reloadChat()}
                    onStartNewSession={() => void startNewSessionForCurrentCase()}
                    onRequestConsent={requestInformedConsent}
                    consentRequested={consentRequested}
                    consentBusy={isConsentBusy}
                    onOpenPrescriptionPad={() => {
                      if (isPaused) return;
                      setIsPrescriptionPadOpen(true);
                    }}
                    prescriptionBusy={isPrescribeBusy}
                    compact
                    fill
                    disabled={isPaused}
                    userTurnCount={userMessageCount}
                    maxTurns={PATIENT_MAX_TURNS}
                    laboratoryMode={isLaboratoryCase}
                  />
                </div>
              </div>
            </div>
          ) : null}

          {embedded ? (
            <aside
              id="aequan-sim-recap"
              className="relative z-0 flex min-h-[16rem] min-w-0 flex-col gap-2.5 overflow-hidden lg:col-start-2 lg:row-start-2 lg:min-h-0"
            >
              <ExamReportRecap
                exams={selectedExamsRecentFirst}
                objectiveFindings={objectiveFindingsRecentFirst}
                examReports={examReports}
                examMacroCatalog={examMacroCatalog}
                hideObjective={isLaboratoryCase}
                className="min-h-0 flex-1"
              />
              <PrescribedMedicationsCard
                prescriptions={prescribedMedications}
                onPrescribe={() => setIsPrescriptionPadOpen(true)}
                disabled={isPaused || isPrescribeBusy}
                className="max-h-[45%] shrink-0 max-lg:max-h-none"
              />
            </aside>
          ) : null}

          {embedded ? null : (
          <div
            id="aequan-sim-chat"
            className={cn(
              "flex min-w-0 flex-col gap-4 overflow-x-hidden lg:col-span-8",
              isCriticalDeterioration && "sim-deterioration-vignette rounded-xl",
            )}
          >
            {/* Compact patient banner (no duplicate Cartella Clinica Attiva card) */}
            <div className="flex w-full min-w-0 shrink-0 items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Sessione clinica
                </p>
                <p className="mt-0.5 truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {anonymousPatientHeader({ initials: patient.name, sex: patient.sex, age: patient.age })}
                </p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                  {toPlayerAnamnesisText(patient.mainComplaint) ||
                    "Motivo di accesso da approfondire con il paziente."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPatientChartTab("base");
                  setIsPatientChartOpen(true);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Cartella
              </button>
            </div>

            <Card className="w-full min-w-0 overflow-hidden rounded-xl border border-border bg-panel-bg shadow-aequan-panel">
              <CardHeader className="flex w-full min-w-0 flex-col gap-3 border-b border-border-subtle bg-ui-bg/80 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <CardTitle className="font-display text-sm font-bold tracking-tight text-brand-primary">
                    Cartella clinica elettronica
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    {isLaboratoryCase
                      ? "Richiesta elettronica, gestione campione e refertazione."
                      : "Anamnesi, esame obiettivo, laboratorio, imaging e strumentale."}
                  </CardDescription>
                </div>
                <TabsList className="flex w-full min-w-0 flex-wrap sm:w-auto">
                  <TabsTrigger
                    value="history"
                    currentValue={activeTab}
                    onSelect={(value) => setActiveTab(value as typeof activeTab)}
                  >
                    {isLaboratoryCase ? "Richiesta Elettronica / Quesito Clinico" : "Anamnesi"}
                  </TabsTrigger>
                  {isLaboratoryCase ? null : (
                    <TabsTrigger
                      value="exam"
                      currentValue={activeTab}
                      onSelect={(value) => setActiveTab(value as typeof activeTab)}
                    >
                      Esame obiettivo
                    </TabsTrigger>
                  )}
                  <TabsTrigger
                    value="labs"
                    currentValue={activeTab}
                    onSelect={(value) => setActiveTab(value as typeof activeTab)}
                  >
                    {isLaboratoryCase ? "Gestione Campione e Refertazione" : "Laboratorio"}
                  </TabsTrigger>
                  <TabsTrigger
                    value="imaging"
                    currentValue={activeTab}
                    onSelect={(value) => setActiveTab(value as typeof activeTab)}
                  >
                    Imaging
                  </TabsTrigger>
                  <TabsTrigger
                    value="instrumental"
                    currentValue={activeTab}
                    onSelect={(value) => setActiveTab(value as typeof activeTab)}
                  >
                    Strumentale
                  </TabsTrigger>
                </TabsList>
              </CardHeader>
              <CardContent className="min-w-0 w-full pt-0">
                <Tabs
                  value={activeTab}
                  onValueChange={(value) => setActiveTab(value as typeof activeTab)}
                >
                  <TabsContent value="history" currentValue={activeTab} className="mt-3 w-full min-w-0">
                    <HistoryChat
                      messages={messages}
                      input={input}
                      onInputChange={handleInputChange}
                      onSubmit={handleSubmit}
                      isLoading={isChatLoading}
                      chatError={chatErrorDismissed ? undefined : chatError}
                      chatFailure={chatFailure}
                      onRetryChat={() => void reloadChat()}
                      onStartNewSession={() => void startNewSessionForCurrentCase()}
                      onRequestConsent={requestInformedConsent}
                      consentRequested={consentRequested}
                      consentBusy={isConsentBusy}
                      onOpenPrescriptionPad={() => {
                        if (isPaused) return;
                        setIsPrescriptionPadOpen(true);
                      }}
                      prescriptionBusy={isPrescribeBusy}
                      compact={embedded}
                      disabled={isPaused}
                      userTurnCount={userMessageCount}
                      maxTurns={PATIENT_MAX_TURNS}
                      laboratoryMode={isLaboratoryCase}
                    />
                  </TabsContent>
                  {isLaboratoryCase ? null : (
                    <TabsContent value="exam" currentValue={activeTab} className="mt-3 w-full min-w-0">
                      <div className="space-y-4">
                        <EmergencyPanel
                          sessionId={effectiveSessionId}
                          resolveSessionId={ensureSessionId}
                          patientPrompt={initialCaseData.patientPrompt}
                          caseId={initialCaseData.id}
                          performed={examFindings}
                          onResult={handleExamFinding}
                          disabled={isPaused}
                        />
                        <ProceduresPanel
                          sessionId={effectiveSessionId}
                          resolveSessionId={ensureSessionId}
                          patientPrompt={initialCaseData.patientPrompt}
                          caseId={initialCaseData.id}
                          performed={examFindings}
                          onResult={handleExamFinding}
                          disabled={isPaused}
                        />
                        <PhysicalExamTab
                          sessionId={effectiveSessionId}
                          resolveSessionId={ensureSessionId}
                          patientPrompt={initialCaseData.patientPrompt}
                          caseId={initialCaseData.id}
                          onExamResult={handleExamFinding}
                          disabled={isPaused}
                          clinicalSigns={clinicalSignsForExam}
                        />
                      </div>
                    </TabsContent>
                  )}
                  <TabsContent value="labs" currentValue={activeTab} className="mt-3 w-full min-w-0">
                    <DiagnosticCategoryPanel
                      selectedExamIds={selectedExamIds}
                      onToggleExam={toggleExam}
                      caseExamValues={caseAdvancedExamValues}
                      examReports={examReports}
                      examCatalog={examCatalog}
                      examMacroCatalog={examMacroCatalog}
                      macroFilter={["lab"]}
                      disabled={isPaused}
                      heading={isLaboratoryCase ? "Gestione Campione e Refertazione" : undefined}
                    />
                  </TabsContent>
                  <TabsContent value="imaging" currentValue={activeTab} className="mt-3 w-full min-w-0">
                    <DiagnosticCategoryPanel
                      selectedExamIds={selectedExamIds}
                      onToggleExam={toggleExam}
                      caseExamValues={caseAdvancedExamValues}
                      examReports={examReports}
                      examCatalog={examCatalog}
                      examMacroCatalog={examMacroCatalog}
                      chartSection="imaging"
                      disabled={isPaused}
                    />
                  </TabsContent>
                  <TabsContent value="instrumental" currentValue={activeTab} className="mt-3 w-full min-w-0">
                    <DiagnosticCategoryPanel
                      selectedExamIds={selectedExamIds}
                      onToggleExam={toggleExam}
                      caseExamValues={caseAdvancedExamValues}
                      examReports={examReports}
                      examCatalog={examCatalog}
                      examMacroCatalog={examMacroCatalog}
                      chartSection="instrumental"
                      disabled={isPaused}
                    />
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
          )}

          {/* Right clinical rail */}
          <div
            id="aequan-sim-exams"
            className={
              embedded
                ? "relative z-0 flex min-w-0 max-w-full flex-col gap-2.5 max-lg:overflow-x-clip lg:min-h-0 lg:overflow-x-hidden lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:overflow-y-auto"
                : "flex min-w-0 flex-col gap-4 overflow-x-hidden pb-8 lg:col-span-4"
            }
          >
            {embedded ? (
              <>
                <div className="grid shrink-0 grid-cols-1 gap-2.5">
                  <SessionSideMetrics
                    totalCost={totalCost}
                    budget={examBudgetEuro}
                    patientStress={patientStress}
                    stressCaption={stressCaption}
                    stressDelta={stressDelta}
                    reportReady={isClinicalReportComplete(reportSections)}
                    onOpenDischarge={() => setIsDischargeOpen(true)}
                    className="min-h-0"
                  />
                </div>

                <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border-slate-200/80 shadow-sm">
                  <CardHeader className="shrink-0 border-b border-slate-100 py-3 pb-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm font-semibold text-slate-800">
                        Cartella clinica
                      </CardTitle>
                      <button
                        type="button"
                        onClick={() => openExpandedChart(activeTab)}
                        aria-haspopup="dialog"
                        aria-label={`Espandi ${activeChartTab.label}`}
                        title={`Apri ${activeChartTab.label} in una finestra ampia`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#345884]/30 bg-[#EEF2F9] px-2.5 py-1.5 text-[11px] font-medium text-[#345884] transition hover:bg-[#345884] hover:text-white"
                      >
                        <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Espandi
                      </button>
                    </div>
                  </CardHeader>
                  <CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden pt-2.5">
                    <TabsList wrap className="mb-2.5 w-full shrink-0">
                      {chartTabs.map((tab) => (
                        <TabsTrigger
                          key={tab.id}
                          value={tab.id}
                          currentValue={activeTab}
                          onSelect={(value) => setActiveTab(value as ChartTabId)}
                          data-tour={tab.tour}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
                        >
                          {tab.label}
                          <CountBadge
                            count={tab.count}
                            label={tab.countLabel}
                            inverted={activeTab === tab.id}
                          />
                        </TabsTrigger>
                      ))}
                    </TabsList>
                    <div className="scrollbar-aequan min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
                      {renderChartSection(false)}
                    </div>
                  </CardContent>
                </Card>
              </>
            ) : null}

            {!embedded ? (
              <>
            <div className="flex w-full min-w-0 flex-col gap-4 rounded-xl border border-border bg-panel-bg p-4 shadow-aequan-panel">
              <section className="space-y-2">
                <div className="flex items-center gap-2">
                  <FlaskConical className="h-3.5 w-3.5 text-[#345884]" />
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {isLaboratoryCase ? "Gestione Campione e Refertazione" : "Esami richiesti"}
                  </p>
                </div>
                {selectedExams.length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {selectedExamsRecentFirst.map((exam) => (
                      <li
                        key={exam.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-1.5"
                      >
                        <span className="min-w-0 truncate text-slate-800">{exam.name}</span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                          €{exam.cost.toFixed(0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-500">
                    Nessun esame diagnostico richiesto.
                  </p>
                )}
              </section>

              <section className="space-y-2">
                <div className="flex items-center gap-2">
                  {isLaboratoryCase ? (
                    <TestTube2 className="h-3.5 w-3.5 text-[#345884]" />
                  ) : (
                    <Pill className="h-3.5 w-3.5 text-[#345884]" />
                  )}
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {isLaboratoryCase ? "Gestione Campione e Refertazione" : "Ricettario"}
                  </p>
                </div>
                {prescribedMedications.length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {prescribedMedications.map((rx) => (
                      <li
                        key={`${rx.id}-${rx.route}-${rx.posology}-${rx.prescribedAt}`}
                        className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-1.5"
                      >
                        <span className="min-w-0 text-slate-800">
                          <span className="block truncate font-medium">{rx.activeIngredient || rx.commercialName}</span>
                          <span className="block text-[10px] text-slate-400">
                            {rx.route}
                            {rx.posology ? ` · ${rx.posology}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                          €{formatSsnPrice(rx.price)}
                          {rx.billingUnit ? (
                            <span className="block text-right font-sans text-[9px] text-slate-400">
                              {billingUnitLabel(rx.billingUnit)}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-500">
                    Nessun farmaco prescritto.
                  </p>
                )}
              </section>

              <div className="rounded-xl border border-[#345884]/15 bg-slate-50 p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    <EuroIcon className="h-3.5 w-3.5 text-[#345884]" />
                    Costo SSN
                  </span>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Budget rif. €{examBudgetEuro}
                  </span>
                </div>
                <p className="font-mono text-base font-semibold tracking-tight text-[#345884]">
                  Costo Appropriato: €{totalCost.toFixed(2)}
                </p>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-sm bg-white">
                  <div
                    className="h-full rounded-sm bg-[#345884] transition-all duration-500"
                    style={{
                      width: `${Math.min(100, (totalCost / Math.max(1, examBudgetEuro)) * 100)}%`,
                    }}
                  />
                </div>
                <p className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  Tempo simulazione{" "}
                  <span className="font-semibold tabular-nums normal-case tracking-normal text-slate-700">
                    {formatElapsedClock(elapsedSeconds)}
                  </span>
                </p>
              </div>

              <div>
                <p className="mb-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  Stress paziente
                </p>
                <PatientStressBar
                  value={patientStress}
                  critical={isCriticalDeterioration}
                  caption={stressCaption}
                  delta={stressDelta}
                  coach={stressCoach}
                />
              </div>
            </div>

            <Card
              id="aequan-sim-conclusion"
              className="w-full min-w-0 overflow-x-hidden rounded-2xl border border-slate-100 bg-white shadow-md"
            >
              <CardHeader>
                <CardTitle className="font-display text-sm font-bold tracking-tight text-[#1E324E]">
                  Stilazione referto
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Compila il referto clinico strutturato, conferma la diagnosi e genera il report
                  finale.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {gameStatus === "playing" && (
                  <div className="space-y-4">
                    {diagnosisCheckError ? (
                      <div
                        role="alert"
                        className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
                      >
                        {diagnosisCheckError}
                      </div>
                    ) : null}
                    {isAdmin && debugTargetCondition && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900">
                        <span className="font-medium">Debug – patologia target (sessione):</span>{" "}
                        {debugTargetCondition}
                      </div>
                    )}

                    <ClinicalDischargeReportPanel
                      sections={reportSections}
                      onChange={setReportSections}
                      onConfirm={confirmDiagnosis}
                      confirmDisabled={false}
                      isAdminExtras={
                        isAdmin ? (
                          <>
                            <div className="rounded-2xl border border-zinc-200/80 bg-white px-3 py-2.5">
                              <div className="flex items-center justify-between gap-3">
                                <div className="space-y-0.5">
                                  <p className="text-[11px] font-medium text-zinc-800">
                                    Abilita Imprevisti AI (20% probabilità)
                                  </p>
                                  <p className="text-[11px] text-zinc-500">
                                    Se attivo, può comparire una complicazione improvvisa.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled
                                  className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors ${
                                    enableAiSurprises
                                      ? "border-[#345884] bg-[#345884]"
                                      : "cursor-not-allowed border-slate-200 bg-slate-100 opacity-60"
                                  }`}
                                  aria-pressed={enableAiSurprises}
                                >
                                  <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                      enableAiSurprises ? "translate-x-5" : "translate-x-1"
                                    }`}
                                  />
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-end">
                              <button
                                type="button"
                                onClick={() => setForceAiSurprise((v) => !v)}
                                className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors ${
                                  forceAiSurprise
                                    ? "border-amber-200 bg-amber-50 text-amber-900"
                                    : "border-zinc-200/80 bg-white text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                                }`}
                                title="Solo test: forza sempre l'imprevisto quando la diagnosi è corretta"
                              >
                                {forceAiSurprise ? "Forza imprevisto: ON" : "Forza imprevisto: OFF"}
                              </button>
                            </div>
                          </>
                        ) : undefined
                      }
                    />
                  </div>
                )}

                {gameStatus === "checking_diagnosis" && (
                  <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50 px-3 py-3 text-zinc-700">
                    <span className="inline-flex items-center gap-2">
                      <Activity className="h-4 w-4 animate-spin text-sky-600" />
                      Verifica diagnosi in corso...
                    </span>
                    <p className="mt-2 text-[11px] text-zinc-500">
                      Simulazione chiamata AI (2 secondi).
                    </p>
                  </div>
                )}

                {(gameStatus === "wrong_diagnosis" ||
                  gameStatus === "success" ||
                  gameStatus === "complication") && (
                  <div className="space-y-3">
                    {gameStatus === "wrong_diagnosis" && !finalDiagnosis.trim() && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-950">
                        Referto inviato senza diagnosi. Puoi chiudere il caso: le omissioni incideranno sulla valutazione clinica e medico-legale.
                      </div>
                    )}
                    {gameStatus === "wrong_diagnosis" && finalDiagnosis.trim() && (
                      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-rose-800">
                        Diagnosi Errata. Il trattamento somministrato ha peggiorato il quadro.
                      </div>
                    )}
                    {gameStatus === "success" && (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[#2F4156]">
                        Diagnosi Corretta! Il paziente è stato trattato con successo ed è in via di
                        dimissione.
                      </div>
                    )}
                    {gameStatus === "complication" && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-900">
                        Diagnosi Corretta, MA il paziente ha sviluppato una reazione allergica grave
                        e improvvisa!
                      </div>
                    )}

                    <div className="flex flex-col items-end gap-3">
                      {reportLoading ? (
                        <div className="w-full rounded-2xl border border-zinc-200/80 bg-zinc-50 px-4 py-3">
                          <ReportGenerationProgress
                            progress={reportProgress}
                            message={reportProgressMessage}
                          />
                        </div>
                      ) : null}
                      {reportError ? (
                        <div className="w-full space-y-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                          <p>{reportError}</p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="text-xs"
                            onClick={() => void generateReportAndNavigate()}
                            disabled={reportLoading}
                          >
                            Riprova
                          </Button>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-end gap-2">
                        {gameStatus === "complication" ? (
                          <Button
                            type="button"
                            size="md"
                            className="rounded-xl bg-gradient-to-r from-[#1E324E] to-[#345884] px-4 text-xs text-white shadow-sm transition-all duration-300 hover:opacity-95 hover:shadow-md"
                            onClick={async () => {
                              if (isStartingEmergency) return;
                              setIsStartingEmergency(true);
                              try {
                                const sid = await ensureSessionId();
                                if (!sid) return;

                                await fetch("/api/session/complication", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    sessionId: sid,
                                    caseId: initialCaseData.id,
                                    basePatientPrompt: initialCaseData.patientPrompt,
                                    complication: "anaphylaxis",
                                  }),
                                });

                                setDebugTargetCondition("Anafilassi / reazione allergica grave");
                                setFinalDiagnosis("");
                                setReportSections({
                                  anamnesisObjective: "",
                                  diagnosticFindings: "",
                                  diagnosisTreatment: "",
                                  dischargeNote: "",
                                  formalClosure: "",
                                });
                                setGameStatus("playing");
                              } finally {
                                setIsStartingEmergency(false);
                              }
                            }}
                            disabled={isStartingEmergency}
                          >
                            {isStartingEmergency ? "Avvio emergenza..." : "Gestisci emergenza"}
                          </Button>
                        ) : gameStatus === "wrong_diagnosis" ? (
                          <>
                            <Button
                              type="button"
                              size="md"
                              variant="outline"
                              className="rounded-xl px-4 text-xs"
                              onClick={resumeAfterWrongDiagnosis}
                            >
                              Riprendi anamnesi / Correggi diagnosi
                            </Button>
                            <Button
                              type="button"
                              size="md"
                              className="rounded-xl bg-gradient-to-r from-[#1E324E] to-[#345884] px-4 text-xs text-white shadow-sm transition-all duration-300 hover:opacity-95 hover:shadow-md"
                              onClick={() => void generateReportAndNavigate()}
                              disabled={reportLoading}
                            >
                              {reportLoading ? "Generazione report..." : "Chiudi e vai al Report"}
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="button"
                            size="md"
                            className="rounded-xl bg-gradient-to-r from-[#1E324E] to-[#345884] px-4 text-xs text-white shadow-sm transition-all duration-300 hover:opacity-95 hover:shadow-md"
                            onClick={() => void generateReportAndNavigate()}
                            disabled={reportLoading}
                          >
                            {reportLoading ? "Generazione report..." : "Vai al Report"}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
              </>
            ) : null}
          </div>
        </div>
        </>
        )}

        {embedded ? (
          <footer className="grid w-full shrink-0 grid-cols-1 items-center gap-y-2 rounded-xl border border-slate-200/80 bg-white/90 px-3.5 py-2 shadow-sm sm:grid-cols-[1fr_auto_1fr]">
            <nav
              className="flex min-w-0 flex-wrap items-center justify-center gap-x-1 gap-y-1 sm:justify-start"
              aria-label="Linee guida"
            >
              <Link
                href="/dashboard/guidelines"
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-[#345884]"
              >
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                Linee guida correlate
              </Link>
            </nav>
            <nav
              className="flex min-w-0 flex-wrap items-center justify-center gap-x-1 gap-y-1"
              aria-label="Documenti legali"
            >
              <Link
                href="/terms"
                className="rounded-md px-2 py-1 text-[12px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-[#345884]"
              >
                Termini di servizio
              </Link>
              <Link
                href="/privacy"
                className="rounded-md px-2 py-1 text-[12px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-[#345884]"
              >
                Privacy Policy
              </Link>
              <Link
                href="/cookies"
                className="rounded-md px-2 py-1 text-[12px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-[#345884]"
              >
                Cookie Policy
              </Link>
              <Link
                href="/ai-transparency"
                className="rounded-md px-2 py-1 text-[12px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-[#345884]"
              >
                Trasparenza AI
              </Link>
            </nav>
            <div className="flex justify-center sm:justify-end">
              <button
                type="button"
                onClick={openHelpConsult}
                disabled={isPaused}
                aria-label="Aiuto / Richiesta consulto"
                title={isPaused ? "Simulazione in pausa" : "Aiuto / Richiesta consulto"}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#345884]/25 bg-[#EEF2F9] px-2.5 py-1 text-[12px] font-medium text-[#345884] transition hover:bg-[#345884] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                Aiuto
              </button>
            </div>
          </footer>
        ) : null}
      </div>

      {embedded && !isLab ? (
        <>
          <MobileSimulationBar
            counts={{
              exams: selectedExams.length,
              therapy: prescribedMedications.length,
              procedures: procedureCount,
            }}
            onSelect={openMobileDestination}
            disabled={isPaused}
          />
          <ClinicalChartDialog
            open={isChartExpanded}
            onClose={() => setIsChartExpanded(false)}
            patientLabel={anonymousPatientHeader({ initials: patient.name, sex: patient.sex, age: patient.age })}
            tabs={chartTabs}
            activeTab={activeChartTab.id}
            onSelectTab={setActiveTab}
            scrollToId={chartScrollTarget}
          >
            {renderChartSection(true)}
          </ClinicalChartDialog>
          <PrescribedMedicationsDialog
            open={isTherapyListOpen}
            onClose={() => setIsTherapyListOpen(false)}
            prescriptions={prescribedMedications}
            onPrescribe={() => setIsPrescriptionPadOpen(true)}
            disabled={isPaused || isPrescribeBusy}
          />
        </>
      ) : null}

      <Dialog open={isDischargeOpen}>
        <DialogContent className="flex max-h-[min(90dvh,720px)] max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-0 shadow-2xl">
          <div
            id="aequan-sim-conclusion"
            className="border-b border-slate-200 bg-white px-6 pb-1 pt-4"
          >
            <div className="flex items-start justify-between gap-3">
              <DialogHeader className="mb-0 min-w-0 space-y-0 text-left">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Documentazione clinica
                </p>
                <DialogTitle className="mt-0.5 text-base font-semibold text-slate-900">
                  Referto di dimissione
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Compila il referto clinico strutturato e conferma la diagnosi.
                </DialogDescription>
                {isAdmin && debugTargetCondition ? (
                  <p className="mt-2 border-l-2 border-slate-300 pl-2 text-[10px] italic leading-snug text-slate-500">
                    <span className="not-italic font-medium text-slate-600">
                      Debug · patologia target ·{" "}
                    </span>
                    {debugTargetCondition}
                  </p>
                ) : null}
              </DialogHeader>
              <button
                type="button"
                onClick={() => setIsDischargeOpen(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Chiudi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="scrollbar-aequan min-h-0 flex-1 space-y-3 overflow-y-auto px-6 pb-5 pt-3 text-sm">
            {gameStatus === "playing" ? (
              <div className="space-y-4">
                {diagnosisCheckError ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
                  >
                    {diagnosisCheckError}
                  </div>
                ) : null}
                <ClinicalDischargeReportPanel
                  sections={reportSections}
                  onChange={setReportSections}
                  onConfirm={confirmDiagnosis}
                  confirmDisabled={false}
                  isAdminExtras={
                    isAdmin ? (
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => setForceAiSurprise((v) => !v)}
                          className={cn(
                            "rounded-md px-2.5 py-1 text-xs font-medium transition",
                            forceAiSurprise
                              ? "bg-slate-800 text-white"
                              : "text-slate-500 hover:bg-slate-100 hover:text-slate-700",
                          )}
                        >
                          {forceAiSurprise ? "Forza imprevisto: ON" : "Forza imprevisto: OFF"}
                        </button>
                      </div>
                    ) : undefined
                  }
                />
              </div>
            ) : null}

            {gameStatus === "checking_diagnosis" ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-slate-700">
                <span className="inline-flex items-center gap-2">
                  <Activity className="h-4 w-4 animate-spin text-[#345884]" />
                  Verifica diagnosi in corso…
                </span>
              </div>
            ) : null}

            {gameStatus === "wrong_diagnosis" ||
            gameStatus === "success" ||
            gameStatus === "complication" ? (
              <div className="space-y-3">
                {gameStatus === "wrong_diagnosis" && !finalDiagnosis.trim() ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-950">
                    Referto inviato senza diagnosi. Puoi chiudere il caso: le omissioni incideranno sulla valutazione clinica e medico-legale.
                  </div>
                ) : null}
                {gameStatus === "wrong_diagnosis" && finalDiagnosis.trim() ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-rose-800">
                    Diagnosi errata. Il trattamento ha peggiorato il quadro.
                  </div>
                ) : null}
                {gameStatus === "success" ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-800">
                    Diagnosi corretta. Puoi generare il report finale.
                  </div>
                ) : null}
                {gameStatus === "complication" ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-900">
                    Diagnosi corretta, ma è comparsa una complicazione improvvisa.
                  </div>
                ) : null}
                <div className="flex justify-end gap-2">
                  {gameStatus === "complication" ? (
                    <Button
                      type="button"
                      size="md"
                      className="rounded-xl bg-[#1E324E] px-4 text-sm text-white hover:bg-[#2A486D]"
                      onClick={async () => {
                        if (isStartingEmergency) return;
                        setIsStartingEmergency(true);
                        try {
                          const sid = await ensureSessionId();
                          if (!sid) return;
                          await fetch("/api/session/complication", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              sessionId: sid,
                              caseId: initialCaseData.id,
                              basePatientPrompt: initialCaseData.patientPrompt,
                              complication: "anaphylaxis",
                            }),
                          });
                          setDebugTargetCondition("Anafilassi / reazione allergica grave");
                          setFinalDiagnosis("");
                          setReportSections({
                            anamnesisObjective: "",
                            diagnosticFindings: "",
                            diagnosisTreatment: "",
                            dischargeNote: "",
                            formalClosure: "",
                          });
                          setGameStatus("playing");
                        } finally {
                          setIsStartingEmergency(false);
                        }
                      }}
                      disabled={isStartingEmergency}
                    >
                      {isStartingEmergency ? "Avvio…" : "Gestisci emergenza"}
                    </Button>
                  ) : gameStatus === "wrong_diagnosis" ? (
                    <>
                      <Button
                        type="button"
                        size="md"
                        variant="outline"
                        className="rounded-xl px-4 text-sm"
                        onClick={resumeAfterWrongDiagnosis}
                      >
                        Riprendi anamnesi / Correggi diagnosi
                      </Button>
                      <Button
                        type="button"
                        size="md"
                        className="rounded-xl bg-[#1E324E] px-4 text-sm text-white hover:bg-[#2A486D]"
                        onClick={() => void generateReportAndNavigate()}
                        disabled={reportLoading}
                      >
                        {reportLoading ? "Generazione…" : "Chiudi e vai al Report"}
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="md"
                      className="rounded-xl bg-[#1E324E] px-4 text-sm text-white hover:bg-[#2A486D]"
                      onClick={() => void generateReportAndNavigate()}
                      disabled={reportLoading}
                    >
                      {reportLoading ? "Generazione…" : "Vai al Report"}
                    </Button>
                  )}
                </div>
                {reportError ? <p className="text-sm text-rose-700">{reportError}</p> : null}
                {reportLoading ? (
                  <ReportGenerationProgress
                    progress={reportProgress}
                    message={reportProgressMessage}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isPatientChartOpen}>
        <DialogContent className="bg-white rounded-3xl">
          <DialogHeader>
            <DialogTitle>Cartella paziente</DialogTitle>
            <DialogDescription>
              {isLaboratoryCase
                ? "Base: anagrafica e quesito clinico della richiesta elettronica. Referto: esami diagnostici e commento di refertazione."
                : "Base: anagrafica e motivo di accesso. Referto: esame obiettivo di sessione ed esami diagnostici con valori dal caso."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-zinc-200/80 bg-zinc-100/70 p-1.5">
            <button
              type="button"
              onClick={() => setPatientChartTab("base")}
              className={
                "rounded-xl border px-3 py-1.5 text-[11px] font-medium transition-colors " +
                (patientChartTab === "base"
                  ? "border-zinc-300 bg-white text-zinc-900 shadow-sm"
                  : "border-transparent text-zinc-600 hover:border-zinc-200/70 hover:bg-white/80")
              }
            >
              Base
            </button>
            <button
              type="button"
              onClick={() => setPatientChartTab("referto")}
              className={
                "rounded-xl border px-3 py-1.5 text-[11px] font-medium transition-colors " +
                (patientChartTab === "referto"
                  ? "border-zinc-300 bg-white text-zinc-900 shadow-sm"
                  : "border-transparent text-zinc-600 hover:border-zinc-200/70 hover:bg-white/80")
              }
            >
              Referto
            </button>
          </div>

          <div className="space-y-4 text-xs min-h-[260px]">
            {patientChartTab === "base" ? (
              <>
                <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/80 px-3 py-2.5">
                  <p className="text-[11px] font-medium text-zinc-700 mb-1">Dati anagrafici</p>
                  <p className="text-sm text-zinc-900">
                    {anonymousPatientHeader({ initials: patient.name, sex: patient.sex, age: patient.age })}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-1">{patient.id}</p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-zinc-700">Sintomo principale</p>
                  <p className="text-sm text-zinc-900">
                    {toPlayerAnamnesisText(patient.mainComplaint) ||
                      (isLaboratoryCase
                        ? "Quesito clinico della richiesta elettronica."
                        : "Motivo di accesso da approfondire con il paziente.")}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-zinc-700">Contesto</p>
                  <p className="text-xs text-zinc-700 whitespace-pre-line">
                    {toPlayerCareSetting(patient.context) ?? "Pronto Soccorso"}
                  </p>
                </div>

              </>
            ) : (
              <div className="space-y-4">
                {isLaboratoryCase ? null : (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-zinc-700">
                    Esame obiettivo (reperti di sessione)
                  </p>
                  {objectiveFindingsRecentFirst.length === 0 ? (
                    <p className="text-[11px] text-zinc-500">
                      Nessun reperto di esame obiettivo ancora registrato.
                    </p>
                  ) : (
                    <ul className="scrollbar-aequan space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                      {objectiveFindingsRecentFirst.map((exam) => (
                        <li
                          key={exam.id}
                          className="rounded-2xl border border-zinc-200/80 bg-white px-3 py-1.5 text-xs"
                        >
                          <p className="font-medium text-zinc-800">{exam.label}</p>
                          <p className="text-zinc-700 mt-0.5">
                            {sanitizeExamFinding(exam.id, exam.finding)}
                            {typeof exam.numericValue === "number" && (
                              <span className="ml-1 text-zinc-500">({exam.numericValue})</span>
                            )}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                )}

                <div className="space-y-1.5 border-t border-zinc-200/80 pt-3">
                  <p className="text-[11px] font-medium text-zinc-700">
                    {isLaboratoryCase
                      ? "Gestione Campione e Refertazione"
                      : "Laboratorio (valori dal caso)"}
                  </p>
                  {selectedExamsBySection.lab.length === 0 ? (
                    <p className="text-[11px] text-zinc-500">
                      Nessun esame di laboratorio richiesto.
                    </p>
                  ) : (
                    <ul className="scrollbar-aequan space-y-2 max-h-[180px] overflow-y-auto pr-1">
                      {selectedExamsBySection.lab.map((exam) => (
                        <li
                          key={exam.id}
                          className="rounded-xl border border-zinc-200/80 bg-white px-2.5 py-2 text-[11px]"
                        >
                          <p className="text-zinc-800 font-medium">{exam.name}</p>
                          <div className="mt-1">
                            <StructuredExamReport state={examReports[exam.id]} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-1.5 border-t border-zinc-200/80 pt-3">
                  <p className="text-[11px] font-medium text-zinc-700">
                    Imaging (valori dal caso)
                  </p>
                  {selectedExamsBySection.imaging.length === 0 ? (
                    <p className="text-[11px] text-zinc-500">
                      Nessun esame di imaging richiesto.
                    </p>
                  ) : (
                    <ul className="scrollbar-aequan space-y-2 max-h-[180px] overflow-y-auto pr-1">
                      {selectedExamsBySection.imaging.map((exam) => (
                        <li
                          key={exam.id}
                          className="rounded-xl border border-zinc-200/80 bg-white px-2.5 py-2 text-[11px]"
                        >
                          <p className="text-zinc-800 font-medium">{exam.name}</p>
                          <div className="mt-1">
                            <StructuredExamReport state={examReports[exam.id]} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-1.5 border-t border-zinc-200/80 pt-3">
                  <p className="text-[11px] font-medium text-zinc-700">
                    Esami strumentali (valori dal caso)
                  </p>
                  {selectedExamsBySection.instrumental.length === 0 ? (
                    <p className="text-[11px] text-zinc-500">
                      Nessun esame strumentale richiesto.
                    </p>
                  ) : (
                    <ul className="scrollbar-aequan space-y-2 max-h-[180px] overflow-y-auto pr-1">
                      {selectedExamsBySection.instrumental.map((exam) => (
                        <li
                          key={exam.id}
                          className="rounded-xl border border-zinc-200/80 bg-white px-2.5 py-2 text-[11px]"
                        >
                          <p className="text-zinc-800 font-medium">{exam.name}</p>
                          <div className="mt-1">
                            <StructuredExamReport state={examReports[exam.id]} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="mt-4">
            <Button
              type="button"
              size="sm"
              className="text-xs"
              onClick={() => setIsPatientChartOpen(false)}
            >
              Chiudi cartella
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {persistReports && !resumeSettled && !disclaimerAccepted ? (
        <div className="fixed inset-0 z-[350] bg-[#1E324E]/40" role="status" aria-live="polite" aria-busy="true">
          <p className="sr-only">Verifica dell&apos;accettazione del disclaimer in corso.</p>
        </div>
      ) : null}

      <Dialog open={!disclaimerAccepted && (!persistReports || resumeSettled)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Disclaimer medico-legale</DialogTitle>
            <DialogDescription>
              <p className="rounded-md border border-amber-400 bg-amber-50 px-3 py-2 font-medium text-amber-950">
                Aequan è una piattaforma di simulazione didattica avanzata. NON è un Dispositivo
                Medico ai sensi del Regolamento UE 2017/745. Non utilizzare per decisioni cliniche su
                pazienti reali.
              </p>
              <p className="mt-3">
                Questa piattaforma è destinata esclusivamente a scopi formativi e di simulazione.
                Le decisioni proposte dall&apos;app, dai modelli di intelligenza artificiale o dai
                contenuti dei casi non sostituiscono in alcun modo il giudizio clinico,
                l&apos;esperienza professionale o le linee guida ufficiali in vigore.
              </p>
              <p className="mt-3">
                Non utilizzare Aequan per prendere decisioni reali su pazienti o situazioni cliniche.
                Qualsiasi uso improprio ricade interamente sotto la responsabilità dell&apos;utente.
              </p>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
            <Link
              href="/dashboard"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Torna al dashboard
            </Link>
            <Button
              type="button"
              size="md"
              variant="primary"
              className="h-11 min-w-[12rem] rounded-xl"
              disabled={disclaimerBusy || (persistReports && !resumeSettled)}
              onClick={() => {
                void acceptMedicalDisclaimer();
              }}
            >
              {disclaimerBusy ? (
                <>
                  <Spinner className="text-white" />
                  Registrazione…
                </>
              ) : (
                "Accetto e desidero procedere"
              )}
            </Button>
          </DialogFooter>
          {disclaimerError ? (
            <p className="px-1 text-xs text-rose-700" role="alert">
              {disclaimerError}
            </p>
          ) : null}
        </DialogContent>
      </Dialog>

      <PrescriptionPad
        open={isPrescriptionPadOpen}
        onClose={() => {
          if (isPrescribeBusy) return;
          setIsPrescriptionPadOpen(false);
        }}
        onConfirm={confirmPrescription}
        busy={isPrescribeBusy}
        alreadyPrescribedIds={prescribedMedications.map((rx) => rx.id)}
        heading={isLaboratoryCase ? "Gestione Campione e Refertazione" : undefined}
        headingDescription={
          isLaboratoryCase
            ? "Verifica del campione, esami riflessi e commento interpretativo"
            : undefined
        }
      />

      <SessionRecapDialog open={isRecapOpen} onClose={() => setIsRecapOpen(false)} load={loadRecap} />

      <Dialog open={isHelpOpen}>
        <DialogContent className="max-w-lg overflow-hidden bg-white p-0">
          <div className="border-b border-slate-100 bg-gradient-to-b from-[#F5F8FC] to-white px-5 pb-4 pt-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#345884]/10 text-[#345884]">
                <HelpCircle className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <DialogHeader className="mb-0 min-w-0 space-y-1 text-left">
                <DialogTitle className="text-base text-[#1E324E]">
                  Aiuto / Richiesta consulto
                </DialogTitle>
                <DialogDescription className="text-[12px] leading-relaxed text-slate-500">
                  Supporto disponibile su tua iniziativa. Questa richiesta viene registrata nella
                  sessione ({helpRequestCount}{" "}
                  {helpRequestCount === 1 ? "volta" : "volte"}) per il tracciamento
                  dell&apos;autonomia clinica nel report — senza interrompere la simulazione.
                </DialogDescription>
              </DialogHeader>
            </div>
          </div>

          <div className="space-y-3 px-5 py-4">
            <p className="text-sm leading-relaxed text-slate-600">
              {isLaboratoryCase
                ? "Il consulto resta sul quesito di laboratorio di questo caso. La richiesta è già annotata e non cambia i parametri della sessione."
                : "Il consulto resta sul caso in corso. La richiesta è già annotata e non cambia dialogo, esami o terapie."}
            </p>
            <button
              type="button"
              onClick={() => {
                markUserActivity();
                setIsHelpOpen(false);
                setTutorialOpen(true);
              }}
              className="text-xs font-medium text-[#345884] underline-offset-2 hover:underline"
            >
              Apri guida interfaccia
            </button>
          </div>

          <DialogFooter className="gap-2 border-t border-slate-100 bg-slate-50/50 px-5 py-3.5 sm:justify-end">
            <Button
              type="button"
              size="sm"
              className="rounded-xl bg-[#1E324E] hover:bg-[#345884]"
              onClick={() => setIsHelpOpen(false)}
            >
              Continua la simulazione
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SimulatorTutorialModal
        open={tutorialOpen}
        onClose={closeSimulatorTutorial}
        variant={isLabWorkbench ? "laboratory" : "clinical"}
      />
    </div>
  );
}

/** Strip leaked speaker labels ([assistant], assistant:, [PAZIENTE], …) from chat text. */
function stripChatRolePrefix(raw: string): string {
  let text = raw.trim();
  for (let i = 0; i < 3; i += 1) {
    const next = text
      .replace(
        /^\s*\[(?:assistant|user|system|function|data|tool|paziente|medico|patient|doctor)\]\s*:?\s*/i,
        "",
      )
      .replace(/^\s*(?:assistant|user|system|paziente|medico|patient|doctor)\s*:\s*/i, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  return text;
}

function getChatMessageText(message: ChatMessageLike): string {
  let extracted = "";
  if (typeof message.content === "string" && message.content.trim()) {
    extracted = message.content;
  } else if (Array.isArray(message.content)) {
    extracted = message.content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && typeof part.text === "string") return part.text;
        return "";
      })
      .join("");
  } else if (Array.isArray(message.parts)) {
    extracted = message.parts
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("");
  }
  return stripChatRolePrefix(extracted);
}

type HistoryChatProps = {
  messages: {
    id: string;
    role: "user" | "assistant" | "system" | "function" | "data" | "tool";
    content?: string | Array<{ type?: string; text?: string } | string>;
    parts?: Array<{ type?: string; text?: string }>;
  }[];
  input: string;
  onInputChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  isLoading: boolean;
  /** Streaming / network failure from useChat. */
  chatError?: Error | undefined;
  /** Status-aware banner copy for the last `/api/chat` failure. */
  chatFailure?: ChatErrorPresentation | null;
  /** Re-send last message after stream failure. */
  onRetryChat?: () => void;
  /** Drop an incoherent session and start a new one for this case. */
  onStartNewSession?: () => void;
  /** Request informed consent module (user-initiated). */
  onRequestConsent?: () => void;
  consentRequested?: boolean;
  consentBusy?: boolean;
  /** Open the Ricettario (Medication formulary). */
  onOpenPrescriptionPad?: () => void;
  prescriptionBusy?: boolean;
  /** Bound height for embedded Prassi grid — avoids fixed 460px blowing layout. */
  compact?: boolean;
  /** Stretch to fill the parent container height instead of a fixed px height. */
  fill?: boolean;
  disabled?: boolean;
  /** Clinician user turns already sent in this simulation. */
  userTurnCount?: number;
  /** Soft-stop budget (must match the chat gate). */
  maxTurns?: number;
  /** Laboratory module: relabel the chat and hide the direct patient interview. */
  laboratoryMode?: boolean;
};

function HistoryChat({
  messages,
  input,
  onInputChange,
  onSubmit,
  isLoading,
  chatError,
  chatFailure,
  onRetryChat,
  onStartNewSession,
  onRequestConsent,
  consentRequested = false,
  consentBusy = false,
  onOpenPrescriptionPad,
  prescriptionBusy = false,
  compact = false,
  fill = false,
  disabled = false,
  userTurnCount = 0,
  maxTurns = PATIENT_MAX_TURNS,
  laboratoryMode = false,
}: HistoryChatProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const atTurnLimit = userTurnCount >= maxTurns;
  const isAnamnesisComplete =
    atTurnLimit || /anamnesi completata/i.test(chatError?.message ?? "");
  const chatFailureView = chatError
    ? chatFailure?.status != null || chatFailure?.code
      ? chatFailure
      : mapChatError({ body: chatError.message, message: chatError.message })
    : null;
  const chatTechnicalCode = chatFailureView
    ? formatChatErrorCode({
        status:
          chatFailureView.status ??
          (chatFailureView.kind === "forbidden_case" ? 403 : null),
        code:
          chatFailureView.code ??
          (chatFailureView.kind === "forbidden_case" ? "FORBIDDEN_CASE" : null),
      })
    : null;

  const messageText = (message: HistoryChatProps["messages"][number]): string =>
    getChatMessageText(message);

  const visibleMessages = messages.filter((m) => {
    if (m.role !== "user" && m.role !== "assistant") return false;
    return !isHiddenSystemActionLog(messageText(m));
  });

  const scrollAnchor = visibleMessages
    .map((message) => messageText(message))
    .join("\u0000");

  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [scrollAnchor, isLoading]);

  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden",
        fill
          ? "h-full"
          : compact
            ? "h-[min(420px,52vh)] min-h-[280px] rounded-xl border border-slate-100 bg-white p-4 shadow-sm"
            : "h-[460px] rounded-xl border border-slate-100 bg-white p-4 shadow-sm",
      )}
    >
      {!fill ? <AiTransparencyBadge variant="workspace" className="shrink-0" /> : null}
      <div
        ref={scrollRef}
        className="scrollbar-aequan min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden pr-1.5"
        onWheel={(event) => {
          // Some mouse wheels on Arc do not scroll nested containers reliably.
          if (!scrollRef.current) return;
          scrollRef.current.scrollTop += event.deltaY;
        }}
      >
        {visibleMessages.length === 0 &&
          (laboratoryMode ? (
            <div className="mt-14 flex min-h-[160px] flex-col items-center justify-start gap-2.5 px-6 pb-6 pt-2 text-center opacity-70">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E4EAF3] text-[#345884]">
                <TestTube2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800">
                  Richiesta Elettronica / Quesito Clinico
                </p>
                <p className="mx-auto max-w-sm text-xs leading-relaxed text-slate-500">
                  Il colloquio diretto col paziente non è previsto. Annota il quesito clinico e le
                  verifiche sul campione.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-14 flex min-h-[160px] flex-col items-center justify-start gap-2.5 px-6 pb-6 pt-2 text-center opacity-70">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E4EAF3] text-[#345884]">
                <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800">Inizia l&apos;anamnesi</p>
                <p className="mx-auto max-w-sm text-xs leading-relaxed text-slate-500">
                  Fai una domanda aperta al paziente. Esempio: &quot;Mi racconti cosa è successo da
                  quando sono iniziati i sintomi?&quot;
                </p>
              </div>
              <p className="max-w-sm border-l-2 border-[#345884]/30 pl-2.5 text-left text-[11px] leading-relaxed text-slate-500">
                Oppure usa il pulsante{" "}
                <span className="font-medium text-slate-700">Modulo consenso</span> sotto, quando serve
                spiegare una procedura.
              </p>
            </div>
          ))}
        {visibleMessages.map((message) => {
          const isDoctor = message.role === "user";
          const text = messageText(message);
          if (!text) return null;
          const isRx = isDoctor && isPrescriptionTrace(text);
          return (
            <div
              key={message.id}
              className={`flex ${isDoctor ? "justify-end" : "justify-start"}`}
            >
              {isRx ? (
                <div className="flex max-w-[85%] flex-col items-end gap-1">
                  <div className="w-full rounded-2xl rounded-br-md border border-[#345884]/25 bg-[#EEF2F9] p-3.5 text-left shadow-sm">
                    <p className="mb-1 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#345884]">
                      {laboratoryMode ? (
                        <TestTube2 className="h-3 w-3" />
                      ) : (
                        <Pill className="h-3 w-3" />
                      )}
                      {laboratoryMode ? "Gestione Campione e Refertazione" : "Ricettario SSN"}
                    </p>
                    <p className="text-sm font-medium leading-relaxed text-slate-800">{text}</p>
                  </div>
                  <CheckCheck className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Prescrizione registrata" />
                </div>
              ) : isDoctor ? (
                <div className="flex max-w-[78%] flex-col items-end gap-1">
                  <div className="rounded-2xl rounded-br-md bg-[#1E324E] p-4 text-sm font-medium leading-relaxed text-white shadow-sm">
                    {text}
                  </div>
                  <CheckCheck className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Inviato" />
                </div>
              ) : (
                <div className="flex max-w-[78%] items-end gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 ring-2 ring-white shadow-sm">
                    {laboratoryMode ? (
                      <Microscope className="h-4 w-4 text-slate-500" />
                    ) : (
                      <User className="h-4 w-4 text-slate-500" />
                    )}
                  </div>
                  <div className="rounded-2xl rounded-bl-md border border-slate-100 bg-slate-50 p-4 text-sm font-medium leading-relaxed text-slate-800 shadow-sm">
                    {text}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {isLoading ? (
          <div className="flex justify-start">
            <div className="flex max-w-[78%] items-end gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 ring-2 ring-white shadow-sm">
                {laboratoryMode ? (
                  <Microscope className="h-4 w-4 text-slate-500" />
                ) : (
                  <User className="h-4 w-4 text-slate-500" />
                )}
              </div>
              <SkeletonChatBubble />
            </div>
          </div>
        ) : null}
      </div>
      <form ref={formRef} onSubmit={onSubmit} className="mt-1 shrink-0 space-y-1.5">
        {isAnamnesisComplete ? (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-950"
          >
            {laboratoryMode
              ? `Quesito registrato. Hai usato i ${maxTurns} turni: procedi con la gestione del campione e la refertazione.`
              : `Anamnesi completata. Hai usato i ${maxTurns} turni: procedi ora con gli esami di laboratorio/strumentali o con la diagnosi finale.`}
          </div>
        ) : chatError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-900"
          >
            <p className="min-w-0 flex-1 leading-snug">
              {chatFailureView?.message}
            </p>
            {chatTechnicalCode ? (
              <p className="w-full text-[10px] leading-snug text-rose-800/80">{chatTechnicalCode}</p>
            ) : null}
            {chatFailureView?.action === "login" ? (
              <Link
                href="/login"
                className="inline-flex shrink-0 items-center rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-900 hover:bg-rose-100"
              >
                Accedi di nuovo
              </Link>
            ) : chatFailureView?.action === "new_session" &&
              onStartNewSession ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 border-rose-300 bg-white text-xs text-rose-900 hover:bg-rose-100"
                onClick={onStartNewSession}
                disabled={isLoading || disabled}
              >
                Avvia nuova sessione per questo caso
              </Button>
            ) : onRetryChat ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 border-rose-300 bg-white text-xs text-rose-900 hover:bg-rose-100"
                onClick={onRetryChat}
                disabled={isLoading || disabled}
              >
                Riprova invio
              </Button>
            ) : null}
          </div>
        ) : null}
        {onRequestConsent || onOpenPrescriptionPad ? (
          <div className="flex flex-wrap items-center gap-2">
            {onRequestConsent ? (
              <>
                <button
                  type="button"
                  onClick={onRequestConsent}
                  disabled={isLoading || consentBusy || consentRequested || disabled}
                  aria-label={
                    consentRequested ? "Consenso informato già acquisito" : "Raccogli Consenso Informato"
                  }
                  title="Spiega rischi e benefici e acquisisci il consenso prima di procedure invasive"
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition",
                    consentRequested
                      ? "cursor-default border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-[#345884]/25 bg-[#EEF2F9] text-[#345884] hover:bg-[#345884] hover:text-white disabled:opacity-50",
                  )}
                >
                  <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {consentRequested ? "Già acquisito" : "Raccogli Consenso Informato"}
                </button>
                {consentRequested ? (
                  <span
                    role="status"
                    className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-800"
                  >
                    Consenso acquisito
                  </span>
                ) : null}
              </>
            ) : null}
            {onOpenPrescriptionPad && !laboratoryMode ? (
              <button
                type="button"
                data-tour="prescription"
                onClick={onOpenPrescriptionPad}
                disabled={isLoading || prescriptionBusy || disabled}
                aria-label="Apri ricettario SSN"
                title="Prescrivi un farmaco dal prontuario AIFA/SSN"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#345884]/25 bg-[#EEF2F9] px-2.5 py-1.5 text-[11px] font-medium text-[#345884] transition hover:bg-[#345884] hover:text-white disabled:opacity-50"
              >
                <Pill className="h-3.5 w-3.5" strokeWidth={1.75} />
                Ricettario
              </button>
            ) : null}
            {onOpenPrescriptionPad && laboratoryMode ? (
              <button
                type="button"
                data-tour="prescription"
                onClick={onOpenPrescriptionPad}
                disabled={isLoading || prescriptionBusy || disabled}
                aria-label="Apri gestione campione e refertazione"
                title="Gestione del campione e refertazione"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#345884]/25 bg-[#EEF2F9] px-2.5 py-1.5 text-[11px] font-medium text-[#345884] transition hover:bg-[#345884] hover:text-white disabled:opacity-50"
              >
                <TestTube2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Gestione Campione e Refertazione
              </button>
            ) : null}
            <span className="text-[10px] leading-snug text-slate-400 sm:text-[11px]">
              {laboratoryMode
                ? "Consenso sul referto · gestione del campione e refertazione."
                : "Consenso prima delle procedure invasive · Ricettario per la terapia SSN."}
            </span>
          </div>
        ) : null}
        <div
          data-tour="chat"
          className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-1.5 pl-3 transition focus-within:border-[#345884] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#345884]/20"
        >
          <Textarea
            className="min-h-[2.25rem] flex-1 resize-none border-0 bg-transparent p-1.5 text-xs text-slate-800 shadow-none outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
            rows={2}
            placeholder={
              atTurnLimit
                ? `Limite di ${maxTurns} turni raggiunto`
                : disabled
                  ? "Simulazione in pausa"
                  : laboratoryMode
                    ? "Annota il quesito clinico o la verifica sul campione…"
                    : "Scrivi la domanda al paziente…"
            }
            value={input}
            disabled={disabled || atTurnLimit}
            onChange={onInputChange}
            onKeyDown={(event) =>
              handleTextareaEnterSubmit(event, {
                getValue: () => input,
                isDisabled: isLoading || disabled || atTurnLimit,
                onSubmit: () => formRef.current?.requestSubmit(),
              })
            }
          />
          <button
            type="submit"
            disabled={isLoading || disabled || atTurnLimit || !input.trim()}
            aria-label={laboratoryMode ? "Invia annotazione" : "Invia domanda"}
            className="mb-0.5 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#1E324E] px-3.5 text-xs font-semibold text-white transition hover:bg-[#2A486D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#345884]/35 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            {isLoading ? (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white" />
            ) : (
              <Send className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
            )}
            Invia
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5">
          <ClinicalSimulationDisclaimer />
          <p
            className={cn(
              "text-[10px] font-semibold tabular-nums leading-snug sm:text-[11px]",
              atTurnLimit
                ? "text-rose-700"
                : userTurnCount >= maxTurns - 10
                  ? "text-amber-700"
                  : "text-slate-500",
            )}
            aria-label={atTurnLimit ? `Turno ${userTurnCount}. Tetto di sicurezza raggiunto` : `Turno ${userTurnCount}`}
          >
            {atTurnLimit
              ? `Turno ${userTurnCount}`
              : userTurnCount >= maxTurns - 10
                ? `Turno ${userTurnCount} · tetto di sicurezza vicino`
                : `Turno ${userTurnCount}`}
            <span className="ml-2 font-normal text-slate-400">
              <span className="font-medium text-slate-500">Invio</span> invia ·{" "}
              <span className="font-medium text-slate-500">Shift+Invio</span> a capo
            </span>
          </p>
        </div>
      </form>
    </div>
  );
}

function formatElapsedClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

