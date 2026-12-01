import { NextResponse } from "next/server";
import { publicCtx, adminCtx } from "@/lib/tenant";
import { all, insert, updateOwned, deleteOwned } from "@/lib/db";
import { mealFromRow, parseMealInput } from "@/lib/daily-meal";

// Almuerzos armados del día (lib/daily-meal.ts)

// GET: públicos los disponibles; ?all=1 (panel) también los ocultos, solo para el restaurante
export async function GET(request: Request) {
  const wantsAll = new URL(request.url).searchParams.get("all") === "1";
  const ctx = wantsAll ? await adminCtx() : await publicCtx();
  if (!ctx.ok) return ctx.res;

  const rows = await all(
    `SELECT * FROM daily_meals WHERE restaurant_id = ? ${wantsAll ? "" : "AND available = 1"} ORDER BY created_at ASC`,
    ctx.tenant.id
  );
  return NextResponse.json(rows.map(mealFromRow));
}

export async function POST(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;

  const parsed = parseMealInput(await request.json().catch(() => ({})));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { sections, ...rest } = parsed.value;

  const row = await insert("daily_meals", {
    restaurant_id: ctx.tenant.id,
    ...rest,
    sections: JSON.stringify(sections),
    available: true,
  });
  return NextResponse.json(mealFromRow(row), { status: 201 });
}

// PATCH: { id, available } para mostrar u ocultar, o el almuerzo completo para editarlo
export async function PATCH(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "ID requerido" }, { status: 400 });

  let values: Record<string, string | number | boolean | null>;
  if (Object.keys(body).every((k) => k === "id" || k === "available")) {
    values = { available: body.available === true };
  } else {
    const parsed = parseMealInput(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const { sections, ...rest } = parsed.value;
    values = { ...rest, sections: JSON.stringify(sections) };
    if (typeof body.available === "boolean") values.available = body.available;
  }

  const row = await updateOwned("daily_meals", ctx.tenant.id, id, values);
  if (!row) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return NextResponse.json(mealFromRow(row));
}

export async function DELETE(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID requerido" }, { status: 400 });

  await deleteOwned("daily_meals", ctx.tenant.id, id);
  return NextResponse.json({ success: true });
}
