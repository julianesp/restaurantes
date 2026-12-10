import { NextResponse } from "next/server";
import { adminCtx, publicCtx } from "@/lib/tenant";
import { all, first, insert, nowIso } from "@/lib/db";
import { limitRequest } from "@/lib/rate-limit";
import { resolveDishes } from "@/lib/order-catalog";
import { DELIVERY_FEE_COP, pricePayment } from "@/lib/order-pricing";
import { deliveryOrderNumber, isDeliveryStatus, parseDeliveryOrder } from "@/lib/delivery-orders";

export const dynamic = "force-dynamic";

// POST (público): el cliente envía su pedido a domicilio / para recoger. Se guarda con los platos y
// precios del menú (nunca los del navegador) y se devuelve lo guardado para armar el WhatsApp.
export async function POST(request: Request) {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;
  const { tenant } = ctx;

  // 10 pedidos por IP cada 15 minutos
  const limited = await limitRequest(request, "delivery-order", tenant.id, 10, 15 * 60_000);
  if (limited) return limited;

  const parsed = parseDeliveryOrder(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const order = parsed.order;

  const dishes = await resolveDishes(tenant.id, order.lines.map((l) => l.id));
  const priced = pricePayment("pedido", order.lines, (id) => dishes.get(id) ?? null, { delivery: order.delivery });
  if (!priced.ok) return NextResponse.json({ error: priced.error }, { status: 409 });

  const items = order.lines.map((l) => {
    const d = dishes.get(l.id)!;
    return { id: l.id, name: d.name, quantity: l.quantity, unitPrice: d.unitPrice, details: d.details };
  });
  const deliveryFee = order.delivery ? DELIVERY_FEE_COP : 0;
  const subtotal = priced.amount - deliveryFee;

  const saved = await insert<{ id: string; order_number: string }>("delivery_orders", {
    restaurant_id: tenant.id,
    order_number: deliveryOrderNumber(),
    service: order.service,
    customer_name: order.name,
    customer_phone: order.phone || null,
    address: order.address || null,
    notes: order.notes || null,
    payment: order.payment || null,
    items: JSON.stringify(items),
    subtotal,
    delivery_fee: deliveryFee,
    total: priced.amount,
    status: "pending",
  });

  return NextResponse.json(
    { id: saved.id, orderNumber: saved.order_number, items, subtotal, deliveryFee, total: priced.amount },
    { status: 201 }
  );
}

// GET (panel): pedidos del restaurante. ?status=pending|… filtra; ?days=N (por defecto 7, máx. 90).
export async function GET(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  const days = Math.min(90, Math.max(1, Number(params.get("days")) || 7));
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const rows = await all<Record<string, unknown>>(
    `SELECT * FROM delivery_orders WHERE restaurant_id = ? AND created_at >= ?
     ${isDeliveryStatus(status) ? "AND status = ?" : ""} ORDER BY created_at DESC LIMIT 200`,
    ctx.tenant.id, since, ...(isDeliveryStatus(status) ? [status] : [])
  );
  return NextResponse.json(
    rows.map((r) => {
      let items: unknown = [];
      try { items = JSON.parse(String(r.items)); } catch { /* fila dañada: sin platos */ }
      return { ...r, items };
    })
  );
}

// PATCH (panel): cambia el estado de un pedido { id, status }.
export async function PATCH(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const { id, status } = (await request.json().catch(() => ({}))) as { id?: unknown; status?: unknown };
  if (typeof id !== "string" || !isDeliveryStatus(status)) {
    return NextResponse.json({ error: "Pedido o estado no válido" }, { status: 400 });
  }
  const updated = await first(
    `UPDATE delivery_orders SET status = ?, updated_at = ? WHERE id = ? AND restaurant_id = ? RETURNING id, status`,
    status, nowIso(), id, ctx.tenant.id
  );
  if (!updated) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
  return NextResponse.json(updated);
}
