import { NextResponse } from "next/server";
import { first, type Row } from "@/lib/db";
import { tenantUrl } from "@/lib/tenant-host";
import { backupRestaurant, driveAccountEmail, exchangeCode, saveConnection, verifyState } from "@/lib/google-drive";

export const dynamic = "force-dynamic";

// GET (público, en el dominio raíz): Google vuelve aquí tras el permiso. Solo se acepta un `state`
// firmado por Brasaya, vigente, de alguien que sigue siendo dueño o administrador del restaurante.
// Guarda la conexión, hace la primera copia y devuelve al panel del restaurante.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = await verifyState(url.searchParams.get("state"));
  if (!state) return new NextResponse("El enlace para conectar Google Drive venció o no es válido. Vuelve a intentarlo desde el panel.", { status: 400 });

  const restaurant = await first<Row>("SELECT id, slug FROM restaurants WHERE id = ?", state.r);
  if (!restaurant) return new NextResponse("Restaurante no encontrado", { status: 404 });
  const back = (result: string) =>
    NextResponse.redirect(tenantUrl(String(restaurant.slug), `/admin/configuracion?drive=${result}#copias`), 302);

  const code = url.searchParams.get("code");
  if (!code) return back("cancelado"); // el usuario tocó "Cancelar" en Google

  const member = await first<Row>(
    "SELECT role FROM restaurant_members WHERE restaurant_id = ? AND lower(email) = ? AND role IN ('owner', 'admin') AND active = 1",
    state.r, state.e
  );
  if (!member) return back("sin-permiso");

  try {
    const { refreshToken, accessToken } = await exchangeCode(code);
    const email = await driveAccountEmail(accessToken).catch(() => null);
    await saveConnection(state.r, state.e, refreshToken, email);
  } catch (e) {
    console.error("[Drive] callback:", e instanceof Error ? e.message : e);
    return back("error");
  }
  // Primera copia en el momento: el dueño la ve en su Drive enseguida
  const first_ = await backupRestaurant(state.r);
  return back(first_.ok ? "ok" : "conectado");
}
