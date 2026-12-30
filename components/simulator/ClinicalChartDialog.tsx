"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/app/ui/dialog";
import { cn } from "@/app/utils/cn";
import { CountBadge } from "./CountBadge";
import type { ChartTab, ChartTabId } from "./clinical-chart";

type ClinicalChartDialogProps = {
  open: boolean;
  onClose: () => void;
  patientLabel: string;
  tabs: ChartTab[];
  activeTab: ChartTabId;
  onSelectTab: (tab: ChartTabId) => void;
  /** Elemento da portare in vista all'apertura, ad esempio le procedure. */
  scrollToId?: string | null;
  children: ReactNode;
};

/** Cartella clinica in finestra ampia. Stessi dati e stessa scheda attiva del pannello laterale. */
export function ClinicalChartDialog({ open, onClose, ...body }: ClinicalChartDialogProps) {
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogContent className="flex h-[calc(100dvh-2rem)] max-h-[860px]! max-w-6xl flex-col overflow-hidden p-0 sm:h-[88dvh]">
        <ChartBody onClose={onClose} {...body} />
      </DialogContent>
    </Dialog>
  );
}

function ChartBody({
  onClose,
  patientLabel,
  tabs,
  activeTab,
  onSelectTab,
  scrollToId,
  children,
}: Omit<ClinicalChartDialogProps, "open">) {
  const baseId = useId();
  const tabListRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const focusTab = (id: ChartTabId) =>
    tabListRef.current?.querySelector<HTMLButtonElement>(`[data-chart-tab="${id}"]`)?.focus({ preventScroll: true });

  // Il corpo si monta a ogni apertura: il focus entra nella finestra e torna da dove era partito.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    focusTab(activeTab);
    if (scrollToId) {
      panelRef.current?.querySelector(`#${CSS.escape(scrollToId)}`)?.scrollIntoView({ block: "start" });
    }
    return () => opener?.focus?.({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = (id: ChartTabId) => {
    onSelectTab(id);
    if (panelRef.current) panelRef.current.scrollTop = 0;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = tabs.findIndex((tab) => tab.id === activeTab);
    const next = tabs[(index + step + tabs.length) % tabs.length];
    if (!next) return;
    select(next.id);
    focusTab(next.id);
  };

  return (
    <>
      <div className="shrink-0 border-b border-slate-100 px-4 pb-3 pt-4 sm:px-6">
        <div className="flex items-start justify-between gap-3">
          <DialogHeader className="mb-0 min-w-0">
            <DialogTitle>Cartella clinica</DialogTitle>
            <DialogDescription>{patientLabel}</DialogDescription>
          </DialogHeader>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi la cartella clinica"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div
          ref={tabListRef}
          role="tablist"
          aria-label="Sezioni della cartella clinica"
          onKeyDown={onKeyDown}
          className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1 sm:flex sm:flex-wrap"
        >
          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`${baseId}-${tab.id}`}
                data-chart-tab={tab.id}
                aria-selected={active}
                aria-controls={`${baseId}-panel`}
                tabIndex={active ? 0 : -1}
                onClick={() => select(tab.id)}
                className={cn(
                  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-medium leading-tight transition-colors sm:px-4",
                  active ? "bg-[#1E324E] text-white shadow-sm" : "text-slate-600 hover:text-[#1E324E]",
                )}
              >
                {tab.label}
                <CountBadge count={tab.count} label={tab.countLabel} inverted={active} />
              </button>
            );
          })}
        </div>
      </div>
      <div
        ref={panelRef}
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-${activeTab}`}
        className="scrollbar-aequan min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5"
      >
        {children}
      </div>
    </>
  );
}

/** A sinistra le azioni, a destra i risultati da leggere. Su schermi stretti uno sotto l'altro. */
export function ChartSplit({
  actions,
  resultsTitle,
  count,
  countLabel,
  empty,
  children,
}: {
  actions: ReactNode;
  resultsTitle: string;
  count: number;
  countLabel: string;
  empty: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="min-w-0">{actions}</div>
      <section className="scrollbar-aequan min-w-0 border-t border-slate-100 pt-4 lg:sticky lg:top-0 lg:max-h-[calc(min(88dvh,860px)-13rem)] lg:self-start lg:overflow-y-auto lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
          {resultsTitle}
          <CountBadge count={count} label={countLabel} />
        </h3>
        {count > 0 ? <ul className="space-y-3">{children}</ul> : <p className="text-sm leading-relaxed text-slate-500">{empty}</p>}
      </section>
    </div>
  );
}

export function ChartResult({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
      <p className="text-[15px] font-semibold leading-snug text-slate-900">{title}</p>
      <div className="mt-1.5">{children}</div>
    </li>
  );
}
