/**
 * Patient-chat failure mapping and live-session reset.
 * The UI must never render provider error text from `/api/chat`.
 */

export const CHAT_SERVER_TIMEOUT_MS = 45_000;
export const CHAT_CLIENT_TIMEOUT_MS = 55_000;

export type ChatErrorKind =
  | "unauthorized"
  | "forbidden_case"
  | "rate_limited"
  | "bad_request"
  | "internal"
  | "llm"
  | "timeout"
  | "network"
  | "unknown";

export type ChatErrorAction = "retry" | "login" | "new_session";

export type ChatErrorPresentation = {
  kind: ChatErrorKind;
  message: string;
  action: ChatErrorAction;
  status: number | null;
  code: string | null;
};

export type ChatHttpFailure = {
  status: number;
  body: string;
};

const COPY: Record<ChatErrorKind, Omit<ChatErrorPresentation, "status" | "code">> = {
  unauthorized: {
    kind: "unauthorized",
    message: "Sessione scaduta. Accedi di nuovo per continuare la chat.",
    action: "login",
  },
  forbidden_case: {
    kind: "forbidden_case",
    message: "Questa sessione non appartiene a questo caso.",
    action: "new_session",
  },
  rate_limited: {
    kind: "rate_limited",
    message: "Troppi invii. Attendi qualche secondo e riprova.",
    action: "retry",
  },
  bad_request: {
    kind: "bad_request",
    message: "La richiesta della chat non è valida. Ricarica il caso e riprova.",
    action: "retry",
  },
  internal: {
    kind: "internal",
    message: "La chat si è interrotta per un errore del server. Puoi riprovare l'ultimo invio.",
    action: "retry",
  },
  llm: {
    kind: "llm",
    message: "Il servizio AI ha avuto un errore temporaneo. Riprova tra poco.",
    action: "retry",
  },
  timeout: {
    kind: "timeout",
    message: "Chat interrotta (timeout o rete). Puoi riprovare l'ultimo invio.",
    action: "retry",
  },
  network: {
    kind: "network",
    message: "Chat interrotta (timeout o rete). Puoi riprovare l'ultimo invio.",
    action: "retry",
  },
  unknown: {
    kind: "unknown",
    message: "La chat si è interrotta. Puoi riprovare l'ultimo invio.",
    action: "retry",
  },
};

const KNOWN_CODES =
  /\b(UNAUTHORIZED|FORBIDDEN_CASE|FORBIDDEN_SESSION|CHAT_LLM_ERROR|CHAT_TIMEOUT|CHAT_INTERNAL_ERROR|CHAT_BAD_REQUEST|SESSION_OR_CASE_REQUIRED|CHAT_PAYLOAD_TOO_LARGE|CHAT_INPUT_REJECTED)\b/;

export function parseChatErrorBody(raw: string | null | undefined): {
  error?: string;
  code?: string;
} {
  if (!raw) return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as { error?: unknown; code?: unknown };
    if (!parsed || typeof parsed !== "object") return {};
    return {
      error: typeof parsed.error === "string" ? parsed.error : undefined,
      code: typeof parsed.code === "string" ? parsed.code : undefined,
    };
  } catch {
    const codeMatch = trimmed.match(KNOWN_CODES);
    return codeMatch ? { code: codeMatch[1] } : {};
  }
}

function looksLikeTimeout(message: string): boolean {
  return /CHAT_TIMEOUT|timed out|timeout|aborted|AbortError|TimeoutError/i.test(message);
}

function looksLikeNetwork(message: string): boolean {
  return /failed to fetch|networkerror|network request failed|load failed|econnreset|econnrefused/i.test(
    message,
  );
}

function present(
  kind: ChatErrorKind,
  status: number | null,
  code: string | null,
): ChatErrorPresentation {
  return { ...COPY[kind], status, code };
}

function inferCode(status: number | null, code: string): string | null {
  if (code) return code;
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN_CASE";
  if (status === 400) return "CHAT_BAD_REQUEST";
  if (status === 500) return "CHAT_INTERNAL_ERROR";
  if (status === 502) return "CHAT_LLM_ERROR";
  if (status === 504) return "CHAT_TIMEOUT";
  return null;
}

/** Discreet technical suffix. Never includes provider text, secrets, or stacks. */
export function formatChatErrorCode(presentation: {
  status?: number | null;
  code?: string | null;
}): string | null {
  const status = presentation.status ?? null;
  const code = presentation.code?.trim() || null;
  if (status == null && !code) return null;
  if (status != null && code) return `[codice: ${status}/${code}]`;
  if (status != null) return `[codice: ${status}]`;
  return `[codice: ${code}]`;
}

export function mapChatError(input: {
  status?: number | null;
  body?: string | null;
  message?: string | null;
  timeout?: boolean;
  network?: boolean;
}): ChatErrorPresentation {
  const message = input.message ?? "";
  const parsed = parseChatErrorBody(input.body ?? message);
  const status = input.status ?? null;
  const rawCode = parsed.code ?? "";
  const code = inferCode(status, rawCode);

  if (status === 401 || rawCode === "UNAUTHORIZED") {
    return present("unauthorized", status ?? 401, code ?? "UNAUTHORIZED");
  }
  if (rawCode === "FORBIDDEN_CASE" || rawCode === "FORBIDDEN_SESSION") {
    return present("forbidden_case", status ?? 403, rawCode);
  }
  if (status === 429) return present("rate_limited", status, code);
  if (
    status === 400 ||
    rawCode === "CHAT_BAD_REQUEST" ||
    rawCode === "SESSION_OR_CASE_REQUIRED" ||
    rawCode === "CHAT_INPUT_REJECTED"
  ) {
    return present("bad_request", status ?? 400, code ?? "CHAT_BAD_REQUEST");
  }
  if (status === 502 || rawCode === "CHAT_LLM_ERROR") {
    return present("llm", status ?? 502, code ?? "CHAT_LLM_ERROR");
  }
  if (status === 504 || rawCode === "CHAT_TIMEOUT") {
    return present("timeout", status ?? 504, code ?? "CHAT_TIMEOUT");
  }
  if (status === 500 || rawCode === "CHAT_INTERNAL_ERROR") {
    return present("internal", status ?? 500, code ?? "CHAT_INTERNAL_ERROR");
  }
  // A captured HTTP status wins over timeout/network heuristics on the body text.
  if (status != null && status >= 500) {
    return present("internal", status, code ?? "CHAT_INTERNAL_ERROR");
  }
  if (status == null && (input.timeout || looksLikeTimeout(message))) {
    return present("timeout", null, rawCode || "CHAT_TIMEOUT");
  }
  if (status == null && (input.network || looksLikeNetwork(message))) {
    return present("network", null, rawCode || "NETWORK");
  }
  if (status != null && status >= 400) {
    return present("unknown", status, code);
  }
  return present("unknown", status, code);
}

export function isChatTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return typeof error === "string" && looksLikeTimeout(error);
  }
  const record = error as { name?: unknown; message?: unknown; code?: unknown; cause?: unknown };
  if (record.code === "CHAT_TIMEOUT") return true;
  if (record.name === "TimeoutError" || record.name === "AbortError" || record.name === "ChatTimeoutError") {
    return true;
  }
  if (typeof record.message === "string" && looksLikeTimeout(record.message)) return true;
  if (record.cause) return isChatTimeoutError(record.cause);
  return false;
}

export function chatTimeoutError(message = "Patient chat timed out"): Error {
  const error = new Error(JSON.stringify({ error: message, code: "CHAT_TIMEOUT" }));
  error.name = "ChatTimeoutError";
  return error;
}

function mergeAbortSignals(signals: AbortSignal[]): AbortSignal {
  const active = signals.filter(Boolean);
  if (active.length === 1) return active[0];
  if (typeof AbortSignal.any === "function") return AbortSignal.any(active);

  const controller = new AbortController();
  for (const signal of active) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

/**
 * Fetch wrapper for `/api/chat`.
 * A user/SDK abort stays an AbortError so `useChat` can ignore it.
 * Our 55s timeout becomes a normal error so the banner can appear.
 */
export async function fetchChatWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = CHAT_CLIENT_TIMEOUT_MS,
): Promise<Response> {
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const callerSignal = init?.signal ?? undefined;
  const signal = mergeAbortSignals(
    callerSignal ? [callerSignal, timeoutController.signal] : [timeoutController.signal],
  );

  try {
    return await fetch(input, { ...init, signal });
  } catch (error) {
    if (callerSignal?.aborted) throw error;
    if (timeoutController.signal.aborted) throw chatTimeoutError();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Read status and body from a failed `/api/chat` response without consuming it. */
export async function readChatHttpFailure(response: Response): Promise<ChatHttpFailure | null> {
  if (response.ok) return null;
  const body = await response.clone().text().catch(() => "");
  return { status: response.status, body };
}
