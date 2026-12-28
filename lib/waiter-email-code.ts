// Ingreso del mesero con un código que le llega al correo (Resend), sin cuenta ni PIN.
// Solo para correos que el dueño registró en "Meseros y chefs" como mesero activo.

import { first, nowIso, run, newId, type Row } from "@/lib/db";
import { hmacHex, randomToken } from "@/lib/crypto";
import { isNoEmail } from "@/lib/waiter-pin";
import { sendEmail, waiterCodeEmail } from "@/lib/resend";
import type { Waiter } from "@/lib/waiter-session";

export const CODE_TTL_MS = 10 * 60_000;
export const MAX_CODE_ATTEMPTS = 5;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const normEmail = (e: unknown) => String(e ?? "").toLowerCase().trim();
const codeHash = (restaurantId: string, email: string, code: string) => hmacHex("waiter-email-code", `${restaurantId}:${email}:${code}`);

/** ¿Es un mesero activo del restaurante con ese correo (cuenta del equipo o fila con PIN)? */
async function activeWaiterEmail(restaurantId: string, email: string): Promise<{ name: string } | null> {
  if (!EMAIL.test(email) || isNoEmail(email)) return null;
  const member = await first<Row>(
    "SELECT name FROM restaurant_members WHERE restaurant_id = ? AND lower(email) = ? AND role = 'waiter' AND active = 1",
    restaurantId, email
  );
  if (member) return { name: String(member.name || email.split("@")[0]) };
  const waiter = await first<Row>("SELECT name FROM waiters WHERE restaurant_id = ? AND lower(email) = ? AND active = 1", restaurantId, email);
  return waiter ? { name: String(waiter.name) } : null;
}

/**
 * Envía un código si el correo es de un mesero activo. Siempre responde igual hacia afuera (no
 * revela qué correos están en el equipo); `sent` solo se usa en pruebas y registros.
 */
export async function requestWaiterCode(tenant: { id: string; name: string }, rawEmail: unknown): Promise<{ sent: boolean; error?: string }> {
  const email = normEmail(rawEmail);
  const waiter = await activeWaiterEmail(tenant.id, email);
  if (!waiter) return { sent: false };
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  await run(
    `INSERT INTO waiter_login_codes (restaurant_id, email, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, 0, ?)
     ON CONFLICT (restaurant_id, email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at`,
    tenant.id, email, await codeHash(tenant.id, email, code), new Date(Date.now() + CODE_TTL_MS).toISOString(), nowIso()
  );
  const mail = waiterCodeEmail(tenant.name, code);
  const sent = await sendEmail({ to: email, ...mail });
  return sent.ok ? { sent: true } : { sent: false, error: sent.error };
}

/**
 * Verifica el código. Si es correcto (vigente, menos de 5 intentos) lo borra y devuelve el mesero,
 * creando su fila en `waiters` si solo tenía cuenta (la sesión del mesero cuelga de esa fila; el
 * "pin" de esa fila es aleatorio y nunca sirve como PIN).
 */
export async function verifyWaiterCode(restaurantId: string, rawEmail: unknown, rawCode: unknown): Promise<Waiter | null> {
  const email = normEmail(rawEmail);
  const code = String(rawCode ?? "").replace(/\D/g, "");
  if (code.length !== 6) return null;
  const row = await first<Row>("SELECT code_hash, expires_at, attempts FROM waiter_login_codes WHERE restaurant_id = ? AND email = ?", restaurantId, email);
  if (!row || String(row.expires_at) < nowIso() || Number(row.attempts) >= MAX_CODE_ATTEMPTS) return null;
  if (String(row.code_hash) !== (await codeHash(restaurantId, email, code))) {
    await run("UPDATE waiter_login_codes SET attempts = attempts + 1 WHERE restaurant_id = ? AND email = ?", restaurantId, email);
    return null;
  }
  await run("DELETE FROM waiter_login_codes WHERE restaurant_id = ? AND email = ?", restaurantId, email);

  const active = await activeWaiterEmail(restaurantId, email);
  if (!active) return null;
  const existing = await first<Waiter & { active: number }>("SELECT id, name, email, active FROM waiters WHERE restaurant_id = ? AND lower(email) = ?", restaurantId, email);
  if (existing) return existing.active ? { id: existing.id, name: existing.name, email: existing.email } : null;
  const id = newId();
  await run(
    "INSERT INTO waiters (id, restaurant_id, name, email, pin, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
    id, restaurantId, active.name, email, `acct:${randomToken()}`, nowIso()
  );
  return { id, name: active.name, email };
}

/** Un valor de waiters.pin que es un PIN de verdad (no el aleatorio de quien entra por correo). */
export const isRealPin = (pin: unknown) => typeof pin === "string" && !pin.startsWith("acct:");
