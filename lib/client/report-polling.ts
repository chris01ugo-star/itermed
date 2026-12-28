import type { EliteReportData } from "@/lib/services/simulation-report-data";

type ReportStatusPayload = {
  /** PARTIAL: un audit critico non è riuscito, il report si apre senza voto. */
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "PARTIAL" | "FAILED";
  progress: number;
  progressMessage: string;
  reportData: EliteReportData | null;
  error?: string;
};

const REPORT_POLL_INTERVAL_MS = 2_000;
const REPORT_POLL_INTERVAL_SLOW_MS = 3_500;
const REPORT_POLL_BACKOFF_AFTER = 10;
const REPORT_POLL_MAX_CONSECUTIVE_ERRORS = 5;
const REPORT_POLL_RETRY_AFTER_FALLBACK_MS = 4_000;
/** Oltre i 4 minuti dopo cui il server riprende un job fermo. */
const REPORT_POLL_TIMEOUT_MS = 8 * 60 * 1000;

type PollReportResult = {
  reportId: string;
  reportData: EliteReportData;
};

/** Transient status read. `delayMs` overrides the normal poll gap (429 Retry-After). */
class PollRetryError extends Error {
  constructor(
    message: string,
    readonly delayMs?: number,
  ) {
    super(message);
    this.name = "PollRetryError";
  }
}

function pollDelayMs(completedPolls: number): number {
  return completedPolls >= REPORT_POLL_BACKOFF_AFTER
    ? REPORT_POLL_INTERVAL_SLOW_MS
    : REPORT_POLL_INTERVAL_MS;
}

function retryAfterMs(header: string | null): number {
  if (!header?.trim()) return REPORT_POLL_RETRY_AFTER_FALLBACK_MS;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), 60_000);
  }
  const when = Date.parse(header);
  if (Number.isFinite(when)) {
    return Math.min(Math.max(0, when - Date.now()), 60_000);
  }
  return REPORT_POLL_RETRY_AFTER_FALLBACK_MS;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function isFatalPollStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 404;
}

/** Attende la fine del job. Un report parziale è concluso: la pagina dei risultati lo mostra senza voto. */
export async function pollReportUntilComplete(
  reportId: string,
  onProgress: (progress: number, message: string) => void,
  options?: { signal?: AbortSignal },
): Promise<PollReportResult> {
  const startedAt = Date.now();

  const pollOnce = async (): Promise<PollReportResult | null> => {
    if (options?.signal?.aborted) {
      throw new Error("Generazione report annullata.");
    }

    if (Date.now() - startedAt > REPORT_POLL_TIMEOUT_MS) {
      throw new Error(
        "Timeout durante la generazione del report. Riprova — il server potrebbe aver perso il task in background.",
      );
    }

    let res: Response;
    try {
      res = await fetch(
        `/api/simulation/report/status?reportId=${encodeURIComponent(reportId)}`,
        { signal: options?.signal },
      );
    } catch (error) {
      if (isAbortError(error) || options?.signal?.aborted) {
        throw new Error("Generazione report annullata.");
      }
      throw new PollRetryError(
        error instanceof Error ? error.message : "Errore di rete durante il recupero del report.",
      );
    }

    const data = (await res.json().catch(() => null)) as ReportStatusPayload | null;

    if (isFatalPollStatus(res.status)) {
      throw new Error(data?.error ?? "Errore nel recupero dello stato del report.");
    }

    if (res.status === 429) {
      throw new PollRetryError(
        data?.error ?? "Troppe richieste di stato. Nuovo tentativo.",
        retryAfterMs(res.headers.get("Retry-After")),
      );
    }

    if (!res.ok || !data) {
      throw new PollRetryError(data?.error ?? `Errore temporaneo (${res.status || "rete"}).`);
    }

    onProgress(data.progress, data.progressMessage);

    if (data.status === "COMPLETED" || data.status === "PARTIAL") {
      if (!data.reportData) {
        throw new Error("Report completato ma dati non disponibili.");
      }
      return { reportId, reportData: data.reportData };
    }
    if (data.status === "FAILED") {
      const detail =
        (typeof data.error === "string" && data.error.trim()) ||
        data.progressMessage ||
        "Errore durante la generazione.";
      throw new Error(detail);
    }
    return null;
  };

  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let consecutiveErrors = 0;
    let completedPolls = 0;

    const stop = () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };

    const schedule = (delayMs: number) => {
      if (stopped) return;
      timer = setTimeout(() => {
        void tick();
      }, delayMs);
    };

    const tick = async () => {
      if (stopped) return;
      try {
        const result = await pollOnce();
        if (stopped) return;
        consecutiveErrors = 0;
        if (result) {
          stop();
          resolve(result);
          return;
        }
        completedPolls += 1;
        schedule(pollDelayMs(completedPolls));
      } catch (error) {
        if (stopped) return;
        if (!(error instanceof PollRetryError)) {
          stop();
          reject(error instanceof Error ? error : new Error("Errore nel recupero dello stato del report."));
          return;
        }
        consecutiveErrors += 1;
        if (consecutiveErrors >= REPORT_POLL_MAX_CONSECUTIVE_ERRORS) {
          stop();
          reject(new Error(error.message));
          return;
        }
        completedPolls += 1;
        schedule(error.delayMs ?? pollDelayMs(completedPolls));
      }
    };

    options?.signal?.addEventListener("abort", () => {
      if (stopped) return;
      stop();
      reject(new Error("Generazione report annullata."));
    });

    void tick();
  });
}
