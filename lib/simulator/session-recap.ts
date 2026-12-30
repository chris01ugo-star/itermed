/**
 * Recap cronologico della simulazione. Unica costruzione per la sessione in corso e per il report.
 * Funzioni pure: leggono campi già presenti in `CaseSession`, `SimulationMilestone` e `rawTrace`.
 * Il Recap non entra nel voto.
 */
import { resolveCanonicalExam } from "@/lib/simulator/exam-canonical-registry";
import {
  EMERGENCY_MILESTONE_SOURCE,
  emergencyActionsFromMilestones,
  emergencyMilestoneKey,
  findEmergencyCommand,
  isEmergencyProcedure,
} from "@/lib/simulator/emergency-commands";
import { isHiddenSystemActionLog, isPrescriptionTrace } from "@/lib/simulator/prescription-trace";
import { clipText } from "@/lib/text/report-text";

/** Righe di `SimulationMilestone` scritte per il Recap. Il motore di valutazione non le legge. */
export const RECAP_SOURCE = "recap_log";
export const RECAP_KEY_PREFIX = "recap:";

export const RECAP_KINDS = [
  "domanda",
  "manovra",
  "pressione",
  "esame",
  "farmaco",
  "procedura",
  "consenso",
  "diagnosi",
  "nota",
  "aiuto",
] as const;
export type RecapKind = (typeof RECAP_KINDS)[number];

export const RECAP_KIND_LABEL: Record<RecapKind, string> = {
  domanda: "Domande",
  manovra: "Manovre",
  pressione: "Pressione arteriosa",
  esame: "Esami e referti",
  farmaco: "Farmaci",
  procedura: "Procedure",
  consenso: "Consenso",
  diagnosi: "Diagnosi",
  nota: "Note",
  aiuto: "Aiuto",
};

export type RecapTone = "ok" | "warn" | "risk";

export type RecapEvent = {
  id: string;
  kind: RecapKind;
  /** ISO. `null` quando la sessione è precedente alla registrazione degli orari. */
  at: string | null;
  title: string;
  detail?: string;
  /** Esito breve: "Alterato", "Diagnosi errata". */
  badge?: { label: string; tone: RecapTone };
  /** Id dell'esame o della manovra, per collegare costi e referti. */
  ref?: string;
  costEuro?: number;
};

export type SessionRecap = {
  version: 1;
  startedAt: string | null;
  closedAt: string | null;
  events: RecapEvent[];
};

export type RecapMilestoneRow = {
  milestoneKey: string;
  label: string;
  category: string;
  source: string;
  evidence: string | null;
  detectedAt: Date | string | null;
};

export type RecapPayload = { ref?: string; text?: string; level?: string | null };

type ExamLike = { id: string; name?: string | null; costEuro?: number | null };
type ReportLike = { summary?: string | null; isAbnormal?: boolean | null };

export type SessionRecapInput = {
  startedAt?: Date | string | null;
  closedAt?: Date | string | null;
  chat?: ReadonlyArray<{ role: string; content: string; createdAt?: string | null }>;
  milestones?: readonly RecapMilestoneRow[];
  requestedExamIds?: readonly string[];
  exams?: readonly ExamLike[];
  /** Referti per id esame. */
  examReports?: Readonly<Record<string, ReportLike | undefined>>;
  prescriptions?: ReadonlyArray<{
    commercialName: string;
    route?: string;
    posology?: string;
    price?: number;
    prescribedAt?: string | null;
  }>;
  /** Manovre inviate alla chiusura: completano le sessioni senza registro. */
  physicalExams?: ReadonlyArray<{ id: string; name: string; finding?: string }>;
  /** Diagnosi giudicata nel report. */
  finalDiagnosis?: { text?: string | null; level?: string | null } | null;
  consentSigned?: boolean;
};

const DETAIL_MAX = 600;

export function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseRecapPayload(evidence: string | null | undefined): RecapPayload {
  if (!evidence) return {};
  try {
    const raw = JSON.parse(evidence) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") return {};
    return {
      ref: typeof raw.ref === "string" ? raw.ref : undefined,
      text: typeof raw.text === "string" ? raw.text : undefined,
      level: typeof raw.level === "string" ? raw.level : undefined,
    };
  } catch {
    return {};
  }
}

function diagnosisBadge(level: string | null | undefined): RecapEvent["badge"] {
  if (level === "EXACT_OR_SYNONYM") return { label: "Diagnosi corretta", tone: "ok" };
  if (level === "PARTIAL_SYNDROMIC") return { label: "Diagnosi parziale", tone: "warn" };
  if (level === "WRONG_OR_EMPTY") return { label: "Diagnosi errata", tone: "risk" };
  return undefined;
}

export function bedsideKind(id: string): "pressione" | "procedura" | "manovra" {
  if (id === "blood-pressure") return "pressione";
  return isEmergencyProcedure(id) ? "procedura" : "manovra";
}

/** Il testo scritto dal medico, senza i registri tecnici delle prescrizioni. */
export function isSpokenTurn(turn: { role: string; content: string }): boolean {
  return (
    (turn.role === "user" || turn.role === "assistant") &&
    turn.content.trim().length > 0 &&
    !isPrescriptionTrace(turn.content) &&
    !isHiddenSystemActionLog(turn.content)
  );
}

function questionEvents(chat: SessionRecapInput["chat"]): RecapEvent[] {
  const events: RecapEvent[] = [];
  let open: RecapEvent | null = null;
  for (const turn of (chat ?? []).filter(isSpokenTurn)) {
    if (turn.role === "user") {
      open = {
        id: `domanda-${events.length}`,
        kind: "domanda",
        at: toIso(turn.createdAt),
        title: clipText(turn.content, DETAIL_MAX),
      };
      events.push(open);
    } else if (open && !open.detail) {
      open.detail = clipText(turn.content, DETAIL_MAX);
    }
  }
  return events;
}

function examEvents(input: SessionRecapInput, logged: ReadonlyMap<string, RecapMilestoneRow>): RecapEvent[] {
  const names = new Map((input.exams ?? []).map((exam) => [exam.id, exam]));
  const requests = (input.milestones ?? []).filter((row) => row.source === "exam_request");
  const ids = [...new Set((input.requestedExamIds ?? []).filter((id) => id.trim()))];
  return ids.map((id) => {
    const own = logged.get(id);
    const request =
      requests.find((row) => row.evidence?.split(" — ")[0]?.trim() === id) ??
      requests.find((row) => row.milestoneKey === resolveCanonicalExam(id)?.milestoneKey);
    const evidenceName = request?.evidence?.startsWith(`${id} — `)
      ? request.evidence.slice(id.length + 3).trim()
      : null;
    const exam = names.get(id);
    const report = input.examReports?.[id];
    return {
      id: `esame-${id}`,
      kind: "esame",
      at: toIso(own?.detectedAt ?? request?.detectedAt),
      title: exam?.name?.trim() || own?.label || evidenceName || id,
      detail: report?.summary?.trim() ? clipText(report.summary, DETAIL_MAX) : undefined,
      badge:
        report?.isAbnormal == null
          ? undefined
          : report.isAbnormal
            ? { label: "Alterato", tone: "risk" }
            : { label: "Nei limiti", tone: "ok" },
      ref: id,
      ...(exam?.costEuro != null && Number.isFinite(Number(exam.costEuro)) ? { costEuro: Number(exam.costEuro) } : {}),
    } satisfies RecapEvent;
  });
}

function diagnosisEvents(rows: readonly RecapMilestoneRow[], input: SessionRecapInput): RecapEvent[] {
  const attempts: RecapEvent[] = rows.map((row) => {
    const payload = parseRecapPayload(row.evidence);
    return {
      id: row.milestoneKey,
      kind: "diagnosi",
      at: toIso(row.detectedAt),
      title: payload.text?.trim() || "Nessuna diagnosi inserita",
      badge: diagnosisBadge(payload.level),
    };
  });
  const verdictRow = (input.milestones ?? []).find((row) => row.source === "server_verdict");
  const verdict = parseRecapPayload(verdictRow?.evidence);
  const text = (input.finalDiagnosis?.text ?? verdict.text ?? "").trim();
  const level = input.finalDiagnosis?.level ?? verdict.level;
  const known = attempts.some((event) => event.title.slice(0, 200) === text.slice(0, 200));
  if (text && !known) {
    attempts.push({
      id: "diagnosi-finale",
      kind: "diagnosi",
      at: toIso(verdictRow?.detectedAt),
      title: text,
      badge: diagnosisBadge(level),
    });
  }
  return attempts;
}

function byTime(left: RecapEvent, right: RecapEvent): number {
  if (left.at === right.at) return 0;
  // Gli eventi senza orario vanno in fondo: non hanno un posto certo nella cronologia.
  if (!left.at) return 1;
  if (!right.at) return -1;
  return left.at < right.at ? -1 : 1;
}

export function buildSessionRecap(input: SessionRecapInput): SessionRecap {
  const milestones = input.milestones ?? [];
  const log = milestones.filter((row) => row.source === RECAP_SOURCE);
  const logged = (kind: RecapKind) => log.filter((row) => row.category === kind);

  const bedside: RecapEvent[] = (["manovra", "pressione", "procedura"] as const).flatMap((kind) =>
    logged(kind).map((row) => {
      const payload = parseRecapPayload(row.evidence);
      return {
        id: row.milestoneKey,
        kind,
        at: toIso(row.detectedAt),
        title: row.label,
        detail: payload.text ? clipText(payload.text, DETAIL_MAX) : undefined,
        ref: payload.ref,
      };
    }),
  );
  const seen = new Set(bedside.map((event) => event.ref));
  for (const id of emergencyActionsFromMilestones(milestones.filter((row) => row.source === EMERGENCY_MILESTONE_SOURCE))) {
    if (seen.has(id)) continue;
    const row = milestones.find((item) => item.milestoneKey === emergencyMilestoneKey(id));
    const times = Number(row?.evidence?.match(/ × (\d+)$/)?.[1]) || 1;
    const command = findEmergencyCommand(id);
    const sent = input.physicalExams?.find((exam) => exam.id === id);
    seen.add(id);
    bedside.push({
      id: `comando-${id}`,
      kind: bedsideKind(id),
      at: toIso(row?.detectedAt),
      title: `${command?.label ?? id}${times > 1 ? ` (${times} volte, orario della prima)` : ""}`,
      detail: sent?.finding || command?.performed,
      ref: id,
    });
  }
  for (const exam of input.physicalExams ?? []) {
    if (!exam.id || seen.has(exam.id)) continue;
    seen.add(exam.id);
    bedside.push({
      id: `manovra-${exam.id}`,
      kind: bedsideKind(exam.id),
      at: null,
      title: exam.name || exam.id,
      detail: exam.finding ? clipText(exam.finding, DETAIL_MAX) : undefined,
      ref: exam.id,
    });
  }

  const examLog = new Map(logged("esame").map((row) => [parseRecapPayload(row.evidence).ref ?? "", row]));

  const drugs: RecapEvent[] = (input.prescriptions ?? []).map((rx, index) => ({
    id: `farmaco-${index}`,
    kind: "farmaco",
    at: toIso(rx.prescribedAt),
    title: rx.commercialName,
    detail: [rx.route ? `Via ${rx.route}` : "", rx.posology ?? ""].filter(Boolean).join(" · ") || undefined,
    ...(Number.isFinite(rx.price) ? { costEuro: rx.price } : {}),
  }));

  const consentRow = milestones.find(
    (row) => row.milestoneKey === "consenso_informato" && row.source === "user_action",
  );
  const consent: RecapEvent[] =
    consentRow || input.consentSigned
      ? [{ id: "consenso", kind: "consenso", at: toIso(consentRow?.detectedAt), title: "Consenso informato raccolto con il modulo" }]
      : [];

  const helpRow = milestones.find((row) => row.milestoneKey === "help_requested");
  const helpCount = Number(helpRow?.evidence) || 1;
  const help: RecapEvent[] = helpRow
    ? [{
        id: "aiuto",
        kind: "aiuto",
        at: toIso(helpRow.detectedAt),
        title: helpCount > 1 ? `Aiuto richiesto ${helpCount} volte (orario della prima)` : "Aiuto richiesto",
      }]
    : [];

  const notes: RecapEvent[] = logged("nota").map((row) => ({
    id: row.milestoneKey,
    kind: "nota",
    at: toIso(row.detectedAt),
    title: parseRecapPayload(row.evidence).text?.trim() || row.label,
  }));

  return {
    version: 1,
    startedAt: toIso(input.startedAt),
    closedAt: toIso(input.closedAt),
    events: [
      ...questionEvents(input.chat),
      ...bedside,
      ...examEvents(input, examLog),
      ...drugs,
      ...consent,
      ...help,
      ...notes,
      ...diagnosisEvents(logged("diagnosi"), input),
    ].sort(byTime),
  };
}

const TONES: readonly string[] = ["ok", "warn", "risk"];

/** Recap salvato in `rawTrace.recap`. `null` per i report precedenti o per dati non validi. */
export function readStoredRecap(raw: unknown): SessionRecap | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.events)) return null;
  const events = record.events.flatMap((item): RecapEvent[] => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const kind = RECAP_KINDS.find((known) => known === row.kind);
    if (!kind || typeof row.title !== "string" || typeof row.id !== "string") return [];
    const badge = row.badge as { label?: unknown; tone?: unknown } | undefined;
    return [{
      id: row.id,
      kind,
      at: typeof row.at === "string" ? toIso(row.at) : null,
      title: row.title,
      ...(typeof row.detail === "string" ? { detail: row.detail } : {}),
      ...(typeof badge?.label === "string" && TONES.includes(String(badge.tone))
        ? { badge: { label: badge.label, tone: badge.tone as RecapTone } }
        : {}),
      ...(typeof row.ref === "string" ? { ref: row.ref } : {}),
      ...(typeof row.costEuro === "number" ? { costEuro: row.costEuro } : {}),
    }];
  });
  return {
    version: 1,
    startedAt: typeof record.startedAt === "string" ? toIso(record.startedAt) : null,
    closedAt: typeof record.closedAt === "string" ? toIso(record.closedAt) : null,
    events,
  };
}
