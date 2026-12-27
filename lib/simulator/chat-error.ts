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
  | "llm"
  | "timeout"
  | "network"
  | "unknown";

export type ChatErrorAction = "retry" | "login" | "new_session";

export type ChatErrorPresentation = {
  kind: ChatErrorKind;
  message: string;
  action: ChatErrorAction;
};

export type ChatHttpFailure = {
  status: number;
  body: string;
};

const COPY: Record<ChatErrorKind, ChatErrorPresentation> = {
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
    const codeMatch = trimmed.match(/\b(UNAUTHORIZED|FORBIDDEN_CASE|CHAT_LLM_ERROR|CHAT_TIMEOUT)\b/);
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
  const code = parsed.code ?? "";

  if (status === 401 || code === "UNAUTHORIZED") return COPY.unauthorized;
  if (code === "FORBIDDEN_CASE") return COPY.forbidden_case;
  if (status === 429) return COPY.rate_limited;
  if (status === 502 || code === "CHAT_LLM_ERROR") return COPY.llm;
  if (status === 504 || code === "CHAT_TIMEOUT" || input.timeout || looksLikeTimeout(message)) {
    return COPY.timeout;
  }
  if (input.network || looksLikeNetwork(message)) return COPY.network;
  if (status != null && status >= 500) return COPY.llm;
  return COPY.unknown;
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
