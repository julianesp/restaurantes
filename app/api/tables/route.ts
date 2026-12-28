import { NextResponse } from "next/server";
import { adminCtx, publicCtx } from "@/lib/tenant";
import { staffCtx } from "@/lib/waiter-session";
import { all, batch, first, newId, nowIso, run, isUniqueViolation, type Row } from "@/lib/db";

// Mesas del restaurante (restaurant_tables) y si están ocupadas ahora mismo.
// GET es público: el cliente que reserva ve qué mesas están libres (solo número, puestos y estado).
// El panel crea y borra mesas; el panel y los meseros marcan una mesa ocupada o libre.

export const dynamic = "force-dynamic";

export interface PublicTable {
  table_number: number;
  capacity: number;
  occupied: boolean;
}

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const tableNumber = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : null;
};
const capacityOf = (v: unknown) => {
  const n = Number(v ?? 4);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : null;
};

export async function GET() {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;
  const rows = await all<Row>(
    "SELECT table_number, capacity, occupied FROM restaurant_tables WHERE restaurant_id = ? AND is_active = 1 ORDER BY table_number",
    ctx.tenant.id
  );
  const tables: PublicTable[] = rows.map((r) => ({
    table_number: Number(r.table_number), capacity: Number(r.capacity), occupied: !!Number(r.occupied),
  }));
  return NextResponse.json(tables, { headers: { "Cache-Control": "no-store" } });
}

// POST (panel): { table_number, capacity? } o { numbers: [1, 2, …] } para crear varias de una vez
export async function POST(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const body = await request.json().catch(() => ({}));

  const raw: unknown[] = Array.isArray(body.numbers) ? body.numbers.slice(0, 200) : [body.table_number];
  const numbers = raw.map(tableNumber);
  if (numbers.length === 0 || numbers.some((n) => n === null)) return bad("El número de mesa debe estar entre 1 y 999");
  const capacity = capacityOf(body.capacity);
  if (capacity === null) return bad("Los puestos deben estar entre 1 y 50");

  const now = nowIso();
  try {
    await batch(
      [...new Set(numbers as number[])].map((n) => ({
        // Las que ya existen se dejan como están (importar varias no falla por una repetida)
        sql: `INSERT INTO restaurant_tables (id, restaurant_id, table_number, capacity, is_active, created_at, updated_at)
              VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT (restaurant_id, table_number) DO NOTHING`,
        params: [newId(), ctx.tenant.id, n, capacity, now, now],
      }))
    );
  } catch (error) {
    if (isUniqueViolation(error)) return bad("Esa mesa ya existe", 409);
    throw error;
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}

// PATCH (panel o mesero): { table_number, occupied?: boolean, capacity? (solo el panel) }
export async function PATCH(request: Request) {
  const ctx = await staffCtx(request);
  if (!ctx.ok) return ctx.res;
  const { tenant } = ctx;
  const body = await request.json().catch(() => ({}));

  const n = tableNumber(body.table_number);
  if (n === null) return bad("Mesa no válida");
  const exists = await first<Row>("SELECT id FROM restaurant_tables WHERE restaurant_id = ? AND table_number = ?", tenant.id, n);
  if (!exists) return bad("Esa mesa no existe", 404);

  if (body.capacity !== undefined) {
    if (ctx.kind !== "admin") return bad("Solo el panel cambia los puestos de una mesa", 403);
    const capacity = capacityOf(body.capacity);
    if (capacity === null) return bad("Los puestos deben estar entre 1 y 50");
    await run("UPDATE restaurant_tables SET capacity = ?, updated_at = ? WHERE restaurant_id = ? AND table_number = ?", capacity, nowIso(), tenant.id, n);
  }
  if (body.occupied !== undefined) {
    if (ctx.kind === "chef") return bad("La cocina no cambia las mesas", 403);
    const occupied = body.occupied ? 1 : 0;
    const now = nowIso();
    await run(
      "UPDATE restaurant_tables SET occupied = ?, occupied_at = ?, updated_at = ? WHERE restaurant_id = ? AND table_number = ?",
      occupied, occupied ? now : null, now, tenant.id, n
    );
  }
  return NextResponse.json({ ok: true });
}

// DELETE (panel) ?n=<número de mesa>
export async function DELETE(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const n = tableNumber(new URL(request.url).searchParams.get("n"));
  if (n === null) return bad("Mesa no válida");
  await run("DELETE FROM restaurant_tables WHERE restaurant_id = ? AND table_number = ?", ctx.tenant.id, n);
  return NextResponse.json({ ok: true });
}
