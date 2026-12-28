import { NextResponse } from "next/server";
import { publicCtx, adminCtx, getTenantRole, getVerifiedEmails } from "@/lib/tenant";
import { all, first, insert, deleteOwned, updateOwned, batch, run, newId, nowIso } from "@/lib/db";
import { newAccessToken } from "@/lib/tiquetera";

// GET: listar tiqueteras (admin) o buscar las propias por email (cliente autenticado)
export async function GET(request: Request) {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;
  const { tenant } = ctx;

  const { searchParams } = new URL(request.url);
  const email = searchParams.get("email");
  const id = searchParams.get("id");

  const membership = await getTenantRole(tenant);
  if (!membership) {
    // Un cliente solo puede consultar tiqueteras de sus propios correos verificados
    const myEmails = await getVerifiedEmails();
    if (myEmails.length === 0) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    if (!email || !myEmails.includes(email.toLowerCase().trim())) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
  }

  const params: string[] = [tenant.id];
  let sql = "SELECT * FROM tiqueteras WHERE restaurant_id = ?";
  if (email) { sql += " AND lower(cliente_email) = lower(?)"; params.push(email.trim()); }
  if (id) { sql += " AND id = ?"; params.push(id); }
  sql += " ORDER BY created_at DESC";

  const rows = await all(sql, ...params);
  // ?moves=1 (panel): cada tiquetera con su historial, para pintar las casillas con fecha en una sola consulta
  if (membership && searchParams.get("moves") === "1" && rows.length > 0) {
    const moves = await all(
      "SELECT tiquetera_id, tipo, cantidad, created_at FROM tiquetera_movimientos WHERE restaurant_id = ? ORDER BY created_at ASC",
      tenant.id
    );
    const byId = new Map<string, unknown[]>();
    for (const m of moves) {
      const key = String(m.tiquetera_id);
      byId.set(key, [...(byId.get(key) ?? []), { tipo: m.tipo, cantidad: m.cantidad, created_at: m.created_at }]);
    }
    return NextResponse.json(rows.map((r) => ({ ...r, movimientos: byId.get(String(r.id)) ?? [] })));
  }
  return NextResponse.json(rows);
}

/** Hoy en Colombia como AAAA-MM-DD. */
const todayInColombia = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/**
 * Fecha de compra elegida en el calendario (AAAA-MM-DD, hora de Colombia).
 * undefined = hoy (se usa la hora actual); null = inválida o futura. Un día anterior se guarda
 * al mediodía de Colombia (17:00 UTC) para que no cambie de día al mostrarla.
 */
function purchaseDate(value: unknown): string | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const iso = `${value}T17:00:00.000Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
  const today = todayInColombia();
  if (value > today || value < "2000-01-01") return null;
  return value === today ? undefined : iso;
}

// POST: crear nueva tiquetera (admin)
export async function POST(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const { tenant, email: adminEmail } = ctx;

  const body = await request.json();
  const { cliente_nombre, cliente_email, cliente_telefono, registrada_por, notas, fecha_compra } = body;

  // Solo el nombre es obligatorio. Sin correo la tiquetera funciona igual, pero el cliente no
  // puede consultarla en /mi-tiquetera (allí se busca por su correo verificado).
  const nombre = typeof cliente_nombre === "string" ? cliente_nombre.trim() : "";
  if (!nombre) {
    return NextResponse.json({ error: "El nombre del cliente es requerido" }, { status: 400 });
  }

  const created = purchaseDate(fecha_compra);
  if (created === null) {
    return NextResponse.json({ error: "Fecha de compra no válida (no puede ser futura)" }, { status: 400 });
  }

  const data = await insert("tiqueteras", {
    restaurant_id: tenant.id,
    cliente_nombre: nombre,
    cliente_email: typeof cliente_email === "string" ? cliente_email.toLowerCase().trim() : "",
    cliente_telefono: cliente_telefono || null,
    comidas_total: 30,
    comidas_usadas: 0,
    activa: true,
    registrada_por: registrada_por || adminEmail,
    notas: notas || null,
    // Enlace personal para que el cliente vea sus comidas (/tiquetera/<token>)
    access_token: newAccessToken(),
    ...(created ? { created_at: created } : {}),
  });
  return NextResponse.json(data, { status: 201 });
}

// DELETE: eliminar tiquetera (admin)
export async function DELETE(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const { tenant } = ctx;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id es requerido" }, { status: 400 });

  await deleteOwned("tiqueteras", tenant.id, id);
  return NextResponse.json({ ok: true });
}

// PATCH: descontar comida, recargar o desactivar (admin)
export async function PATCH(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const { tenant, email: adminEmail } = ctx;

  const { id, accion, registrado_por, nota } = await request.json();
  // accion: "descontar" (marcar una comida) | "anular" (desmarcar la última) | "recargar" |
  // "desactivar" | "activar" | "enlace" (el enlace personal del cliente; se crea si no existe)

  if (!id || !accion) return NextResponse.json({ error: "id y accion son requeridos" }, { status: 400 });

  // Obtener tiquetera actual (solo si es de este restaurante)
  const tiquetera = await first<{ id: string; activa: boolean; comidas_usadas: number; comidas_total: number }>(
    "SELECT * FROM tiqueteras WHERE id = ? AND restaurant_id = ?",
    id,
    tenant.id
  );
  if (!tiquetera) return NextResponse.json({ error: "Tiquetera no encontrada" }, { status: 404 });

  const movimiento = (tipo: string, cantidad: number, restantes: number, notaDefault: string | null) => ({
    sql: `INSERT INTO tiquetera_movimientos (id, restaurant_id, tiquetera_id, tipo, cantidad, comidas_restantes, registrado_por, nota, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [newId(), tenant.id, id, tipo, cantidad, restantes, registrado_por || adminEmail, nota || notaDefault, nowIso()],
  });

  if (accion === "descontar") {
    if (!tiquetera.activa) return NextResponse.json({ error: "Tiquetera inactiva" }, { status: 400 });
    if (tiquetera.comidas_usadas >= tiquetera.comidas_total) {
      return NextResponse.json({ error: "Tiquetera sin saldo" }, { status: 400 });
    }

    const restantes = tiquetera.comidas_total - (tiquetera.comidas_usadas + 1);

    // Condición en el UPDATE: dos descuentos simultáneos no pueden pasar del saldo
    // Descuento + movimiento en una sola transacción
    await batch([
      {
        sql: `UPDATE tiqueteras SET comidas_usadas = comidas_usadas + 1
              WHERE id = ? AND restaurant_id = ? AND comidas_usadas < comidas_total`,
        params: [id, tenant.id],
      },
      movimiento("descuento", 1, restantes, null),
    ]);

    const updated = await first("SELECT * FROM tiqueteras WHERE id = ? AND restaurant_id = ?", id, tenant.id);
    return NextResponse.json({ ...updated, comidas_restantes: restantes });
  }

  if (accion === "anular") {
    if (tiquetera.comidas_usadas <= 0) return NextResponse.json({ error: "No hay comidas marcadas" }, { status: 400 });
    const restantes = tiquetera.comidas_total - (tiquetera.comidas_usadas - 1);
    await batch([
      {
        sql: "UPDATE tiqueteras SET comidas_usadas = comidas_usadas - 1 WHERE id = ? AND restaurant_id = ? AND comidas_usadas > 0",
        params: [id, tenant.id],
      },
      movimiento("anulacion", 1, restantes, "Comida desmarcada"),
    ]);
    const updated = await first("SELECT * FROM tiqueteras WHERE id = ? AND restaurant_id = ?", id, tenant.id);
    return NextResponse.json({ ...updated, comidas_restantes: restantes });
  }

  if (accion === "enlace") {
    const current = await first<{ access_token: string | null }>("SELECT access_token FROM tiqueteras WHERE id = ? AND restaurant_id = ?", id, tenant.id);
    let token = current?.access_token ?? null;
    if (!token) {
      token = newAccessToken();
      await run("UPDATE tiqueteras SET access_token = ? WHERE id = ? AND restaurant_id = ? AND access_token IS NULL", token, id, tenant.id);
      token = (await first<{ access_token: string }>("SELECT access_token FROM tiqueteras WHERE id = ? AND restaurant_id = ?", id, tenant.id))?.access_token ?? token;
    }
    return NextResponse.json({ token, path: `/tiquetera/${token}` });
  }

  if (accion === "recargar") {
    await batch([
      {
        sql: "UPDATE tiqueteras SET comidas_usadas = 0, comidas_total = 30, activa = 1 WHERE id = ? AND restaurant_id = ?",
        params: [id, tenant.id],
      },
      movimiento("recarga", 30, 30, "Recarga de 30 comidas"),
    ]);
    return NextResponse.json(await first("SELECT * FROM tiqueteras WHERE id = ? AND restaurant_id = ?", id, tenant.id));
  }

  if (accion === "desactivar" || accion === "activar") {
    const updated = await updateOwned("tiqueteras", tenant.id, id, { activa: accion === "activar" });
    return NextResponse.json(updated);
  }

  return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
}
