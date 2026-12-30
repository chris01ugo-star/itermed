"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/app/ui/dialog";
import { cn } from "@/app/utils/cn";
import { RecapTimeline } from "@/components/recap/RecapTimeline";
import { RECAP_KINDS, RECAP_KIND_LABEL, type RecapKind, type SessionRecap } from "@/lib/simulator/session-recap";

type LoadState = { status: "loading" } | { status: "ready"; recap: SessionRecap; partial: boolean };

/** Tutto quello che è stato fatto finora, in ordine. Sola lettura: aprirlo non fa avanzare il caso. */
export function SessionRecapDialog({
  open,
  onClose,
  load,
}: {
  open: boolean;
  onClose: () => void;
  /** Recap dal server; `partial` quando arriva solo dallo stato del browser. */
  load: () => Promise<{ recap: SessionRecap; partial: boolean }>;
}) {
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogContent className="flex max-h-[min(88dvh,720px)] max-w-2xl flex-col overflow-hidden p-0">
        <RecapBody onClose={onClose} load={load} />
      </DialogContent>
    </Dialog>
  );
}

function RecapBody({
  onClose,
  load,
}: {
  onClose: () => void;
  load: () => Promise<{ recap: SessionRecap; partial: boolean }>;
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [filter, setFilter] = useState<RecapKind | null>(null);

  // Il corpo si monta a ogni apertura: una lettura per apertura basta.
  useEffect(() => {
    let active = true;
    void load().then((result) => {
      if (active) setState({ status: "ready", ...result });
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const events = state.status === "ready" ? state.recap.events : [];
  const kinds = RECAP_KINDS.filter((kind) => events.some((event) => event.kind === kind));
  const visible = filter ? events.filter((event) => event.kind === filter) : events;

  return (
    <>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <DialogHeader className="mb-0 min-w-0">
          <DialogTitle>Recap</DialogTitle>
          <DialogDescription>Quello che hai fatto finora, in ordine cronologico.</DialogDescription>
        </DialogHeader>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi Recap"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {kinds.length > 1 ? (
        <div role="group" aria-label="Filtra il Recap" className="flex flex-wrap gap-1.5 border-b border-slate-100 px-5 py-3">
          {[null, ...kinds].map((kind) => (
            <button
              key={kind ?? "tutto"}
              type="button"
              aria-pressed={filter === kind}
              onClick={() => setFilter(kind)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-xs font-medium transition",
                filter === kind
                  ? "border-[#1E324E] bg-[#1E324E] text-white"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50",
              )}
            >
              {kind ? RECAP_KIND_LABEL[kind] : "Tutto"}
            </button>
          ))}
        </div>
      ) : null}
      <div className="scrollbar-aequan min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {state.status === "loading" ? (
          <p role="status" className="py-8 text-center text-sm text-slate-600">
            Caricamento del Recap…
          </p>
        ) : events.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-600">
            Ancora nessuna azione. Domande, manovre, esami, farmaci, procedure e note compariranno qui.
          </p>
        ) : (
          <>
            {state.partial ? (
              <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Il Recap salvato non è raggiungibile. Vedi le azioni presenti in questa pagina, alcune senza orario.
              </p>
            ) : null}
            <RecapTimeline recap={state.recap} events={visible} />
          </>
        )}
      </div>
    </>
  );
}
