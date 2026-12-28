"use client";

import { useState } from "react";
import {
  Activity,
  Bandage,
  ChevronDown,
  Fingerprint,
  HeartPulse,
  Loader2,
  Siren,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/app/utils/cn";
import { EMERGENCY_COMMANDS, type EmergencyCommand } from "@/lib/simulator/emergency-commands";
import { requestBedsideFinding, type BedsideContext, type BedsideResult } from "./bedside-request";

const ICONS: Record<string, LucideIcon> = {
  monitor: Activity,
  polso: Fingerprint,
  rcp: HeartPulse,
  defibrillazione: Zap,
  cardioversione: Zap,
  pacing: Zap,
  "vie-aeree": Wind,
  "ventilazione-non-invasiva": Wind,
};

type EmergencyPanelProps = BedsideContext & {
  /** Reperti già registrati nella sessione, condivisi con l'esame obiettivo. */
  performed: Record<string, { finding: string } | undefined>;
  onResult: (payload: { id: string; label: string; result: BedsideResult }) => void;
  disabled?: boolean;
};

const RESUSCITATION = EMERGENCY_COMMANDS.filter((command) => command.group === "resuscitation");
const PROCEDURES = EMERGENCY_COMMANDS.filter((command) => command.group === "procedure");

/** Comandi di emergenza. Presente in tutti i casi: la sua comparsa non suggerisce la diagnosi. */
export function EmergencyPanel({ performed, onResult, disabled = false, ...context }: EmergencyPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const run = async (command: EmergencyCommand) => {
    if (disabled || busyId) return;
    setBusyId(command.id);
    setError("");
    try {
      const result = await requestBedsideFinding(context, command.id, command.label);
      setCounts((prev) => ({ ...prev, [command.id]: result.count ?? (prev[command.id] ?? 0) + 1 }));
      onResult({ id: command.id, label: command.label, result });
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "";
      setError(`${command.label}: comando non registrato. ${detail || "Riprova."}`);
    } finally {
      setBusyId(null);
    }
  };

  const renderCommand = (command: EmergencyCommand) => {
    const Icon = ICONS[command.id] ?? Bandage;
    const finding = performed[command.id]?.finding;
    const count = counts[command.id] ?? 0;
    return (
      <button
        key={command.id}
        type="button"
        disabled={disabled || busyId !== null}
        onClick={() => void run(command)}
        className={cn(
          "flex min-h-[4.25rem] w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
          finding
            ? "border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50"
            : "border-slate-200 bg-white hover:border-rose-300 hover:bg-rose-50/40",
        )}
      >
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
          {busyId === command.id ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-slate-800">{command.label}</span>
            {count > 1 ? (
              <span className="shrink-0 text-[11px] font-semibold tabular-nums text-emerald-700">× {count}</span>
            ) : null}
          </span>
          <span className={cn("block text-xs leading-relaxed", finding ? "text-slate-700" : "text-slate-500")}>
            {finding ?? command.hint}
          </span>
        </span>
      </button>
    );
  };

  return (
    <section aria-label="Emergenza" className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="mb-2.5 flex items-center gap-2">
        <Siren className="h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
        <h3 className="text-sm font-semibold text-slate-800">Emergenza</h3>
        <p className="text-[11px] text-slate-500">I farmaci si prescrivono dal ricettario.</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{RESUSCITATION.map(renderCommand)}</div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-semibold text-[#345884] hover:underline"
      >
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        Altre procedure urgenti
      </button>
      {open ? <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">{PROCEDURES.map(renderCommand)}</div> : null}
      <p aria-live="polite" className={cn("text-xs text-rose-700", error && "mt-2")}>
        {error}
      </p>
    </section>
  );
}
