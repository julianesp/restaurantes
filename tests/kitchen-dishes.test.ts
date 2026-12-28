// Cocina: marcar platos agotados (/api/kitchen/dishes) y la lista "para tener listo hoy" (/api/kitchen/prep).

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
let dishes: typeof import("@/app/api/kitchen/dishes/route");
let prep: typeof import("@/app/api/kitchen/prep/route");
let orders: typeof import("@/app/api/orders/table/route");
let menu: typeof import("@/lib/menu");

const MIGRATIONS = readdirSync(join(__dirname, "../migrations")).filter((f) => /^0\d+_.*\.sql$/.test(f)).sort();
const REST = "rest-pizza";
const future = new Date(Date.now() + 10 * 86_400_000).toISOString();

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
  db.prepare("INSERT INTO menu_categories (id, restaurant_id, name, slug) VALUES ('c1', ?, 'Platos', 'platos')").run(REST);
  db.prepare("INSERT INTO menu_items (id, restaurant_id, category_id, name, price, is_available) VALUES ('m1', ?, 'c1', 'Bandeja', '$12.000', 1)").run(REST);
  db.prepare("INSERT INTO menu_items (id, restaurant_id, category_id, name, price, is_available) VALUES ('m-otro', 'rest-otro', NULL, 'Ajeno', '$9.000', 1)").run();
  db.prepare("INSERT INTO daily_specials (id, restaurant_id, name, price, available) VALUES ('d1', ?, 'Sopa del día', '$8.000', 1)").run(REST);

  headerStore.clear();
  headerStore.set("x-tenant-slug", "pizza");
  as(null);
  jest.isolateModules(() => {
    dishes = require("@/app/api/kitchen/dishes/route");
    prep = require("@/app/api/kitchen/prep/route");
    orders = require("@/app/api/orders/table/route");
    menu = require("@/lib/menu");
  });
});

const req = (method: string, body?: object) =>
  new Request("https://pizza.brasaya.com/api/kitchen/dishes", {
    method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
const tableOrder = () => orders.POST(new Request("https://pizza.brasaya.com/api/orders/table", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ tableId: "1", items: [{ id: "m1", quantity: 2 }] }),
}));

it("el chef ve los platos de SU restaurante, con su grupo y si hay", async () => {
  as("chef@pizza.co");
  const res = await dishes.GET(req("GET"));
  expect(res.status).toBe(200);
  const list = (await res.json()) as Array<Record<string, unknown>>;
  expect(list).toEqual([
    { kind: "special", id: "d1", name: "Sopa del día", group: "Platos del día", available: true },
    { kind: "menu", id: "m1", name: "Bandeja", group: "Platos", available: true },
  ]);
});

it("el chef marca 'se acabó': el plato sale del menú público y ya no se puede pedir; luego vuelve", async () => {
  as("chef@pizza.co");
  expect((await dishes.PATCH(req("PATCH", { kind: "menu", id: "m1", available: false }))).status).toBe(200);
  const full = await menu.getFullMenu(REST);
  expect(JSON.stringify(full)).not.toContain("Bandeja");
  as(null);
  expect((await tableOrder()).status).toBe(400);
  as("chef@pizza.co");
  expect((await dishes.PATCH(req("PATCH", { kind: "menu", id: "m1", available: true }))).status).toBe(200);
  as(null);
  expect((await tableOrder()).status).toBe(200);
});

it("el chef agota un plato del día", async () => {
  as("chef@pizza.co");
  expect((await dishes.PATCH(req("PATCH", { kind: "special", id: "d1", available: false }))).status).toBe(200);
  expect(db.prepare("SELECT available FROM daily_specials WHERE id = 'd1'").get()).toEqual({ available: 0 });
});

it("un mesero no marca platos; sin sesión 401; otro restaurante 404; datos raros 400", async () => {
  as("ana@pizza.co");
  expect((await dishes.GET(req("GET"))).status).toBe(403);
  expect((await dishes.PATCH(req("PATCH", { kind: "menu", id: "m1", available: false }))).status).toBe(403);
  as(null);
  expect((await dishes.PATCH(req("PATCH", { kind: "menu", id: "m1", available: false }))).status).toBe(401);
  as("chef@pizza.co");
  expect((await dishes.PATCH(req("PATCH", { kind: "menu", id: "m-otro", available: false }))).status).toBe(404);
  expect((await dishes.PATCH(req("PATCH", { kind: "restaurants", id: "m1", available: false }))).status).toBe(400);
  expect(db.prepare("SELECT is_available FROM menu_items WHERE id = 'm-otro'").get()).toEqual({ is_available: 1 });
});

it("para tener listo: los platos que se piden, con lo vendido hoy; el mesero no lo ve", async () => {
  as(null);
  await tableOrder();
  as("chef@pizza.co");
  const res = await prep.GET(req("GET"));
  expect(res.status).toBe(200);
  const list = (await res.json()) as Array<Record<string, unknown>>;
  expect(list[0]).toMatchObject({ item_id: "m1", item_name: "Bandeja", sold_today: 2, recommended: 3 });
  expect(JSON.stringify(list)).not.toMatch(/price|revenue/);
  as("ana@pizza.co");
  expect((await prep.GET(req("GET"))).status).toBe(403);
});

it("desde el QR de la mesa se pide el almuerzo del día armado; el precio y lo elegido salen del servidor", async () => {
  const sections = JSON.stringify([
    { id: "sopa", title: "Sopa", mode: "included", options: [{ id: "arro", name: "Arrocillo", image: null, extra: 0 }] },
    { id: "prote", title: "Proteína", mode: "one", options: [{ id: "poll", name: "Pollo", image: null, extra: 0 }, { id: "chul", name: "Chuleta", image: null, extra: 3000 }] },
  ]);
  db.prepare("INSERT INTO daily_meals (id, restaurant_id, name, price, sections, available) VALUES ('almu', ?, 'Almuerzo', 15000, ?, 1)").run(REST, sections);
  as(null);
  const res = await orders.POST(new Request("https://pizza.brasaya.com/api/orders/table", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tableId: "4", items: [{ id: "meal:almu:prote.chul", quantity: 2, price: "$1" }] }),
  }));
  expect(res.status).toBe(200);
  const item = db.prepare("SELECT item_name, item_description, item_price, quantity, subtotal FROM table_order_items").get();
  expect(item).toEqual({ item_name: "Almuerzo", item_description: "Sopa: Arrocillo · Proteína: Chuleta (+$3.000)", item_price: "$18.000", quantity: 2, subtotal: 36000 });
  // Agotado por la cocina: ya no se puede pedir
  as("chef@pizza.co");
  await dishes.PATCH(req("PATCH", { kind: "meal", id: "almu", available: false }));
  as(null);
  const again = await orders.POST(new Request("https://pizza.brasaya.com/api/orders/table", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tableId: "4", items: [{ id: "meal:almu:prote.poll", quantity: 1 }] }),
  }));
  expect(again.status).toBe(400);
});

it("lo que el comensal escribe para el plato llega a la cocina (limpio y corto) y quitar cosas de lo incluido no cambia el precio", async () => {
  const sections = JSON.stringify([
    { id: "band", title: "Bandeja", mode: "included", options: [{ id: "arro", name: "Arroz", image: null, extra: 0 }, { id: "frij", name: "Frijoles", image: null, extra: 0 }] },
    { id: "bebi", title: "Bebida", mode: "one", options: [{ id: "jugo", name: "Jugo", image: null, extra: 0 }] },
  ]);
  db.prepare("INSERT INTO daily_meals (id, restaurant_id, name, price, sections, available) VALUES ('almu', ?, 'Almuerzo', 15000, ?, 1)").run(REST, sections);
  as(null);
  const res = await orders.POST(new Request("https://pizza.brasaya.com/api/orders/table", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tableId: "2", items: [{ id: "meal:almu:band.arro~bebi.jugo", quantity: 1, note: "Bebida:   aromática\n" + "x".repeat(400) }] }),
  }));
  expect(res.status).toBe(200);
  const item = db.prepare("SELECT item_description, item_price FROM table_order_items").get() as { item_description: string; item_price: string };
  expect(item.item_price).toBe("$15.000");
  expect(item.item_description).toMatch(/^Bandeja: Arroz \(sin frijoles\) · Bebida: Jugo · Nota: Bebida: aromática x+$/);
  expect(item.item_description.length).toBeLessThan(400);
});

it("'algo aparte' con precio: lo cobra el mesero en la misma cuenta; el cliente desde el QR no puede", async () => {
  const send = () => orders.POST(new Request("https://pizza.brasaya.com/api/orders/table", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tableId: "3", items: [{ id: "m1", quantity: 1 }, { custom: true, name: "  Porción de papa ", price: 3000, quantity: 2 }] }),
  }));
  as(null);
  expect((await send()).status).toBe(403);
  as("ana@pizza.co");
  const res = await send();
  expect(res.status).toBe(200);
  const order = db.prepare("SELECT total FROM table_orders WHERE table_id = '3'").get() as { total: number };
  expect(order.total).toBe(12000 + 6000);
  const extra = db.prepare("SELECT item_id, item_name, item_price, quantity, subtotal FROM table_order_items WHERE item_id = 'extra'").get();
  expect(extra).toEqual({ item_id: "extra", item_name: "Porción de papa", item_price: "$3.000", quantity: 2, subtotal: 6000 });
  // Precio fuera de rango o sin nombre
  for (const bad of [{ name: "Papa", price: 0 }, { name: "Papa", price: 9_000_000 }, { name: "", price: 3000 }]) {
    const r = await orders.POST(new Request("https://pizza.brasaya.com/api/orders/table", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tableId: "3", items: [{ custom: true, quantity: 1, ...bad }] }),
    }));
    expect(r.status).toBe(400);
  }
});
