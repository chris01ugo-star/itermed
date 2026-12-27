/**
 * Upsert gold-standard registry cases into Prisma so CaseSession FK + play routes work.
 */

import {
  anonymizePatientText,
  anonymizeUnknownStrings,
  patientInitials,
  patientNameForAnonymity,
} from "@/lib/cases/patient-anonymity";
import { prisma } from "@/lib/prisma";
import { getCaseById, knowledgeBaseIdCandidates } from "@/lib/data/cases/registry";
import { isKnowledgeBaseCaseIdShape } from "@/lib/data/cases/registry-store";

export async function findClinicalCaseForSimulation(rawId: string) {
  const ids = knowledgeBaseIdCandidates(rawId);
  if (ids.length === 0) return null;
  const row = await prisma.clinicalCase.findFirst({
    where: { id: { in: ids }, isActive: true },
    include: { nodes: { orderBy: { order: "asc" as const }, take: 1 } },
  });
  if (!row) return null;
  // Disk JSON is the catalog. A leftover ClinicalCase row must not reopen a withdrawn KB case.
  if (isKnowledgeBaseCaseIdShape(rawId) || isKnowledgeBaseCaseIdShape(row.id)) {
    const registered = (await getCaseById(rawId)) ?? (await getCaseById(row.id));
    if (!registered) return null;
  }
  return row;
}

export async function ensureRegisteredCaseInDb(
  caseId: string,
  createdById: string,
): Promise<{ id: string } | null> {
  const registered = await getCaseById(caseId);
  if (!registered) return null;

  const candidates = knowledgeBaseIdCandidates(registered.id);
  const existing = await prisma.clinicalCase.findFirst({
    where: { id: { in: candidates } },
    select: { id: true },
  });
  const id = existing?.id ?? registered.id;
  const baseline = registered.baselineExamFindings;
  const storedName =
    baseline && typeof baseline === "object" && !Array.isArray(baseline)
      ? String(
          ((baseline as { demographics?: { name?: unknown } }).demographics?.name as string | undefined) ?? "",
        )
      : "";
  const rawName =
    patientNameForAnonymity(
      storedName,
      registered.patientPrompt,
      registered.presentation,
      registered.description,
      registered.pastMedicalHistory,
      registered.title,
    ) || storedName;
  const safeTitle = anonymizePatientText(registered.title, rawName);
  const safeDescription = anonymizePatientText(registered.description, rawName);
  const safeHistory = anonymizePatientText(registered.pastMedicalHistory, rawName);
  const safePrompt = anonymizePatientText(registered.patientPrompt, rawName);
  const safePresentation = anonymizePatientText(registered.presentation ?? "", rawName);
  const safeBaseline = anonymizeUnknownStrings(baseline, rawName);
  if (safeBaseline && typeof safeBaseline === "object" && !Array.isArray(safeBaseline)) {
    const record = safeBaseline as { demographics?: Record<string, unknown>; presentation?: unknown };
    const demo = record.demographics;
    if (demo && typeof demo.name === "string") demo.name = patientInitials(demo.name) || demo.name;
    if (safePresentation) record.presentation = safePresentation;
  }

  try {
    const row = await prisma.clinicalCase.upsert({
      where: { id },
      create: {
        id,
        title: safeTitle,
        description: safeDescription,
        specialty: registered.specialtyLabel,
        secondarySpecialties: registered.secondarySpecialties ?? [],
        difficulty: registered.difficulty,
        isGlobal: true,
        isActive: true,
        estimatedDurationMinutes: registered.estimatedTimeMinutes,
        timeLimitMinutes: registered.timeLimitMinutes,
        patientDeteriorationThreshold: registered.patientDeteriorationThreshold,
        pastMedicalHistory: safeHistory,
        correctSolution: registered.correctSolution,
        baselineExamFindings: safeBaseline as object,
        goldStandardPath: registered.goldStandardPath,
        examLatencies: registered.examLatencies,
        createdById,
        nodes: {
          create: [
            {
              order: 0,
              type: "HISTORY",
              content: {
                casePrompt: safePrompt,
                presentation: safePresentation,
                anamnesis: safePresentation,
              },
            },
          ],
        },
      },
      update: {
        // Catalog JSON/TS is the source of truth. Rewritten opening titles
        // replace any spoiler title still stored on the ClinicalCase row.
        title: safeTitle,
        description: safeDescription,
        specialty: registered.specialtyLabel,
        secondarySpecialties: registered.secondarySpecialties ?? [],
        difficulty: registered.difficulty,
        isGlobal: true,
        isActive: true,
        estimatedDurationMinutes: registered.estimatedTimeMinutes,
        timeLimitMinutes: registered.timeLimitMinutes,
        patientDeteriorationThreshold: registered.patientDeteriorationThreshold,
        pastMedicalHistory: safeHistory,
        correctSolution: registered.correctSolution,
        baselineExamFindings: safeBaseline as object,
        goldStandardPath: registered.goldStandardPath,
        examLatencies: registered.examLatencies,
      },
      select: { id: true },
    });

    // Keep the HISTORY node prompt aligned with the current catalog script.
    // The play UI reads CaseNode.content.casePrompt first, so a stale node
    // would otherwise show an old copione after the case file is updated.
    const historyNode = await prisma.caseNode.findFirst({
      where: { caseId: row.id, type: "HISTORY" },
      orderBy: { order: "asc" },
      select: { id: true, content: true },
    });
    if (!historyNode) {
      await prisma.caseNode.create({
        data: {
          caseId: row.id,
          order: 0,
          type: "HISTORY",
          content: {
            casePrompt: safePrompt,
            presentation: safePresentation,
            anamnesis: safePresentation,
          },
        },
      });
    } else {
      const previous =
        historyNode.content && typeof historyNode.content === "object" && !Array.isArray(historyNode.content)
          ? (historyNode.content as Record<string, unknown>)
          : {};
      await prisma.caseNode.update({
        where: { id: historyNode.id },
        data: {
          content: {
            ...previous,
            casePrompt: safePrompt,
            presentation: safePresentation,
            anamnesis: safePresentation,
          },
        },
      });
    }

    return row;
  } catch (err) {
    console.error("[ensureRegisteredCaseInDb]", id, err);
    return null;
  }
}
