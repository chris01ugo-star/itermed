/**
 * Esegue una simulazione completa sul motore reale, senza database e senza LLM.
 * I punteggi degli audit LLM sono parametri, così un test può provare un audit
 * indulgente, severo o assente sullo stesso comportamento.
 */
import type { ClinicalCase } from "@/lib/data/cases/types";
import { readRoute } from "@/lib/services/posology-parse";
import { getCaseById } from "@/lib/data/cases/registry";
import { dialogueActionIds } from "@/lib/exam-aliases";
import { isEmergencyProcedure } from "@/lib/simulator/emergency-commands";
import { flattenCatalogExams } from "@/lib/exam-catalog-structure";
import { EXAM_DEFAULT_VALUES } from "@/lib/exam-default-values";
import {
  evaluateInteractionTrajectory,
  type ClassifiedDoctorTurn,
  type DoctorIntentCategory,
} from "@/lib/reports/d-rime-engine";
import { resolveCommunicationProfile } from "@/lib/services/case-communication-profile";
import { resolveExpectedDiagnosis } from "@/lib/services/diagnosis-check-service";
import {
  resolveExamBudgetEuro,
  writtenReportForEvaluation,
} from "@/lib/services/evaluation-scoring";
import {
  buildDeterministicEvaluation,
  type AnalyticalEvaluation,
  type ChatMessage,
} from "@/lib/services/evaluation-service";
import {
  CONSENT_ACTION_IDS,
  assessInformedConsent,
} from "@/lib/services/informed-consent-policy";
import {
  classifyDiagnosisDeterministic,
  type DiagnosisLevel,
} from "@/lib/services/semantic-diagnosis-aligner";
import {
  doctorText,
  gradeSimulation,
  type GradingResult,
} from "@/lib/services/simulation-grading";
import { narratedProcedureIds } from "@/lib/services/procedure-evidence";
import { assessProcedures } from "@/lib/services/procedure-role";
import { applyTherapyConditions } from "@/lib/services/therapy-conditions";
import {
  detectMilestonesFromTurn,
  type SessionMilestoneSnapshot,
} from "@/lib/simulator/milestone-tracker";
import { resolveCaseStressProfile } from "@/lib/simulator/patient-stress-engine";
import type { SessionPrescription } from "@/lib/simulator/prescription-trace";

export type SimulatedProfile = {
  caseId: string;
  /** [medico, paziente] */
  chat: Array<[string, string]>;
  intents?: DoctorIntentCategory[][];
  exams: string[];
  maneuvers: string[];
  /** Il modulo di consenso è stato firmato prima degli esami. */
  consentForm: boolean;
  /** `dosageForm` manca quando la formulazione non conta. */
  drugs: Array<{ name: string; posology: string; dosageForm?: string }>;
  diagnosis: string;
  /** Verdetto del classificatore semantico, usato se la regola deterministica non decide. */
  semanticLevel?: DiagnosisLevel;
  report: string;
  dischargeNote?: string;
  failedAttempts?: number;
  stress?: number;
  elapsedMinutes?: number;
  clinicalAudit: number | null;
  legalAudit: number | null;
  analytical?: Partial<AnalyticalEvaluation>;
};

const START = Date.parse("2026-12-01T08:00:00.000Z");
const CATALOG = new Map(flattenCatalogExams().map((exam) => [exam.id, exam]));

export function emptyAnalytical(
  patch: Partial<AnalyticalEvaluation> = {},
): AnalyticalEvaluation {
  return {
    criticalActions: [],
    inappropriateActions: [],
    empathyChecklist: [],
    feedback: {
      strengths: [],
      weaknesses: [],
      clinicalNote: "",
      prescribingNote: "",
      empathyNote: "",
      economyNote: "",
      correctSolution: "",
    },
    evidence: { legalSources: [], protocolSources: [] },
    clinicalDeltaTable: [],
    economicAnalysis: {
      targetBudget: 0,
      actualSpent: 0,
      unnecessaryExpenses: [],
      missedRequiredExams: [],
    },
    coachingFeedback: {
      accuratezza: "",
      economicita: "",
      tutelaLegale: "",
      empatia: "",
    },
    neurologicalRedFlagDetected: false,
    fatalErrors: [],
    ...patch,
  } as AnalyticalEvaluation;
}

/**
 * Via della prescrizione simulata: quella scritta nella posologia, altrimenti quella
 * implicita nella forma farmaceutica. Senza questo, una capsula risulterebbe endovenosa
 * e il motore la segnalerebbe come via pericolosa dove il caso attende la via orale.
 */
function simulatedRoute(
  drug: SimulatedProfile["drugs"][number],
): SessionPrescription["route"] {
  const written = readRoute(drug.posology ?? "");
  const byRoute: Partial<
    Record<NonNullable<typeof written>, SessionPrescription["route"]>
  > = {
    ev: "endovenosa",
    im: "intramuscolare",
    sc: "sottocutanea",
    os: "orale",
    inal: "inalatoria",
    sl: "sublinguale",
    transdermica: "transdermica",
    rettale: "rettale",
    topica: "topica",
  };
  if (written && byRoute[written]) return byRoute[written]!;
  const form = (drug.dosageForm ?? "").toLowerCase();
  if (/capsul|compress|sciroppo|bustina|gocce orali|soluzione orale/.test(form))
    return "orale";
  if (/supposta/.test(form)) return "rettale";
  if (/cerotto|transderm/.test(form)) return "transdermica";
  if (/spray|aerosol|inalator|nebul/.test(form)) return "inalatoria";
  if (/crema|pomata|unguento|collirio/.test(form)) return "topica";
  return "endovenosa";
}

function prescription(
  drug: SimulatedProfile["drugs"][number],
  index: number,
): SessionPrescription {
  return {
    id: `rx-${index}`,
    commercialName: drug.name,
    activeIngredient: drug.name,
    dosageForm: drug.dosageForm ?? "",
    price: 5,
    route: simulatedRoute(drug),
    category: "",
    posology: drug.posology,
    trace: "",
    prescribedAt: new Date(START).toISOString(),
  };
}

function sessionMilestones(
  profile: SimulatedProfile,
): SessionMilestoneSnapshot[] {
  const found = new Map<string, SessionMilestoneSnapshot>();
  const add = (
    items: ReturnType<typeof detectMilestonesFromTurn>,
    minute: number,
  ) => {
    for (const item of items) {
      if (found.has(item.milestoneKey)) continue;
      found.set(item.milestoneKey, {
        ...item,
        evidence: item.evidence ?? null,
        detectedAt: new Date(START + minute * 60_000),
      } as SessionMilestoneSnapshot);
    }
  };
  for (const [doctor] of profile.chat)
    add(detectMilestonesFromTurn({ userMessage: doctor }), 1);
  add(
    detectMilestonesFromTurn({
      requestedExamIds: profile.exams,
      prescribedExams: profile.exams.map((id) => ({
        id,
        name: CATALOG.get(id)?.name ?? id,
      })),
    }),
    3,
  );
  if (profile.consentForm) {
    add(
      [
        {
          milestoneKey: "consenso_informato",
          label: "Consenso",
          category: "legal",
          source: "user_action",
        },
      ],
      2,
    );
  }
  return [...found.values()];
}

export async function simulateProfile(profile: SimulatedProfile): Promise<
  GradingResult & {
    diagnosisLevel: DiagnosisLevel | null;
    clinicalCase: ClinicalCase;
  }
> {
  const clinicalCase = await getCaseById(profile.caseId);
  if (!clinicalCase) throw new Error(`Caso non trovato: ${profile.caseId}`);

  const chatHistory: ChatMessage[] = profile.chat.flatMap(
    ([doctor, patient]) => [
      { role: "user" as const, content: doctor },
      { role: "assistant" as const, content: patient },
    ],
  );
  const classifiedIntents: ClassifiedDoctorTurn[] = profile.chat.map(
    ([doctor], turnIndex) => ({
      turnIndex,
      utteranceExcerpt: doctor,
      intents: (profile.intents?.[turnIndex] ?? []).map((category) => ({
        category,
        confidence: 0.95,
        explanation: "",
      })),
    }),
  );
  const exams = profile.exams.map((id) => ({
    id,
    name: CATALOG.get(id)?.name ?? id,
    cost: EXAM_DEFAULT_VALUES[id]?.price ?? 0,
    timeMinutes: 0,
  }));
  const prescriptions = profile.drugs.map(prescription);
  const milestones = sessionMilestones(profile);
  const narrativeText = [doctorText(chatHistory), profile.report].join("\n");
  const executed = [
    ...profile.exams,
    ...profile.maneuvers,
    ...dialogueActionIds(chatHistory),
  ];
  const communication = resolveCommunicationProfile(clinicalCase);
  const consent = assessInformedConsent({
    milestones,
    executedExamIds: executed,
    communication,
  });
  if (consent.status === "VALID") executed.push(...CONSENT_ACTION_IDS);
  for (const id of narratedProcedureIds(
    clinicalCase.mandatoryExams,
    narrativeText,
  )) {
    if (!executed.includes(id)) executed.push(id);
  }
  const sessionBaseline = applyTherapyConditions(
    clinicalCase.baselineExamFindings,
    {
      executedActionIds: executed,
      narrativeText,
    },
  );

  const expected = resolveExpectedDiagnosis({
    registryDiagnosis: clinicalCase.diagnosis,
    registryCondition: clinicalCase.condition,
    correctSolution: clinicalCase.correctSolution,
  });
  const deterministic = classifyDiagnosisDeterministic(
    profile.diagnosis,
    expected.expected,
  );
  const diagnosisLevel = deterministic?.level ?? profile.semanticLevel ?? null;
  if (diagnosisLevel === null)
    throw new Error(
      "Serve semanticLevel: la regola deterministica non decide.",
    );

  const stress = profile.stress ?? 30;
  const analytical = emptyAnalytical(profile.analytical);
  const evaluation = {
    ...analytical,
    ...buildDeterministicEvaluation(analytical, {
      exams,
      examBudgetEuro: resolveExamBudgetEuro(
        undefined,
        clinicalCase.baselineExamFindings,
      ),
      examCatalog: EXAM_DEFAULT_VALUES,
      sessionMilestones: milestones,
      goldStandardPath: clinicalCase.goldStandardPath,
      chatHistory,
      caseId: clinicalCase.id,
      caseTitle: clinicalCase.title,
      executedActionIds: executed,
      requestedExamIds: profile.exams,
      baselineExamFindings: sessionBaseline,
      prescribedMedications: prescriptions,
      elapsedMinutes: profile.elapsedMinutes ?? 5,
      timeLimitMinutes: clinicalCase.timeLimitMinutes,
      failedDiagnosisAttempts: profile.failedAttempts ?? 0,
      finalPatientStress: stress,
      canGiveHistory: communication.canGiveHistory,
    }),
  };
  const relational =
    chatHistory.length > 0
      ? evaluateInteractionTrajectory(
          chatHistory,
          clinicalCase.patientProfile ?? null,
          null,
          {
            classifiedIntents: profile.intents ? classifiedIntents : null,
            goldStandardPath: clinicalCase.goldStandardPath,
            prescribedMedicationCount: prescriptions.length,
          },
        )
      : null;
  const stressProfile = resolveCaseStressProfile({
    description: clinicalCase.description,
    baselineExamFindings: clinicalCase.baselineExamFindings as Record<
      string,
      unknown
    >,
    goldStandardPath: clinicalCase.goldStandardPath,
  });

  const graded = gradeSimulation({
    evaluation,
    caseContext: {
      mandatoryExams: clinicalCase.mandatoryExams,
      inappropriateExams: clinicalCase.inappropriateExams,
      executedActionIds: executed,
      goldStandardPath: clinicalCase.goldStandardPath,
      baselineExamFindings: sessionBaseline,
      prescribedMedications: prescriptions,
    },
    chatHistory,
    reportText: profile.report,
    writtenReport: writtenReportForEvaluation(profile.report),
    dischargeNote: profile.dischargeNote ?? profile.report,
    diagnosisLevel,
    communication,
    consent,
    physicalExamCount: profile.maneuvers.filter(
      (id) => !isEmergencyProcedure(id),
    ).length,
    procedures: assessProcedures(
      { ...clinicalCase, caseId: clinicalCase.id },
      executed,
    ),
    failedDiagnosisAttempts: profile.failedAttempts ?? 0,
    finalStress: stress,
    clinicalAuditScore: profile.clinicalAudit,
    legalAuditScore: profile.legalAudit,
    relationalScore: relational?.score ?? null,
    classifiedIntents,
    emergency: {
      chatHistory,
      initialPatientStress: stressProfile.initialStress,
      reactivityType: stressProfile.reactivityType,
    },
  });
  return { ...graded, diagnosisLevel, clinicalCase };
}
