import { NextResponse } from "next/server";
import { adminCtx, invalidateTenantCache } from "@/lib/tenant";
import { nowIso, run } from "@/lib/db";
import { LEGAL } from "@/lib/legal";

// POST: el dueño o un administrador confirma que leyó los términos y la política de datos vigentes.
// Queda guardado quién y cuándo (settings.terms_version / terms_accepted_at / terms_accepted_by).
export async function POST() {
  const ctx = await adminCtx({ allowUnpaid: true });
  if (!ctx.ok) return ctx.res;
  const { tenant, email } = ctx;
  if (ctx.role === "platform") return NextResponse.json({ error: "La cuenta de Brasaya no acepta por el restaurante" }, { status: 403 });
  const now = nowIso();
  await run(
    `UPDATE restaurants SET settings = json_set(COALESCE(settings, '{}'),
       '$.terms_version', ?, '$.terms_accepted_at', ?, '$.terms_accepted_by', ?), updated_at = ?
     WHERE id = ?`,
    LEGAL.version, now, email ?? "", now, tenant.id
  );
  invalidateTenantCache(tenant.slug);
  return NextResponse.json({ ok: true, version: LEGAL.version });
}
