/**
 * Patient-chat POST body.
 *
 * `useChat` in ai 4.3.19 / @ai-sdk/react 0.0.18 calls
 * `experimental_prepareRequestBody` with `requestBody = chatRequest.options.body`.
 * `append()` does not pass `options`, so the hook `body` (caseId, chart fields)
 * never reaches the wire unless the preparer writes those fields itself.
 */

import { sanitizeLiveSessionId } from "@/lib/simulator/session-id";

export type PatientChatTurn = {
  role: "user" | "assistant" | "system";
  content: string;
};

export type PatientChatRequestInput = {
  caseId: string;
  casePrompt?: string | null;
  patientAge?: string | number | null;
  patientSex?: string | null;
  patientName?: string | null;
  chiefComplaint?: string | null;
  vitalSigns?: unknown;
  abnormalExams?: unknown;
  sessionId?: string | null;
  patientStressBefore?: number | null;
  patientStress?: number | null;
  requestedExamIds?: readonly string[] | null;
  messages: readonly { role: string; content: unknown }[];
};

function normalizeTurns(
  messages: readonly { role: string; content: unknown }[],
): PatientChatTurn[] {
  return messages.map((message) => ({
    role:
      message.role === "assistant" || message.role === "system" || message.role === "user"
        ? message.role
        : "user",
    content: typeof message.content === "string" ? message.content : "",
  }));
}

/** Exact JSON body `POST /api/chat` must receive on every turn, including turn 1. */
export function buildPatientChatRequestBody(input: PatientChatRequestInput): Record<string, unknown> {
  const caseId = input.caseId.trim();
  const sessionId = sanitizeLiveSessionId(input.sessionId);
  return {
    casePrompt: typeof input.casePrompt === "string" ? input.casePrompt : "",
    caseId,
    ...(input.patientAge != null && String(input.patientAge).trim()
      ? { patientAge: input.patientAge }
      : {}),
    ...(input.patientSex ? { patientSex: input.patientSex } : {}),
    patientName: input.patientName ?? "",
    chiefComplaint: input.chiefComplaint ?? "",
    vitalSigns: input.vitalSigns ?? null,
    abnormalExams: input.abnormalExams ?? null,
    ...(sessionId ? { sessionId } : {}),
    patientStressBefore: input.patientStressBefore ?? 0,
    patientStress: input.patientStress ?? 0,
    requestedExamIds: [...(input.requestedExamIds ?? [])],
    messages: normalizeTurns(input.messages),
  };
}
