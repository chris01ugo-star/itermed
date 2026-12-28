import type { ExamClinicalMeta } from "@/lib/exam-default-values";
import { resolveExamClinicalMeta, type CaseExamOverride } from "@/lib/exam-values-meta";
import { panelOfComponent } from "@/lib/exam-aliases";
import { mergeStandardLabPanel } from "@/lib/clinical/standard-lab-panels";
import {
  adaptFindingForRequestedExam,
  isWasteFinding,
  pickCaseFindingText,
  sanitizeExamFinding,
} from "@/lib/simulator/exam-finding-text";

export type SimulatorExam = {
  id: string;
  name: string;
  cost: number;
  timeMinutes: number;
  urgencyTiming?: string;
  routineTiming?: string;
  normalFinding?: string;
};

export type ExamGroup = { id: string; label: string; exams: SimulatorExam[] };
export type ExamMacroCategory = { id: string; label: string; groups: ExamGroup[] };

export function applyExamMeta(
  exam: SimulatorExam,
  catalog: Record<string, ExamClinicalMeta>,
  caseOverride?: CaseExamOverride | null,
): SimulatorExam {
  const meta = resolveExamClinicalMeta(exam.id, catalog, caseOverride);
  if (!meta) return exam;

  return {
    ...exam,
    cost: meta.price,
    timeMinutes: meta.routineMinutes,
    urgencyTiming: meta.urgencyTiming,
    routineTiming: meta.routineTiming,
    normalFinding: meta.normalFinding,
  };
}

export function buildExamMacroCatalog(
  rawCatalog: ExamMacroCategory[],
  catalog: Record<string, ExamClinicalMeta>,
): ExamMacroCategory[] {
  return rawCatalog.map((macro) => ({
    ...macro,
    groups: macro.groups.map((group) => ({
      ...group,
      exams: group.exams.map((exam) => applyExamMeta(exam, catalog)),
    })),
  }));
}

export function flattenExams(macroCatalog: ExamMacroCategory[]): SimulatorExam[] {
  return macroCatalog.flatMap((macro) => macro.groups.flatMap((group) => group.exams));
}

/** Come il pannello nomina ogni componente che ha anche un comando proprio. */
const COMPONENT_NAMES: Readonly<Record<string, RegExp>> = {
  tsh: /\btsh\b/i,
  ft4: /\bf?t4\b|tiroxina/i,
  ft3: /\bf?t3\b|triiodotironina/i,
  "anti-tpo": /\b(?:anti-?|ab-?)?tpo\b/i,
  "anti-tg": /\b(?:anti-?|ab-?)tg\b|tireoglobulina/i,
  potassio: /\bk\b|potassi|kaliemi/i,
  sodio: /\bna\b|sodi|natriemi/i,
  calcio: /\bca\b|calci|calcemi/i,
  ldl: /\bldl\b/i,
  trigliceridi: /\btg\b|triglicerid/i,
};

/**
 * Il caso ha scritto solo il pannello e lo studente chiede una sua voce: il referto riporta
 * il valore di quella voce, non il normale di catalogo.
 */
function componentFindingFromPanel(
  examId: string,
  catalog: Record<string, ExamClinicalMeta>,
  caseValues: Record<string, CaseExamOverride>,
): string {
  const panel = panelOfComponent(examId);
  const name = COMPONENT_NAMES[examId];
  if (!panel || !name || !caseValues[panel] || pickCaseFindingText(examId, caseValues)) return "";
  const report = formatExamFinding(panel, catalog, caseValues);
  // La virgola decimale non separa: "K 5,9" resta intero.
  const parts = report.split(/\n|[;·]\s*|,\s+|\.\s+/).map((part) => part.trim());
  return parts.filter((part) => name.test(part)).join("; ");
}

export function formatExamFinding(
  examId: string,
  catalog: Record<string, ExamClinicalMeta>,
  caseValues: Record<string, CaseExamOverride>,
): string {
  const panelReport = mergeStandardLabPanel(examId, caseValues);
  if (panelReport) return panelReport;

  const override = caseValues[examId];
  if (override?.value != null && !isWasteFinding(String(override.finding ?? ""))) {
    return String(override.value);
  }

  const fromPanel = componentFindingFromPanel(examId, catalog, caseValues);
  if (fromPanel) return fromPanel;

  const picked = pickCaseFindingText(examId, caseValues);
  if (picked && !isWasteFinding(picked.text)) {
    const sanitized = sanitizeExamFinding(examId, picked.text);
    const adapted = adaptFindingForRequestedExam(
      examId,
      picked.sourceId,
      sanitized,
    );
    const report = sanitizeExamFinding(examId, adapted);
    if (report) return report;
  }

  // An exam marked abnormal must not fall back to the catalog "normal" text.
  if (override?.isAbnormal === true) return "";

  const resolved = resolveExamClinicalMeta(examId, catalog, override);
  const catalogText = resolved?.normalFinding?.trim() ?? "";
  if (catalogText && !isWasteFinding(catalogText)) {
    const report = sanitizeExamFinding(examId, catalogText);
    if (report && !/da valutare|eseguire |iniziare |si consiglia/i.test(report)) {
      return report;
    }
  }
  return "";
}
