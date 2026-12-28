/**
 * Pagos de los clientes con la cuenta de ePayco DE CADA RESTAURANTE (nunca la de Brasaya) y
 * webhook de pedidos validado contra la API de ePayco.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { fakeD1 } from "./mocks/cloudflare-workers";
import { sqliteD1 } from "./mocks/sqlite";
import { paymentAccountStatus, restaurantCredentials, savePaymentAccount } from "@/lib/payment-accounts";
import type { Tenant } from "@/lib/tenant";

const tenant = { id: "rest-pizza", slug: "pizza", name: "Pizza", settings: {} } as unknown as Tenant;

jest.mock("@/lib/tenant", () => ({
  publicCtx: async () => ({ ok: true, tenant }),
  getTenantBySlug: async (slug: string) => (slug === "pizza" ? tenant : null),
  invalidateTenantCache: jest.fn(),
}));
jest.mock("@/lib/notificationService", () => ({
  notifyNewOrder: jest.fn(async () => {}),
  notifyNewReservation: jest.fn(async () => {}),
  notifyPaymentError: jest.fn(async () => {}),
  targetFor: () => ({}),
}));

const PUBLIC = "pub_restaurante_1234567890abcdef";
const PRIVATE = "priv_restaurante_1234567890abcdef";

const fetchMock = jest.fn();
let db: DatabaseSync;

/** ePayco falso: login válido solo con las llaves del restaurante; sesión creada; validación configurable. */
let validation: Record<string, unknown> | null = null;
function fakeEpayco() {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (url.endsWith("/login")) {
      const ok = headers.Authorization === `Basic ${btoa(`${PUBLIC}:${PRIVATE}`)}`;
      return { ok: true, json: async () => (ok ? { token: "tok-restaurante" } : { error: "invalid" }) };
    }
    if (url.endsWith("/payment/session/create")) {
      return { ok: true, json: async () => ({ success: true, data: { sessionId: "sess-1", token: "t" } }) };
    }
    if (url.includes("/validation/v1/reference/")) {
      return { ok: true, json: async () => (validation ? { success: true, data: validation } : { success: false }) };
    }
    throw new Error(`URL inesperada ${url}`);
  });
}

beforeEach(() => {
  fakeD1.reset();
  global.fetch = fetchMock as unknown as typeof fetch;
  fakeEpayco();
  validation = null;
  db = sqliteD1(["0004_rate_limits.sql", "0005_payments_waiter_sessions.sql", "0010_daily_meals.sql"]);
  db.exec("INSERT INTO restaurants (id, slug, name, settings) VALUES ('rest-pizza', 'pizza', 'Pizza', '{\"phone\":\"300\"}')");
  db.exec(`
    CREATE TABLE menu_items (id TEXT PRIMARY KEY, restaurant_id TEXT, name TEXT, price TEXT, is_available INTEGER DEFAULT 1, image TEXT, description TEXT);
    CREATE TABLE daily_specials (id TEXT PRIMARY KEY, restaurant_id TEXT, name TEXT, price TEXT, available INTEGER DEFAULT 1, image TEXT, description TEXT);
    INSERT INTO menu_items (id, restaurant_id, name, price, is_available, image) VALUES ('pizza-1', 'rest-pizza', 'Pizza grande', '$25.000', 1, NULL), ('oculta', 'rest-pizza', 'Oculta', '$9.000', 0, NULL),
                                  ('ajena', 'otro-rest', 'De otro', '$1.000', 1, NULL);
    INSERT INTO daily_specials (id, restaurant_id, name, price, available, image) VALUES ('jugo', 'rest-pizza', 'Jugo', '$5.000', 1, NULL);
  `);
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
  process.env.NEXT_PUBLIC_EPAYCO_PUBLIC_KEY = "pub_PLATAFORMA";
  process.env.EPAYCO_PRIVATE_KEY = "priv_PLATAFORMA";
});

const settings = () => JSON.parse((db.prepare("SELECT settings FROM restaurants WHERE id = 'rest-pizza'").get() as { settings: string }).settings);

describe("savePaymentAccount", () => {
  it("rechaza llaves con formato inválido sin llamar a ePayco", async () => {
    await expect(savePaymentAccount(tenant, { publicKey: "x", privateKey: "y" })).resolves.toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rechaza llaves que ePayco no acepta", async () => {
    const res = await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: "priv_otra_cuenta_1234567890" });
    expect(res).toMatchObject({ ok: false, error: expect.stringMatching(/rechazó/) });
    await expect(restaurantCredentials("rest-pizza")).resolves.toBeNull();
  });

  it("guarda la privada cifrada, activa online_payments sin borrar otros ajustes", async () => {
    await expect(savePaymentAccount(tenant, { publicKey: ` ${PUBLIC} `, privateKey: PRIVATE })).resolves.toMatchObject({
      ok: true,
      status: { configured: true, publicKeyHint: "••••cdef" },
    });
    const row = db.prepare("SELECT private_key_enc FROM restaurant_payment_accounts").get() as { private_key_enc: string };
    expect(row.private_key_enc).not.toContain(PRIVATE);
    await expect(restaurantCredentials("rest-pizza")).resolves.toEqual({ publicKey: PUBLIC, privateKey: PRIVATE });
    expect(settings()).toEqual({ phone: "300", online_payments: true });
  });

  it("el estado nunca incluye las llaves", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    const status = JSON.stringify(await paymentAccountStatus("rest-pizza"));
    expect(status).not.toContain(PRIVATE);
    expect(status).not.toContain(PUBLIC);
  });
});

describe("POST /api/epayco/create-payment", () => {
  let route: typeof import("@/app/api/epayco/create-payment/route");
  beforeAll(() => {
    route = require("@/app/api/epayco/create-payment/route");
  });

  const pay = (body: object = {}, ip = "1.1.1.1") =>
    route.POST(
      new Request("https://pizza.brasaya.com/api/epayco/create-payment", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify({
          kind: "pedido", items: [{ id: "pizza-1", quantity: 1 }], amount: 25000,
          reference: "PEDIDO-AB12CD-1764600000000", description: "Pedido", ...body,
        }),
      }),
    );

  it("sin cuenta del restaurante → 409 y NO usa la cuenta de Brasaya", async () => {
    const res = await pay();
    expect(res.status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("con cuenta, inicia sesión en ePayco con las llaves DEL RESTAURANTE", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    fetchMock.mockClear();
    const res = await pay();
    expect(res.status).toBe(200);
    const login = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/login"))!;
    expect((login[1].headers as Record<string, string>).Authorization).toBe(`Basic ${btoa(`${PUBLIC}:${PRIVATE}`)}`);
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("PLATAFORMA");
  });

  it("no permite redirigir a otro sitio tras pagar", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    await pay({ redirectUrl: "https://evil.com/robo" });
    const session = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/session/create"))!;
    expect(JSON.parse(session[1].body as string).response).toBe("https://pizza.brasaya.com/payment/success");
  });

  const sessionAmount = () => {
    const session = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/session/create"))!;
    return Number(JSON.parse(session[1].body as string).amount);
  };

  it("cobra lo que valen los platos guardados aunque el navegador diga otro precio", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    fetchMock.mockClear();
    const res = await pay({ items: [{ id: "pizza-1", quantity: 2, price: "$1" }, { id: "jugo", quantity: 1 }], amount: undefined });
    expect(res.status).toBe(200);
    expect(sessionAmount()).toBe(55000);
    await expect(res.json()).resolves.toMatchObject({ amount: 55000 });
  });

  it("si el total que vio el cliente no coincide, no crea el cobro", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    fetchMock.mockClear();
    const res = await pay({ amount: 1000 });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ amount: 25000 });
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/session/create"))).toBe(false);
  });

  it("rechaza platos ocultos, de otro restaurante o inventados", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    for (const id of ["oculta", "ajena", "nada"]) {
      expect((await pay({ items: [{ id, quantity: 1 }], amount: undefined })).status).toBe(409);
    }
  });

  it("suma el domicilio solo si se pide y la reserva cobra el anticipo fijo", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    fetchMock.mockClear();
    await pay({ delivery: true, amount: 28000 });
    expect(sessionAmount()).toBe(28000);
    fetchMock.mockClear();
    const res = await pay({ kind: "reserva", items: undefined, amount: undefined, reference: "RESERVA-AB12CD-1764600000000" });
    expect(res.status).toBe(200);
    expect(sessionAmount()).toBe(10000);
    const session = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/session/create"))!;
    expect(JSON.parse(session[1].body as string).extras.extra2).toBe("reserva");
  });

  it("cobra el almuerzo armado con el precio de lo elegido", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    const sections = [
      { id: "prot", title: "Proteína", mode: "one", options: [{ id: "poll", name: "Pollo", image: null, extra: 0 }, { id: "res1", name: "Res", image: null, extra: 3000 }] },
    ];
    db.prepare("INSERT INTO daily_meals (id, restaurant_id, name, price, sections, available) VALUES ('m1', 'rest-pizza', 'Almuerzo', 15000, ?, 1)").run(JSON.stringify(sections));
    fetchMock.mockClear();
    expect((await pay({ items: [{ id: "meal:m1:prot.res1", quantity: 2 }], amount: 36000 })).status).toBe(200);
    expect(sessionAmount()).toBe(36000);
    db.exec("UPDATE daily_meals SET available = 0");
    expect((await pay({ items: [{ id: "meal:m1:prot.res1", quantity: 1 }], amount: undefined })).status).toBe(409);
  });

  it("rechaza pedidos vacíos, cantidades no válidas y referencias raras", async () => {
    await savePaymentAccount(tenant, { publicKey: PUBLIC, privateKey: PRIVATE });
    expect((await pay({ items: [] })).status).toBe(400);
    expect((await pay({ items: [{ id: "pizza-1", quantity: -2 }] })).status).toBe(400);
    expect((await pay({ reference: "BRSY-pizza-1" })).status).toBe(400);
  });

  it("limita las sesiones de pago por IP", async () => {
    for (let i = 0; i < 20; i++) await pay();
    expect((await pay()).status).toBe(429);
    expect((await pay({}, "2.2.2.2")).status).not.toBe(429);
  });
});

describe("webhook de pedidos", () => {
  let route: typeof import("@/app/api/epayco/webhook/route");
  let notify: jest.Mock;
  beforeAll(() => {
    route = require("@/app/api/epayco/webhook/route");
    notify = require("@/lib/notificationService").notifyNewOrder;
  });

  const webhook = (body: Record<string, string>) =>
    route.POST(
      new Request("https://pizza.brasaya.com/api/epayco/webhook", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(body).toString(),
      }),
    );

  const forged = { x_ref_payco: "999", x_transaction_state: "Aceptada", x_amount: "1000000", x_invoice: "PEDIDO-X", x_extra3: "pizza" };

  it("un webhook falsificado (la transacción no existe en ePayco) no avisa de un pedido pagado", async () => {
    validation = null;
    await webhook(forged);
    expect(notify).not.toHaveBeenCalled();
  });

  it("usa el estado y el monto de ePayco, no los del cuerpo", async () => {
    validation = { x_ref_payco: "999", x_cod_response: 3, x_amount: "25000", x_id_invoice: "PEDIDO-X", x_extra2: "pedido", x_extra3: "pizza" };
    await webhook(forged);
    expect(notify).not.toHaveBeenCalled(); // pendiente en ePayco, aunque el cuerpo diga "Aceptada"

    validation = { ...validation, x_cod_response: 1 };
    await webhook(forged);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ total: 25000, reference: "PEDIDO-X" }), expect.anything());
  });

  it("ignora transacciones de prueba en producción", async () => {
    validation = { x_ref_payco: "999", x_cod_response: 1, x_amount: "25000", x_extra3: "pizza", x_test_request: "TRUE" };
    await webhook(forged);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("avisos de pedido y reserva pagados (página de regreso)", () => {
  let order: typeof import("@/app/api/notify-order/route");
  let reservation: typeof import("@/app/api/notify-reservation/route");
  let notifyOrder: jest.Mock;
  let notifyReservation: jest.Mock;
  beforeAll(() => {
    order = require("@/app/api/notify-order/route");
    reservation = require("@/app/api/notify-reservation/route");
    notifyOrder = require("@/lib/notificationService").notifyNewOrder;
    notifyReservation = require("@/lib/notificationService").notifyNewReservation;
  });
  beforeEach(() => {
    notifyOrder.mockClear();
    notifyReservation.mockClear();
  });

  const post = (r: { POST: (req: Request) => Promise<Response> }, body: object) =>
    r.POST(new Request("https://pizza.brasaya.com/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  const orderBody = { reference: "PEDIDO-X", items: [{ name: "Pizza", quantity: 9 }], total: 999999, transactionId: "999", customerName: "Ana" };

  it("sin pago confirmado por ePayco no avisa al restaurante", async () => {
    expect((await post(order, { ...orderBody, transactionId: undefined })).status).toBe(402);
    validation = null;
    expect((await post(order, orderBody)).status).toBe(402);
    validation = { x_ref_payco: "999", x_cod_response: 3, x_amount: "25000", x_id_invoice: "PEDIDO-X", x_extra3: "pizza" };
    expect((await post(order, orderBody)).status).toBe(402);
    expect(notifyOrder).not.toHaveBeenCalled();
  });

  it("no acepta el pago de otra referencia o de otro restaurante", async () => {
    validation = { x_ref_payco: "999", x_cod_response: 1, x_amount: "25000", x_id_invoice: "PEDIDO-OTRO", x_extra3: "pizza" };
    expect((await post(order, orderBody)).status).toBe(402);
    validation = { x_ref_payco: "999", x_cod_response: 1, x_amount: "25000", x_id_invoice: "PEDIDO-X", x_extra3: "burger" };
    expect((await post(order, orderBody)).status).toBe(402);
    expect(notifyOrder).not.toHaveBeenCalled();
  });

  it("con pago confirmado avisa con el total que cobró ePayco, no el del navegador", async () => {
    validation = { x_ref_payco: "999", x_cod_response: 1, x_amount: "25000", x_id_invoice: "PEDIDO-X", x_extra3: "pizza" };
    expect((await post(order, orderBody)).status).toBe(200);
    expect(notifyOrder).toHaveBeenCalledWith(expect.objectContaining({ total: 25000 }), expect.anything());
  });

  it("la reserva pagada también exige la confirmación de ePayco", async () => {
    const body = { reference: "RESERVA-X", customerName: "Ana", transactionId: "999" };
    validation = null;
    expect((await post(reservation, body)).status).toBe(402);
    validation = { x_ref_payco: "999", x_cod_response: 1, x_amount: "10000", x_id_invoice: "RESERVA-X", x_extra3: "pizza" };
    expect((await post(reservation, body)).status).toBe(200);
    expect(notifyReservation).toHaveBeenCalledTimes(1);
  });
});

it("la migración 0005 crea las tablas", () => {
  const sql = readFileSync(join(__dirname, "../migrations/0005_payments_waiter_sessions.sql"), "utf8");
  expect(sql).toMatch(/CREATE TABLE restaurant_payment_accounts/);
  expect(sql).toMatch(/CREATE TABLE waiter_sessions/);
});
