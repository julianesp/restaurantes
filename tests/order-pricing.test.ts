// lib/order-pricing.ts: el pago en línea cobra lo que valen los platos guardados, no lo que diga el navegador.

import {
  DELIVERY_FEE_COP, RESERVATION_FEE_COP, orderLinkPath, parseCartLines, parseMealCartId, parseOrderLink, parsePrice, pricePayment, validReference,
} from "@/lib/order-pricing";

const catalog: Record<string, { name: string; unitPrice: number }> = {
  bandeja: { name: "Bandeja paisa", unitPrice: 28000 },
  jugo: { name: "Jugo de mora", unitPrice: 6000 },
  "meal:abc123:prot.poll": { name: "Almuerzo del día", unitPrice: 15000 },
};
const resolve = (id: string) => catalog[id] ?? null;

describe("pricePayment", () => {
  it("suma precio guardado × cantidad e ignora cualquier precio del navegador", () => {
    const lines = parseCartLines([{ id: "bandeja", quantity: 2, price: "$1" }, { id: "jugo", quantity: 1 }]);
    if (!lines.ok) throw new Error();
    expect(pricePayment("pedido", lines.lines, resolve, { delivery: false })).toMatchObject({ ok: true, amount: 62000 });
    expect(pricePayment("pedido", lines.lines, resolve, { delivery: true })).toMatchObject({ ok: true, amount: 62000 + DELIVERY_FEE_COP });
  });

  it("incluye el almuerzo armado con su precio calculado", () => {
    expect(pricePayment("pedido", [{ id: "meal:abc123:prot.poll", quantity: 3 }], resolve, { delivery: false })).toMatchObject({ ok: true, amount: 45000 });
  });

  it("rechaza platos inexistentes, ocultos o sin precio", () => {
    expect(pricePayment("pedido", [{ id: "inventado", quantity: 1 }], resolve, { delivery: false }).ok).toBe(false);
    expect(pricePayment("pedido", [{ id: "x", quantity: 1 }], () => ({ name: "x", unitPrice: 0 }), { delivery: false }).ok).toBe(false);
  });

  it("la reserva cobra siempre el anticipo fijo", () => {
    expect(pricePayment("reserva", [], resolve, { delivery: true })).toMatchObject({ ok: true, amount: RESERVATION_FEE_COP });
  });
});

describe("parseCartLines", () => {
  it("exige cantidades enteras entre 1 y 99 y un pedido no vacío", () => {
    expect(parseCartLines([]).ok).toBe(false);
    expect(parseCartLines("x").ok).toBe(false);
    expect(parseCartLines([{ id: "a", quantity: 0 }]).ok).toBe(false);
    expect(parseCartLines([{ id: "a", quantity: -3 }]).ok).toBe(false);
    expect(parseCartLines([{ id: "a", quantity: 100 }]).ok).toBe(false);
    expect(parseCartLines([{ quantity: 1 }]).ok).toBe(false);
    expect(parseCartLines(Array.from({ length: 61 }, () => ({ id: "a", quantity: 1 }))).ok).toBe(false);
    expect(parseCartLines([{ id: 7, quantity: "2" }])).toEqual({ ok: true, lines: [{ id: "7", quantity: 2 }] });
  });
});

describe("utilidades", () => {
  it("lee precios en texto y ids de almuerzo armado", () => {
    expect(parsePrice("$28.000")).toBe(28000);
    expect(parsePrice(null)).toBe(0);
    expect(parseMealCartId("meal:abc123:prot.poll~adic.huev")).toEqual({ mealId: "abc123", selection: "prot.poll~adic.huev" });
    expect(parseMealCartId("bandeja")).toBeNull();
  });

  it("solo acepta referencias con la forma esperada para cada tipo", () => {
    expect(validReference("pedido", "PEDIDO-AB12CD-1764600000000")).toBe(true);
    expect(validReference("reserva", "RESERVA-AB12CD-1764600000000")).toBe(true);
    expect(validReference("pedido", "RESERVA-AB12CD-1764600000000")).toBe(false);
    expect(validReference("pedido", "BRSY-x-1")).toBe(false);
    expect(validReference("pedido", 5)).toBe(false);
  });
});

describe("enlace del pedido", () => {
  it("ida y vuelta con platos normales y almuerzo armado, sin datos del cliente", () => {
    const path = orderLinkPath([{ id: "bandeja", quantity: 2 }, { id: "meal:abc123:prot.poll~adic.huev-mad", quantity: 1 }], { service: "domicilio", delivery: true });
    expect(path.startsWith("/pedido?")).toBe(true);
    const q = new URLSearchParams(path.split("?")[1]);
    expect(parseOrderLink({ i: q.getAll("i"), e: q.get("e") ?? undefined, d: q.get("d") ?? undefined })).toEqual({
      lines: [{ id: "bandeja", quantity: 2 }, { id: "meal:abc123:prot.poll~adic.huev-mad", quantity: 1 }],
      service: "domicilio",
      delivery: true,
    });
  });

  it("ignora entradas raras, cantidades fuera de rango y servicios desconocidos", () => {
    expect(parseOrderLink({ i: ["0*a", "abc", "3*", "100*b", "2*ok"], e: "<script>" })).toEqual({ lines: [{ id: "ok", quantity: 2 }], service: null, delivery: false });
    expect(parseOrderLink({ i: "1*x" }).lines).toEqual([{ id: "x", quantity: 1 }]);
    expect(orderLinkPath([{ id: "a", quantity: 500 }])).toBe("/pedido?i=99*a");
  });
});
