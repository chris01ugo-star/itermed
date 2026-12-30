"use client";

import {
  Activity,
  ClipboardCheck,
  FlaskConical,
  Gauge,
  HeartPulse,
  HelpCircle,
  MessageCircle,
  Pill,
  Stethoscope,
  StickyNote,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/app/utils/cn";
import { RECAP_KIND_LABEL, type RecapEvent, type RecapKind, type RecapTone, type SessionRecap } from "@/lib/simulator/session-recap";

const ICON: Record<RecapKind, LucideIcon> = {
  domanda: MessageCircle,
  manovra: Stethoscope,
  pressione: Gauge,
  esame: FlaskConical,
  farmaco: Pill,
  procedura: HeartPulse,
  consenso: ClipboardCheck,
  diagnosi: Activity,
  nota: StickyNote,
  aiuto: HelpCircle,
};

const TONE: Record<RecapTone, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  risk: "border-rose-200 bg-rose-50 text-rose-800",
};

const timeFormat = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Europe/Rome",
});
const dayFormat = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "short", timeZone: "Europe/Rome" });

/** Minuti dall'inizio. Oltre un giorno (caso ripreso) la data dice di più. */
function offsetLabel(at: string, startedAt: string | null): string {
  const date = new Date(at);
  if (!startedAt) return dayFormat.format(date);
  const minutes = Math.floor((date.getTime() - new Date(startedAt).getTime()) / 60_000);
  if (minutes < 0 || minutes >= 1440) return dayFormat.format(date);
  return minutes === 0 ? "inizio" : `+${minutes} min`;
}

function EventRow({ event, startedAt }: { event: RecapEvent; startedAt: string | null }) {
  const Icon = ICON[event.kind];
  return (
    <li data-recap-kind={event.kind} className="grid grid-cols-[4.75rem_1.25rem_minmax(0,1fr)] gap-2 py-2.5">
      <div className="text-right text-xs tabular-nums text-slate-600">
        {event.at ? (
          <>
            <time dateTime={event.at} className="block font-semibold text-slate-800">
              {timeFormat.format(new Date(event.at))}
            </time>
            <span>{offsetLabel(event.at, startedAt)}</span>
          </>
        ) : (
          <span aria-label="Orario non registrato">n.d.</span>
        )}
      </div>
      <Icon className="mt-0.5 h-4 w-4 text-[#345884]" strokeWidth={1.75} aria-label={RECAP_KIND_LABEL[event.kind]} />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium leading-snug text-slate-900">
          <span className="whitespace-pre-wrap break-words">{event.title}</span>
          {event.badge ? (
            <span className={cn("rounded border px-1.5 py-0.5 text-[11px] font-semibold", TONE[event.badge.tone])}>
              {event.badge.label}
            </span>
          ) : null}
          {event.costEuro ? (
            <span className="text-xs font-normal tabular-nums text-slate-600">
              {event.costEuro.toFixed(2).replace(".", ",")} €
            </span>
          ) : null}
        </p>
        {event.detail ? (
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-600">
            {event.kind === "domanda" ? "Paziente: " : ""}
            {event.detail}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/** Cronologia unica: stessa vista durante la simulazione e nel report. */
export function RecapTimeline({ recap, events = recap.events }: { recap: SessionRecap; events?: RecapEvent[] }) {
  const timed = events.filter((event) => event.at);
  const untimed = events.filter((event) => !event.at);
  return (
    <div>
      {timed.length > 0 ? (
        <ol className="divide-y divide-slate-100">
          {timed.map((event) => (
            <EventRow key={event.id} event={event} startedAt={recap.startedAt} />
          ))}
        </ol>
      ) : null}
      {untimed.length > 0 ? (
        <div className={cn(timed.length > 0 && "mt-3 border-t border-slate-200 pt-3")}>
          <p className="text-xs font-semibold text-slate-600">Orario non registrato</p>
          <ol className="divide-y divide-slate-100">
            {untimed.map((event) => (
              <EventRow key={event.id} event={event} startedAt={recap.startedAt} />
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
