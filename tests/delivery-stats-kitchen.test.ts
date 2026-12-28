// Domicilios / para recoger en las estadísticas (lib/stats.ts soldItems) y en la cocina
// (/api/orders/delivery GET/PATCH con staffCtx). SQL real (node:sqlite) con todas las migraciones.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fakeD1, type FakeCall } from "./mocks/cloudflare-workers";

const headerStore = new Map<string, string>();
jest.mock("next/headers", () => ({
  headers: async () => ({ get: (k: string) => headerStore.get(k.toLowerCase()) ?? null }),
}));

type FakeUser = { emailAddresses: Array<{ emailAddress: string; verification: { status: string } }> };
let currentUserValue: FakeUser | null = null;
jest.mock("@clerk/nextjs/server", () => ({ currentUser: async () => currentUserValue }));

const as = (email: string | null) => {
  currentUserValue = email ? { emailAddresses: [{ emailAddress: email, verification: { status: "verified" } }] } : null;
};

let db: DatabaseSync;
let stats: typeof import("@/lib/stats");
let delivery: typeof import("@/app/api/orders/delivery/route");

const MIGRATIONS = readdirSync(join(__dirname, "../migrations")).filter((f) => /^0\d+_.*\.sql$/.test(f)).sort();
const REST = "rest-pizza";
const future = new Date(Date.now() + 10 * 86_400_000).toISOString();
const now = new Date().toISOString();

function addTableOrder(id: string, status: string, lines: Array<[string, string, string, number]>, restaurant = REST) {
  db.prepare("INSERT INTO table_orders (id, restaurant_id, order_number, table_id, total, status, created_at, updated_at) VALUES (?, ?, ?, '1', 0, ?, ?, ?)")
    .run(id, restaurant, `ORDER-${id}`, status, now, now);
  for (const [itemId, name, price, qty] of lines) {
    const unit = parseInt(price.replace(/\D/g, ""), 10);
    db.prepare("INSERT INTO table_order_items (restaurant_id, order_id, item_id, item_name, item_description, item_price, quantity, subtotal) VALUES (?, ?, ?, ?, 'Completa', ?, ?, ?)")
      .run(restaurant, id, itemId, name, price, qty, unit * qty);
  }
}

function addDelivery(id: string, status: string, service: string, items: Array<{ id: string; name: string; quantity: number; unitPrice: number; details?: string[] }>, restaurant = REST) {
  const subtotal = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  db.prepare(`INSERT INTO delivery_orders (id, restaurant_id, order_number, service, customer_name, customer_phone, address, payment, items, subtotal, delivery_fee, total, status)
              VALUES (?, ?, ?, ?, 'Ana', '3001234567', 'Calle 1', 'Nequi', ?, ?, 3000, ?, ?)`)
    .run(id, restaurant, `D-${id}`, service, JSON.stringify(items), subtotal, subtotal + 3000, status);
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const m of MIGRATIONS) db.exec(readFileSync(join(__dirname, "../migrations", m), "utf8"));
  fakeD1.reset();
  fakeD1.respond = (c: FakeCall) => {
    const stmt = db.prepare(c.sql);
    const params = c.params as SQLInputValue[];
    if (c.method === "first") return stmt.get(...params) ?? null;
    if (c.method === "all") return stmt.all(...params);
    return { changes: Number(stmt.run(...params).changes) };
  };
  db.prepare("INSERT INTO restaurants (id, slug, name, status, plan, paid_until, owner_email, settings) VALUES (?, 'pizza', 'Pizza', 'active', 'monthly', ?, 'duena@pizza.co', '{}')").run(REST, future);
  db.prepare("INSERT INTO restaurants (id, slug, name, status, plan, paid_until, owner_email, settings) VALUES ('rest-otro', 'otro', 'Otro', 'active', 'monthly', ?, 'otro@otro.co', '{}')").run(future);
  const member = db.prepare("INSERT INTO restaurant_members (restaurant_id, email, role, name, active) VALUES (?, ?, ?, ?, 1)");
  member.run(REST, "duena@pizza.co", "owner", null);
  member.run(REST, "ana@pizza.co", "waiter", "Ana");
  member.run(REST, "chef@pizza.co", "chef", "Marta");

  headerStore.clear();
  headerStore.set("x-tenant-slug", "pizza");
  as(null);
  jest.isolateModules(() => {
    stats = require("@/lib/stats");
    delivery = require("@/app/api/orders/delivery/route");
  });
});

const req = (method: string, body?: object, path = "/api/orders/delivery") =>
  new Request(`https://pizza.brasaya.com${path}`, {
    method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });

describe("estadísticas con domicilios", () => {
  beforeEach(() => {
    addTableOrder("t1", "delivered", [["m1", "Bandeja", "$12.000", 2], ["m2", "Jugo", "$4.000", 1]]);
    addTableOrder("t-cancel", "cancelled", [["m1", "Bandeja", "$12.000", 5]]);
    addDelivery("d1", "delivered", "domicilio", [{ id: "m1", name: "Bandeja", quantity: 3, unitPrice: 12000 }]);
    addDelivery("d2", "pending", "recoger", [{ id: "m2", name: "Jugo", quantity: 1, unitPrice: 4000 }, { id: "meal:x:1", name: "Almuerzo", quantity: 1, unitPrice: 15000, details: ["Sopa"] }]);
    addDelivery("d-cancel", "cancelled", "domicilio", [{ id: "m1", name: "Bandeja", quantity: 9, unitPrice: 12000 }]);
    // Otro restaurante: nunca debe aparecer
    addTableOrder("t-otro", "delivered", [["m1", "Bandeja", "$12.000", 7]], "rest-otro");
    addDelivery("d-otro", "delivered", "domicilio", [{ id: "m1", name: "Bandeja", quantity: 7, unitPrice: 12000 }], "rest-otro");
  });

  it("suma mesa y domicilio en el mismo plato, sin cancelados ni otros restaurantes", async () => {
    const rows = await stats.itemStatistics(REST, "all");
    const bandeja = rows.find((r) => r.item_id === "m1")!;
    expect(bandeja).toMatchObject({ item_name: "Bandeja", item_price: 12000, total_quantity_sold: 5, total_revenue: 60000, order_count: 2, delivery_quantity: 3, item_description: "Completa" });
    expect(rows.find((r) => r.item_id === "m2")).toMatchObject({ total_quantity_sold: 2, delivery_quantity: 1 });
    expect(rows.find((r) => r.item_id === "meal:x:1")).toMatchObject({ total_quantity_sold: 1, total_revenue: 15000 });
    expect(rows[0].item_id).toBe("m1");
  });

  it("el resumen cuenta pedidos de mesa y domicilios (el envío no es venta de platos)", async () => {
    const [summary] = await stats.salesSummary(REST, "today");
    expect(summary).toMatchObject({
      total_orders: 3, delivery_orders: 2, total_items_sold: 8, total_revenue: 24000 + 4000 + 36000 + 4000 + 15000,
      most_popular_item: "Bandeja", most_popular_item_quantity: 5,
    });
  });

  it("el plato de la semana y los patrones por hora también ven los domicilios", async () => {
    const [winner] = await stats.weekWinner(REST);
    expect(winner).toMatchObject({ item_id: "m1", total_quantity_sold: 5 });
    const hours = await stats.hourlyPatterns(REST, "all");
    expect(hours.reduce((s, h) => s + Number(h.total_orders), 0)).toBe(3);
  });

  it("un JSON de platos dañado no rompe las estadísticas", async () => {
    db.prepare("UPDATE delivery_orders SET items = 'no es json' WHERE id = 'd1'").run();
    const rows = await stats.itemStatistics(REST, "all");
    expect(rows.find((r) => r.item_id === "m1")).toMatchObject({ total_quantity_sold: 2 });
  });
});

describe("cocina y domicilios", () => {
  beforeEach(() => {
    addDelivery("nuevo", "pending", "domicilio", [{ id: "m1", name: "Bandeja", quantity: 1, unitPrice: 12000 }]);
    addDelivery("prep", "preparing", "recoger", [{ id: "m1", name: "Bandeja", quantity: 1, unitPrice: 12000 }]);
    addDelivery("listo", "sent", "recoger", [{ id: "m1", name: "Bandeja", quantity: 1, unitPrice: 12000 }]);
    addDelivery("camino", "sent", "domicilio", [{ id: "m1", name: "Bandeja", quantity: 1, unitPrice: 12000 }]);
    addDelivery("hecho", "delivered", "domicilio", [{ id: "m1", name: "Bandeja", quantity: 1, unitPrice: 12000 }]);
    addDelivery("ajeno", "pending", "domicilio", [{ id: "m1", name: "Bandeja", quantity: 1, unitPrice: 12000 }], "rest-otro");
  });

  it("el chef ve solo los que están en curso y sin datos de contacto ni pago", async () => {
    as("chef@pizza.co");
    const res = await delivery.GET(req("GET"));
    expect(res.status).toBe(200);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    expect(rows.map((r) => r.id).sort()).toEqual(["listo", "nuevo", "prep"]);
    for (const r of rows) {
      expect(r).not.toHaveProperty("customer_phone");
      expect(r).not.toHaveProperty("address");
      expect(r).not.toHaveProperty("payment");
      expect(r.customer_name).toBe("Ana");
      expect(Array.isArray(r.items)).toBe(true);
    }
  });

  it("el panel ve todo con contacto; con ?active=1, solo lo que sigue en curso", async () => {
    as("duena@pizza.co");
    const all = (await (await delivery.GET(req("GET"))).json()) as Array<Record<string, unknown>>;
    expect(all).toHaveLength(5);
    expect(all[0]).toHaveProperty("customer_phone", "3001234567");
    const active = (await (await delivery.GET(req("GET", undefined, "/api/orders/delivery?active=1"))).json()) as Array<{ id: string }>;
    expect(active.map((r) => r.id).sort()).toEqual(["listo", "nuevo", "prep"]);
  });

  it("un mesero no ve ni cambia domicilios; sin sesión, 401", async () => {
    as("ana@pizza.co");
    expect((await delivery.GET(req("GET"))).status).toBe(403);
    expect((await delivery.PATCH(req("PATCH", { id: "nuevo", status: "preparing" }))).status).toBe(403);
    as(null);
    expect((await delivery.GET(req("GET"))).status).toBe(401);
  });

  it("el chef avanza el pedido pero no lo cancela", async () => {
    as("chef@pizza.co");
    expect((await delivery.PATCH(req("PATCH", { id: "nuevo", status: "preparing" }))).status).toBe(200);
    expect((await delivery.PATCH(req("PATCH", { id: "prep", status: "sent" }))).status).toBe(200);
    expect((await delivery.PATCH(req("PATCH", { id: "listo", status: "delivered" }))).status).toBe(200);
    expect((await delivery.PATCH(req("PATCH", { id: "camino", status: "cancelled" }))).status).toBe(403);
    expect((await delivery.PATCH(req("PATCH", { id: "camino", status: "pending" }))).status).toBe(403);
    const st = (id: string) => (db.prepare("SELECT status FROM delivery_orders WHERE id = ?").get(id) as { status: string }).status;
    expect([st("nuevo"), st("prep"), st("listo"), st("camino")]).toEqual(["preparing", "sent", "delivered", "sent"]);
  });

  it("nadie cambia un pedido de otro restaurante", async () => {
    as("chef@pizza.co");
    expect((await delivery.PATCH(req("PATCH", { id: "ajeno", status: "preparing" }))).status).toBe(404);
    as("duena@pizza.co");
    expect((await delivery.PATCH(req("PATCH", { id: "ajeno", status: "cancelled" }))).status).toBe(404);
  });

  it("el dueño sí puede cancelar", async () => {
    as("duena@pizza.co");
    expect((await delivery.PATCH(req("PATCH", { id: "camino", status: "cancelled" }))).status).toBe(200);
  });
});
