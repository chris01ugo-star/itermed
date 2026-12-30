"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/app/utils/cn";
import { SafeLlmText } from "@/components/ui/safe-llm-content";
import { decodeHtmlEntities, stripRetrievalMeta } from "@/lib/text/report-text";
import { formatSourceTitle } from "@/lib/services/rag-relevance";
import { visibleMedicationName } from "@/lib/medications/dci";

export type WaterfallStepView = {
  label: string;
  delta: number;
  valueAfter: number;
  detail: string;
  kind: string;
};

export type ClinicalMatrixView = {
  physicalExams?: { performed?: Array<{ id: string; name: string; finding: string }>; omittedKey?: string[] };
  /** Assente nei referti precedenti: lì le procedure sono tra le manovre. */
  procedures?: Array<{ id: string; name: string; finding: string; role?: string; reason?: string }>;
  diagnosticExams?: {
    requested?: Array<{
      id: string;
      name: string;
      summary?: string;
      formattedText?: string;
      classification?: string;
      isAbnormal?: boolean | null;
    }>;
    omittedIndicated?: string[];
  };
  therapies?: {
    prescribed?: Array<{
      commercialName: string;
      route?: string;
      posology?: string;
      price?: number;
      valid?: boolean;
    }>;
    omittedIndicated?: string[];
  };
  stressSummary?: {
    initialStress?: number | null;
    finalStress?: number | null;
    peakStress?: number | null;
    timeline?: Array<{ atMinute?: number; stress: number; delta?: number; reason?: string }>;
    empathyImpact?: string;
  };
};

const KIND_LABEL: Record<string, string> = {
  base: "Base",
  blend: "Blend",
  bonus: "Bonus",
  penalty: "Penalità",
  rag_adj: "Linee guida",
  cap: "Tetto",
  final: "Finale",
};

export function WaterfallSteps({ steps }: { steps: WaterfallStepView[] }) {
  if (steps.length === 0) return null;
  return (
    <ol className="space-y-1.5">
      {steps.map((step, index) => (
        <li key={`${step.label}-${index}`} className="grid grid-cols-[7rem_4.5rem_1fr] gap-2 text-[12px]">
          <span className="font-semibold uppercase tracking-wide text-[var(--aequan-text-secondary)]">
            {KIND_LABEL[step.kind] ?? step.kind}
          </span>
          <span className="tabular-nums text-[var(--aequan-brand-primary)]">
            {step.delta > 0 ? `+${step.delta}` : step.delta}
            {" → "}
            {step.valueAfter}
          </span>
          <span className="text-[var(--aequan-text-secondary)]">
            <span className="font-medium text-[var(--aequan-text-primary)]">{step.label}. </span>
            {decodeHtmlEntities(step.detail)}
          </span>
        </li>
      ))}
    </ol>
  );
}

const TABS = [
  { id: "exam", label: "Esame obiettivo" },
  { id: "procedures", label: "Procedure e attivazioni" },
  { id: "diag", label: "Diagnostica e referti" },
  { id: "therapy", label: "Terapia e posologia" },
  { id: "stress", label: "Stress e relazione" },
] as const;

export function ClinicalMatrixPanel({ matrix }: { matrix: ClinicalMatrixView }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("exam");
  const procedures = matrix.procedures ?? [];
  return (
    <div>
      <div className="no-print flex flex-wrap gap-2">
        {TABS.filter((item) => item.id !== "procedures" || matrix.procedures).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              "border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide",
              tab === item.id
                ? "border-[var(--aequan-brand-primary)] bg-[var(--aequan-brand-primary)] text-white"
                : "border-[var(--aequan-border)] text-[var(--aequan-text-secondary)]",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="mt-4 text-sm leading-relaxed text-[var(--aequan-text-primary)]">
        <MatrixTab id="exam" active={tab === "exam"}>
          <MatrixList
            done={(matrix.physicalExams?.performed ?? []).map(
              (exam) => `${exam.name}: ${exam.finding || "reperto non descritto"}`,
            )}
            missing={matrix.physicalExams?.omittedKey ?? []}
            doneLabel="Manovre eseguite"
            missingLabel="Manovre chiave omesse"
          />
        </MatrixTab>
        <MatrixTab id="procedures" active={tab === "procedures"} available={Boolean(matrix.procedures)}>
          <MatrixList
            done={procedures
              .filter((item) => !isIncongruous(item.role))
              .map((item) => `${item.name}${item.role ? ` · ${item.role}` : ""} · ${item.finding}`)}
            missing={procedures
              .filter((item) => isIncongruous(item.role))
              .map((item) => `${item.name} · ${item.role}${item.reason ? ` · ${item.reason}` : ""}`)}
            doneLabel="Procedure eseguite"
            missingLabel="Procedure non appropriate"
            missingEmpty="Nessuna procedura non appropriata."
          />
        </MatrixTab>
        <MatrixTab id="diag" active={tab === "diag"}>
          <MatrixList
            done={(matrix.diagnosticExams?.requested ?? []).map((exam) => {
              const report = exam.summary || exam.formattedText || "Referto non disponibile";
              return `${exam.name} · ${exam.classification ?? "appropriato"} · ${report}`;
            })}
            missing={matrix.diagnosticExams?.omittedIndicated ?? []}
            doneLabel="Esami richiesti"
            missingLabel="Esami indicati non richiesti"
          />
        </MatrixTab>
        <MatrixTab id="therapy" active={tab === "therapy"}>
          <MatrixList
            done={(matrix.therapies?.prescribed ?? []).map(
              (rx) =>
                `${visibleMedicationName(rx.commercialName, undefined)} · ${rx.route || "via n.d."} · ${rx.posology || "posologia n.d."} · SSN ${Number(rx.price ?? 0).toFixed(2)}€`,
            )}
            missing={matrix.therapies?.omittedIndicated ?? []}
            doneLabel="Farmaci prescritti"
            missingLabel="Farmaci indicati omessi"
          />
        </MatrixTab>
        <MatrixTab id="stress" active={tab === "stress"}>
          <div className="space-y-2">
            <p>
              Iniziale {matrix.stressSummary?.initialStress ?? "n.d."} · finale{" "}
              {matrix.stressSummary?.finalStress ?? "n.d."} · picco {matrix.stressSummary?.peakStress ?? "n.d."}
            </p>
            <p className="text-[var(--aequan-text-secondary)]">
              {matrix.stressSummary?.empathyImpact || "Impatto sul voto di empatia non disponibile."}
            </p>
            <ul className="space-y-1">
              {(matrix.stressSummary?.timeline ?? []).map((event, index, all) => (
                <li
                  key={`${event.atMinute ?? index}-${index}`}
                  className={cn(index < all.length - 8 && "hidden print:list-item")}
                >
                  min {event.atMinute ?? "—"} · stress {event.stress}
                  {event.delta ? ` (${event.delta > 0 ? "+" : ""}${event.delta})` : ""}
                  {event.reason ? ` · ${event.reason}` : ""}
                </li>
              ))}
            </ul>
          </div>
        </MatrixTab>
      </div>
    </div>
  );
}

/** Ogni scheda resta nel DOM: a schermo si vede quella scelta, in stampa si vedono tutte. */
function MatrixTab({
  id,
  active,
  available = true,
  children,
}: {
  id: (typeof TABS)[number]["id"];
  active: boolean;
  available?: boolean;
  children: ReactNode;
}) {
  if (!available) return null;
  return (
    <div data-matrix-tab={id} className={cn("print:mb-5", !active && "hidden print:block")}>
      <h4 className="print-heading mb-2 hidden text-[13px] font-semibold text-[var(--aequan-brand-primary)] print:block">
        {TABS.find((item) => item.id === id)?.label}
      </h4>
      {children}
    </div>
  );
}

function isIncongruous(role: string | undefined): boolean {
  return role === "non indicata" || role === "controindicata";
}

function MatrixList({
  done,
  missing,
  doneLabel,
  missingLabel,
  missingEmpty = "Nessuna omissione segnalata.",
}: {
  done: string[];
  missing: string[];
  doneLabel: string;
  missingLabel: string;
  missingEmpty?: string;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--aequan-text-secondary)]">
          {doneLabel}
        </p>
        <ul className="mt-2 space-y-1">
          {done.length > 0 ? done.map((item) => <li key={item}>{decodeHtmlEntities(item)}</li>) : <li>Nessun elemento registrato.</li>}
        </ul>
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--aequan-text-secondary)]">
          {missingLabel}
        </p>
        <ul className="mt-2 space-y-1">
          {missing.length > 0 ? missing.map((item) => <li key={item}>{decodeHtmlEntities(item)}</li>) : <li>{missingEmpty}</li>}
        </ul>
      </div>
    </div>
  );
}

export function GuidelineEvidenceBox({
  items,
}: {
  items: Array<{ pillar: string; text: string; sources?: string[] }>;
}) {
  const cited = items
    .map((item) => ({
      ...item,
      text: stripRetrievalMeta(decodeHtmlEntities(item.text)),
      sources: [...new Set((item.sources ?? []).map(formatSourceTitle))].slice(0, 4),
    }))
    .filter((item) => item.text && item.sources.length > 0);
  if (cited.length === 0) return null;
  return (
    <div className="mt-4 border border-[var(--aequan-border)] bg-[var(--aequan-panel-bg)] p-4">
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--aequan-text-secondary)]">
        Linee guida · Gelli-Bianco art. 5
      </p>
      <p className="mt-1 text-xs text-[var(--aequan-text-secondary)]">
        Le raccomandazioni pertinenti a questo caso, con la fonte di ciascuna.
      </p>
      <ul className="mt-3 space-y-3">
        {cited.map((item) => (
          <li key={item.pillar}>
            <p className="text-xs font-semibold text-[var(--aequan-brand-primary)]">{item.pillar}</p>
            <SafeLlmText className="text-sm">{item.text}</SafeLlmText>
            <p className="mt-1 text-[11px] text-[var(--aequan-text-secondary)]">{item.sources.join(" · ")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
