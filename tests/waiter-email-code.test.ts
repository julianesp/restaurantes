// Ingreso del mesero con código al correo (migración 0015, Resend simulado con un fetch falso).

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

/** Resend falso: guarda cada correo enviado. */
const sent: Array<{ to: string; text: string }> = [];
const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
  if (url !== "https://api.resend.com/emails") throw new Error(`URL inesperada ${url}`);
  const body = JSON.parse(String(init?.body));
  sent.push({ to: body.to[0], text: body.text });
  return { ok: true, status: 200, json: async () => ({ id: "email-1" }) };
});
let codeApi: typeof import("@/app/api/waiters/email-code/route");
let verify: typeof import("@/app/api/waiters/verify/route");
let team: typeof import("@/app/api/team/route");
let staff: typeof import("@/lib/waiter-session");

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
  member.run("rest-otro", "otro@otro.co", "waiter", "Otro");
  member.run(REST, "baja@pizza.co", "waiter", "Baja");
  db.prepare("UPDATE restaurant_members SET active = 0 WHERE email = 'baja@pizza.co'").run();
  process.env.RESEND_API_KEY = "re_prueba";
  sent.length = 0;
  global.fetch = fetchMock as unknown as typeof fetch;

  headerStore.clear();
  headerStore.set("x-tenant-slug", "pizza");
  as(null);
  jest.isolateModules(() => {
    codeApi = require("@/app/api/waiters/email-code/route");
    verify = require("@/app/api/waiters/verify/route");
    team = require("@/app/api/team/route");
    staff = require("@/lib/waiter-session");
  });
});

afterAll(() => { delete process.env.RESEND_API_KEY; });

let ipN = 0;
const post = (path: string, body: object, ip = `10.0.0.${++ipN}`) =>
  new Request(`https://pizza.brasaya.com${path}`, {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body),
  });
const codeFromMail = () => /es (\d{6})/.exec(sent.at(-1)!.text)![1];

it("disponible solo con la clave de Resend", async () => {
  expect(await (await codeApi.GET()).json()).toEqual({ available: true });
  delete process.env.RESEND_API_KEY;
  expect(await (await codeApi.GET()).json()).toEqual({ available: false });
});

it("un mesero del equipo recibe el código y entra con él (una sola vez)", async () => {
  const res = await codeApi.POST(post("/api/waiters/email-code", { email: " Ana@Pizza.co " }));
  expect(res.status).toBe(200);
  expect(sent).toHaveLength(1);
  expect(sent[0].to).toBe("ana@pizza.co");
  const code = codeFromMail();
  expect(db.prepare("SELECT code_hash FROM waiter_login_codes").get()).not.toEqual({ code_hash: code });

  const ok = await verify.POST(post("/api/waiters/verify", { email: "ana@pizza.co", code }));
  expect(ok.status).toBe(200);
  const data = (await ok.json()) as { waiter: { name: string }; token: string };
  expect(data.waiter.name).toBe("Ana");
  // Con ese token es la mesera Ana
  const ctx = await staff.staffCtx(new Request("https://pizza.brasaya.com/x", { headers: { "x-waiter-token": data.token } }));
  expect(ctx.ok && ctx.kind === "waiter" && ctx.waiter.name).toBe("Ana");
  // El código ya no sirve otra vez
  expect((await verify.POST(post("/api/waiters/verify", { email: "ana@pizza.co", code }))).status).toBe(401);
  // En el equipo no aparece como si tuviera PIN
  as("duena@pizza.co");
  const list = (await (await team.GET()).json()) as Array<{ email: string; pin: boolean }>;
  expect(list.find((p) => p.email === "ana@pizza.co")?.pin).toBe(false);
});

it("correos que no son meseros activos de ESTE restaurante: misma respuesta y ningún correo", async () => {
  for (const email of ["nadie@x.co", "chef@pizza.co", "baja@pizza.co", "otro@otro.co", "duena@pizza.co"]) {
    const res = await codeApi.POST(post("/api/waiters/email-code", { email }));
    expect(res.status).toBe(200);
  }
  expect(sent).toHaveLength(0);
});

it("código equivocado: 5 intentos y se bloquea aunque luego llegue el correcto", async () => {
  await codeApi.POST(post("/api/waiters/email-code", { email: "ana@pizza.co" }));
  const code = codeFromMail();
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) expect((await verify.POST(post("/api/waiters/verify", { email: "ana@pizza.co", code: wrong }))).status).toBe(401);
  expect((await verify.POST(post("/api/waiters/verify", { email: "ana@pizza.co", code }))).status).toBe(401);
});

it("un código vencido no sirve", async () => {
  await codeApi.POST(post("/api/waiters/email-code", { email: "ana@pizza.co" }));
  const code = codeFromMail();
  db.prepare("UPDATE waiter_login_codes SET expires_at = '2000-01-01T00:00:00.000Z'").run();
  expect((await verify.POST(post("/api/waiters/verify", { email: "ana@pizza.co", code }))).status).toBe(401);
});

it("límite de envíos por IP", async () => {
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await codeApi.POST(post("/api/waiters/email-code", { email: "ana@pizza.co" }, "9.9.9.9"))).status);
  expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
  expect(statuses[5]).toBe(429);
});
