"use client";

import { ClipboardPlus, FileText, FlaskConical, FolderOpen, MessageCircle, Pill, type LucideIcon } from "lucide-react";
import { CountBadge } from "./CountBadge";

export type MobileDestination = "chat" | "chart" | "exams" | "therapy" | "procedures" | "discharge";

const ITEMS: ReadonlyArray<{ id: MobileDestination; label: string; Icon: LucideIcon; countLabel: string }> = [
  { id: "chat", label: "Dialogo", Icon: MessageCircle, countLabel: "" },
  { id: "chart", label: "Cartella", Icon: FolderOpen, countLabel: "" },
  { id: "exams", label: "Esami", Icon: FlaskConical, countLabel: "richiesti" },
  { id: "therapy", label: "Terapia", Icon: Pill, countLabel: "farmaci prescritti" },
  { id: "procedures", label: "Procedure", Icon: ClipboardPlus, countLabel: "registrate" },
  { id: "discharge", label: "Referto", Icon: FileText, countLabel: "" },
];

/** Navigazione di telefono e tablet verticale. Da 1024 px in su non esiste: lì le colonne sono affiancate. */
export function MobileSimulationBar({
  counts,
  onSelect,
  disabled,
}: {
  counts: Partial<Record<MobileDestination, number>>;
  onSelect: (destination: MobileDestination) => void;
  disabled?: boolean;
}) {
  return (
    <nav
      aria-label="Sezioni della simulazione"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(30,50,78,0.06)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-6">
        {ITEMS.map(({ id, label, Icon, countLabel }) => (
          <li key={id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSelect(id)}
              className="flex h-14 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-600 transition active:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#345884] disabled:opacity-50"
            >
              <span className="relative">
                <Icon className="h-5 w-5 text-[#345884]" strokeWidth={1.75} aria-hidden />
                <CountBadge
                  count={counts[id] ?? 0}
                  label={countLabel}
                  inverted
                  className="absolute -right-3 -top-1.5 bg-[#1E324E]!"
                />
              </span>
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
