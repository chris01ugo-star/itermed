"use client";

import { useState } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/app/utils/cn";
import type { EmergencyCommand } from "@/lib/simulator/emergency-commands";
import { requestBedsideFinding, type BedsideContext, type BedsideResult } from "./bedside-request";

export type BedsidePanelProps = BedsideContext & {
  /** Reperti già registrati nella sessione, condivisi con l'esame obiettivo. */
  performed: Record<string, { finding: string } | undefined>;
  onResult: (payload: { id: string; label: string; result: BedsideResult }) => void;
  disabled?: boolean;
};

/** Esegue un comando al letto e ne tiene il conto. Condiviso da "Emergenza" e "Procedure e attivazioni". */
export function useBedsideCommands({ onResult, disabled = false, ...context }: Omit<BedsidePanelProps, "performed">) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState("");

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

  return { busyId, counts, error, run };
}

const TONES = {
  rose: { icon: "bg-rose-50 text-rose-600", idle: "hover:border-rose-300 hover:bg-rose-50/40" },
  blue: { icon: "bg-[#345884]/10 text-[#345884]", idle: "hover:border-[#345884]/40 hover:bg-[#345884]/5" },
} as const;

export function BedsideCommandButton({
  command,
  icon: Icon,
  tone,
  finding,
  count,
  busy,
  disabled,
  onRun,
}: {
  command: EmergencyCommand;
  icon: LucideIcon;
  tone: keyof typeof TONES;
  finding?: string;
  count: number;
  busy: boolean;
  disabled: boolean;
  onRun: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onRun}
      className={cn(
        "flex min-h-[4.25rem] w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
        finding ? "border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50" : cn("border-slate-200 bg-white", TONES[tone].idle),
      )}
    >
      <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", TONES[tone].icon)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" strokeWidth={1.75} />}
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
}
