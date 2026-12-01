/**
 * Vista de facturación de la plataforma (/panel/facturacion): próximos cobros, cartera por mes y
 * checkouts abandonados. Puro (sin dependencias de servidor) para poder probarlo con fechas fijas.
 */

import type { BillingState } from "@/lib/billing";

const DAY_MS = 86_400_000;
/** Colombia es UTC-5 todo el año: la medianoche local son las 05:00 UTC. */
const COT_OFFSET_MS = 5 * 3_600_000;

/** Lo mínimo de un restaurante que necesita esta vista (PlatformRestaurant lo cumple). */
export interface LedgerRestaurant {
  id: string;
  name: string;
  slug: string;
  plan: string;
  owner_email: string;
  created_at: string;
  trial_ends_at: string | null;
  paid_until: string | null;
  settings: Record<string, unknown>;
  billing: BillingState;
}

/** Lo mínimo de un cobro de la mensualidad. */
export interface LedgerPayment {
  id: string;
  restaurant_id: string;
  reference: string;
  amount: number;
  months: number;
  status: "pending" | "approved" | "rejected" | "failed";
  period_start: string | null;
  period_end: string | null;
  created_at: string;
}

const time = (iso: string) => new Date(iso).getTime();
const monthOf = (ms: number) => new Date(ms - COT_OFFSET_MS).toISOString().slice(0, 7);
/** Inicio (UTC) del mes AAAA-MM en hora de Colombia. */
export const monthStartMs = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, 1) + COT_OFFSET_MS;
};
const nextMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
};

// ---------------------------------------------------------------------------
// Próximos cobros
// ---------------------------------------------------------------------------

export type ChargeKind = "renewal" | "trial_end" | "overdue";

export interface UpcomingCharge {
  restaurant: LedgerRestaurant;
  kind: ChargeKind;
  /** Fecha en que vence (o venció) el acceso. */
  due: string;
  daysLeft: number;
  /** Último día de gracia, solo si ya venció. */
  graceUntil: string | null;
}

/**
 * Restaurantes que deben pagar pronto: mensualidad o prueba que vence en los próximos `horizonDays`
 * días, y los ya vencidos que siguen en días de gracia. Del que vence antes al que vence después.
 */
export function upcomingCharges(rows: LedgerRestaurant[], horizonDays = 30): UpcomingCharge[] {
  const out: UpcomingCharge[] = [];
  for (const r of rows) {
    const b = r.billing;
    if (r.plan === "legacy" || !b.accessUntil || b.daysLeft === null) continue;
    if (b.status === "grace") {
      out.push({ restaurant: r, kind: "overdue", due: b.accessUntil, daysLeft: b.daysLeft, graceUntil: b.graceUntil });
    } else if ((b.status === "active" || b.status === "trial") && b.daysLeft <= horizonDays) {
      out.push({ restaurant: r, kind: b.status === "active" ? "renewal" : "trial_end", due: b.accessUntil, daysLeft: b.daysLeft, graceUntil: null });
    }
  }
  return out.sort((a, b) => time(a.due) - time(b.due));
}

export interface ChargeForecast {
  /** Renovaciones de restaurantes que ya pagan, en los próximos 7 y 30 días. */
  renewals7: number;
  renewals30: number;
  /** Lo que entraría si los que están en gracia pagan hoy. */
  overdue: number;
  /** Lo que entraría si todas las pruebas que terminan en 30 días se convierten. */
  trials30: number;
}

export function chargeForecast(charges: UpcomingCharge[]): ChargeForecast {
  const sum = (pred: (c: UpcomingCharge) => boolean) =>
    charges.filter(pred).reduce((s, c) => s + c.restaurant.billing.price, 0);
  return {
    renewals7: sum((c) => c.kind === "renewal" && c.daysLeft <= 7),
    renewals30: sum((c) => c.kind === "renewal"),
    overdue: sum((c) => c.kind === "overdue"),
    trials30: sum((c) => c.kind === "trial_end"),
  };
}

// ---------------------------------------------------------------------------
// Cartera por mes
// ---------------------------------------------------------------------------

/**
 * Estado de un restaurante en un mes:
 * - paid: algún pago aprobado cubre parte del mes
 * - courtesy: acceso extendido a mano desde la plataforma, sin pago
 * - trial: prueba gratis
 * - unpaid: estaba registrado y nada cubrió el mes
 * - none: aún no se había registrado
 */
export type MonthState = "paid" | "courtesy" | "trial" | "unpaid" | "none";

export interface LedgerCell {
  month: string;
  state: MonthState;
  /** Días del mes (hasta hoy, si es el mes en curso) que ningún pago, prueba ni cortesía cubrió. */
  gapDays: number;
  /** Cobrado (aprobado) a este restaurante con fecha de este mes. */
  collected: number;
}

export interface LedgerRow {
  restaurant: LedgerRestaurant;
  cells: LedgerCell[];
  /** Meses del rango (ya registrado) sin nada que los cubriera. */
  unpaidMonths: number;
}

export interface Ledger {
  months: string[];
  rows: LedgerRow[];
  /** Total cobrado por mes, todos los restaurantes. */
  totals: number[];
}

/** Los últimos `count` meses en hora de Colombia, del más antiguo al actual (AAAA-MM). */
export function lastMonths(count: number, now = new Date()): string[] {
  const out = [monthOf(now.getTime())];
  while (out.length < count) {
    const [y, m] = out[0].split("-").map(Number);
    out.unshift(new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7));
  }
  return out;
}

type Interval = [number, number];

/** Milisegundos de [from, to) cubiertos por la unión de los intervalos. */
function covered(intervals: Interval[], from: number, to: number): number {
  const clipped = intervals
    .map(([a, b]): Interval => [Math.max(a, from), Math.min(b, to)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let end = from;
  for (const [a, b] of clipped) {
    const start = Math.max(a, end);
    if (b > start) {
      total += b - start;
      end = b;
    }
  }
  return total;
}

export function buildLedger(
  restaurants: LedgerRestaurant[],
  payments: LedgerPayment[],
  monthCount: number,
  now = new Date()
): Ledger {
  const months = lastMonths(monthCount, now);
  const nowMs = now.getTime();
  const approved = payments.filter((p) => p.status === "approved");
  const real = restaurants.filter((r) => r.plan !== "legacy");

  const rows = real.map((r): LedgerRow => {
    const mine = approved.filter((p) => p.restaurant_id === r.id);
    const created = time(r.created_at);
    const paid: Interval[] = mine
      .filter((p) => p.period_start && p.period_end)
      .map((p) => [time(p.period_start!), time(p.period_end!)]);
    const trial: Interval[] = r.trial_ends_at ? [[created, time(r.trial_ends_at)]] : [];
    // "Extender acceso" mueve paid_until sin registrar pago: lo que pase del último periodo pagado es cortesía
    const coveredUntil = Math.max(created, ...paid.map(([, b]) => b), ...trial.map(([, b]) => b));
    const courtesy: Interval[] = r.paid_until && time(r.paid_until) > coveredUntil ? [[coveredUntil, time(r.paid_until)]] : [];

    const cells = months.map((month): LedgerCell => {
      const start = monthStartMs(month);
      const end = Math.min(monthStartMs(nextMonth(month)), nowMs);
      const collected = mine.filter((p) => monthOf(time(p.created_at)) === month).reduce((s, p) => s + p.amount, 0);
      const from = Math.max(start, created);
      if (from >= end) return { month, state: "none", gapDays: 0, collected };

      const gapMs = end - from - covered([...paid, ...courtesy, ...trial], from, end);
      const gapDays = Math.floor(gapMs / DAY_MS);
      const state: MonthState = covered(paid, from, end) > 0
        ? "paid"
        : covered(courtesy, from, end) > 0
          ? "courtesy"
          : covered(trial, from, end) > 0
            ? "trial"
            : "unpaid";
      return { month, state, gapDays, collected };
    });

    return { restaurant: r, cells, unpaidMonths: cells.filter((c) => c.state === "unpaid").length };
  });

  const totals = months.map((month) =>
    approved
      .filter((p) => monthOf(time(p.created_at)) === month && real.some((r) => r.id === p.restaurant_id))
      .reduce((s, p) => s + p.amount, 0)
  );

  // Primero los que más deben, luego por nombre
  rows.sort((a, b) => b.unpaidMonths - a.unpaidMonths || a.restaurant.name.localeCompare(b.restaurant.name, "es"));
  return { months, rows, totals };
}

// ---------------------------------------------------------------------------
// Checkouts abandonados
// ---------------------------------------------------------------------------

export interface AbandonedCheckout {
  payment: LedgerPayment;
  restaurant: LedgerRestaurant;
  /** Pagó después por otro checkout (o se le registró un pago manual): ya no hay que perseguirlo. */
  paidLater: boolean;
}

/**
 * Checkouts de la mensualidad que quedaron pendientes: el dueño abrió ePayco y no terminó, o pagó
 * y el aviso no llegó (eso se arregla en Reconciliar). Se ignoran los de menos de `minAgeMinutes`
 * (pueden seguir en curso) y los de hace más de `maxAgeDays`.
 */
export function abandonedCheckouts(
  restaurants: LedgerRestaurant[],
  payments: LedgerPayment[],
  now = new Date(),
  { minAgeMinutes = 60, maxAgeDays = 60 } = {}
): AbandonedCheckout[] {
  const nowMs = now.getTime();
  const byId = new Map(restaurants.filter((r) => r.plan !== "legacy").map((r) => [r.id, r]));
  return payments
    .filter((p) => p.status === "pending")
    .filter((p) => {
      const age = nowMs - time(p.created_at);
      return age >= minAgeMinutes * 60_000 && age <= maxAgeDays * DAY_MS;
    })
    .flatMap((p) => {
      const restaurant = byId.get(p.restaurant_id);
      if (!restaurant) return [];
      const paidLater = payments.some(
        (o) => o.restaurant_id === p.restaurant_id && o.status === "approved" && time(o.created_at) > time(p.created_at)
      );
      return [{ payment: p, restaurant, paidLater }];
    })
    // Primero los que siguen sin pagar, y de ahí los más recientes
    .sort((a, b) => Number(a.paidLater) - Number(b.paidLater) || time(b.payment.created_at) - time(a.payment.created_at));
}
