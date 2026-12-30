import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { appendRecapEntries } from "@/lib/services/session-recap-service";
import { DIAGNOSIS_VERDICT_MILESTONE_KEY } from "@/lib/simulator/milestone-tracker";
import {
  DIAGNOSIS_LEVELS,
  alignDiagnosis,
  normalizeDiagnosisText,
  type DiagnosisAlignerResult,
  type DiagnosisLevel,
} from "@/lib/services/semantic-diagnosis-aligner";

/** Verdetto usato dal voto, dalla traccia e dal report. Senza la diagnosi attesa. */
export type DiagnosisVerdict = {
  level: DiagnosisLevel | null;
  diagnosisText: string;
  rationale: string;
  method: DiagnosisAlignerResult["method"];
  confidence: number;
};

const storedVerdictSchema = z.object({
  level: z.enum(DIAGNOSIS_LEVELS).nullable(),
  text: z.string(),
  textHash: z.string(),
  expectedHash: z.string(),
  rationale: z.string(),
  method: z.enum(["deterministic", "semantic", "no_expected"]),
  confidence: z.number(),
});

function hash(text: string): string {
  return createHash("sha256").update(normalizeDiagnosisText(text)).digest("hex").slice(0, 32);
}

export type ExpectedDiagnosis = {
  expected: string;
  /** Testo di gestione, passato solo al giudizio semantico. */
  managementNote?: string;
};

/** Più frasi o un testo lungo: descrive la condotta, non nomina la malattia. */
export function isNarrativeDiagnosis(text: string): boolean {
  const value = text.trim();
  return value.length > 120 || /[.;]\s+\S/.test(value);
}

/**
 * Diagnosi da confrontare. Complicanza e variante cambiano il caso in corso e vincono.
 * Altrimenti vale `diagnosis`, mai `correctSolution` se il caso ha una diagnosi.
 * Molti casi scrivono in `diagnosis` una nota di gestione: in quel caso il nome della
 * malattia è `condition`, e la nota resta come contesto.
 */
export function resolveExpectedDiagnosis(params: {
  currentTargetCondition?: string | null;
  variantSolution?: string | null;
  registryDiagnosis?: string | null;
  registryCondition?: string | null;
  correctSolution?: string | null;
}): ExpectedDiagnosis {
  const clean = (value: string | null | undefined) => value?.trim() ?? "";
  const override = clean(params.currentTargetCondition) || clean(params.variantSolution);
  if (override) return { expected: override };
  const diagnosis = clean(params.registryDiagnosis);
  const condition = clean(params.registryCondition);
  if (diagnosis && condition && isNarrativeDiagnosis(diagnosis)) {
    return { expected: condition, managementNote: diagnosis };
  }
  return { expected: diagnosis || condition || clean(params.correctSolution) };
}

async function readStoredVerdict(sessionId: string) {
  const row = await prisma.simulationMilestone.findUnique({
    where: { sessionId_milestoneKey: { sessionId, milestoneKey: DIAGNOSIS_VERDICT_MILESTONE_KEY } },
    select: { evidence: true },
  });
  if (!row?.evidence) return null;
  try {
    return storedVerdictSchema.parse(JSON.parse(row.evidence));
  } catch {
    return null;
  }
}

/**
 * Giudica la diagnosi e salva il verdetto sul server.
 * Lo stesso testo sulla stessa diagnosi attesa riusa il verdetto già salvato.
 * `countAttempt` aggiunge un tentativo errato solo per un testo nuovo.
 */
export async function verifyFinalDiagnosis(params: {
  sessionId: string | null;
  diagnosisText: string;
  expectedDiagnosis: ExpectedDiagnosis;
  caseTitle?: string;
  caseDescription?: string;
  countAttempt: boolean;
  align?: typeof alignDiagnosis;
}): Promise<DiagnosisVerdict> {
  const text = params.diagnosisText.trim();
  const textHash = hash(text);
  const expectedHash = hash(params.expectedDiagnosis.expected);
  const stored = params.sessionId ? await readStoredVerdict(params.sessionId) : null;

  if (stored && stored.textHash === textHash && stored.expectedHash === expectedHash) {
    return {
      level: stored.level,
      diagnosisText: text,
      rationale: stored.rationale,
      method: stored.method,
      confidence: stored.confidence,
    };
  }

  const result = await (params.align ?? alignDiagnosis)({
    userDiagnosis: text,
    expectedDiagnosis: params.expectedDiagnosis.expected,
    managementNote: params.expectedDiagnosis.managementNote,
    caseTitle: params.caseTitle,
    caseDescription: params.caseDescription,
  });
  const verdict: DiagnosisVerdict = {
    level: result.level,
    diagnosisText: text,
    rationale: result.rationale,
    method: result.method,
    confidence: result.confidence,
  };

  if (params.sessionId) {
    const sessionId = params.sessionId;
    const evidence = JSON.stringify({
      level: verdict.level,
      text: text.slice(0, 200),
      textHash,
      expectedHash,
      rationale: verdict.rationale,
      method: verdict.method,
      confidence: verdict.confidence,
    });
    const row = {
      label: "Verdetto sulla diagnosi finale",
      category: "clinical",
      source: "server_verdict",
      evidence,
    };
    await prisma.$transaction([
      prisma.simulationMilestone.upsert({
        where: { sessionId_milestoneKey: { sessionId, milestoneKey: DIAGNOSIS_VERDICT_MILESTONE_KEY } },
        create: { sessionId, milestoneKey: DIAGNOSIS_VERDICT_MILESTONE_KEY, ...row },
        update: { ...row, detectedAt: new Date() },
      }),
      ...(params.countAttempt && verdict.level === "WRONG_OR_EMPTY"
        ? [
            prisma.caseSession.update({
              where: { id: sessionId },
              data: { failedDiagnosisAttempts: { increment: 1 } },
            }),
          ]
        : []),
    ]);
    // Il verdetto tiene solo l'ultima diagnosi: il Recap conserva ogni tentativo.
    if (params.countAttempt) {
      await appendRecapEntries(sessionId, [
        {
          kind: "diagnosi",
          title: "Tentativo di diagnosi",
          payload: { text: text.slice(0, 1000), level: verdict.level },
        },
      ]);
    }
  }

  return verdict;
}
