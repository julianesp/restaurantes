import { NextResponse } from "next/server";
import { adminCtx } from "@/lib/tenant";
import { authUrl, signState } from "@/lib/google-drive";

export const dynamic = "force-dynamic";

// GET: lleva al dueño/administrador a la pantalla de permiso de Google. El restaurante y quién
// conecta viajan en `state`, firmado y con vencimiento (la vuelta llega al dominio raíz).
export async function GET() {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  if (!process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.json({ error: "La copia en Google Drive aún no está disponible en la plataforma" }, { status: 503 });
  }
  const state = await signState({ r: ctx.tenant.id, e: ctx.email.toLowerCase() });
  return NextResponse.redirect(authUrl(state), 302);
}
