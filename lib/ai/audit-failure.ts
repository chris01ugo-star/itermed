/** Causa esatta di una chiamata LLM fallita, per i log e per il report parziale salvato. */

export type AuditFailureReason = "timeout" | "http_error" | "zod_error" | "invalid_json" | "network_error" | "unknown";

export type AuditFailure = {
  reason: AuditFailureReason;
  /** Stato HTTP della risposta OpenAI, se c'è stata. */
  status?: number;
  detail: string;
  retryable: boolean;
};

const DETAIL_MAX = 800;

function errorChain(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    chain.push(current);
    if (typeof current !== "object") break;
    const record = current as { cause?: unknown; lastError?: unknown };
    current = record.cause ?? record.lastError;
  }
  return chain;
}

function readStatus(chain: unknown[]): number | undefined {
  for (const item of chain) {
    if (!item || typeof item !== "object") continue;
    const record = item as { statusCode?: unknown; status?: unknown };
    if (typeof record.statusCode === "number") return record.statusCode;
    if (typeof record.status === "number") return record.status;
  }
  return undefined;
}

function readIssues(chain: unknown[]): unknown[] | undefined {
  for (const item of chain) {
    const issues = item && typeof item === "object" ? (item as { issues?: unknown }).issues : undefined;
    if (Array.isArray(issues)) return issues;
  }
  return undefined;
}

export function classifyAuditFailure(error: unknown): AuditFailure {
  const chain = errorChain(error);
  const message =
    chain
      .map((item) => (item instanceof Error ? `${item.name}: ${item.message}` : ""))
      .filter(Boolean)
      .join(" | ") || String(error);
  const status = readStatus(chain);
  const issues = readIssues(chain);
  const result = (reason: AuditFailureReason, retryable: boolean, extra = ""): AuditFailure => ({
    reason,
    ...(status !== undefined ? { status } : {}),
    detail: `${message} ${extra}`.trim().slice(0, DETAIL_MAX),
    retryable,
  });

  if (status !== undefined && status >= 400) {
    return result("http_error", status === 408 || status === 409 || status === 429 || status >= 500);
  }
  if (/timeout|timed out|abort/i.test(message)) return result("timeout", true);
  if (issues || /zod|TypeValidation/i.test(message)) {
    return result("zod_error", true, issues ? JSON.stringify(issues).slice(0, 500) : "");
  }
  if (/json|could not parse|no object generated/i.test(message)) return result("invalid_json", true);
  if (/fetch failed|econnreset|enotfound|socket hang up|network/i.test(message)) return result("network_error", true);
  return result("unknown", false);
}
