import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getMedicationById } from "@/lib/medications/medication-repository";
import { prescriptionConflict } from "@/lib/medications/route-compatibility";
import { visibleMedicationName } from "@/lib/medications/dci";
import {
  inferCompletedGoldSteps,
  parseGoldStandardPath,
} from "@/lib/cases/simulation-time";
import { lockCaseSessionForUpdate } from "@/lib/simulator/case-session-lock";
import { parseChatHistory } from "@/lib/simulator/persist-chat-turn";
import {
  type AdministrationRoute,
  type SessionPrescription,
  formatPrescriptionTrace,
  formatSystemMedicationAction,
  parseSessionPrescriptions,
} from "@/lib/simulator/prescription-trace";

export const PRESCRIPTION_MILESTONE_KEY = "prescrizione_farmacologica";

export async function recordSessionPrescription(params: {
  sessionId: string;
  medicationId: string;
  route: AdministrationRoute;
  posology: string;
}): Promise<{
  prescription: SessionPrescription;
  trace: string;
  prescribedMedications: SessionPrescription[];
  completedGoldSteps: string[];
}> {
  const medication = await getMedicationById(params.medicationId);
  if (!medication) {
    throw Object.assign(new Error("Farmaco non trovato nel prontuario."), { status: 404 });
  }

  const posology = params.posology.trim();
  const conflict = prescriptionConflict({
    dosageForm: medication.dosageForm,
    route: params.route,
    posology,
  });
  if (conflict) throw Object.assign(new Error(conflict), { status: 422 });
  const dci = visibleMedicationName(medication.commercialName, medication.activeIngredient);
  const trace = formatPrescriptionTrace({
    commercialName: dci,
    activeIngredient: dci,
    dosageForm: medication.dosageForm,
    price: medication.price,
    route: params.route,
    posology,
    billingUnit: medication.billingUnit,
  });
  const prescription: SessionPrescription = {
    id: medication.id,
    commercialName: dci,
    activeIngredient: dci,
    dosageForm: medication.dosageForm,
    price: medication.price,
    category: medication.category,
    aifaBand: medication.aifaBand,
    billingUnit: medication.billingUnit,
    route: params.route,
    posology,
    trace,
    prescribedAt: new Date().toISOString(),
  };

  const systemLine = formatSystemMedicationAction(
    dci,
    `${medication.dosageForm} ${posology}`.trim(),
  );

  const saved = await prisma.$transaction(async (tx) => {
    const locked = await lockCaseSessionForUpdate(tx, params.sessionId);
    if (!locked) return null;

    const session = await tx.caseSession.findUnique({
      where: { id: params.sessionId },
      select: {
        chatHistory: true,
        prescribedMedications: true,
        completedGoldSteps: true,
        requestedExamIds: true,
        case: { select: { goldStandardPath: true } },
      },
    });
    if (!session) return null;

    const existingRx = parseSessionPrescriptions(session.prescribedMedications);
    const nextRx = dedupePrescriptions(
      existingRx.some(
        (row) =>
          row.id === prescription.id &&
          row.route === prescription.route &&
          row.posology === prescription.posology,
      )
        ? existingRx
        : [...existingRx, prescription],
    );

    const goldPath = parseGoldStandardPath(session.case?.goldStandardPath);
    const requestedExamIds = [
      ...new Set(Array.isArray(session.requestedExamIds) ? session.requestedExamIds : []),
    ];
    const inferredGold = inferCompletedGoldSteps({
      goldStandardPath: goldPath,
      requestedExamIds,
      clientCompletedSteps: session.completedGoldSteps,
      lastUserMessage: `${trace} ${params.route} ${posology} ${dci}`,
    });
    const mergedGold = [...new Set([...session.completedGoldSteps, ...inferredGold])];

    const nextChat = parseChatHistory(session.chatHistory);
    const appendTurn = (content: string) => {
      const last = nextChat[nextChat.length - 1];
      if (last?.role === "user" && last.content === content) return;
      if (nextChat.some((turn) => turn.role === "user" && turn.content === content)) return;
      nextChat.push({ role: "user", content, createdAt: prescription.prescribedAt });
    };
    appendTurn(trace);
    appendTurn(systemLine);

    await tx.caseSession.update({
      where: { id: params.sessionId },
      data: {
        prescribedMedications: nextRx as Prisma.InputJsonValue,
        chatHistory: nextChat as Prisma.InputJsonValue,
        completedGoldSteps: mergedGold,
        requestedExamIds,
      },
    });

    await tx.simulationMilestone.upsert({
      where: {
        sessionId_milestoneKey: {
          sessionId: params.sessionId,
          milestoneKey: PRESCRIPTION_MILESTONE_KEY,
        },
      },
      create: {
        sessionId: params.sessionId,
        milestoneKey: PRESCRIPTION_MILESTONE_KEY,
        label: "Prescrizione farmacologica (Ricettario SSN)",
        category: "economic",
        source: "user_action",
        evidence: trace.slice(0, 500),
      },
      update: {
        evidence: trace.slice(0, 500),
        source: "user_action",
      },
    });

    const drugKey = `prescrizione_${medication.id.slice(0, 24)}`;
    await tx.simulationMilestone.upsert({
      where: {
        sessionId_milestoneKey: {
          sessionId: params.sessionId,
          milestoneKey: drugKey,
        },
      },
      create: {
        sessionId: params.sessionId,
        milestoneKey: drugKey,
        label: `Prescritto ${dci} (${params.route})`,
        category: "clinical",
        source: "user_action",
        evidence: trace.slice(0, 500),
      },
      update: {
        evidence: trace.slice(0, 500),
      },
    });

    return { prescribedMedications: nextRx, completedGoldSteps: mergedGold };
  });

  if (!saved) {
    throw Object.assign(new Error("Sessione non trovata."), { status: 404 });
  }

  return {
    prescription,
    trace,
    prescribedMedications: saved.prescribedMedications,
    completedGoldSteps: saved.completedGoldSteps,
  };
}

/** Same drug at the same timestamp is one prescription, even if two writers race. */
function dedupePrescriptions(rows: SessionPrescription[]): SessionPrescription[] {
  const seen = new Set<string>();
  const out: SessionPrescription[] = [];
  for (const row of rows) {
    const key = `${row.id}|${row.prescribedAt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}
