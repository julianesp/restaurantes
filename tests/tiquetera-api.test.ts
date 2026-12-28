// Tiquetera como casillas (migración 0013): marcar/desmarcar comidas y el enlace personal del cliente.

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
let api: typeof import("@/app/api/tiqueteras/route");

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
  db.prepare("INSERT INTO tiqueteras (id, restaurant_id, cliente_nombre, cliente_email, registrada_por) VALUES ('ajena', 'rest-otro', 'Otro', '', 'x')").run();

  headerStore.clear();
  headerStore.set("x-tenant-slug", "pizza");
  as(null);
  jest.isolateModules(() => {
    api = require("@/app/api/tiqueteras/route");
  });
});

const req = (method: string, body?: object, qs = "") =>
  new Request(`https://pizza.brasaya.com/api/tiqueteras${qs}`, {
    method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
const patch = async (body: object) => api.PATCH(req("PATCH", body));
const row = (id: string) => db.prepare("SELECT comidas_usadas, access_token FROM tiqueteras WHERE id = ?").get(id) as { comidas_usadas: number; access_token: string | null };

let id: string;
beforeEach(async () => {
  as("duena@pizza.co");
  const res = await api.POST(req("POST", { cliente_nombre: "María García", cliente_telefono: "3001234567" }));
  id = ((await res.json()) as { id: string }).id;
});

it("una tiquetera nueva ya trae su enlace personal (token largo)", () => {
  expect(row(id).access_token).toMatch(/^[A-Za-z0-9_-]{32}$/);
});

it("marcar y desmarcar comidas, con historial y sin pasar de cero", async () => {
  expect((await patch({ id, accion: "descontar" })).status).toBe(200);
  expect((await patch({ id, accion: "descontar" })).status).toBe(200);
  expect(row(id).comidas_usadas).toBe(2);
  expect((await patch({ id, accion: "anular" })).status).toBe(200);
  expect(row(id).comidas_usadas).toBe(1);
  await patch({ id, accion: "anular" });
  expect((await patch({ id, accion: "anular" })).status).toBe(400);
  const tipos = (db.prepare("SELECT tipo FROM tiquetera_movimientos WHERE tiquetera_id = ? ORDER BY created_at").all(id) as Array<{ tipo: string }>).map((m) => m.tipo);
  expect(tipos).toEqual(["descuento", "descuento", "anulacion", "anulacion"]);
});

it("el panel recibe cada tiquetera con su historial (?moves=1)", async () => {
  await patch({ id, accion: "descontar" });
  const list = (await (await api.GET(req("GET", undefined, "?moves=1"))).json()) as Array<{ id: string; movimientos: unknown[] }>;
  expect(list.find((t) => t.id === id)?.movimientos).toHaveLength(1);
  expect(list.some((t) => t.id === "ajena")).toBe(false);
});

it("enlace: se crea si falta y siempre es el mismo", async () => {
  db.prepare("UPDATE tiqueteras SET access_token = NULL WHERE id = ?").run(id);
  const a = (await (await patch({ id, accion: "enlace" })).json()) as { token: string; path: string };
  const b = (await (await patch({ id, accion: "enlace" })).json()) as { token: string };
  expect(a.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
  expect(b.token).toBe(a.token);
  expect(a.path).toBe(`/tiquetera/${a.token}`);
});

it("ni un mesero ni un cliente marcan comidas ni sacan enlaces; otro restaurante → 404", async () => {
  as("ana@pizza.co");
  expect((await patch({ id, accion: "descontar" })).status).toBe(403);
  expect((await patch({ id, accion: "enlace" })).status).toBe(403);
  as("cliente@gmail.com");
  expect((await patch({ id, accion: "anular" })).status).toBe(403);
  as("duena@pizza.co");
  expect((await patch({ id: "ajena", accion: "enlace" })).status).toBe(404);
  expect(row(id).comidas_usadas).toBe(0);
});
