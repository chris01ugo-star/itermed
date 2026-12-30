import { z } from "zod";
import { getSessionUserId, unauthorizedJson } from "@/lib/api-session";
import { authorizeOwnedLiveSession } from "@/lib/access";
import { appendRecapEntries, loadSessionRecap } from "@/lib/services/session-recap-service";

export const runtime = "nodejs";

const DAY_MS = 86_400_000;

/** Solo azioni che il browser conosce per primo. Esami, farmaci e diagnosi li registra il server. */
const bodySchema = z.object({
  sessionId: z.string().min(1),
  caseId: z.string().min(1),
  events: z
    .array(
      z.object({
        id: z.string().regex(/^[\w-]{8,64}$/),
        kind: z.enum(["manovra", "pressione", "procedura", "nota"]),
        ref: z.string().max(120).optional(),
        title: z.string().trim().min(1).max(240),
        text: z.string().max(2000).optional(),
        /** Millisecondi trascorsi dall'azione: l'orologio che conta è quello del server. */
        ageMs: z.number().finite().min(0).max(DAY_MS).default(0),
      }),
    )
    .min(1)
    .max(50),
});

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return unauthorizedJson();

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid body" }, { status: 400 });

  const access = await authorizeOwnedLiveSession({
    userId,
    sessionId: parsed.data.sessionId,
    expectedCaseId: parsed.data.caseId,
  });
  if (!access.ok) return Response.json({ error: access.error, code: access.code }, { status: access.status });

  const now = Date.now();
  const saved = await appendRecapEntries(
    access.liveSessionId,
    parsed.data.events.map((event) => ({
      id: event.id,
      kind: event.kind,
      title: event.title,
      payload: { ref: event.ref, text: event.text },
      at: new Date(now - event.ageMs),
    })),
  );
  return saved
    ? Response.json({ ok: true })
    : Response.json({ error: "Recap non salvato. Riprova." }, { status: 503 });
}

export async function GET(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return unauthorizedJson();

  const url = new URL(req.url);
  const caseId = url.searchParams.get("caseId")?.trim();
  if (!caseId) return Response.json({ error: "caseId required" }, { status: 400 });
  const access = await authorizeOwnedLiveSession({
    userId,
    sessionId: url.searchParams.get("sessionId"),
    expectedCaseId: caseId,
  });
  if (!access.ok) return Response.json({ error: access.error, code: access.code }, { status: access.status });

  const source = await loadSessionRecap(access.liveSessionId);
  if (!source) return Response.json({ error: "Session not found" }, { status: 404 });
  return Response.json({ recap: source.recap });
}
