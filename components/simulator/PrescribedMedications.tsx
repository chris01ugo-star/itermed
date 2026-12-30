"use client";

import { Pill, Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/app/ui/dialog";
import { cn } from "@/app/utils/cn";
import { formatSsnPrice, type SessionPrescription } from "@/lib/simulator/prescription-trace";
import { CountBadge } from "./CountBadge";

const timeFormat = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" });

function prescribedTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : timeFormat.format(date);
}

/** Farmaci già prescritti nella sessione, dal più recente. Sola lettura. */
export function PrescribedMedicationsList({ prescriptions }: { prescriptions: SessionPrescription[] }) {
  if (prescriptions.length === 0) {
    return <p className="text-xs leading-relaxed text-slate-500">Nessun farmaco prescritto finora.</p>;
  }
  return (
    <ul className="divide-y divide-slate-100">
      {[...prescriptions].reverse().map((rx) => {
        const time = prescribedTime(rx.prescribedAt);
        return (
          <li key={`${rx.id}-${rx.route}-${rx.posology}-${rx.prescribedAt}`} className="py-2 first:pt-0 last:pb-0">
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 break-words text-[13px] font-semibold leading-snug text-slate-800">
                {rx.activeIngredient || rx.commercialName}
              </p>
              {time ? <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{time}</span> : null}
            </div>
            <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-600">
              <span className="capitalize">{rx.route}</span>
              {rx.posology ? ` · ${rx.posology}` : ""}
            </p>
            <p className="text-[11px] tabular-nums text-slate-500">€{formatSsnPrice(rx.price)}</p>
          </li>
        );
      })}
    </ul>
  );
}

function PrescribeButton({ onClick, disabled, className }: { onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border border-[#345884]/25 bg-[#EEF2F9] font-medium text-[#345884] transition hover:bg-[#345884] hover:text-white disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
      Prescrivi
    </button>
  );
}

type PrescribedMedicationsProps = {
  prescriptions: SessionPrescription[];
  onPrescribe: () => void;
  disabled?: boolean;
};

/** Riquadro sempre visibile accanto al dialogo, sotto i referti. */
export function PrescribedMedicationsCard({
  prescriptions,
  onPrescribe,
  disabled,
  className,
}: PrescribedMedicationsProps & { className?: string }) {
  return (
    <section
      aria-label="Farmaci prescritti"
      className={cn("flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm", className)}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Pill className="h-4 w-4 shrink-0 text-[#345884]" strokeWidth={1.75} />
          Farmaci prescritti
          <CountBadge count={prescriptions.length} label="in totale" />
        </h2>
        <PrescribeButton onClick={onPrescribe} disabled={disabled} className="px-2 py-1 text-[11px]" />
      </div>
      <div className="scrollbar-aequan min-h-0 flex-1 overflow-y-auto px-4 py-2.5">
        <PrescribedMedicationsList prescriptions={prescriptions} />
      </div>
    </section>
  );
}

/** Stesso elenco in finestra: è la voce "Terapia" della barra su telefono e tablet. */
export function PrescribedMedicationsDialog({
  open,
  onClose,
  prescriptions,
  onPrescribe,
  disabled,
}: PrescribedMedicationsProps & { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogContent className="flex max-w-lg flex-col overflow-hidden p-0">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <DialogHeader className="mb-0 min-w-0">
            <DialogTitle>Farmaci prescritti</DialogTitle>
            <DialogDescription>
              {prescriptions.length === 1 ? "1 prescrizione" : `${prescriptions.length} prescrizioni`} in questa sessione.
            </DialogDescription>
          </DialogHeader>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi farmaci prescritti"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="scrollbar-aequan min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <PrescribedMedicationsList prescriptions={prescriptions} />
        </div>
        <div className="flex justify-end border-t border-slate-100 px-5 py-3">
          <PrescribeButton onClick={onPrescribe} disabled={disabled} className="px-3.5 py-2.5 text-sm" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
