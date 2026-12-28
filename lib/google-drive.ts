// Copia de seguridad de las tiqueteras en el Google Drive de cada restaurante.
//
// Una sola app de Google (proyecto "brasaya", cliente OAuth "Brasaya Drive (copias)") para toda la
// plataforma. Cada restaurante la autoriza con SU cuenta de Google desde /admin/configuracion; se
// guarda el refresh token cifrado (lib/crypto.ts) en drive_connections. El permiso es drive.file:
// Brasaya solo puede ver y tocar los archivos que ella misma crea, nada más del Drive.
// La redirección de Google vuelve siempre al dominio raíz (las URI de redirección no admiten
// comodines) y el restaurante viaja en `state`, firmado con APP_SECRET y con vencimiento.

import { all, first, run, nowIso, type Row } from "@/lib/db";
import { decryptText, encryptText, hmacHex } from "@/lib/crypto";
import { toCsv } from "@/lib/csv";
import { platformUrl } from "@/lib/tenant-host";

/** ID del cliente OAuth (no es secreto). El secreto va en GOOGLE_CLIENT_SECRET (wrangler secret put). */
export const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID || "882034211594-710fs06jgjvro35ct5hqsmphqvb1oa7k.apps.googleusercontent.com";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
/** Copias que se conservan en la carpeta (2 archivos por día ≈ 60 días). */
export const KEEP_FILES = 120;
const STATE_TTL_MS = 15 * 60_000;

export const redirectUri = () => platformUrl("/api/google/drive/callback");

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

export interface DriveState {
  /** restaurant id */
  r: string;
  /** correo del dueño/administrador que conecta */
  e: string;
  /** vence (ms) */
  x: number;
}

/** `state` de OAuth: datos en base64url + HMAC con APP_SECRET. Nadie puede fabricarlo ni cambiar el restaurante. */
export async function signState(data: Omit<DriveState, "x">, now = Date.now()): Promise<string> {
  const body = b64url(JSON.stringify({ ...data, x: now + STATE_TTL_MS }));
  return `${body}.${(await hmacHex("google-drive-state", body)).slice(0, 32)}`;
}

export async function verifyState(state: string | null, now = Date.now()): Promise<DriveState | null> {
  if (!state) return null;
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  if ((await hmacHex("google-drive-state", body)).slice(0, 32) !== sig) return null;
  try {
    const data = JSON.parse(fromB64url(body)) as DriveState;
    if (typeof data.r !== "string" || typeof data.e !== "string" || typeof data.x !== "number" || data.x < now) return null;
    return data;
  } catch {
    return null;
  }
}

export function authUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: DRIVE_SCOPE,
    // offline + consent: Google entrega el refresh token para la copia nocturna
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

function clientSecret(): string {
  const s = process.env.GOOGLE_CLIENT_SECRET;
  if (!s) throw new Error("GOOGLE_CLIENT_SECRET no está configurado");
  return s;
}

class DriveError extends Error {
  constructor(message: string, readonly revoked = false) { super(message); }
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, client_secret: clientSecret(), ...params }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, string>;
  if (!res.ok) {
    // invalid_grant: el restaurante quitó el acceso en su cuenta de Google (o venció)
    throw new DriveError(data.error_description || data.error || `Google respondió ${res.status}`, data.error === "invalid_grant");
  }
  return data;
}

export async function exchangeCode(code: string) {
  const data = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!data.refresh_token) throw new DriveError("Google no entregó el permiso permanente. Intenta conectar de nuevo.");
  return { refreshToken: data.refresh_token, accessToken: data.access_token };
}

async function accessTokenFor(refreshToken: string) {
  return (await tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" })).access_token;
}

async function drive(access: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${access}`, ...(init.headers ?? {}) } });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    const err = new DriveError(body.error?.message || `Google Drive respondió ${res.status}`, res.status === 401);
    (err as DriveError & { status?: number }).status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

/** Correo de la cuenta de Google conectada (para mostrarlo en el panel). */
export async function driveAccountEmail(access: string): Promise<string | null> {
  const about = (await drive(access, "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)")) as { user?: { emailAddress?: string } };
  return about?.user?.emailAddress ?? null;
}

/** Carpeta de las copias: la guardada si sigue existiendo (y no está en la papelera); si no, una nueva. */
async function ensureFolder(access: string, folderId: string | null, name: string): Promise<string> {
  if (folderId) {
    try {
      const f = (await drive(access, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,trashed`)) as { trashed?: boolean };
      if (!f?.trashed) return folderId;
    } catch (e) {
      if ((e as DriveError).revoked) throw e;
    }
  }
  const created = (await drive(access, "https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }),
  })) as { id: string };
  return created.id;
}

async function uploadCsv(access: string, folderId: string, name: string, content: string) {
  const boundary = `brasaya${crypto.randomUUID().replace(/-/g, "")}`;
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name, parents: [folderId], mimeType: "text/csv" }) +
    `\r\n--${boundary}\r\nContent-Type: text/csv; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
  return drive(access, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
}

/** Borra las copias más viejas que creó Brasaya en la carpeta (deja las KEEP_FILES más recientes). */
async function pruneOld(access: string, folderId: string) {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const list = (await drive(access, `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=1000&fields=files(id)`)) as { files?: Array<{ id: string }> };
  for (const f of (list?.files ?? []).slice(KEEP_FILES)) {
    await drive(access, `https://www.googleapis.com/drive/v3/files/${f.id}`, { method: "DELETE" }).catch(() => null);
  }
}

/** Fecha de hoy en Colombia (AAAA-MM-DD) para el nombre del archivo. */
export const colombiaDate = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const colombiaDateTime = (iso: unknown) =>
  iso ? new Date(String(iso)).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" }) : "";

/** CSV de las tiqueteras del restaurante (lo que se necesita para reconstruirlas a mano). */
export function tiqueterasCsv(rows: Row[]): string {
  return toCsv(
    ["Cliente", "Teléfono", "Correo", "Comidas compradas", "Comidas consumidas", "Comidas restantes", "Activa", "Fecha de compra", "Registrada por", "Notas", "ID"],
    rows.map((t) => {
      const total = Number(t.comidas_total) || 0;
      const used = Number(t.comidas_usadas) || 0;
      return [t.cliente_nombre, t.cliente_telefono, t.cliente_email, total, used, total - used, t.activa ? "Sí" : "No", colombiaDateTime(t.created_at), t.registrada_por, t.notas, t.id];
    })
  );
}

const MOVE_LABEL: Record<string, string> = { descuento: "Comida consumida", recarga: "Recarga", anulacion: "Comida desmarcada" };

export function movimientosCsv(rows: Row[]): string {
  return toCsv(
    ["Fecha", "Cliente", "Movimiento", "Cantidad", "Comidas restantes", "Registrado por", "Nota", "ID tiquetera"],
    rows.map((m) => [colombiaDateTime(m.created_at), m.cliente_nombre, MOVE_LABEL[String(m.tipo)] ?? m.tipo, m.cantidad, m.comidas_restantes, m.registrado_por, m.nota, m.tiquetera_id])
  );
}

export interface DriveStatus {
  connected: boolean;
  google_email: string | null;
  connected_at: string | null;
  last_backup_at: string | null;
  last_file_name: string | null;
  last_error: string | null;
  last_error_at: string | null;
  /** El servidor tiene el secreto de Google configurado */
  available: boolean;
}

export async function driveStatus(restaurantId: string): Promise<DriveStatus> {
  const row = await first<Row>(
    "SELECT google_email, connected_at, last_backup_at, last_file_name, last_error, last_error_at FROM drive_connections WHERE restaurant_id = ?",
    restaurantId
  );
  return {
    connected: !!row,
    google_email: (row?.google_email as string) ?? null,
    connected_at: (row?.connected_at as string) ?? null,
    last_backup_at: (row?.last_backup_at as string) ?? null,
    last_file_name: (row?.last_file_name as string) ?? null,
    last_error: (row?.last_error as string) ?? null,
    last_error_at: (row?.last_error_at as string) ?? null,
    available: !!process.env.GOOGLE_CLIENT_SECRET,
  };
}

/** Guarda la conexión (reemplaza la anterior) tras autorizar en Google. */
export async function saveConnection(restaurantId: string, connectedBy: string, refreshToken: string, googleEmail: string | null) {
  const enc = await encryptText(refreshToken);
  await run(
    `INSERT INTO drive_connections (restaurant_id, google_email, refresh_token, folder_id, connected_by, connected_at)
     VALUES (?, ?, ?, NULL, ?, ?)
     ON CONFLICT (restaurant_id) DO UPDATE SET google_email = excluded.google_email, refresh_token = excluded.refresh_token,
       connected_by = excluded.connected_by, connected_at = excluded.connected_at, last_error = NULL, last_error_at = NULL`,
    restaurantId, googleEmail, enc, connectedBy, nowIso()
  );
}

/** Desconecta: intenta revocar el permiso en Google y borra la conexión (las copias ya hechas quedan en su Drive). */
export async function disconnect(restaurantId: string) {
  const row = await first<Row>("SELECT refresh_token FROM drive_connections WHERE restaurant_id = ?", restaurantId);
  if (row) {
    try {
      const token = await decryptText(String(row.refresh_token));
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" });
    } catch { /* si ya estaba revocado, igual se borra */ }
  }
  await run("DELETE FROM drive_connections WHERE restaurant_id = ?", restaurantId);
}

export type BackupResult = { ok: true; files: string[] } | { ok: false; error: string; revoked?: boolean };

/** Sube hoy los CSV de tiqueteras y movimientos del restaurante a su carpeta de Drive. */
export async function backupRestaurant(restaurantId: string, now = new Date()): Promise<BackupResult> {
  const conn = await first<Row>(
    `SELECT d.refresh_token, d.folder_id, r.name FROM drive_connections d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.restaurant_id = ?`,
    restaurantId
  );
  if (!conn) return { ok: false, error: "Google Drive no está conectado" };
  try {
    const access = await accessTokenFor(await decryptText(String(conn.refresh_token)));
    const folderId = await ensureFolder(access, (conn.folder_id as string) || null, `Brasaya · copias de ${String(conn.name)}`);
    const [tiqueteras, movimientos] = await Promise.all([
      all<Row>("SELECT * FROM tiqueteras WHERE restaurant_id = ? ORDER BY cliente_nombre", restaurantId),
      all<Row>(
        `SELECT m.*, t.cliente_nombre FROM tiquetera_movimientos m LEFT JOIN tiqueteras t ON t.id = m.tiquetera_id AND t.restaurant_id = m.restaurant_id
         WHERE m.restaurant_id = ? ORDER BY m.created_at DESC`,
        restaurantId
      ),
    ]);
    const day = colombiaDate(now);
    const files = [`Tiqueteras ${day}.csv`, `Tiqueteras - movimientos ${day}.csv`];
    await uploadCsv(access, folderId, files[0], tiqueterasCsv(tiqueteras));
    await uploadCsv(access, folderId, files[1], movimientosCsv(movimientos));
    await pruneOld(access, folderId).catch(() => null);
    await run(
      "UPDATE drive_connections SET folder_id = ?, last_backup_at = ?, last_file_name = ?, last_error = NULL, last_error_at = NULL WHERE restaurant_id = ?",
      folderId, nowIso(), files[0], restaurantId
    );
    return { ok: true, files };
  } catch (e) {
    const err = e as DriveError;
    const message = err.revoked
      ? "Google quitó el permiso (se desconectó desde la cuenta de Google). Vuelve a conectar Google Drive."
      : err.message || "No se pudo hacer la copia";
    await run("UPDATE drive_connections SET last_error = ?, last_error_at = ? WHERE restaurant_id = ?", message.slice(0, 300), nowIso(), restaurantId);
    return { ok: false, error: message, revoked: err.revoked };
  }
}

/** Cron diario: copia de todos los restaurantes conectados que siguen activos. Uno que falla no frena a los demás. */
export async function runDriveBackups(now = new Date()) {
  if (!process.env.GOOGLE_CLIENT_SECRET) return [];
  const rows = await all<{ restaurant_id: string; slug: string }>(
    `SELECT d.restaurant_id, r.slug FROM drive_connections d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.status IN ('trial', 'active', 'past_due')`
  );
  const results: Array<{ slug: string; ok: boolean; error?: string }> = [];
  for (const r of rows) {
    const res = await backupRestaurant(r.restaurant_id, now);
    results.push({ slug: r.slug, ok: res.ok, ...(res.ok ? {} : { error: res.error }) });
  }
  return results;
}
