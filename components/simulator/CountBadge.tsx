import { cn } from "@/app/utils/cn";

/** Contatore discreto. A zero non occupa spazio. */
export function CountBadge({
  count,
  label,
  inverted = false,
  className,
}: {
  count: number;
  /** Testo per lettori di schermo, ad esempio "esami richiesti". */
  label: string;
  inverted?: boolean;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none tabular-nums",
        inverted ? "bg-white/20 text-white" : "bg-[#345884]/12 text-[#1E324E]",
        className,
      )}
    >
      {count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}
