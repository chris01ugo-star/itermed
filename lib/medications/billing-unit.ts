/** A cosa si riferisce il prezzo di un farmaco del ricettario. */
export const BILLING_UNITS = ["singola_dose", "confezione", "ciclo"] as const;

export type BillingUnit = (typeof BILLING_UNITS)[number];

export function isBillingUnit(value: unknown): value is BillingUnit {
  return typeof value === "string" && (BILLING_UNITS as readonly string[]).includes(value);
}

/**
 * Prima il valore del prontuario. Se manca (colonna non ancora migrata, sessione vecchia)
 * si ricava dalla formulazione: fiale e flaconi si contano a dose, il resto a confezione.
 */
export function resolveBillingUnit(input: { billingUnit?: unknown; dosageForm?: string | null }): BillingUnit {
  if (isBillingUnit(input.billingUnit)) return input.billingUnit;
  const form = (input.dosageForm ?? "").toLowerCase();
  if (/inala|nebulizz|collirio/.test(form)) return "confezione";
  return /\b(?:fial[ae]|flaconcino|flacone|siringa)\b/.test(form) ? "singola_dose" : "confezione";
}

const LABELS: Record<BillingUnit, string> = {
  singola_dose: "a dose",
  confezione: "a confezione",
  ciclo: "a ciclo",
};

export function billingUnitLabel(unit: BillingUnit): string {
  return LABELS[unit];
}
