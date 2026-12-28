// Mesas ocupadas (migración 0012, /api/tables): el panel crea/borra mesas, panel y meseros las marcan
// ocupadas o libres, el cliente que reserva ve el estado y un pedido de mesa la ocupa solo.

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
let tables: typeof import("@/app/api/tables/route");
let orders: typeof import("@/app/api/orders/table/route");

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
  db.prepare("INSERT INTO restaurant_tables (restaurant_id, table_number, capacity) VALUES ('rest-otro', 1, 4)").run();
  db.prepare("INSERT INTO menu_items (id, restaurant_id, name, price, is_available) VALUES ('m1', ?, 'Bandeja', '$12.000', 1)").run(REST);

  headerStore.clear();
  headerStore.set("x-tenant-slug", "pizza");
  as(null);
  jest.isolateModules(() => {
    tables = require("@/app/api/tables/route");
    orders = require("@/app/api/orders/table/route");
  });
});

const req = (method: string, body?: object, qs = "") =>
  new Request(`https://pizza.brasaya.com/api/tables${qs}`, {
    method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
const list = async () => (await (await tables.GET()).json()) as Array<{ table_number: number; capacity: number; occupied: boolean }>;
const occupiedOf = (n: number) => (db.prepare("SELECT occupied FROM restaurant_tables WHERE restaurant_id = ? AND table_number = ?").get(REST, n) as { occupied: number }).occupied;

it("el panel crea mesas (varias a la vez, sin fallar por repetidas) y el público las ve libres", async () => {
  as("duena@pizza.co");
  expect((await tables.POST(req("POST", { numbers: [1, 2, 3], capacity: 4 }))).status).toBe(201);
  expect((await tables.POST(req("POST", { numbers: [3, 4] }))).status).toBe(201);
  as(null);
  const l = await list();
  expect(l.map((t) => t.table_number)).toEqual([1, 2, 3, 4]); // nunca las del otro restaurante
  expect(l.every((t) => !t.occupied && t.capacity === 4)).toBe(true);
});

it.each([[0], [1000], ["x"]])("rechaza el número de mesa %p", async (n) => {
  as("duena@pizza.co");
  expect((await tables.POST(req("POST", { table_number: n }))).status).toBe(400);
});

it("solo el panel crea y borra mesas", async () => {
  as("ana@pizza.co");
  expect((await tables.POST(req("POST", { table_number: 5 }))).status).toBe(403);
  as(null);
  expect((await tables.DELETE(req("DELETE", undefined, "?n=1"))).status).toBe(401);
});

describe("ocupada / libre", () => {
  beforeEach(async () => {
    as("duena@pizza.co");
    await tables.POST(req("POST", { numbers: [1, 2] }));
  });

  it("la mesera y el panel la marcan; la cocina y los clientes no", async () => {
    as("ana@pizza.co");
    expect((await tables.PATCH(req("PATCH", { table_number: 1, occupied: true }))).status).toBe(200);
    expect(occupiedOf(1)).toBe(1);
    expect((await tables.PATCH(req("PATCH", { table_number: 1, capacity: 8 }))).status).toBe(403);
    as("chef@pizza.co");
    expect((await tables.PATCH(req("PATCH", { table_number: 1, occupied: false }))).status).toBe(403);
    as(null);
    expect((await tables.PATCH(req("PATCH", { table_number: 1, occupied: false }))).status).toBe(401);
    expect(occupiedOf(1)).toBe(1);
    as("duena@pizza.co");
    expect((await tables.PATCH(req("PATCH", { table_number: 1, occupied: false, capacity: 6 }))).status).toBe(200);
    expect((await list()).find((t) => t.table_number === 1)).toEqual({ table_number: 1, capacity: 6, occupied: false });
  });

  it("una mesa que no existe → 404", async () => {
    as("duena@pizza.co");
    expect((await tables.PATCH(req("PATCH", { table_number: 9, occupied: true }))).status).toBe(404);
  });

  it("un pedido desde el QR ocupa la mesa; una mesa no creada no rompe el pedido", async () => {
    as(null);
    const order = (table: string) => orders.POST(new Request("https://pizza.brasaya.com/api/orders/table", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tableId: table, items: [{ id: "m1", quantity: 1 }] }),
    }));
    expect((await order("2")).status).toBe(200);
    expect(occupiedOf(2)).toBe(1);
    expect(occupiedOf(1)).toBe(0);
    expect((await order("77")).status).toBe(200);
    expect((await list()).find((t) => t.table_number === 2)?.occupied).toBe(true);
  });
});
