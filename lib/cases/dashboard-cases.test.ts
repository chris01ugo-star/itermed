/**
 * Ogni caso elencato in dashboard deve aprirsi e poter avviare una sessione.
 * Il database di prova conserva, ancora attive, le righe dei casi ritirati dal catalogo.
 *
 *   npx tsx --import ./scripts/allow-server-only.mjs --experimental-test-module-mocks --test lib/cases/dashboard-cases.test.ts
 */
import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import type { ClinicalCaseRow } from "@/components/dashboard/ClinicalCaseCard";

const USER = "user-1";
const RETIRED = [
  "CARDIO-004", "CARDIO-016", "CARDIO-017", "CARDIO-019", "CARDIO-020",
  "GASTRO-009", "GASTRO-010", "GASTRO-013", "GASTRO-021", "GASTRO-026",
  "PNEUMO-026", "PNEUMO-027", "PNEUMO-028", "PNEUMO-029", "PNEUMO-030",
];
const LEGACY_DEMOS = ["cs_001", "cs_002", "cs_003"];

function dbRow(id: string, createdById: string, isGlobal = true) {
  return {
    id,
    title: `Riga ${id}`,
    difficulty: "MEDIUM",
    specialty: "Cardiologia",
    isGlobal,
    isActive: true,
    createdById,
    baselineExamFindings: null,
    medicalSpecialty: null,
  };
}

// Le righe ritirate possono appartenere proprio all'utente: il primo che apre un caso ne diventa autore.
const rows = [
  ...RETIRED.map((id, index) => dbRow(id, index % 2 ? USER : "altro-utente")),
  ...LEGACY_DEMOS.map((id) => dbRow(id, USER)),
  dbRow("CARDIO-001", "altro-utente"),
  dbRow("CAR-F01", USER),
  dbRow("cm5personale0001", USER, false),
  dbRow("cm5globale000001", "altro-utente"),
];

type IdWhere = { id?: string | { in: string[] } };
const byId = ({ where }: { where: IdWhere }) =>
  rows.find((row) => (typeof where.id === "string" ? row.id === where.id : where.id?.in.includes(row.id))) ?? null;

mock.module("@/lib/prisma", {
  namedExports: {
    prisma: {
      clinicalCase: {
        // Restituisce tutto, senza applicare `where`: il filtro deve reggere anche da solo.
        findMany: async ({ where }: { where: { isActive?: boolean } }) => (where.isActive === false ? [] : rows),
        findFirst: async (args: { where: IdWhere }) => byId(args),
        findUnique: async (args: { where: IdWhere }) => byId(args),
        count: async (args: { where: IdWhere }) => (byId(args) ? 1 : 0),
      },
    },
  },
});

describe("casi elencati in dashboard", () => {
  let listed: ClinicalCaseRow[] = [];
  let catalogIds = new Set<string>();

  before(async () => {
    const { fetchDashboardCaseRows } = await import("@/lib/cases/dashboard-cases");
    const { getCaseRegistry } = await import("@/lib/data/cases/registry");
    catalogIds = new Set((await getCaseRegistry()).map((item) => item.id));
    listed = await fetchDashboardCaseRows(USER);
  });

  it("mostra tutto il catalogo, una volta sola, più i casi personali", () => {
    assert.ok(catalogIds.size >= 327, `catalogo: ${catalogIds.size}`);
    const ids = listed.map((row) => row.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids.filter((id) => !catalogIds.has(id)), ["cm5personale0001"]);
    assert.deepEqual([...catalogIds].filter((id) => !ids.includes(id)), []);
  });

  it("esclude i casi ritirati e le vecchie demo anche se attivi nel database", async () => {
    const { getPrassiRegistryCaseRows } = await import("@/lib/data/cases/registry");
    const exposed = new Set([...listed, ...(await getPrassiRegistryCaseRows())].map((row) => row.id));
    assert.deepEqual([...RETIRED, ...LEGACY_DEMOS].filter((id) => exposed.has(id)), []);
  });

  it("ogni caso in elenco si apre e può avviare una sessione", async () => {
    const { assertUserCanPlayCase, userCanPlayCase } = await import("@/lib/access");
    const { getFallbackCase } = await import("@/lib/cases/fallback-cases");
    const { findClinicalCaseForSimulation } = await import("@/lib/cases/ensure-registered-case");
    const broken: string[] = [];
    for (const { id } of listed) {
      const opens =
        (await userCanPlayCase(USER, id)) &&
        Boolean((await getFallbackCase(id)) ?? (await findClinicalCaseForSimulation(id)));
      if (!opens || (await assertUserCanPlayCase(USER, id))) broken.push(id);
    }
    assert.deepEqual(broken, []);
  });

  it("l'URL diretto di un caso ritirato resta bloccato", async () => {
    const { assertUserCanPlayCase, userCanPlayCase } = await import("@/lib/access");
    const { getFallbackCase } = await import("@/lib/cases/fallback-cases");
    for (const id of [...RETIRED, "cardio-017"]) {
      assert.equal(await userCanPlayCase(USER, id), false, id);
      assert.equal(await getFallbackCase(id), undefined, id);
      assert.equal((await assertUserCanPlayCase(USER, id))?.status, 403, id);
    }
  });
});
