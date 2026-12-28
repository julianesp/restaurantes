import { NextResponse } from "next/server";
import { staffCtx } from "@/lib/waiter-session";
import { all, run, nowIso, type Row } from "@/lib/db";

// Platos que la cocina puede marcar "se acabó" (o "hay otra vez"): carta, platos del día y almuerzos
// armados. Un plato agotado deja de mostrarse al cliente y no se puede pedir (el servidor solo acepta
// platos disponibles). Lo usan la cocina y el panel; un mesero no.

export const dynamic = "force-dynamic";

type Kind = "menu" | "special" | "meal";
const TABLE: Record<Kind, { table: string; column: string }> = {
  menu: { table: "menu_items", column: "is_available" },
  special: { table: "daily_specials", column: "available" },
  meal: { table: "daily_meals", column: "available" },
};

export interface KitchenDish {
  kind: Kind;
  id: string;
  name: string;
  group: string;
  available: boolean;
}

const noWaiters = () =>
  NextResponse.json({ error: "Solo la cocina o el panel marcan platos agotados" }, { status: 403 });

export async function GET(request: Request) {
  const ctx = await staffCtx(request);
  if (!ctx.ok) return ctx.res;
  if (ctx.kind === "waiter") return noWaiters();
  const id = ctx.tenant.id;
  const [menu, specials, meals] = await Promise.all([
    all<Row>(
      `SELECT m.id, m.name, m.is_available AS available, COALESCE(c.name, 'Carta') AS grp
       FROM menu_items m LEFT JOIN menu_categories c ON c.id = m.category_id AND c.restaurant_id = m.restaurant_id
       WHERE m.restaurant_id = ? ORDER BY c.display_order, c.name, m.display_order, m.name`, id
    ),
    all<Row>("SELECT id, name, available FROM daily_specials WHERE restaurant_id = ? ORDER BY created_at DESC", id),
    all<Row>("SELECT id, name, available FROM daily_meals WHERE restaurant_id = ? ORDER BY created_at ASC", id),
  ]);
  const dishes: KitchenDish[] = [
    ...meals.map((r) => ({ kind: "meal" as const, id: String(r.id), name: String(r.name), group: "Almuerzo del día", available: !!Number(r.available) })),
    ...specials.map((r) => ({ kind: "special" as const, id: String(r.id), name: String(r.name), group: "Platos del día", available: !!Number(r.available) })),
    ...menu.map((r) => ({ kind: "menu" as const, id: String(r.id), name: String(r.name), group: String(r.grp), available: !!Number(r.available) })),
  ];
  return NextResponse.json(dishes, { headers: { "Cache-Control": "no-store" } });
}

// PATCH { kind, id, available }
export async function PATCH(request: Request) {
  const ctx = await staffCtx(request);
  if (!ctx.ok) return ctx.res;
  if (ctx.kind === "waiter") return noWaiters();
  const body = await request.json().catch(() => ({}));
  const target = TABLE[body.kind as Kind];
  if (!target || typeof body.id !== "string" || typeof body.available !== "boolean") {
    return NextResponse.json({ error: "Datos no válidos" }, { status: 400 });
  }
  const changed = await run(
    `UPDATE ${target.table} SET ${target.column} = ?, updated_at = ? WHERE id = ? AND restaurant_id = ?`,
    body.available ? 1 : 0, nowIso(), body.id, ctx.tenant.id
  );
  if (!changed) return NextResponse.json({ error: "Ese plato no existe" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
