import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { config, isUsableDatabase } from "@/lib/config";
import { caseIdsReferToSameResolvedCase, isRetiredClinicalCase, userCanPlayCase } from "@/lib/access";
import { requireUser, isDevAuthBypass } from "@/lib/require-user";
import { SimulatorClient } from "@/components/simulator/SimulatorClient";
import { LiveAequanClinicalWorkspace } from "@/components/aequan/LiveAequanClinicalWorkspace";
import { getExamValuesCatalog, getCaseExamOverrides } from "@/lib/exam-values-service";
import { EXAM_DEFAULT_VALUES } from "@/lib/exam-default-values";
import {
  getFallbackCase,
  toSimulatorFallbackPayload,
} from "@/lib/cases/fallback-cases";
import {
  buildSimulatorCasePayload,
  extractPatientPromptFromNode,
} from "@/lib/cases/case-payload";
import { ensureRegisteredCaseInDb, findClinicalCaseForSimulation } from "@/lib/cases/ensure-registered-case";
import { withLabFlow } from "@/lib/simulator/load-lab-flow";
import { decodeCaseParam, getCaseById } from "@/lib/data/cases/registry";
import { sanitizeLiveSessionId } from "@/lib/simulator/session-id";
import { getUserBillingProfile } from "@/lib/billing/user-billing";
import { mayStartLiveSimulation } from "@/lib/billing/credit-policy";

type PlayPageProps = {
  params: Promise<{ id: string }> | { id: string };
  searchParams?: Promise<{ sessionId?: string }> | { sessionId?: string };
};

const DB_LOOKUP_TIMEOUT_MS = 6_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`[PrassiPlayPage] ${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function PlayLoadError({ caseId, message }: { caseId: string; message: string }) {
  return (
    <div className="mx-auto flex min-h-[50vh] w-full max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-sm font-semibold text-slate-800">Impossibile aprire la simulazione</p>
      <p className="text-sm leading-relaxed text-slate-600">{message}</p>
      <p className="text-xs text-slate-400">Caso: {caseId || "n/d"}</p>
      <a
        href="/dashboard/prassi"
        className="inline-flex h-10 items-center justify-center rounded-xl bg-[#1E324E] px-4 text-sm font-medium text-white hover:bg-[#2A486D]"
      >
        Torna alla Prassi
      </a>
    </div>
  );
}

async function renderFallbackPlay(
  rawId: string,
  sessionId?: string,
  opts?: { persistReports?: boolean; isAdmin?: boolean },
) {
  const fallback = await getFallbackCase(rawId);
  if (!fallback) return null;

  let liveSessionId = sanitizeLiveSessionId(sessionId);
  if (liveSessionId && isUsableDatabase(config.DATABASE_URL)) {
    const session = await prisma.caseSession
      .findUnique({
        where: { id: liveSessionId },
        select: { caseId: true },
      })
      .catch(() => null);
    if (!session || !(await caseIdsReferToSameResolvedCase(session.caseId, fallback.id))) {
      liveSessionId = undefined;
    }
  }

  const initialCaseData = await withLabFlow(toSimulatorFallbackPayload(fallback), {
    baselineExamFindings: fallback.baselineExamFindings,
    sessionId: liveSessionId ?? null,
    startedAtIso: new Date().toISOString(),
  });
  return (
    <LiveAequanClinicalWorkspace
      caseMeta={{
        title: initialCaseData.resolvedProfile.displayTitle,
        specialty: fallback.specialty,
        patientAge: initialCaseData.demographics.age,
        patientSex: initialCaseData.demographics.sex,
        caseId: fallback.id,
      }}
      backHref="/dashboard/prassi"
    >
      <SimulatorClient
        initialCaseData={initialCaseData}
        sessionId={liveSessionId}
        isAdmin={Boolean(opts?.isAdmin)}
        persistReports={Boolean(opts?.persistReports)}
        examCatalog={EXAM_DEFAULT_VALUES}
        embedded
        backHref="/dashboard/prassi"
      />
    </LiveAequanClinicalWorkspace>
  );
}

export default async function PrassiPlayPage(props: PlayPageProps) {
  let rawId = "";
  try {
    const params = "then" in props.params ? await props.params : props.params;
    const searchParams =
      props.searchParams && "then" in props.searchParams
        ? await props.searchParams
        : props.searchParams;

    rawId = decodeCaseParam(params.id || "");
    const hasDatabase = isUsableDatabase(config.DATABASE_URL);
    const liveSessionId = sanitizeLiveSessionId(searchParams?.sessionId);

    if (!hasDatabase) {
      return (
        (await renderFallbackPlay(rawId, liveSessionId, { persistReports: isUsableDatabase(config.DATABASE_URL) })) ??
        (
          <PlayLoadError
            caseId={rawId}
            message="Database non configurato e caso non disponibile offline."
          />
        )
      );
    }

    const user = await requireUser();
    const userId = user.id;
    const billingProfile = await getUserBillingProfile(userId).catch(() => null);
    if (!billingProfile || !mayStartLiveSimulation(billingProfile)) {
      redirect("/dashboard/billing");
    }

    if (await isRetiredClinicalCase(rawId)) {
      return (
        <PlayLoadError
          caseId={rawId}
          message="Questo caso non è più nel catalogo. I referti già completati restano nello storico."
        />
      );
    }

    // Refresh the Postgres mirror before play. A timeout still leaves the disk catalog usable.
    try {
      await withTimeout(ensureRegisteredCaseInDb(rawId, userId), DB_LOOKUP_TIMEOUT_MS, "ensureRegisteredCaseInDb");
    } catch {
      // Disk registry still opens if the database mirror is slow.
    }

    const canPlay = await userCanPlayCase(userId, rawId).catch(async () => {
      return Boolean((await getCaseById(rawId)) || (await getFallbackCase(rawId)));
    });
    if (!canPlay) {
      const offline = await renderFallbackPlay(rawId, liveSessionId, {
        persistReports: isUsableDatabase(config.DATABASE_URL),
        isAdmin: user.role === "ADMIN",
      });
      if (offline) return offline;
      return notFound();
    }

    const onDisk = await getCaseById(rawId).catch(() => undefined);
    if (onDisk) {
      return (
        (await renderFallbackPlay(rawId, liveSessionId, {
          persistReports: hasDatabase,
          isAdmin: user.role === "ADMIN",
        })) ?? (
          <PlayLoadError
            caseId={rawId}
            message="Il caso è nel registro ma non può essere aperto."
          />
        )
      );
    }

    type CaseRow = {
      id: string;
      title: string;
      description: string;
      specialty: string | null;
      difficulty: string;
      estimatedDurationMinutes: number | null;
      isActive: boolean;
      baselineExamFindings: unknown;
      timeLimitMinutes: number | null;
      examLatencies: unknown;
      patientDeteriorationThreshold: number | null;
      nodes: { content: unknown }[];
    };

    let caseData: CaseRow | null = null;
    try {
      caseData = await withTimeout(
        findClinicalCaseForSimulation(rawId),
        DB_LOOKUP_TIMEOUT_MS,
        "clinicalCase.findFirst",
      );
    } catch {
      caseData = null;
    }

    if (!caseData || !caseData.isActive) {
      const offline = await renderFallbackPlay(rawId, liveSessionId, {
        persistReports: isUsableDatabase(config.DATABASE_URL),
        isAdmin: user.role === "ADMIN",
      });
      if (offline) return offline;

      try {
        await withTimeout(ensureRegisteredCaseInDb(rawId, userId), DB_LOOKUP_TIMEOUT_MS, "ensureRegisteredCaseInDb");
        caseData = await withTimeout(
          findClinicalCaseForSimulation(rawId),
          DB_LOOKUP_TIMEOUT_MS,
          "clinicalCase.findFirst.retry",
        );
      } catch {
        caseData = null;
      }
    }

    if (!caseData || !caseData.isActive) {
      const offline = await renderFallbackPlay(rawId, liveSessionId, {
        persistReports: isUsableDatabase(config.DATABASE_URL),
        isAdmin: user.role === "ADMIN",
      });
      if (offline) return offline;
      return (
        <PlayLoadError
          caseId={rawId}
          message="Il caso non è stato trovato nel database e non esiste un fallback offline."
        />
      );
    }

    const [session, examCatalog, caseExamOverrides] = await Promise.all([
      liveSessionId
        ? prisma.caseSession
            .findUnique({
              where: { id: liveSessionId },
              select: {
                id: true,
                userId: true,
                caseId: true,
                isVariant: true,
                variantPrompt: true,
                createdAt: true,
              },
            })
            .catch(() => null)
        : Promise.resolve(null),
      getExamValuesCatalog().catch(() => EXAM_DEFAULT_VALUES),
      getCaseExamOverrides(caseData.id, caseData.baselineExamFindings).catch(() => ({})),
    ]);

    if (
      liveSessionId &&
      !isDevAuthBypass() &&
      (!session || session.userId !== userId || !(await caseIdsReferToSameResolvedCase(session.caseId, caseData.id)))
    ) {
      redirect(`/dashboard/prassi/play/${caseData.id}`);
    }

    if (liveSessionId && isDevAuthBypass() && session && !(await caseIdsReferToSameResolvedCase(session.caseId, caseData.id))) {
      redirect(`/dashboard/prassi/play/${caseData.id}`);
    }

    // Dev bypass + offline/missing session token: drop bogus sessionId from the player.
    const effectiveSessionId = session?.id ?? (isDevAuthBypass() ? undefined : liveSessionId);

    const firstNode = caseData.nodes?.[0];
    const fallbackPrompt = (await getFallbackCase(caseData.id))?.patientPrompt;
    const basePatientPrompt = extractPatientPromptFromNode(
      firstNode?.content,
      fallbackPrompt,
    );
    const isVariant = Boolean(session?.isVariant);
    const effectivePrompt =
      isVariant && session?.variantPrompt ? session.variantPrompt : basePatientPrompt;

    const narrative = await getCaseById(caseData.id).catch(() => undefined);
    const initialCaseData = await withLabFlow(buildSimulatorCasePayload({
      id: caseData.id,
      title: caseData.title,
      description: narrative?.description || caseData.description,
      specialty: caseData.specialty ?? null,
      difficulty: caseData.difficulty,
      estimatedDurationMinutes: caseData.estimatedDurationMinutes ?? null,
      patientPrompt: effectivePrompt || narrative?.patientPrompt || "",
      pastMedicalHistory: narrative?.pastMedicalHistory ?? null,
      presentation: narrative?.presentation,
      setting: narrative?.setting,
      diagnosis: narrative?.diagnosis,
      condition: narrative?.condition,
      correctSolution: narrative?.correctSolution ?? null,
      baselineExamFindings: caseData.baselineExamFindings,
      timeLimitMinutes: caseData.timeLimitMinutes ?? null,
    }), {
      baselineExamFindings: caseData.baselineExamFindings,
      sessionId: session?.id ?? null,
      startedAtIso: session?.createdAt.toISOString() ?? new Date().toISOString(),
    });

    return (
      <LiveAequanClinicalWorkspace
        caseMeta={{
          title: initialCaseData.resolvedProfile.displayTitle,
          specialty: caseData.specialty,
          patientAge: initialCaseData.resolvedProfile.age,
          patientSex: initialCaseData.resolvedProfile.sex,
          caseId: caseData.id,
        }}
        backHref="/dashboard/prassi"
      >
        <SimulatorClient
          initialCaseData={initialCaseData}
          isVariant={isVariant}
          sessionId={sanitizeLiveSessionId(effectiveSessionId)}
          isAdmin={user.role === "ADMIN"}
          persistReports
          examCatalog={examCatalog ?? EXAM_DEFAULT_VALUES}
          caseExamOverrides={caseExamOverrides ?? {}}
          embedded
          backHref="/dashboard/prassi"
        />
      </LiveAequanClinicalWorkspace>
    );
  } catch (err) {
    // Next.js control-flow exceptions must not be swallowed.
    const digest =
      err && typeof err === "object" && "digest" in err
        ? String((err as { digest?: unknown }).digest ?? "")
        : "";
    if (
      digest.startsWith("NEXT_REDIRECT") ||
      digest.startsWith("NEXT_NOT_FOUND") ||
      (err && typeof err === "object" && (err as { digest?: string }).digest === "NEXT_HTTP_ERROR_FALLBACK;404")
    ) {
      throw err;
    }
    const offline = await renderFallbackPlay(rawId, undefined, { persistReports: isUsableDatabase(config.DATABASE_URL) });
    if (offline) return offline;
    return (
      <PlayLoadError
        caseId={rawId}
        message="Errore imprevisto durante il caricamento. Riprova tra qualche secondo."
      />
    );
  }
}
