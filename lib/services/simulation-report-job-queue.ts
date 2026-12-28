import type { SimulationReportJobInput } from "@/lib/services/simulation-report-worker";

/** Tutto ciò che serve per rifare la valutazione, salvato in `rawTrace.jobQueue`. */
export type JobQueuePayload = Omit<SimulationReportJobInput, "reportId" | "userId" | "caseId">;

export function toJobQueuePayload(input: SimulationReportJobInput): JobQueuePayload {
  const { reportId: _reportId, userId: _userId, caseId: _caseId, ...payload } = input;
  return payload;
}

export function buildJobQueueRawTrace(payload: JobQueuePayload) {
  return { jobQueue: payload };
}

export function readJobQueue(rawTrace: unknown): JobQueuePayload | null {
  if (!rawTrace || typeof rawTrace !== "object") return null;
  const queue = (rawTrace as { jobQueue?: unknown }).jobQueue;
  if (!queue || typeof queue !== "object") return null;
  return Array.isArray((queue as JobQueuePayload).evaluationChatHistory) ? (queue as JobQueuePayload) : null;
}
