// lib/billing-reminders.ts: recordatorio de la mensualidad por Telegram 3 días antes de vencer.
import { fakeD1, type FakeCall } from "./mocks/cloudflare-workers";
import { dueReminder, sendBillingReminders } from "@/lib/billing-reminders";

const NOW = new Date("2026-12-10T14:00:00.000Z");
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000).toISOString();

const tenant = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  slug: "sazon",
  name: "Sazón",
  plan: "monthly",
  status: "active",
  trial_ends_at: inDays(-20),
  paid_until: inDays(3),
  monthly_price_cop: null,
  settings: { telegram_chat_id: "123456" } as Record<string, unknown>,
  ...over,
});

describe("dueReminder", () => {
  it("avisa cuando el mes pagado vence en 3 días", () => {
    expect(dueReminder(tenant(), NOW)).toEqual({ accessUntil: inDays(3), trial: false });
  });

  it("también avisa del fin de la prueba gratis", () => {
    expect(dueReminder(tenant({ paid_until: null, trial_ends_at: inDays(2) }), NOW)?.trial).toBe(true);
  });

  it.each([
    ["faltan 4 días", { paid_until: inDays(4) }],
    ["ya venció (gracia)", { paid_until: inDays(-1) }],
    ["suspendido a mano", { status: "suspended" }],
    ["demo (legacy)", { plan: "legacy" }],
  ])("no avisa: %s", (_, over) => {
    expect(dueReminder(tenant(over), NOW)).toBeNull();
  });

  it("no repite el aviso del mismo vencimiento", () => {
    const t = tenant();
    t.settings.billing_reminder_sent = inDays(3);
    expect(dueReminder(t, NOW)).toBeNull();
  });

  it("vuelve a avisar en el periodo siguiente", () => {
    const t = tenant();
    t.settings.billing_reminder_sent = inDays(-27);
    expect(dueReminder(t, NOW)).not.toBeNull();
  });
});

describe("sendBillingReminders", () => {
  const fetchMock = jest.fn();
  const rows = [
    tenant(),
    tenant({ id: "r2", slug: "lejos", paid_until: inDays(20) }),
    tenant({ id: "r3", slug: "sin-telegram", settings: {} }),
  ];

  beforeEach(() => {
    fakeD1.reset();
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    process.env.TELEGRAM_BOT_TOKEN = "token";
    fakeD1.respond = (c: FakeCall) => {
      if (c.method === "all") return rows.map((r) => ({ ...r, settings: JSON.stringify(r.settings) }));
      if (c.method === "run") return { changes: 1 };
      return null;
    };
  });

  const updates = () => fakeD1.calls.filter((c) => c.method === "run" && c.sql.includes("billing_reminder_sent"));

  it("escribe solo al restaurante que vence en 3 días y lo marca como avisado", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const results = await sendBillingReminders(NOW);

    expect(results).toEqual([{ slug: "sazon", status: "sent" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.chat_id).toBe("123456");
    expect(body.text).toContain("Recordatorio de pago");
    expect(body.text).toContain("/admin/suscripcion");
    expect(updates()).toHaveLength(1);
    expect(updates()[0].params).toEqual([inDays(3), "r1"]);
  });

  it("si Telegram falla no lo marca (el cron lo reintenta mañana)", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ ok: false }) });
    const results = await sendBillingReminders(NOW);
    expect(results).toEqual([{ slug: "sazon", status: "failed" }]);
    expect(updates()).toHaveLength(0);
  });
});
