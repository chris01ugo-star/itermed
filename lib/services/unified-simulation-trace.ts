/**
 * Canonical simulation trace for every evaluator.
 * Persisted session fields win over the closing client payload.
 * The gold diagnosis is used only to set a boolean and is never copied out.
 */

import type { AssessedProcedure, ProcedureRole } from "@/lib/services/procedure-role";
import { clipText } from "@/lib/text/report-text";
import { visibleMedicationName } from "@/lib/medications/dci";

import { examIdSatisfies } from "@/lib/exam-aliases";
import { classifyExamRole, type ExamRole, type ExamRoleRules } from "@/lib/services/exam-role";
import { isEmergencyProcedure } from "@/lib/simulator/emergency-commands";
import type { ConsentStatus } from "@/lib/services/informed-consent-policy";
import type { DiagnosisLevel } from "@/lib/services/semantic-diagnosis-aligner";

export type TraceChatTurn = {
  role: "user" | "assistant" | "system";
  content: string;
};

export type TracePhysicalExam = {
  id: string;
  name: string;
  finding: string;
};

export type TraceDiagnosticExam = {
  id: string;
  name: string;
  costEuro: number;
  summary: string;
  isAbnormal: boolean | null;
  formattedText: string;
  classification: ExamRole;
};

/** Procedura registrata, con il giudizio del server sul suo ruolo nel caso. */
export type TraceProcedure = TracePhysicalExam & { role?: ProcedureRole; reason?: string };

export type TracePrescription = {
  commercialName: string;
  activeIngredient: string;
  route: string;
  posology: string;
  price: number;
  valid: boolean;
};

export type TraceStressEvent = {
  atMinute: number;
  stress: number;
  delta: number;
  reason: string;
  category: string;
};

export type UnifiedSimulationTrace = {
  transcript: string;
  physicalExams: TracePhysicalExam[];
  /** Procedure dei pannelli "Emergenza" e "Procedure e attivazioni". */
  emergencyActions: TraceProcedure[];
  diagnosticExams: TraceDiagnosticExam[];
  omittedIndicatedExams: string[];
  prescriptions: TracePrescription[];
  informedConsent: { collected: boolean; status: ConsentStatus | null; evidence: string };
  dischargeNote: { text: string; valid: boolean };
  diagnosis: {
    entered: string;
    failedAttempts: number;
    /** Solo EXACT_OR_SYNONYM. `null` se la diagnosi non è stata giudicata. */
    matchesReference: boolean | null;
    verdict: DiagnosisLevel | null;
    verdictRationale: string;
  };
  patientCondition: string;
  timing: { elapsedMinutes: number | null; timeLimitMinutes: number | null };
  stress: {
    initialStress: number | null;
    finalStress: number | null;
    peakStress: number | null;
    timeline: TraceStressEvent[];
  };
};

export type ClinicalMatrix = {
  physicalExams: {
    performed: TracePhysicalExam[];
    omittedKey: string[];
  };
  procedures: TraceProcedure[];
  diagnosticExams: {
    requested: TraceDiagnosticExam[];
    omittedIndicated: string[];
  };
  therapies: {
    prescribed: TracePrescription[];
    omittedIndicated: string[];
  };
  stressSummary: UnifiedSimulationTrace["stress"] & { empathyImpact: string };
};

export const DISCHARGE_MIN_CHARS = 15;

function clean(value: unknown, max = 400): string {
  if (typeof value !== "string") return "";
  return clipText(value.replace(/\s+/g, " "), max);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function formatTraceTranscript(chat: TraceChatTurn[]): string {
  return chat
    .filter((turn) => turn.role === "user" || turn.role === "assistant")
    .map((turn) => {
      const speaker = turn.role === "user" ? "[MEDICO]" : "[PAZIENTE]";
      return `${speaker} ${clean(turn.content, 1500)}`;
    })
    .filter((line) => line.length > speakerMin())
    .join("\n");
}

function speakerMin(): number {
  return "[MEDICO] ".length;
}

function readOverrides(
  raw: unknown,
): Map<string, { summary: string; isAbnormal: boolean | null; formattedText: string }> {
  const map = new Map<string, { summary: string; isAbnormal: boolean | null; formattedText: string }>();
  const record = asRecord(raw);
  if (!record) return map;
  for (const [id, value] of Object.entries(record)) {
    const row = asRecord(value);
    if (!row) continue;
    const summary = clean(row.summary, 360);
    const formatted = clean(row.formattedText, 360);
    map.set(id, {
      summary,
      isAbnormal: typeof row.isAbnormal === "boolean" ? row.isAbnormal : null,
      formattedText: formatted || summary,
    });
  }
  return map;
}

function readTimeline(raw: unknown): TraceStressEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: TraceStressEvent[] = [];
  for (const row of raw) {
    const item = asRecord(row);
    if (!item) continue;
    const stress = Number(item.stress);
    if (!Number.isFinite(stress)) continue;
    events.push({
      atMinute: Number.isFinite(Number(item.atMinute)) ? Number(item.atMinute) : 0,
      stress: Math.max(0, Math.min(100, Math.round(stress))),
      delta: Number.isFinite(Number(item.delta)) ? Number(item.delta) : 0,
      reason: clean(item.reason, 180),
      category: clean(item.category, 40) || "communication",
    });
  }
  return events.slice(-40);
}

function norm(id: string): string {
  return id.trim().toLowerCase().replace(/_/g, "-");
}

export function buildUnifiedSimulationTrace(input: {
  chatHistory: TraceChatTurn[];
  physicalExams?: TracePhysicalExam[] | null;
  requestedExamIds?: string[] | null;
  exams?: Array<{ id?: string; name?: string; cost?: number }> | null;
  examOverrides?: unknown;
  /** Le stesse regole usate da appropriatezza ed economia. */
  examRules?: ExamRoleRules | null;
  /** Ruolo di ogni procedura registrata (`assessProcedures`). */
  procedures?: readonly AssessedProcedure[] | null;
  prescriptions?: Array<{
    commercialName?: string;
    activeIngredient?: string;
    route?: string;
    posology?: string;
    price?: number;
  }> | null;
  informedConsent?: boolean;
  consentEvidence?: string | null;
  dischargeNote?: string | null;
  diagnosisEntered?: string | null;
  failedDiagnosisAttempts?: number | null;
  diagnosisVerdict?: { level: DiagnosisLevel | null; rationale: string } | null;
  consentStatus?: ConsentStatus | null;
  patientCondition?: string | null;
  elapsedMinutes?: number | null;
  timeLimitMinutes?: number | null;
  initialStress?: number | null;
  finalStress?: number | null;
  stressTimeline?: unknown;
}): UnifiedSimulationTrace {
  const rules = input.examRules ?? { indicated: [], acceptable: [], inappropriate: [], fatal: [] };
  const indicated = new Set(rules.indicated.map(norm));
  const overrides = readOverrides(input.examOverrides);
  const catalog = new Map(
    (input.exams ?? [])
      .filter((exam) => exam.id)
      .map((exam) => [norm(String(exam.id)), exam] as const),
  );

  const requestedIds = [...new Set((input.requestedExamIds ?? []).map((id) => id.trim()).filter(Boolean))];
  const diagnosticExams: TraceDiagnosticExam[] = requestedIds.map((id) => {
    const key = norm(id);
    const exam = catalog.get(key);
    const report = overrides.get(id) ?? overrides.get(key);
    return {
      id,
      name: clean(exam?.name, 160) || id,
      costEuro: Number.isFinite(Number(exam?.cost)) ? Number(exam?.cost) : 0,
      summary: report?.summary ?? "",
      isAbnormal: report?.isAbnormal ?? null,
      formattedText: report?.formattedText ?? "",
      classification: classifyExamRole(id, rules),
    };
  });

  const requestedKeys = new Set(requestedIds.map(norm));
  const performedKeys = [...requestedKeys, ...(input.physicalExams ?? []).map((exam) => norm(exam.id))];
  const omittedIndicatedExams = [...indicated].filter(
    (id) => !performedKeys.some((performed) => examIdSatisfies(performed, id)),
  );

  const bedside = (input.physicalExams ?? [])
    .map((exam) => ({
      id: clean(exam.id, 80),
      name: clean(exam.name, 160) || clean(exam.id, 80),
      finding: clean(exam.finding, 400),
    }))
    .filter((exam) => exam.id);
  const physicalExams = bedside.filter((exam) => !isEmergencyProcedure(exam.id));
  const emergencyActions: TraceProcedure[] = bedside
    .filter((exam) => isEmergencyProcedure(exam.id))
    .map((exam) => {
      const judged = input.procedures?.find((item) => item.id === norm(exam.id));
      return judged ? { ...exam, role: judged.role, reason: judged.reason } : exam;
    });

  const prescriptions: TracePrescription[] = (input.prescriptions ?? [])
    .map((rx) => {
      const dci = visibleMedicationName(rx.commercialName, rx.activeIngredient);
      return {
        commercialName: clean(dci, 120),
        activeIngredient: clean(dci, 120),
        route: clean(rx.route, 40),
        posology: clean(rx.posology, 120),
        price: Number.isFinite(Number(rx.price)) ? Number(rx.price) : 0,
        valid: Boolean(clean(dci, 120) && clean(rx.posology, 120) && clean(rx.route, 40)),
      };
    })
    .filter((rx) => rx.commercialName);

  const discharge = clean(input.dischargeNote, 4000);
  const entered = clean(input.diagnosisEntered, 400);
  const verdict = input.diagnosisVerdict?.level ?? null;
  const timeline = readTimeline(input.stressTimeline);
  const stresses = timeline.map((event) => event.stress);
  const finalStress =
    input.finalStress == null || !Number.isFinite(input.finalStress)
      ? stresses.length > 0
        ? stresses[stresses.length - 1]
        : null
      : Math.round(input.finalStress);
  const initialStress =
    input.initialStress == null || !Number.isFinite(input.initialStress)
      ? stresses.length > 0
        ? stresses[0]
        : null
      : Math.round(input.initialStress);

  return {
    transcript: formatTraceTranscript(input.chatHistory),
    physicalExams,
    emergencyActions,
    diagnosticExams,
    omittedIndicatedExams,
    prescriptions,
    informedConsent: {
      collected: input.informedConsent === true,
      status: input.consentStatus ?? null,
      evidence: clean(input.consentEvidence, 240) || (input.informedConsent ? "Modulo di consenso registrato." : "Consenso non registrato."),
    },
    dischargeNote: {
      text: discharge,
      valid: discharge.length >= DISCHARGE_MIN_CHARS,
    },
    diagnosis: {
      entered,
      failedAttempts: Math.max(0, Math.floor(Number(input.failedDiagnosisAttempts) || 0)),
      matchesReference: verdict == null ? null : verdict === "EXACT_OR_SYNONYM",
      verdict,
      verdictRationale: clean(input.diagnosisVerdict?.rationale, 300),
    },
    patientCondition: clean(input.patientCondition, 240),
    timing: {
      elapsedMinutes:
        input.elapsedMinutes == null || !Number.isFinite(input.elapsedMinutes)
          ? null
          : Math.max(0, Math.round(input.elapsedMinutes)),
      timeLimitMinutes:
        input.timeLimitMinutes == null || !Number.isFinite(input.timeLimitMinutes)
          ? null
          : Math.max(0, Math.round(input.timeLimitMinutes)),
    },
    stress: {
      initialStress,
      finalStress,
      peakStress: stresses.length > 0 ? Math.max(...stresses) : finalStress,
      timeline,
    },
  };
}

/** Spazio della traccia nel prompt. I fatti strutturati entrano sempre: si accorcia solo il dialogo. */
export const TRACE_PROMPT_MAX_CHARS = 24_000;

function fitTranscript(transcript: string, room: number): string {
  if (transcript.length <= room) return transcript;
  if (room < 400) return "(dialogo omesso per spazio)";
  const half = Math.floor((room - 60) / 2);
  return `${transcript.slice(0, half)}\n[… parte centrale del dialogo omessa …]\n${transcript.slice(-half)}`;
}

const PROCEDURE_ROLES: readonly ProcedureRole[] = ["controindicata", "non indicata", "facoltativa", "indicata"];

/** Una riga per ruolo: ogni procedura eseguita, con il motivo se è controindicata. */
function procedureSummary(items: readonly TraceProcedure[]): string[] {
  return PROCEDURE_ROLES.flatMap((role) => {
    const names = items
      .filter((item) => item.role === role)
      .map((item) => (role === "controindicata" && item.reason ? `${item.name} (${item.reason})` : item.name));
    return names.length > 0 ? [`PROCEDURE ESEGUITE, GIUDIZIO DEL SERVER "${role.toUpperCase()}": ${names.join("; ")}`] : [];
  });
}

export function formatUnifiedTraceForPrompt(
  trace: UnifiedSimulationTrace,
  options: { includeTranscript?: boolean; maxChars?: number } = {},
): string {
  const exams = trace.diagnosticExams
    .map((exam) => {
      const flag = exam.isAbnormal == null ? "" : exam.isAbnormal ? " alterato" : " nei limiti";
      const report = exam.summary || exam.formattedText || "referto non disponibile";
      return `- ${exam.name} (${exam.classification}${flag}): ${report}`;
    })
    .join("\n");
  const maneuvers = trace.physicalExams
    .map((exam) => `- ${exam.name}: ${exam.finding || "reperto non descritto"}`)
    .join("\n");
  const procedures = trace.emergencyActions
    .map((item) => `- ${item.name}${item.role ? ` [${item.role.toUpperCase()}]` : ""}: ${item.finding}`)
    .join("\n");
  const drugs = trace.prescriptions
    .map((rx) => `- ${rx.commercialName} via ${rx.route}, ${rx.posology}, SSN ${rx.price.toFixed(2)}€`)
    .join("\n");
  const verdict = trace.diagnosis.verdict
    ? `${trace.diagnosis.verdict}${trace.diagnosis.verdictRationale ? ` — ${trace.diagnosis.verdictRationale}` : ""}`
    : "non disponibile";
  const facts = [
    `PAZIENTE: ${trace.patientCondition || "cosciente e in grado di comunicare"}`,
    // In testa e in righe brevi: se lo spazio finisce, gli audit accorciano la parte centrale dei fatti.
    ...procedureSummary(trace.emergencyActions),
    `DIAGNOSI FINALE INSERITA: ${trace.diagnosis.entered || "(assente)"}`,
    `VERDETTO SULLA DIAGNOSI (server): ${verdict}`,
    `TENTATIVI DI DIAGNOSI ERRATI: ${trace.diagnosis.failedAttempts}`,
    `CONSENSO: ${trace.informedConsent.collected ? "raccolto con il modulo" : "modulo non raccolto"}${trace.informedConsent.status ? ` (${trace.informedConsent.status})` : ""}. ${trace.informedConsent.evidence}`,
    `TEMPO: ${trace.timing.elapsedMinutes ?? "n.d."} min / limite ${trace.timing.timeLimitMinutes ?? "n.d."}`,
    `STRESS: iniziale ${trace.stress.initialStress ?? "n.d."}, finale ${trace.stress.finalStress ?? "n.d."}, picco ${trace.stress.peakStress ?? "n.d."}`,
    "PRESCRIZIONI",
    drugs || "Nessun farmaco prescritto.",
    "ESAMI E REFERTI",
    exams || "Nessun esame richiesto.",
    `ESAMI INDICATI NON RICHIESTI: ${trace.omittedIndicatedExams.join(", ") || "nessuno"}`,
    "ESAME OBIETTIVO",
    maneuvers || "Nessuna manovra registrata.",
    "PROCEDURE DI EMERGENZA E ATTIVAZIONI (registro del server)",
    procedures || "Nessuna procedura registrata.",
    "DIARIO DI DIMISSIONE",
    trace.dischargeNote.valid ? trace.dischargeNote.text : "Diario assente o più corto di 15 caratteri.",
  ].join("\n");
  if (options.includeTranscript === false) return facts;
  const room = (options.maxChars ?? TRACE_PROMPT_MAX_CHARS) - facts.length - 20;
  return `${facts}\nTRASCRIZIONE\n${fitTranscript(trace.transcript, room) || "Nessun dialogo persistito."}`;
}

export function buildClinicalMatrix(
  trace: UnifiedSimulationTrace,
  options?: { omittedTherapies?: string[]; omittedManeuvers?: string[]; empathyImpact?: string },
): ClinicalMatrix {
  return {
    physicalExams: {
      performed: trace.physicalExams,
      omittedKey: options?.omittedManeuvers ?? [],
    },
    procedures: trace.emergencyActions,
    diagnosticExams: {
      requested: trace.diagnosticExams,
      omittedIndicated: trace.omittedIndicatedExams,
    },
    therapies: {
      prescribed: trace.prescriptions,
      omittedIndicated: options?.omittedTherapies ?? [],
    },
    stressSummary: {
      ...trace.stress,
      empathyImpact:
        options?.empathyImpact ??
        (trace.stress.finalStress != null && trace.stress.finalStress >= 80
          ? "Stress finale ≥ 80: penalità relazionale critica."
          : "Stress sotto la soglia critica: nessuna penalità di crisi."),
    },
  };
}

/** Public referto fields. The reference diagnosis is not part of this view. */
export function toPublicRefertoFields(trace: Record<string, unknown>): {
  scoreWaterfall: unknown;
  clinicalMatrix: unknown;
  guidelineEvidence: unknown;
  helpTelemetry: unknown;
} {
  return {
    scoreWaterfall: trace.scoreWaterfall ?? null,
    clinicalMatrix: trace.clinicalMatrix ?? null,
    guidelineEvidence: trace.guidelineEvidence ?? null,
    helpTelemetry: trace.helpTelemetry ?? null,
  };
}

export function containsCorrectSolutionKey(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsCorrectSolutionKey);
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (key === "correctSolution") return true;
    if (containsCorrectSolutionKey(child)) return true;
  }
  return false;
}
