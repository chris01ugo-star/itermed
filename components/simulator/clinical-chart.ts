export type ChartTabId = "history" | "exam" | "labs" | "imaging" | "instrumental" | "notes";

/** Sezioni della Cartella clinica, nello stesso ordine nel pannello e nella finestra ampia. */
export type ChartTab = {
  id: ChartTabId;
  label: string;
  count: number;
  countLabel: string;
  tour?: string;
};
