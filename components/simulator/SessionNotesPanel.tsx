"use client";

import { useId } from "react";
import { Textarea } from "@/app/ui/textarea";

export type SavedSessionNote = { id: string; text: string };

/** Note personali: ogni salvataggio è una voce del Recap, con il suo orario. */
export function SessionNotesPanel({
  value,
  onChange,
  onSave,
  notes,
  disabled,
  rows = 5,
}: {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  notes: SavedSessionNote[];
  disabled?: boolean;
  rows?: number;
}) {
  // Pannello e finestra ampia possono convivere: ognuno ha il proprio campo.
  const fieldId = useId();
  return (
    <div className="space-y-3">
      <label htmlFor={fieldId} className="block text-sm font-semibold text-slate-800">
        Nuova nota
      </label>
      <Textarea
        id={fieldId}
        rows={rows}
        value={value}
        maxLength={2000}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Ipotesi, dubbi, cose da ricontrollare…"
        className="rounded-xl border-slate-200 text-sm shadow-none focus:border-[#345884] focus:ring-2 focus:ring-[#345884]/20 disabled:cursor-not-allowed disabled:opacity-60"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">Le note entrano nel Recap e nel report. Non cambiano il voto.</p>
        <button
          type="button"
          onClick={onSave}
          disabled={disabled || !value.trim()}
          className="rounded-lg bg-[#1E324E] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#345884] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Salva nota
        </button>
      </div>
      {notes.length > 0 ? (
        <ul className="space-y-2">
          {notes.map((note) => (
            <li
              key={note.id}
              className="whitespace-pre-wrap break-words rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm text-slate-800"
            >
              {note.text}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
