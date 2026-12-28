export type BedsideResult = {
  finding: string;
  numericValue: number | null;
  /** Quante volte il comando risulta registrato nella sessione. */
  count?: number;
};

export type BedsideContext = {
  sessionId?: string;
  caseId?: string;
  patientPrompt: string;
  resolveSessionId?: () => Promise<string | null>;
};

function asLiveSessionId(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const id = raw.trim();
  if (!id || id.startsWith("registry_")) return undefined;
  return id;
}

/** Esegue una manovra o un comando di emergenza sul server, che lo registra nella sessione. */
export async function requestBedsideFinding(
  context: BedsideContext,
  id: string,
  label: string,
): Promise<BedsideResult> {
  const { caseId, patientPrompt, resolveSessionId } = context;
  let liveSessionId = asLiveSessionId(context.sessionId);
  if (!liveSessionId && resolveSessionId) {
    liveSessionId = asLiveSessionId(await resolveSessionId());
  }

  // Live session preferred; caseId-only is allowed for offline/registry play.
  if (!liveSessionId && !caseId?.trim()) {
    throw new Error("Sessione non disponibile. Accetta il disclaimer e riprova, oppure riavvia il caso.");
  }

  const res = await fetch("/api/examine", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(liveSessionId ? { sessionId: liveSessionId } : {}),
      caseId,
      examId: id,
      examType: label,
      patientPrompt,
    }),
  });
  const payload = (await res.json().catch(() => null)) as
    | (BedsideResult & { error?: string; code?: string })
    | null;
  if (!res.ok) throw new Error(String(payload?.error || payload?.code || `HTTP ${res.status}`));
  if (!payload?.finding) throw new Error("Risposta esame non valida.");
  return payload;
}
