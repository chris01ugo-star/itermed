/**
 * Sezioni del report costruite dai dati di sessione: durata, referto dello studente, consenso,
 * audit relazionale, referti completi, Recap e trascrizione.
 * Un dato assente in un vecchio report toglie la sua sezione, mai la pagina.
 */
import type { RelationalAuditResult } from "@/lib/services/relational-audit-service";
import type { ConsentStatus } from "@/lib/services/informed-consent-policy";
import { readGeneratedExamReport, type ClinicalExamReport } from "@/lib/simulator/exam-report";
import {
  buildSessionRecap,
  isSpokenTurn,
  readStoredRecap,
  type SessionRecap,
  type SessionRecapInput,
} from "@/lib/simulator/session-recap";

export type ReportAnnexes = {
  elapsedMinutes: number | null;
  timeLimitMinutes: number | null;
  openedAt: string | null;
  closedAt: string | null;
  /** Referto scritto dallo studente, per sezione. */
  writtenReport: Array<{ title: string; text: string }>;
  consent: { status: ConsentStatus; formSigned: boolean; rationale: string; signedAt: string | null } | null;
  relational: RelationalAuditResult | null;
  exams: Array<{ id: string; name: string; report: ClinicalExamReport | null; fallback: string }>;
  recap: SessionRecap;
  transcript: Array<{ role: "user" | "assistant"; content: string }>;
};

type Json = Record<string, unknown>;

function record(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}
function list(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(record) : [];
}
function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
function positive(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

const SECTION_TITLES: Record<string, string> = {
  "ANAMNESI ED ESAME OBIETTIVO ESSENZIALI": "Anamnesi ed esame obiettivo",
  "RISCONTRI DIAGNOSTICI E RAGIONAMENTO CLINICO": "Riscontri diagnostici e ragionamento clinico",
  "DIAGNOSI, TERAPIA E CONDOTTA": "Diagnosi, terapia e condotta",
  "INFORMAZIONE AL PAZIENTE, CONSENSO, FOLLOW-UP E RED FLAGS": "Informazione al paziente, follow-up e red flags",
  "CHIUSURA FORMALE (DATA/ORA E QUALIFICA)": "Chiusura formale",
};

/** Divide il testo di `composeClinicalReport`. Un testo senza intestazioni resta intero. */
export function splitWrittenReport(reportText: string): Array<{ title: string; text: string }> {
  const parts = reportText.split(/^=== (.+?) ===[ \t]*$/m);
  const sections: Array<{ title: string; text: string }> = [];
  if (parts[0]?.trim()) sections.push({ title: "Referto dello studente", text: parts[0].trim() });
  for (let i = 1; i < parts.length; i += 2) {
    const title = parts[i]!.trim();
    const body = parts[i + 1]?.trim() ?? "";
    if (body) sections.push({ title: SECTION_TITLES[title] ?? title, text: body });
  }
  return sections;
}

const CONSENT_STATUSES: readonly ConsentStatus[] = ["VALID", "LATE", "MISSING", "NOT_REQUIRED", "EXEMPT"];

function readRelational(value: unknown): RelationalAuditResult | null {
  const audit = record(value);
  if (audit.status !== "EVALUATED" || !audit.riasMetrics) return null;
  return {
    ...(audit as unknown as RelationalAuditResult),
    careMeasureChecklist: list(audit.careMeasureChecklist) as RelationalAuditResult["careMeasureChecklist"],
    criticalRelationalFlaws: list(audit.criticalRelationalFlaws) as RelationalAuditResult["criticalRelationalFlaws"],
  };
}

/** Dati di `rawTrace` nella forma attesa dal Recap: usati dai report senza cronologia salvata. */
export function recapInputFromTrace(rawTrace: unknown): SessionRecapInput {
  const trace = record(rawTrace);
  const unified = record(trace.unifiedTrace);
  const verdict = record(trace.diagnosisVerdict);
  const exams = list(unified.diagnosticExams).filter((exam) => text(exam.id));
  const consent = record(trace.informedConsent);
  return {
    chat: list(trace.chatHistory).map((turn) => ({ role: text(turn.role), content: text(turn.content) })),
    requestedExamIds: exams.map((exam) => text(exam.id)),
    exams: exams.map((exam) => ({
      id: text(exam.id),
      name: text(exam.name),
      costEuro: typeof exam.costEuro === "number" ? exam.costEuro : null,
    })),
    examReports: Object.fromEntries(
      exams.map((exam) => [
        text(exam.id),
        {
          summary: text(exam.summary) || text(exam.formattedText),
          isAbnormal: typeof exam.isAbnormal === "boolean" ? exam.isAbnormal : null,
        },
      ]),
    ),
    prescriptions: list(trace.medications)
      .filter((rx) => text(rx.commercialName))
      .map((rx) => ({
        commercialName: text(rx.commercialName),
        route: text(rx.route),
        posology: text(rx.posology),
        price: typeof rx.price === "number" ? rx.price : undefined,
        prescribedAt: text(rx.prescribedAt) || null,
      })),
    physicalExams: [...list(unified.physicalExams), ...list(unified.emergencyActions)]
      .filter((exam) => text(exam.id))
      .map((exam) => ({ id: text(exam.id), name: text(exam.name), finding: text(exam.finding) })),
    finalDiagnosis: text(verdict.entered) ? { text: text(verdict.entered), level: text(verdict.level) || null } : null,
    consentSigned: consent.formSigned === true,
  };
}

export function buildReportAnnexes(
  rawTrace: unknown,
  options: {
    openedAt?: Date | null;
    closedAt?: Date | null;
    /** Recap ricostruito dalla sessione, per i report chiusi prima del salvataggio della cronologia. */
    rebuiltRecap?: SessionRecap | null;
  } = {},
): ReportAnnexes {
  const trace = record(rawTrace);
  const unified = record(trace.unifiedTrace);
  const timing = record(unified.timing);
  const recap =
    readStoredRecap(trace.recap) ?? options.rebuiltRecap ?? buildSessionRecap(recapInputFromTrace(rawTrace));
  const consent = record(trace.informedConsent);
  const consentStatus = CONSENT_STATUSES.find((status) => status === consent.status);
  const summary = text(trace.clinicalSummary);

  const reports = new Map(
    Object.values(record(trace.examReports)).flatMap((value) => {
      const report = readGeneratedExamReport(value);
      return report ? [[report.examId, report] as const] : [];
    }),
  );
  const matrixExams = list(unified.diagnosticExams).filter((exam) => text(exam.id));
  const examList = matrixExams.length > 0
    ? matrixExams.map((exam) => ({
        id: text(exam.id),
        name: text(exam.name) || text(exam.id),
        fallback: text(exam.formattedText) || text(exam.summary),
      }))
    : recap.events
        .filter((event) => event.kind === "esame")
        .map((event) => ({ id: event.ref ?? event.id, name: event.title, fallback: event.detail ?? "" }));

  return {
    elapsedMinutes: positive(trace.simulationElapsedMinutes) ?? positive(timing.elapsedMinutes),
    timeLimitMinutes: positive(timing.timeLimitMinutes),
    openedAt: recap.startedAt ?? options.openedAt?.toISOString() ?? null,
    closedAt: recap.closedAt ?? options.closedAt?.toISOString() ?? null,
    // La relazione di dimissione è già in testa al report.
    writtenReport: splitWrittenReport(text(trace.reportText)).filter((section) => section.text !== summary),
    consent: consentStatus
      ? {
          status: consentStatus,
          formSigned: consent.formSigned === true,
          rationale: text(consent.rationale),
          signedAt: recap.events.find((event) => event.kind === "consenso")?.at ?? null,
        }
      : null,
    relational: readRelational(trace.relationalAudit),
    exams: examList.map((exam) => ({ ...exam, report: reports.get(exam.id) ?? null })),
    recap,
    transcript: list(trace.chatHistory).flatMap((turn) => {
      const role = turn.role === "user" || turn.role === "assistant" ? turn.role : null;
      const content = text(turn.content);
      return role && isSpokenTurn({ role, content }) ? [{ role, content }] : [];
    }),
  };
}
