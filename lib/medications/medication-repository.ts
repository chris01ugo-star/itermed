import type { Prisma } from "@prisma/client";
import { resolveAifaBand, type AifaBand } from "@/lib/medications/aifa-band";
import { resolveBillingUnit, type BillingUnit } from "@/lib/medications/billing-unit";
import { visibleMedicationName } from "@/lib/medications/dci";
import { getPrismaClient } from "@/lib/prisma";

export type MedicationListItem = {
  id: string;
  commercialName: string;
  activeIngredient: string;
  dosageForm: string;
  price: number;
  category: string;
  aifaBand: AifaBand;
  /** Cosa copre `price`. */
  billingUnit: BillingUnit;
};

type MedicationRow = {
  id: string;
  commercialName: string;
  activeIngredient: string;
  dosageForm: string;
  price: number;
  category: string;
  aifaBand?: string | null;
  billingUnit?: string | null;
};

type MedicationDelegate = {
  findMany: (args: Record<string, unknown>) => Promise<MedicationRow[]>;
  findUnique: (args: Record<string, unknown>) => Promise<MedicationRow | null>;
};

/**
 * Prisma maps model `Medication` → client accessor `prisma.medication` (camelCase).
 * Next.js can keep a webpack-bundled PrismaClient from before `prisma generate`,
 * where `prisma.medication` is undefined.
 */
function medicationDelegate(): MedicationDelegate | null {
  const client = getPrismaClient() as unknown as {
    medication?: MedicationDelegate;
  };
  const delegate = client.medication;
  if (!delegate?.findMany || !delegate?.findUnique) return null;
  return delegate;
}

function toListItem(row: MedicationRow): MedicationListItem {
  const activeIngredient = visibleMedicationName(row.commercialName, row.activeIngredient);
  return {
    id: row.id,
    // Public catalog label is the Italian DCI. Commercial names stay search-only.
    commercialName: activeIngredient,
    activeIngredient,
    dosageForm: row.dosageForm,
    price: Number(row.price),
    category: row.category,
    aifaBand: resolveAifaBand(row),
    billingUnit: resolveBillingUnit(row),
  };
}

function isUnknownAifaBandSelect(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /aifaBand|Unknown (?:arg|field)|column/i.test(msg);
}

/**
 * Le anteprime leggono il database di produzione senza migrarlo: finché la migrazione non è
 * passata la colonna manca e l'unità si ricava dalla formulazione.
 */
async function withOptionalBillingUnit<T>(read: (select: Record<string, true>) => Promise<T>): Promise<T> {
  const select = { ...BASE_SELECT, aifaBand: true } as const;
  try {
    return await read({ ...select, billingUnit: true });
  } catch (error) {
    if (!/billingUnit/.test(error instanceof Error ? error.message : String(error))) throw error;
    return read(select);
  }
}

function isUnknownSearchAliases(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /searchAliases/i.test(msg);
}

const BASE_SELECT = {
  id: true,
  commercialName: true,
  activeIngredient: true,
  dosageForm: true,
  price: true,
  category: true,
} as const;

function mapRawRows(rows: unknown): MedicationRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (row): row is MedicationRow =>
      Boolean(row) &&
      typeof row === "object" &&
      typeof (row as MedicationRow).id === "string" &&
      typeof (row as MedicationRow).commercialName === "string",
  );
}

async function listMedicationsRawWithoutAliases(filters?: {
  q?: string;
  category?: string;
  take?: number;
}): Promise<MedicationRow[]> {
  const prisma = getPrismaClient();
  const take = Math.min(Math.max(filters?.take ?? 40, 1), 80);
  const q = filters?.q?.trim() ?? "";
  const category = filters?.category?.trim() ?? "";
  const pattern = q ? `%${q}%` : null;

  if (pattern && category) {
    return mapRawRows(
      await prisma.$queryRaw`
        SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
               to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
        FROM "Medication"
        WHERE category ILIKE ${category}
          AND (
            "commercialName" ILIKE ${pattern}
            OR "activeIngredient" ILIKE ${pattern}
            OR "dosageForm" ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
        ORDER BY category ASC, "activeIngredient" ASC
        LIMIT ${take}
      `,
    );
  }
  if (pattern) {
    return mapRawRows(
      await prisma.$queryRaw`
        SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
               to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
        FROM "Medication"
        WHERE "commercialName" ILIKE ${pattern}
           OR "activeIngredient" ILIKE ${pattern}
           OR "dosageForm" ILIKE ${pattern}
           OR category ILIKE ${pattern}
        ORDER BY category ASC, "activeIngredient" ASC
        LIMIT ${take}
      `,
    );
  }
  if (category) {
    return mapRawRows(
      await prisma.$queryRaw`
        SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
               to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
        FROM "Medication"
        WHERE category ILIKE ${category}
        ORDER BY category ASC, "activeIngredient" ASC
        LIMIT ${take}
      `,
    );
  }
  return mapRawRows(
    await prisma.$queryRaw`
      SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
             to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
      FROM "Medication"
      ORDER BY category ASC, "activeIngredient" ASC
      LIMIT ${take}
    `,
  );
}

async function listMedicationsRaw(filters?: {
  q?: string;
  category?: string;
  take?: number;
}): Promise<MedicationRow[]> {
  const prisma = getPrismaClient();
  const take = Math.min(Math.max(filters?.take ?? 40, 1), 80);
  const q = filters?.q?.trim() ?? "";
  const category = filters?.category?.trim() ?? "";
  const pattern = q ? `%${q}%` : null;

  try {
    if (pattern && category) {
      return mapRawRows(
        await prisma.$queryRaw`
          SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
                 to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
          FROM "Medication"
          WHERE category ILIKE ${category}
            AND (
              "commercialName" ILIKE ${pattern}
              OR "activeIngredient" ILIKE ${pattern}
              OR "dosageForm" ILIKE ${pattern}
              OR category ILIKE ${pattern}
              OR EXISTS (
                SELECT 1 FROM unnest(COALESCE("searchAliases", ARRAY[]::text[])) AS alias
                WHERE alias ILIKE ${pattern}
              )
            )
          ORDER BY category ASC, "activeIngredient" ASC
          LIMIT ${take}
        `,
      );
    }
    if (pattern) {
      return mapRawRows(
        await prisma.$queryRaw`
          SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
                 to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
          FROM "Medication"
          WHERE "commercialName" ILIKE ${pattern}
             OR "activeIngredient" ILIKE ${pattern}
             OR "dosageForm" ILIKE ${pattern}
             OR category ILIKE ${pattern}
             OR EXISTS (
               SELECT 1 FROM unnest(COALESCE("searchAliases", ARRAY[]::text[])) AS alias
               WHERE alias ILIKE ${pattern}
             )
          ORDER BY category ASC, "activeIngredient" ASC
          LIMIT ${take}
        `,
      );
    }
    if (category) {
      return mapRawRows(
        await prisma.$queryRaw`
          SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
                 to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
          FROM "Medication"
          WHERE category ILIKE ${category}
          ORDER BY category ASC, "activeIngredient" ASC
          LIMIT ${take}
        `,
      );
    }
    return mapRawRows(
      await prisma.$queryRaw`
        SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
               to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
        FROM "Medication"
        ORDER BY category ASC, "activeIngredient" ASC
        LIMIT ${take}
      `,
    );
  } catch (error) {
    if (isUnknownSearchAliases(error)) {
      return listMedicationsRawWithoutAliases(filters);
    }
    if (!isUnknownAifaBandSelect(error)) throw error;
    return mapRawRows(
      await prisma.$queryRaw`
        SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category
        FROM "Medication"
        ORDER BY category ASC, "activeIngredient" ASC
        LIMIT ${take}
      `,
    );
  }
}

async function getMedicationByIdRaw(id: string): Promise<MedicationRow | null> {
  const prisma = getPrismaClient();
  try {
    const rows = mapRawRows(
      await prisma.$queryRaw`
        SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category, "aifaBand",
               to_jsonb("Medication") ->> 'billingUnit' AS "billingUnit"
        FROM "Medication"
        WHERE id = ${id}
        LIMIT 1
      `,
    );
    return rows[0] ?? null;
  } catch (error) {
    if (!isUnknownAifaBandSelect(error)) throw error;
    const rows = mapRawRows(
      await prisma.$queryRaw`
        SELECT id, "commercialName", "activeIngredient", "dosageForm", price, category
        FROM "Medication"
        WHERE id = ${id}
        LIMIT 1
      `,
    );
    return rows[0] ?? null;
  }
}

export async function listMedications(filters?: {
  q?: string;
  category?: string;
  take?: number;
}): Promise<MedicationListItem[]> {
  const delegate = medicationDelegate();
  // Alias search needs ILIKE on text[]; Prisma `has` is exact-only.
  if (!delegate || filters?.q?.trim()) {
    return (await listMedicationsRaw(filters)).map(toListItem);
  }

  const where: Prisma.MedicationWhereInput = {};

  if (filters?.category?.trim()) {
    where.category = { equals: filters.category.trim(), mode: "insensitive" };
  }

  try {
    const rows = await withOptionalBillingUnit((select) =>
      delegate.findMany({
        where,
        select,
        orderBy: [{ category: "asc" }, { activeIngredient: "asc" }],
        take: filters?.take ?? 40,
      }),
    );
    return rows.map(toListItem);
  } catch (error) {
    if (!isUnknownAifaBandSelect(error)) throw error;
    try {
      const rows = await delegate.findMany({
        where,
        select: BASE_SELECT,
        orderBy: [{ category: "asc" }, { activeIngredient: "asc" }],
        take: filters?.take ?? 40,
      });
      return rows.map(toListItem);
    } catch {
      return (await listMedicationsRaw(filters)).map(toListItem);
    }
  }
}

export async function getMedicationById(id: string): Promise<MedicationListItem | null> {
  const delegate = medicationDelegate();
  if (!delegate) {
    const row = await getMedicationByIdRaw(id);
    return row ? toListItem(row) : null;
  }

  try {
    const row = await withOptionalBillingUnit((select) => delegate.findUnique({ where: { id }, select }));
    return row ? toListItem(row) : null;
  } catch (error) {
    if (!isUnknownAifaBandSelect(error)) throw error;
    try {
      const row = await delegate.findUnique({
        where: { id },
        select: BASE_SELECT,
      });
      return row ? toListItem(row) : null;
    } catch {
      const row = await getMedicationByIdRaw(id);
      return row ? toListItem(row) : null;
    }
  }
}
