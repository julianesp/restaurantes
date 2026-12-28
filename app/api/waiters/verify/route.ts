import { NextResponse } from "next/server";
import { publicCtx } from "@/lib/tenant";
import { clientIp, hit, release } from "@/lib/rate-limit";
import { createWaiterSession, endWaiterSession, findWaiterByPin } from "@/lib/waiter-session";
import { verifyWaiterCode } from "@/lib/waiter-email-code";

// Límite de intentos fallidos de PIN (ventana de 15 minutos):
// por IP dentro del restaurante, y por restaurante en total (frena ataques desde muchas IPs).
const PIN_WINDOW_MS = 15 * 60_000;
const PIN_MAX_PER_IP = 5;
const PIN_MAX_PER_RESTAURANT = 30;

// POST: verificar el PIN del mesero ({ pin }) o el código que le llegó al correo ({ email, code })
// dentro del restaurante actual (ruta pública, mismos límites de intentos)
export async function POST(request: Request) {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;

  const { pin, email, code } = await request.json().catch(() => ({}));
  const byEmail = !!(email && code);
  if (!pin && !byEmail) return NextResponse.json({ error: "PIN requerido" }, { status: 400 });

  // Se cuenta el intento antes de comprobar el PIN y se descuenta si es correcto
  const keys = [`pin:ip:${ctx.tenant.id}:${clientIp(request)}`, `pin:rest:${ctx.tenant.id}`];
  const [byIp, byRestaurant] = await Promise.all([
    hit(keys[0], PIN_MAX_PER_IP, PIN_WINDOW_MS),
    hit(keys[1], PIN_MAX_PER_RESTAURANT, PIN_WINDOW_MS),
  ]);
  if (!byIp.allowed || !byRestaurant.allowed) {
    const retryAfter = Math.max(byIp.allowed ? 0 : byIp.retryAfter, byRestaurant.allowed ? 0 : byRestaurant.retryAfter);
    const minutes = Math.ceil(retryAfter / 60);
    return NextResponse.json(
      { error: `Demasiados intentos. Intenta de nuevo en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.` },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  const waiter = byEmail ? await verifyWaiterCode(ctx.tenant.id, email, code) : await findWaiterByPin(ctx.tenant.id, String(pin));
  if (!waiter) {
    return NextResponse.json(
      { error: byEmail ? "Código incorrecto o vencido. Pide uno nuevo." : "PIN incorrecto o mesero inactivo" },
      { status: 401 }
    );
  }

  await Promise.all(keys.map(release));
  // El token va en la cabecera X-Waiter-Token de las peticiones del mesero (p. ej. el chat de cocina)
  const token = await createWaiterSession(ctx.tenant.id, waiter.id);
  return NextResponse.json({ ok: true, waiter, token });
}

// DELETE: cerrar la sesión del mesero (la del token que envía)
export async function DELETE(request: Request) {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;
  await endWaiterSession(request, ctx.tenant);
  return NextResponse.json({ ok: true });
}
