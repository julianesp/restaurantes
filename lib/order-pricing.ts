// Precio de un pago en línea de un cliente (pedido o anticipo de reserva). Puro: lo usa
// /api/epayco/create-payment para cobrar lo que valen los platos guardados, nunca el monto que
// manda el navegador.

export const DELIVERY_FEE_COP = 3_000;
export const RESERVATION_FEE_COP = 10_000;
export const MAX_CART_LINES = 60;
export const MAX_LINE_QUANTITY = 99;

export type PaymentKind = "pedido" | "reserva";

export interface CartLineInput {
  id: string;
  quantity: number;
}

/** "$12.000" → 12000 (0 si no es un precio). */
export const parsePrice = (value: unknown) => parseInt(String(value ?? "").replace(/[$.,\s]/g, ""), 10) || 0;

/** Lee las líneas del carrito: solo id y cantidad; nombre y precio los pone el servidor. */
export function parseCartLines(items: unknown): { ok: true; lines: CartLineInput[] } | { ok: false; error: string } {
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: "El pedido está vacío" };
  if (items.length > MAX_CART_LINES) return { ok: false, error: "Demasiados platos en un solo pedido" };
  const lines: CartLineInput[] = [];
  for (const raw of items) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const id = String(item.id ?? "").slice(0, 300);
    const quantity = Math.floor(Number(item.quantity));
    if (!id) return { ok: false, error: "Hay un plato sin identificar en el pedido" };
    if (!(quantity >= 1 && quantity <= MAX_LINE_QUANTITY)) return { ok: false, error: "Cantidad no válida" };
    lines.push({ id, quantity });
  }
  return { ok: true, lines };
}

/** Plato del almuerzo armado en el carrito: `meal:<idAlmuerzo>:<selección>`. */
export function parseMealCartId(id: string): { mealId: string; selection: string } | null {
  const m = /^meal:([A-Za-z0-9_-]{1,64}):(.*)$/.exec(id);
  return m ? { mealId: m[1], selection: m[2] } : null;
}

export interface ResolvedDish {
  name: string;
  unitPrice: number;
}

export type PricedPayment =
  | { ok: true; amount: number; lines: Array<ResolvedDish & { quantity: number }> }
  | { ok: false; error: string };

/**
 * Total de un pedido con los precios del restaurante. `resolve` devuelve el plato guardado (o null
 * si ya no existe o no está disponible); el domicilio se suma solo si el cliente lo pidió.
 */
export function pricePayment(
  kind: PaymentKind,
  lines: CartLineInput[],
  resolve: (id: string) => ResolvedDish | null,
  options: { delivery: boolean }
): PricedPayment {
  if (kind === "reserva") return { ok: true, amount: RESERVATION_FEE_COP, lines: [] };
  const out: Array<ResolvedDish & { quantity: number }> = [];
  for (const line of lines) {
    const dish = resolve(line.id);
    if (!dish || !(dish.unitPrice > 0)) return { ok: false, error: "Uno de los platos ya no está disponible. Revisa tu pedido." };
    out.push({ ...dish, quantity: line.quantity });
  }
  const subtotal = out.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  return { ok: true, amount: subtotal + (options.delivery ? DELIVERY_FEE_COP : 0), lines: out };
}

/** La referencia la arma el navegador (para la página de regreso); aquí solo se acepta la forma esperada. */
export function validReference(kind: PaymentKind, reference: unknown): reference is string {
  const prefix = kind === "reserva" ? "RESERVA" : "PEDIDO";
  return typeof reference === "string" && new RegExp(`^${prefix}-[A-Z0-9]{1,12}-\\d{10,16}$`).test(reference);
}

// Enlace del pedido (/pedido?i=<cantidad>*<id>&i=…&e=<servicio>&d=1): solo ids de platos y
// cantidades, nunca datos del cliente. Lo abre el restaurante desde el WhatsApp del pedido.

export const ORDER_SERVICES = { domicilio: "Domicilio", recoger: "Para recoger" } as const;
export type OrderService = keyof typeof ORDER_SERVICES;

export function orderLinkPath(
  items: Array<{ id: string | number; quantity: number }>,
  opts: { service?: OrderService; delivery?: boolean } = {}
): string {
  const q = new URLSearchParams();
  for (const it of items.slice(0, MAX_CART_LINES)) {
    const n = Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.floor(it.quantity)));
    q.append("i", `${n}*${it.id}`);
  }
  if (opts.service) q.set("e", opts.service);
  if (opts.delivery) q.set("d", "1");
  return `/pedido?${q.toString()}`;
}

export function parseOrderLink(params: { i?: string | string[]; e?: string; d?: string }): {
  lines: CartLineInput[];
  service: OrderService | null;
  delivery: boolean;
} {
  const raw = params.i === undefined ? [] : Array.isArray(params.i) ? params.i : [params.i];
  const lines: CartLineInput[] = [];
  for (const entry of raw.slice(0, MAX_CART_LINES)) {
    const m = /^(\d{1,2})\*(.{1,300})$/.exec(entry);
    if (!m) continue;
    const quantity = Number(m[1]);
    if (quantity >= 1 && quantity <= MAX_LINE_QUANTITY) lines.push({ id: m[2], quantity });
  }
  const service = params.e && params.e in ORDER_SERVICES ? (params.e as OrderService) : null;
  return { lines, service, delivery: params.d === "1" };
}
