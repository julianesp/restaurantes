import { NextResponse } from "next/server";
import { publicCtx } from "@/lib/tenant";
import { resolveDishes } from "@/lib/order-catalog";
import { parseOrderLink } from "@/lib/order-pricing";

export const dynamic = "force-dynamic";

// GET /api/orders/quote?i=<cantidad>*<id>&i=…: nombre, precio y foto actuales de los platos de un
// carrito. El carrito vive en el navegador y puede tener precios viejos; /checkout lo actualiza con
// esto antes de enviar el pedido. Solo lectura del menú público.
export async function GET(request: Request) {
  const ctx = await publicCtx();
  if (!ctx.ok) return ctx.res;
  const params = new URL(request.url).searchParams;
  const { lines } = parseOrderLink({ i: params.getAll("i") });
  const dishes = lines.length ? await resolveDishes(ctx.tenant.id, lines.map((l) => l.id)) : new Map();
  const items = lines.flatMap((l) => {
    const d = dishes.get(l.id);
    return d && d.unitPrice > 0 ? [{ id: l.id, name: d.name, unitPrice: d.unitPrice, image: d.image, details: d.details }] : [];
  });
  const missing = lines.filter((l) => !items.some((i) => i.id === l.id)).map((l) => l.id);
  return NextResponse.json({ items, missing });
}
