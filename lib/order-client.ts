// Lado del navegador de los pedidos por WhatsApp (/checkout y el modal "Pedir Ahora"): consulta los
// precios actuales del carrito y registra el pedido en el panel antes de abrir WhatsApp.

import { cartPriceChanges, type CartPriceChange } from "@/lib/delivery-orders";
import { orderLinkPath, parsePrice, type OrderService } from "@/lib/order-pricing";

export interface QuotedDish {
  id: string;
  name: string;
  unitPrice: number;
  image: string | null;
  details: string[];
}

export interface CartQuote {
  items: QuotedDish[];
  missing: string[];
  changes: CartPriceChange[];
}

/** Precios actuales de los platos del carrito y lo que cambió frente a lo guardado en el navegador. */
export async function quoteCart(cart: Array<{ id: string | number; name: string; price: string; quantity: number }>): Promise<CartQuote> {
  const res = await fetch(`/api/orders/quote?${orderLinkPath(cart).split("?")[1] ?? ""}`, { cache: "no-store" });
  if (!res.ok) throw new Error("No se pudieron consultar los precios");
  const data = (await res.json()) as { items: QuotedDish[]; missing: string[] };
  const current = new Map(data.items.map((i) => [i.id, i]));
  const changes = cartPriceChanges(cart.map((c) => ({ id: c.id, name: c.name, price: parsePrice(c.price) })), current);
  return { ...data, changes };
}

export interface SavedOrder {
  orderNumber: string;
  items: Array<{ id: string; name: string; quantity: number; unitPrice: number; details: string[] }>;
  subtotal: number;
  deliveryFee: number;
  total: number;
}

/** Registra el pedido (platos y precios los pone el servidor). */
export async function saveDeliveryOrder(body: {
  items: Array<{ id: string | number; quantity: number }>;
  service: OrderService;
  delivery: boolean;
  name: string;
  phone: string;
  address?: string;
  notes?: string;
  payment?: string;
}): Promise<{ ok: true; order: SavedOrder } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/orders/delivery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, items: body.items.map((i) => ({ id: String(i.id), quantity: i.quantity })) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || "No se pudo registrar el pedido. Intenta de nuevo." };
    return { ok: true, order: data as SavedOrder };
  } catch {
    return { ok: false, error: "Sin conexión. Revisa tu internet e intenta de nuevo." };
  }
}

/**
 * WhatsApp se abre después de registrar el pedido (una espera de red): para que el navegador no lo
 * bloquee como ventana emergente, se abre una pestaña vacía en el clic y luego se le pone la dirección.
 */
export function openPendingTab(): Window | null {
  try {
    return window.open("", "_blank");
  } catch {
    return null;
  }
}

export function sendTabTo(tab: Window | null, url: string) {
  if (tab && !tab.closed) {
    tab.opener = null;
    tab.location.href = url;
  } else {
    window.location.href = url;
  }
}

export const formatChange = (c: CartPriceChange, cop: (n: number) => string) =>
  c.after === null ? `${c.name}: ya no está disponible (se quitó del pedido)` : `${c.name}: ${cop(c.before)} → ${cop(c.after)}`;
