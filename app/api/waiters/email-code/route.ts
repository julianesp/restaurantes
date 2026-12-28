import { NextResponse } from "next/server";
import { publicCtx } from "@/lib/tenant";
import { limitRequest } from "@/lib/rate-limit";
import { emailAvailable } from "@/lib/resend";
import { requestWaiterCode } from "@/lib/waiter-email-code";

// Código de ingreso del mesero por correo (lib/waiter-email-code.ts). Público: el mesero aún no
// tiene sesión. Límite de envíos y respuesta siempre igual (no revela quién está en el equipo).

export async function GET() {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;
  return NextResponse.json({ available: emailAvailable() });
}

export async function POST(request: Request) {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;
  if (!emailAvailable()) return NextResponse.json({ error: "El ingreso con código por correo no está disponible" }, { status: 503 });

  const limited = await limitRequest(request, "waiter-code", ctx.tenant.id, 5, 15 * 60_000);
  if (limited) return limited;

  const { email } = await request.json().catch(() => ({}));
  const result = await requestWaiterCode(ctx.tenant, email);
  if (result.error) console.error("[Resend] código de mesero:", result.error);
  return NextResponse.json({
    ok: true,
    message: "Si tu correo está registrado como mesero, te llegó un código. Revisa también la carpeta de spam.",
  });
}
