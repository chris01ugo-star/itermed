"use client";

import { Activity, Bandage, Fingerprint, HeartPulse, Siren, Wind, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/app/utils/cn";
import { EMERGENCY_COMMANDS } from "@/lib/simulator/emergency-commands";
import { BedsideCommandButton, useBedsideCommands, type BedsidePanelProps } from "./bedside-command";

const ICONS: Record<string, LucideIcon> = {
  monitor: Activity,
  polso: Fingerprint,
  rcp: HeartPulse,
  defibrillazione: Zap,
  "vie-aeree": Wind,
};

const RESUSCITATION = EMERGENCY_COMMANDS.filter((command) => command.group === "resuscitation");

/** Comandi di emergenza. Presente in tutti i casi: la sua comparsa non suggerisce la diagnosi. */
export function EmergencyPanel({ performed, ...props }: BedsidePanelProps) {
  const { busyId, error, run } = useBedsideCommands(props);
  return (
    <section aria-label="Emergenza" className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="mb-2.5 flex items-center gap-2">
        <Siren className="h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
        <h3 className="text-sm font-semibold text-slate-800">Emergenza</h3>
        <p className="text-[11px] text-slate-500">I farmaci si prescrivono dal ricettario.</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {RESUSCITATION.map((command) => (
          <BedsideCommandButton
            key={command.id}
            command={command}
            icon={ICONS[command.id] ?? Bandage}
            tone="rose"
            finding={performed[command.id]?.finding}
            count={performed[command.id]?.count ?? 0}
            busy={busyId === command.id}
            disabled={Boolean(props.disabled) || busyId !== null}
            onRun={() => void run(command)}
          />
        ))}
      </div>
      <p aria-live="polite" className={cn("text-xs text-rose-700", error && "mt-2")}>
        {error}
      </p>
    </section>
  );
}
