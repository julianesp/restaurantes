// lib/delivery-orders.ts: datos del pedido a domicilio que manda el cliente, estados y precios del carrito.

import {
  cartPriceChanges, deliveryOrderNumber, isDeliveryStatus, nextStatus, parseDeliveryOrder, statusLabel,
} from "@/lib/delivery-orders";

const base = { items: [{ id: "a", quantity: 2 }], name: "Ana Pérez", phone: "300 123 4567", address: "Calle 10 # 5-23" };

describe("parseDeliveryOrder", () => {
  it("acepta un domicilio completo y cobra el envío", () => {
    const r = parseDeliveryOrder({ ...base, service: "domicilio", notes: "  sin  cebolla ", payment: "Pago al recibir" });
    expect(r).toEqual({
      ok: true,
      order: {
        lines: [{ id: "a", quantity: 2 }], service: "domicilio", delivery: true, name: "Ana Pérez",
        phone: "300 123 4567", address: "Calle 10 # 5-23", notes: "sin cebolla", payment: "Pago al recibir",
      },
    });
  });

  it("para recoger no pide dirección ni cobra envío, aunque llegue delivery=true", () => {
    const r = parseDeliveryOrder({ ...base, address: "", service: "recoger", delivery: true });
    expect(r.ok && r.order).toMatchObject({ service: "recoger", delivery: false, address: "" });
  });

  it("un servicio desconocido se toma como domicilio", () => {
    const r = parseDeliveryOrder({ ...base, service: "dron" });
    expect(r.ok && r.order.service).toBe("domicilio");
  });

  it.each([
    [{ ...base, name: " " }, "Escribe tu nombre"],
    [{ ...base, phone: "12" }, "Escribe un teléfono válido"],
    [{ ...base, address: "" }, "Escribe la dirección de entrega"],
    [{ ...base, items: [] }, "El pedido está vacío"],
    [{ ...base, items: [{ id: "a", quantity: 0 }] }, "Cantidad no válida"],
  ])("rechaza datos incompletos (%#)", (body, error) => {
    expect(parseDeliveryOrder(body)).toEqual({ ok: false, error });
  });

  it("recorta textos largos", () => {
    const r = parseDeliveryOrder({ ...base, notes: "x".repeat(2000), name: "y".repeat(300) });
    expect(r.ok && r.order.notes.length).toBe(500);
    expect(r.ok && r.order.name.length).toBe(80);
  });

  it("no acepta un cuerpo vacío", () => {
    expect(parseDeliveryOrder(null).ok).toBe(false);
  });
});

describe("estados", () => {
  it("avanza Nuevo → En preparación → En camino → Entregado", () => {
    expect(nextStatus("pending")).toBe("preparing");
    expect(nextStatus("preparing")).toBe("sent");
    expect(nextStatus("sent")).toBe("delivered");
    expect(nextStatus("delivered")).toBeNull();
    expect(nextStatus("cancelled")).toBeNull();
  });

  it("'sent' se llama distinto si es para recoger", () => {
    expect(statusLabel("sent", "domicilio")).toBe("En camino");
    expect(statusLabel("sent", "recoger")).toBe("Listo para recoger");
  });

  it("valida estados", () => {
    expect(isDeliveryStatus("preparing")).toBe(true);
    expect(isDeliveryStatus("ready")).toBe(false);
    expect(isDeliveryStatus(undefined)).toBe(false);
  });
});

describe("deliveryOrderNumber", () => {
  it("es corto, en mayúsculas y empieza por D-", () => {
    expect(deliveryOrderNumber(1_796_920_000_000, 0.5)).toMatch(/^D-[0-9A-Z]{6}$/);
  });
});

describe("cartPriceChanges", () => {
  const menu = new Map([
    ["a", { name: "Ajiaco santafereño", unitPrice: 18000 }],
    ["b", { name: "Calentado", unitPrice: 12000 }],
  ]);

  it("detecta precios que subieron y platos que ya no están", () => {
    const changes = cartPriceChanges(
      [
        { id: "a", name: "ajiaco", price: 15000 },
        { id: "b", name: "Calentado", price: 12000 },
        { id: "c", name: "Tamal", price: 9000 },
      ],
      menu
    );
    expect(changes).toEqual([
      { id: "a", name: "Ajiaco santafereño", before: 15000, after: 18000 },
      { id: "c", name: "Tamal", before: 9000, after: null },
    ]);
  });

  it("sin cambios no avisa nada", () => {
    expect(cartPriceChanges([{ id: 2 as unknown as string, name: "x", price: 1 }], new Map([["2", { name: "x", unitPrice: 1 }]]))).toEqual([]);
  });
});
