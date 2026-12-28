import { NextResponse } from "next/server";
import { adminCtx } from "@/lib/tenant";
import { limitRequest } from "@/lib/rate-limit";
import { backupRestaurant, disconnect, driveStatus } from "@/lib/google-drive";

// Copia de las tiqueteras en Google Drive (lib/google-drive.ts): estado, copia ahora y desconectar.
// Solo el dueño o un administrador del restaurante.

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  return NextResponse.json(await driveStatus(ctx.tenant.id));
}

// POST: hacer la copia ahora (máximo 6 por hora)
export async function POST(request: Request) {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  const limited = await limitRequest(request, "drive-backup", ctx.tenant.id, 6, 60 * 60_000);
  if (limited) return limited;
  const result = await backupRestaurant(ctx.tenant.id);
  if (!result.ok) return NextResponse.json({ error: result.error, status: await driveStatus(ctx.tenant.id) }, { status: 502 });
  return NextResponse.json({ ok: true, files: result.files, status: await driveStatus(ctx.tenant.id) });
}

// DELETE: desconectar (las copias que ya están en su Drive se quedan allí)
export async function DELETE() {
  const ctx = await adminCtx();
  if (!ctx.ok) return ctx.res;
  await disconnect(ctx.tenant.id);
  return NextResponse.json(await driveStatus(ctx.tenant.id));
}
