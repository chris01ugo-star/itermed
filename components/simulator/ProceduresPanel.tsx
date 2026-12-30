"use client";

import { useState } from "react";
import { Brain, ChevronDown, ClipboardPlus, HeartPulse, Scissors, Stethoscope, Wind, type LucideIcon } from "lucide-react";
import { cn } from "@/app/utils/cn";
import { proceduresByCategory, type ProcedureCategory } from "@/lib/simulator/emergency-commands";
import { CountBadge } from "./CountBadge";
import { BedsideCommandButton, useBedsideCommands, type BedsidePanelProps } from "./bedside-command";

const ICONS: Record<ProcedureCategory, LucideIcon> = {
  respiro: Wind,
  cuore: HeartPulse,
  neuro: Brain,
  addome: Scissors,
  altro: Stethoscope,
};

const CATEGORIES = proceduresByCategory();

/** Procedure specialistiche. Chiuso all'apertura e uguale in tutti i casi: non suggerisce la diagnosi. */
export function ProceduresPanel({
  performed,
  id,
  defaultOpen = false,
  ...props
}: BedsidePanelProps & { id?: string; defaultOpen?: boolean }) {
  const { busyId, error, run } = useBedsideCommands(props);
  const [open, setOpen] = useState(defaultOpen);
  const [category, setCategory] = useState<ProcedureCategory>(CATEGORIES[0]!.id);
  const current = CATEGORIES.find((item) => item.id === category) ?? CATEGORIES[0]!;
  const done = CATEGORIES.flatMap((item) => item.commands).filter((command) => performed[command.id]);

  return (
    <section id={id} aria-label="Procedure e attivazioni" className="scroll-mt-1 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 text-left"
      >
        <ClipboardPlus className="h-4 w-4 shrink-0 text-[#345884]" strokeWidth={1.75} />
        <span className="shrink-0 text-sm font-semibold text-slate-800">Procedure e attivazioni</span>
        <CountBadge count={done.length} label="registrate" />
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">
          {done.length > 0 ? `${done.map((command) => command.label).join(", ")}` : "Atti invasivi e chiamata degli specialisti."}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="mt-3">
          <div role="group" aria-label="Sezioni" className="mb-2.5 flex flex-wrap gap-1.5">
            {CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === category}
                onClick={() => setCategory(item.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold transition",
                  item.id === category
                    ? "border-[#345884] bg-[#345884] text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-[#345884]/40",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {current.commands.map((command) => (
              <BedsideCommandButton
                key={command.id}
                command={command}
                icon={ICONS[current.id]}
                tone="blue"
                finding={performed[command.id]?.finding}
                count={performed[command.id]?.count ?? 0}
                busy={busyId === command.id}
                disabled={Boolean(props.disabled) || busyId !== null}
                onRun={() => void run(command)}
              />
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Le procedure invasive richiedono il consenso, salvo stato di necessità.</p>
        </div>
      ) : null}
      <p aria-live="polite" className={cn("text-xs text-rose-700", error && "mt-2")}>
        {error}
      </p>
    </section>
  );
}
