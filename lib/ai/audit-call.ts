import { createLogger } from "@/lib/logger";
import { withOpenAIRetry } from "@/lib/ai/openai-retry";

const log = createLogger("audit-call");

/** Tempo massimo per tentativo. Gli audit girano in parallelo dentro i 300 s della funzione. */
export const AUDIT_TIMEOUT_MS = {
  diagnosis: 20_000,
  /** Due tentativi: 150 s in tutto, in parallelo agli altri audit. */
  legal: 75_000,
  clinical: 60_000,
  economic: 45_000,
  relational: 45_000,
  intents: 40_000,
  evaluation: 70_000,
  rag: 60_000,
} as const;

export type AuditName = keyof typeof AUDIT_TIMEOUT_MS;

export const AUDIT_MAX_ATTEMPTS = 2;

export class AuditTimeoutError extends Error {
  constructor(audit: AuditName, timeoutMs: number) {
    super(`${audit} audit timeout after ${timeoutMs} ms`);
    this.name = "AuditTimeoutError";
  }
}

function isInvalidOutput(error: unknown): boolean {
  const name = error instanceof Error ? error.name : "";
  return /NoObjectGenerated|TypeValidation|JSONParse|ZodError/i.test(name);
}

/**
 * Chiamata LLM con timeout esplicito e un nuovo tentativo su timeout, errore di rete,
 * rate limit o risposta non valida. `fn` deve passare il segnale e usare `maxRetries: 0`.
 */
export async function runAuditCall<T>(
  audit: AuditName,
  fn: (signal: AbortSignal) => Promise<T>,
  options: { timeoutMs?: number; maxAttempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? AUDIT_TIMEOUT_MS[audit];
  const maxAttempts = options.maxAttempts ?? AUDIT_MAX_ATTEMPTS;

  const attempt = async (): Promise<T> => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new AuditTimeoutError(audit, timeoutMs);
        reject(error);
        controller.abort(error);
      }, timeoutMs);
    });
    try {
      // La race vale anche se il client ignora il segnale.
      return await Promise.race([fn(controller.signal), timeout]);
    } finally {
      clearTimeout(timer);
    }
  };

  return withOpenAIRetry(attempt, {
    maxAttempts,
    baseDelayMs: options.baseDelayMs,
    isRetryable: (error) => {
      const retry = error instanceof AuditTimeoutError || isInvalidOutput(error);
      if (retry) {
        log.warn("Audit call failed", {
          audit,
          error: error instanceof Error ? error.message.slice(0, 200) : String(error),
        });
      }
      return retry;
    },
  });
}
