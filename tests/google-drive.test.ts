// Copia de las tiqueteras en Google Drive (migración 0014, lib/google-drive.ts). Google se simula con un fetch falso.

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

/** Google falso: token, cuenta, carpeta, subidas y listado. Registra lo que se sube. */
const google = {
  uploads: [] as Array<{ name: string; body: string }>,
  folders: 0,
  revoked: false,
  invalidGrant: false,
  reset() { this.uploads = []; this.folders = 0; this.revoked = false; this.invalidGrant = false; },
};
const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
  const body = String(init?.body ?? "");
  if (url === "https://oauth2.googleapis.com/token") {
    if (google.invalidGrant) return json(400, { error: "invalid_grant" });
    return body.includes("grant_type=authorization_code")
      ? json(200, { access_token: "acc", refresh_token: "refresh-secreto" })
      : json(200, { access_token: "acc2" });
  }
  if (url.startsWith("https://oauth2.googleapis.com/revoke")) { google.revoked = true; return json(200, {}); }
  if (url.includes("/drive/v3/about")) return json(200, { user: { emailAddress: "duena@gmail.com" } });
  if (url.startsWith("https://www.googleapis.com/drive/v3/files?fields=id") && init?.method === "POST") { google.folders++; return json(200, { id: "folder-1" }); }
  if (url.startsWith("https://www.googleapis.com/drive/v3/files/folder-1")) return json(200, { id: "folder-1", trashed: false });
  if (url.startsWith("https://www.googleapis.com/upload/drive/v3/files")) {
    google.uploads.push({ name: /"name":"([^"]+)"/.exec(body)?.[1] ?? "", body });
    return json(200, { id: `f${google.uploads.length}` });
  }
  if (url.startsWith("https://www.googleapis.com/drive/v3/files?q=")) return json(200, { files: [] });
  throw new Error(`URL inesperada ${url}`);
});
let gd: typeof import("@/lib/google-drive");
let api: typeof import("@/app/api/google/drive/route");
let connect: typeof import("@/app/api/google/drive/connect/route");
let callback: typeof import("@/app/api/google/drive/callback/route");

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
  db.prepare("INSERT INTO tiqueteras (id, restaurant_id, cliente_nombre, cliente_email, cliente_telefono, comidas_usadas, registrada_por) VALUES ('t1', ?, 'María García', '', '=3001234567', 4, 'Admin')").run(REST);
  db.prepare("INSERT INTO tiquetera_movimientos (restaurant_id, tiquetera_id, tipo, cantidad, comidas_restantes, registrado_por) VALUES (?, 't1', 'descuento', 1, 26, 'Admin')").run(REST);
  db.prepare("INSERT INTO tiqueteras (id, restaurant_id, cliente_nombre, cliente_email, registrada_por) VALUES ('t-otro', 'rest-otro', 'Ajeno', '', 'x')").run();
  process.env.GOOGLE_CLIENT_SECRET = "secreto-de-prueba";
  google.reset();
  global.fetch = fetchMock as unknown as typeof fetch;

  headerStore.clear();
  headerStore.set("x-tenant-slug", "pizza");
  as(null);
  jest.isolateModules(() => {
    gd = require("@/lib/google-drive");
    api = require("@/app/api/google/drive/route");
    connect = require("@/app/api/google/drive/connect/route");
    callback = require("@/app/api/google/drive/callback/route");
  });
});

afterAll(() => { delete process.env.GOOGLE_CLIENT_SECRET; });

const req = (method: string, url = "https://pizza.brasaya.com/api/google/drive") => new Request(url, { method });

it("el state va firmado: cambiarlo o dejarlo vencer lo invalida", async () => {
  const s = await gd.signState({ r: REST, e: "duena@pizza.co" });
  expect(await gd.verifyState(s)).toMatchObject({ r: REST, e: "duena@pizza.co" });
  const [body, sig] = s.split(".");
  const forged = Buffer.from(JSON.stringify({ r: "rest-otro", e: "x@y.co", x: Date.now() + 60_000 })).toString("base64url");
  expect(await gd.verifyState(`${forged}.${sig}`)).toBeNull();
  expect(await gd.verifyState(`${body}.0000`)).toBeNull();
  expect(await gd.verifyState(s, Date.now() + 16 * 60_000)).toBeNull();
});

it("conectar: solo el panel; lleva a Google pidiendo solo drive.file y acceso sin conexión", async () => {
  as("ana@pizza.co");
  expect((await connect.GET()).status).toBe(403);
  as("duena@pizza.co");
  const res = await connect.GET();
  expect(res.status).toBe(302);
  const to = new URL(res.headers.get("location")!);
  expect(to.host).toBe("accounts.google.com");
  expect(to.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
  expect(to.searchParams.get("access_type")).toBe("offline");
  expect(to.searchParams.get("redirect_uri")).toMatch(/\/api\/google\/drive\/callback$/);
});

it("la vuelta de Google guarda la conexión cifrada, hace la primera copia y vuelve al panel", async () => {
  const state = await gd.signState({ r: REST, e: "duena@pizza.co" });
  const res = await callback.GET(req("GET", `https://brasaya.com/api/google/drive/callback?code=abc&state=${encodeURIComponent(state)}`));
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toMatch(/pizza\..*\/admin\/configuracion\?drive=ok#copias$/);
  const row = db.prepare("SELECT google_email, refresh_token, folder_id, last_backup_at FROM drive_connections WHERE restaurant_id = ?").get(REST) as Record<string, string>;
  expect(row.google_email).toBe("duena@gmail.com");
  expect(row.refresh_token).toMatch(/^v1:/);
  expect(row.refresh_token).not.toContain("refresh-secreto");
  expect(row.folder_id).toBe("folder-1");
  expect(row.last_backup_at).toBeTruthy();
  expect(google.uploads.map((u) => u.name)).toEqual([expect.stringMatching(/^Tiqueteras \d{4}-\d{2}-\d{2}\.csv$/), expect.stringMatching(/^Tiqueteras - movimientos /)]);
  const csv = google.uploads[0].body;
  expect(csv).toContain("María García");
  expect(csv).toContain("'=3001234567"); // sin fórmulas de Excel
  expect(csv).not.toContain("Ajeno"); // nunca otro restaurante
  expect(google.uploads[1].body).toContain("Comida consumida");
});

it("la vuelta rechaza un state falso, a quien ya no es dueño y el 'Cancelar' de Google", async () => {
  expect((await callback.GET(req("GET", "https://brasaya.com/api/google/drive/callback?code=abc&state=nada.malo"))).status).toBe(400);
  const waiter = await gd.signState({ r: REST, e: "ana@pizza.co" });
  const r1 = await callback.GET(req("GET", `https://brasaya.com/api/google/drive/callback?code=abc&state=${encodeURIComponent(waiter)}`));
  expect(r1.headers.get("location")).toContain("drive=sin-permiso");
  const owner = await gd.signState({ r: REST, e: "duena@pizza.co" });
  const r2 = await callback.GET(req("GET", `https://brasaya.com/api/google/drive/callback?error=access_denied&state=${encodeURIComponent(owner)}`));
  expect(r2.headers.get("location")).toContain("drive=cancelado");
  expect(db.prepare("SELECT COUNT(*) AS n FROM drive_connections").get()).toEqual({ n: 0 });
});

describe("conectado", () => {
  beforeEach(async () => {
    await gd.saveConnection(REST, "duena@pizza.co", "refresh-secreto", "duena@gmail.com");
  });

  it("estado y copia ahora (solo el panel); la carpeta se reutiliza", async () => {
    as("chef@pizza.co");
    expect((await api.GET()).status).toBe(403);
    as("duena@pizza.co");
    expect(await (await api.GET()).json()).toMatchObject({ connected: true, google_email: "duena@gmail.com", available: true });
    expect((await api.POST(req("POST"))).status).toBe(200);
    expect((await api.POST(req("POST"))).status).toBe(200);
    expect(google.folders).toBe(1);
    expect(google.uploads).toHaveLength(4);
  });

  it("si el restaurante quitó el permiso en Google, queda el aviso para reconectar", async () => {
    google.invalidGrant = true;
    as("duena@pizza.co");
    const res = await api.POST(req("POST"));
    expect(res.status).toBe(502);
    expect(((await res.json()) as { status: { last_error: string } }).status.last_error).toMatch(/Vuelve a conectar/);
  });

  it("el cron copia a los restaurantes conectados; desconectar revoca y borra", async () => {
    const results = await gd.runDriveBackups();
    expect(results).toEqual([{ slug: "pizza", ok: true }]);
    as("duena@pizza.co");
    await api.DELETE();
    expect(google.revoked).toBe(true);
    expect(db.prepare("SELECT COUNT(*) AS n FROM drive_connections").get()).toEqual({ n: 0 });
  });
});
