import { NextResponse } from "next/server";
import { staffCtx } from "@/lib/waiter-session";
import { all, type Row } from "@/lib/db";
import { periodStart, predictiveDishes, soldItems } from "@/lib/stats";

// "Para tener listo hoy": los platos que más se piden (últimos 30 días, mesa + domicilios), con la
// cantidad recomendada para preparar, la franja de más pedidos y lo que ya se vendió hoy. Sin
// precios ni ventas: es para la cocina (y el panel). Un mesero no lo necesita.

export const dynamic = "force-dynamic";

export interface PrepDish {
  item_id: string;
  item_name: string;
  recommended: number;
  sold_today: number;
  peak_start: number;
  peak_end: number;
  /** Días con pedidos de los últimos 30 */
  days_ordered: number;
}

export async function GET(request: Request) {
  const ctx = await staffCtx(request);
  if (!ctx.ok) return ctx.res;
  if (ctx.kind === "waiter") return NextResponse.json({ error: "Solo para la cocina" }, { status: 403 });
  const id = ctx.tenant.id;

  const today = soldItems(id, periodStart("today"));
  const [predicted, soldToday] = await Promise.all([
    // Sin mínimo de frecuencia: un restaurante nuevo también ve lo que se pide; lo más constante va primero
    predictiveDishes(id, 30, 0),
    all<Row>(`SELECT s.item_id, SUM(s.quantity) AS qty FROM ${today.sql} s GROUP BY s.item_id`, ...today.params),
  ]);
  const sold = new Map(soldToday.map((r) => [String(r.item_id), Number(r.qty)]));

  const dishes: PrepDish[] = predicted.slice(0, 12).map((d) => ({
    item_id: String(d.item_id),
    item_name: String(d.item_name),
    recommended: Number(d.recommended_prep_quantity),
    sold_today: sold.get(String(d.item_id)) ?? 0,
    peak_start: Number(d.peak_hour_start),
    peak_end: Number(d.peak_hour_end),
    days_ordered: Number(d.days_ordered),
  }));
  return NextResponse.json(dishes, { headers: { "Cache-Control": "no-store" } });
}
