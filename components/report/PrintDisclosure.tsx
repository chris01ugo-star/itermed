"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/app/utils/cn";

/**
 * Sezione richiudibile che in stampa è sempre aperta.
 * Il contenuto resta nel DOM: il PDF non dipende da cosa è aperto sullo schermo.
 */
export function PrintDisclosure({
  title,
  count,
  hint,
  children,
  defaultOpen = true,
  id,
}: {
  title: string;
  count?: number;
  hint?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  /** Ancora per l'indice delle sezioni. */
  id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <div id={id} className="scroll-mt-4 bg-[var(--aequan-panel-bg)]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="print-heading flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left sm:px-7"
      >
        <span className="flex flex-wrap items-center gap-2.5">
          <span className="text-[13px] font-semibold text-[var(--aequan-brand-primary)]">{title}</span>
          {typeof count === "number" ? (
            <span className="border border-[var(--aequan-border)] bg-[var(--aequan-ui-bg)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--aequan-brand-primary)]">
              {count}
            </span>
          ) : null}
          {hint && !open ? <span className="no-print text-xs text-[var(--aequan-text-secondary)]">{hint}</span> : null}
        </span>
        <ChevronDown
          className={cn(
            "no-print h-4 w-4 shrink-0 text-[var(--aequan-text-secondary)] transition duration-200",
            open && "rotate-180",
          )}
        />
      </button>
      <div
        id={panelId}
        className={cn("border-t border-[var(--aequan-border)] px-5 py-4 sm:px-7", !open && "hidden print:block")}
      >
        {children}
      </div>
    </div>
  );
}
