/**
 * Upsert gold-standard registry cases into Prisma so CaseSession FK + play routes work.
 */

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

  try {
    const row = await prisma.clinicalCase.upsert({
      where: { id },
      create: {
        id,
        title: registered.title,
        description: registered.description,
        specialty: registered.specialtyLabel,
        secondarySpecialties: registered.secondarySpecialties ?? [],
        difficulty: registered.difficulty,
        isGlobal: true,
        isActive: true,
        estimatedDurationMinutes: registered.estimatedTimeMinutes,
        timeLimitMinutes: registered.timeLimitMinutes,
        patientDeteriorationThreshold: registered.patientDeteriorationThreshold,
        pastMedicalHistory: registered.pastMedicalHistory,
        correctSolution: registered.correctSolution,
        baselineExamFindings: registered.baselineExamFindings as object,
        goldStandardPath: registered.goldStandardPath,
        examLatencies: registered.examLatencies,
        createdById,
        nodes: {
          create: [
            {
              order: 0,
              type: "HISTORY",
              content: { casePrompt: registered.patientPrompt },
            },
          ],
        },
      },
      update: {
        // Catalog JSON/TS is the source of truth. Rewritten opening titles
        // replace any spoiler title still stored on the ClinicalCase row.
        title: registered.title,
        description: registered.description,
        specialty: registered.specialtyLabel,
        secondarySpecialties: registered.secondarySpecialties ?? [],
        difficulty: registered.difficulty,
        isGlobal: true,
        estimatedDurationMinutes: registered.estimatedTimeMinutes,
        timeLimitMinutes: registered.timeLimitMinutes,
        patientDeteriorationThreshold: registered.patientDeteriorationThreshold,
        pastMedicalHistory: registered.pastMedicalHistory,
        correctSolution: registered.correctSolution,
        baselineExamFindings: registered.baselineExamFindings as object,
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
          content: { casePrompt: registered.patientPrompt },
        },
      });
    } else {
      const previous =
        historyNode.content && typeof historyNode.content === "object" && !Array.isArray(historyNode.content)
          ? (historyNode.content as Record<string, unknown>)
          : {};
      await prisma.caseNode.update({
        where: { id: historyNode.id },
        data: { content: { ...previous, casePrompt: registered.patientPrompt } },
      });
    }

    return row;
  } catch (err) {
    console.error("[ensureRegisteredCaseInDb]", id, err);
    return null;
  }
}
