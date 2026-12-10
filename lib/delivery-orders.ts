// Pedidos a domicilio / para recoger (tabla delivery_orders, migración 0011). Puro: validación de
// lo que manda el cliente, estados del pedido y comparación de precios del carrito con el menú.
// Los platos y precios siempre los pone el servidor (lib/order-catalog.ts resolveDishes).

import { parseCartLines, type CartLineInput, type OrderService } from "@/lib/order-pricing";

export const DELIVERY_STATUSES = ["pending", "preparing", "sent", "delivered", "cancelled"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** Nombre de cada estado; "sent" depende del servicio (en camino / listo para recoger). */
export function statusLabel(status: DeliveryStatus, service: OrderService): string {
  switch (status) {
    case "pending": return "Nuevo";
    case "preparing": return "En preparación";
    case "sent": return service === "recoger" ? "Listo para recoger" : "En camino";
    case "delivered": return "Entregado";
    case "cancelled": return "Cancelado";
  }
}

/** Siguiente paso normal de un pedido (null cuando ya terminó). */
export function nextStatus(status: DeliveryStatus): DeliveryStatus | null {
  const flow: Partial<Record<DeliveryStatus, DeliveryStatus>> = { pending: "preparing", preparing: "sent", sent: "delivered" };
  return flow[status] ?? null;
}

export const isDeliveryStatus = (v: unknown): v is DeliveryStatus =>
  typeof v === "string" && (DELIVERY_STATUSES as readonly string[]).includes(v);

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

export interface DeliveryOrderInput {
  lines: CartLineInput[];
  service: OrderService;
  delivery: boolean;
  name: string;
  phone: string;
  address: string;
  notes: string;
  payment: string;
}

/** Datos del pedido que manda el navegador: solo ids y cantidades de los platos, más los del cliente. */
export function parseDeliveryOrder(body: unknown): { ok: true; order: DeliveryOrderInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const cart = parseCartLines(b.items);
  if (!cart.ok) return cart;
  const service: OrderService = b.service === "recoger" ? "recoger" : "domicilio";
  const name = text(b.name, 80);
  const phone = text(b.phone, 30);
  const address = text(b.address, 200);
  if (name.length < 2) return { ok: false, error: "Escribe tu nombre" };
  if (phone.replace(/\D/g, "").length < 7) return { ok: false, error: "Escribe un teléfono válido" };
  if (service === "domicilio" && address.length < 4) return { ok: false, error: "Escribe la dirección de entrega" };
  return {
    ok: true,
    order: {
      lines: cart.lines,
      service,
      // El envío solo se cobra a domicilio
      delivery: service === "domicilio" && b.delivery !== false,
      name,
      phone,
      address: service === "domicilio" ? address : "",
      notes: text(b.notes, 500),
      payment: text(b.payment, 200),
    },
  };
}

/** Número corto del pedido para el mensaje y el panel (p. ej. "D-4K9Q2X"). */
export function deliveryOrderNumber(now = Date.now(), random = Math.random()): string {
  const time = now.toString(36).toUpperCase().slice(-4);
  const rand = Math.floor(random * 36 ** 2).toString(36).toUpperCase().padStart(2, "0");
  return `D-${time}${rand}`;
}

export interface CartPriceChange {
  id: string;
  name: string;
  /** Precio que tenía el carrito (0 si no se pudo leer) */
  before: number;
  /** Precio actual del menú, o null si el plato ya no está disponible */
  after: number | null;
}

/**
 * Compara el carrito guardado en el navegador con el menú actual. Devuelve los platos cuyo precio
 * cambió o que ya no están, para avisarle al cliente antes de enviar el pedido.
 */
export function cartPriceChanges(
  cart: Array<{ id: string | number; name: string; price: number }>,
  current: Map<string, { name: string; unitPrice: number }>
): CartPriceChange[] {
  const changes: CartPriceChange[] = [];
  for (const item of cart) {
    const dish = current.get(String(item.id));
    if (!dish || !(dish.unitPrice > 0)) changes.push({ id: String(item.id), name: item.name, before: item.price, after: null });
    else if (dish.unitPrice !== item.price) changes.push({ id: String(item.id), name: dish.name, before: item.price, after: dish.unitPrice });
  }
  return changes;
}
