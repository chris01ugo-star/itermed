import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { createLogger } from "@/lib/logger";
import { parseChatHistory } from "@/lib/simulator/persist-chat-turn";
import { parseSessionPrescriptions } from "@/lib/simulator/prescription-trace";
import { generatedReportsFrom } from "@/lib/simulator/session-exam-overrides";
import {
  RECAP_KEY_PREFIX,
  RECAP_SOURCE,
  buildSessionRecap,
  type RecapKind,
  type RecapMilestoneRow,
  type RecapPayload,
  type SessionRecap,
  type SessionRecapInput,
} from "@/lib/simulator/session-recap";

const log = createLogger("session-recap");

/** Tetto di righe per sessione: un client difettoso non riempie la tabella. */
export const RECAP_MAX_ROWS = 400;

export type RecapLogEntry = {
  kind: RecapKind;
  title: string;
  payload?: RecapPayload;
  /** Lo stesso id non si scrive due volte. */
  id?: string;
  at?: Date;
};

/** Aggiunge eventi al registro. Non lancia: il Recap non deve fermare la simulazione. */
export async function appendRecapEntries(sessionId: string, entries: readonly RecapLogEntry[]): Promise<boolean> {
  if (entries.length === 0) return true;
  try {
    const stored = await prisma.simulationMilestone.count({ where: { sessionId, source: RECAP_SOURCE } });
    const room = Math.max(0, RECAP_MAX_ROWS - stored);
    if (room === 0) return true;
    await prisma.simulationMilestone.createMany({
      data: entries.slice(0, room).map((entry) => ({
        sessionId,
        milestoneKey: `${RECAP_KEY_PREFIX}${entry.kind}:${entry.id ?? randomUUID()}`,
        label: entry.title.slice(0, 240),
        category: entry.kind,
        source: RECAP_SOURCE,
        evidence: JSON.stringify(entry.payload ?? {}),
        ...(entry.at ? { detectedAt: entry.at } : {}),
      })),
      skipDuplicates: true,
    });
    return true;
  } catch (error) {
    log.warn("recap entries not saved", {
      sessionId,
      count: entries.length,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

const recapSessionSelect = {
  createdAt: true,
  chatHistory: true,
  requestedExamIds: true,
  examOverrides: true,
  prescribedMedications: true,
  milestones: {
    orderBy: { detectedAt: "asc" },
    select: { milestoneKey: true, label: true, category: true, source: true, evidence: true, detectedAt: true },
  },
} satisfies Prisma.CaseSessionSelect;

export type RecapSource = {
  recap: SessionRecap;
  chat: Array<{ role: "user" | "assistant"; content: string; createdAt: string }>;
  examReports: ReturnType<typeof generatedReportsFrom>;
};

/** Legge la sessione e costruisce il Recap. `null` se la sessione non esiste più. */
export async function loadSessionRecap(
  sessionId: string,
  extra: Pick<SessionRecapInput, "closedAt" | "exams" | "physicalExams" | "finalDiagnosis"> = {},
): Promise<RecapSource | null> {
  const row = await prisma.caseSession.findUnique({ where: { id: sessionId }, select: recapSessionSelect });
  if (!row) return null;
  const chat = parseChatHistory(row.chatHistory);
  const examReports = generatedReportsFrom(row.examOverrides);
  const milestones: RecapMilestoneRow[] = Array.isArray(row.milestones) ? row.milestones : [];
  return {
    chat,
    examReports,
    recap: buildSessionRecap({
      ...extra,
      startedAt: row.createdAt,
      chat,
      milestones,
      requestedExamIds: row.requestedExamIds ?? [],
      examReports: Object.fromEntries(Object.values(examReports).map((report) => [report.examId, report])),
      prescriptions: parseSessionPrescriptions(row.prescribedMedications),
    }),
  };
}
