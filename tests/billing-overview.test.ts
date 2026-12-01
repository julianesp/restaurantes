// lib/billing-overview.ts: próximos cobros, cartera por mes y checkouts abandonados de /panel/facturacion.

import { billingState, MONTHLY_PRICE_COP } from "@/lib/billing";
import {
  abandonedCheckouts, buildLedger, chargeForecast, lastMonths, upcomingCharges,
  type LedgerPayment, type LedgerRestaurant,
} from "@/lib/billing-overview";

// 15 de noviembre de 2026, mediodía en Colombia
const NOW = new Date("2026-11-15T17:00:00.000Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

function rest(id: string, over: Partial<Omit<LedgerRestaurant, "billing">> = {}): LedgerRestaurant {
  const base = {
    id, name: id, slug: id, plan: "monthly", owner_email: `${id}@x.co`, created_at: days(-200),
    trial_ends_at: days(-186), paid_until: null as string | null, settings: {}, status: "active", ...over,
  };
  return { ...base, billing: billingState(base, NOW) };
}

let seq = 0;
const pay = (restaurant_id: string, over: Partial<LedgerPayment> = {}): LedgerPayment => ({
  id: `p${++seq}`, restaurant_id, reference: `BRSY-${seq}`, amount: MONTHLY_PRICE_COP, months: 1,
  status: "approved", period_start: null, period_end: null, created_at: days(-1), ...over,
});

describe("upcomingCharges", () => {
  it("incluye renovaciones y fines de prueba en 30 días y vencidos en gracia, ordenados por fecha", () => {
    const rows = [
      rest("renueva", { paid_until: days(10) }),
      rest("prueba", { created_at: days(-10), trial_ends_at: days(4) }),
      rest("gracia", { paid_until: days(-2) }),
      rest("lejos", { paid_until: days(45) }),
      rest("suspendido", { paid_until: days(-30) }),
      rest("demo", { plan: "legacy" }),
    ];
    const charges = upcomingCharges(rows);
    expect(charges.map((c) => [c.restaurant.id, c.kind])).toEqual([
      ["gracia", "overdue"],
      ["prueba", "trial_end"],
      ["renueva", "renewal"],
    ]);
    expect(charges[0].graceUntil).not.toBeNull();

    expect(chargeForecast(charges)).toEqual({
      renewals7: 0,
      renewals30: MONTHLY_PRICE_COP,
      overdue: MONTHLY_PRICE_COP,
      trials30: MONTHLY_PRICE_COP,
    });
  });
});

describe("lastMonths", () => {
  it("cuenta en hora de Colombia y cruza el año", () => {
    expect(lastMonths(3, NOW)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(lastMonths(2, new Date("2026-01-01T03:00:00Z"))).toEqual(["2025-11", "2025-12"]); // aún 31 dic en Colombia
  });
});

describe("buildLedger", () => {
  it("marca cada mes como prueba, pagado, cortesía o sin pagar", () => {
    // Prueba en septiembre, pagó octubre, no pagó nada después
    const a = rest("a", { created_at: "2026-09-10T15:00:00Z", trial_ends_at: "2026-09-24T15:00:00Z", paid_until: "2026-10-24T15:00:00Z" });
    // Se le extendió el acceso a mano hasta diciembre sin pago
    const b = rest("b", { created_at: "2026-08-01T15:00:00Z", trial_ends_at: "2026-08-15T15:00:00Z", paid_until: "2026-12-20T15:00:00Z" });
    const payments = [
      pay("a", { period_start: "2026-09-24T15:00:00Z", period_end: "2026-10-24T15:00:00Z", created_at: "2026-09-23T15:00:00Z" }),
      pay("a", { status: "pending", created_at: "2026-11-01T15:00:00Z" }),
    ];
    const ledger = buildLedger([a, b], payments, 4, NOW);
    expect(ledger.months).toEqual(["2026-08", "2026-09", "2026-10", "2026-11"]);

    const row = (id: string) => ledger.rows.find((r) => r.restaurant.id === id)!;
    expect(row("a").cells.map((c) => c.state)).toEqual(["none", "paid", "paid", "unpaid"]);
    // Septiembre: del 10 al 24 prueba, del 24 en adelante pagado; nada sin cubrir
    expect(row("a").cells[1]).toMatchObject({ gapDays: 0, collected: MONTHLY_PRICE_COP });
    // Octubre quedó cubierto solo hasta el 24
    expect(row("a").cells[2].gapDays).toBe(7);
    expect(row("a").unpaidMonths).toBe(1);

    expect(row("b").cells.map((c) => c.state)).toEqual(["courtesy", "courtesy", "courtesy", "courtesy"]);

    // Lo que más debe va primero; los pendientes no cuentan como cobrado
    expect(ledger.rows[0].restaurant.id).toBe("a");
    expect(ledger.totals).toEqual([0, MONTHLY_PRICE_COP, 0, 0]);
  });

  it("el mes en curso solo se evalúa hasta hoy y la demo no aparece", () => {
    const r = rest("nuevo", { created_at: days(-3), trial_ends_at: days(11) });
    const ledger = buildLedger([r, rest("demo", { plan: "legacy" })], [], 2, NOW);
    expect(ledger.rows).toHaveLength(1);
    expect(ledger.rows[0].cells.map((c) => [c.state, c.gapDays])).toEqual([["none", 0], ["trial", 0]]);
  });
});

describe("abandonedCheckouts", () => {
  it("lista pendientes de más de una hora y de menos de 60 días, y marca los que pagaron después", () => {
    const rows = [rest("a"), rest("b"), rest("demo", { plan: "legacy" })];
    const payments = [
      pay("a", { id: "viejo", status: "pending", created_at: days(-90) }),
      pay("a", { id: "reciente", status: "pending", created_at: new Date(NOW.getTime() - 10 * 60_000).toISOString() }),
      pay("a", { id: "abandonado", status: "pending", created_at: days(-5) }),
      pay("b", { id: "resuelto", status: "pending", created_at: days(-6) }),
      pay("b", { status: "approved", created_at: days(-6 + 0.01) }),
      pay("demo", { id: "demo", status: "pending", created_at: days(-2) }),
      pay("b", { id: "rechazado", status: "rejected", created_at: days(-2) }),
    ];
    const out = abandonedCheckouts(rows, payments, NOW);
    expect(out.map((a) => [a.payment.id, a.paidLater])).toEqual([
      ["abandonado", false],
      ["resuelto", true],
    ]);
  });
});
