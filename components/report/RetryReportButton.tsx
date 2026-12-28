"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { pollReportUntilComplete } from "@/lib/client/report-polling";

/** Ripete la valutazione di un report parziale con i dati già salvati e ricarica la pagina. */
export function RetryReportButton({ reportId }: { reportId: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = message !== null;
  const retry = async () => {
    if (busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setMessage("Avvio della nuova valutazione...");
    try {
      const res = await fetch("/api/simulation/report/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "Impossibile avviare la valutazione.");
      }
      await pollReportUntilComplete(
        reportId,
        (progress, progressMessage) => setMessage(`${progressMessage || "Valutazione in corso..."} ${progress}%`),
        { signal: controller.signal },
      );
      window.location.reload();
    } catch (cause) {
      if (controller.signal.aborted) return;
      setMessage(null);
      setError(cause instanceof Error ? cause.message : "Valutazione non riuscita.");
    }
  };

  return (
    <div className="no-print space-y-1.5 pt-1">
      <button
        type="button"
        onClick={() => void retry()}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-sm bg-[#92400E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#78350F] disabled:cursor-wait disabled:opacity-60"
      >
        <RotateCcw className={busy ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
        Riprova valutazione
      </button>
      {message ? <p aria-live="polite">{message}</p> : null}
      {error ? (
        <p role="alert" className="font-semibold text-[#E11D48]">
          {error} Puoi riprovare tra qualche minuto.
        </p>
      ) : null}
    </div>
  );
}
