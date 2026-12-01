import { NextResponse } from 'next/server';
import { publicCtx } from '@/lib/tenant';
import { createCheckoutSession } from '@/lib/epayco';
import { restaurantCredentials } from '@/lib/payment-accounts';
import { limitRequest } from '@/lib/rate-limit';
import { all, type Row } from '@/lib/db';
import { loadDailyMeal } from '@/lib/daily-meals-db';
import { decodeSelection, priceSelection } from '@/lib/daily-meal';
import {
  parseCartLines, parseMealCartId, parsePrice, pricePayment, validReference,
  type PaymentKind, type ResolvedDish,
} from '@/lib/order-pricing';

/** Platos guardados del restaurante a los que se refiere el carrito (menú, platos del día y almuerzos armados). */
async function resolveDishes(restaurantId: string, ids: string[]): Promise<Map<string, ResolvedDish>> {
  const found = new Map<string, ResolvedDish>();
  const plain = ids.filter((id) => !parseMealCartId(id));
  if (plain.length) {
    const marks = plain.map(() => '?').join(', ');
    const [menu, specials] = await Promise.all([
      all<Row>(`SELECT id, name, price FROM menu_items WHERE restaurant_id = ? AND is_available = 1 AND id IN (${marks})`, restaurantId, ...plain),
      all<Row>(`SELECT id, name, price FROM daily_specials WHERE restaurant_id = ? AND available = 1 AND id IN (${marks})`, restaurantId, ...plain),
    ]);
    for (const d of [...specials, ...menu]) found.set(String(d.id), { name: String(d.name), unitPrice: parsePrice(d.price) });
  }
  for (const id of ids) {
    const ref = parseMealCartId(id);
    if (!ref) continue;
    const meal = await loadDailyMeal(restaurantId, ref.mealId);
    if (!meal?.available) continue;
    const priced = priceSelection(meal, decodeSelection(ref.selection));
    if (priced.ok) found.set(id, { name: meal.name, unitPrice: priced.unitPrice });
  }
  return found;
}

// POST: sesión de pago de un cliente. Cobra con la cuenta de ePayco DEL RESTAURANTE: el dinero
// llega a su cuenta, nunca a la de Brasaya. Sin cuenta conectada no hay pago en línea.
export async function POST(request: Request) {
  try {
    const ctx = await publicCtx();
    if (!ctx.ok) return ctx.res;
    const { tenant } = ctx;

    // 20 sesiones de pago por IP cada 10 minutos
    const limited = await limitRequest(request, 'pay', tenant.id, 20, 10 * 60_000);
    if (limited) return limited;

    const credentials = await restaurantCredentials(tenant.id);
    if (!credentials) {
      return NextResponse.json(
        { error: 'Este restaurante todavía no recibe pagos en línea. Haz tu pedido por WhatsApp.' },
        { status: 409 }
      );
    }

    const body = await request.json();
    const { reference, description, customerEmail, customerName, customerPhone, redirectUrl } = body;
    const kind: PaymentKind = body.kind === 'reserva' ? 'reserva' : 'pedido';
    if (!validReference(kind, reference) || !description) {
      return NextResponse.json({ error: 'Faltan parámetros requeridos' }, { status: 400 });
    }

    // El monto lo calcula el servidor con los precios guardados: el navegador solo dice qué platos
    // y cuántos. La reserva cobra el anticipo fijo.
    let lines: { id: string; quantity: number }[] = [];
    if (kind === 'pedido') {
      const parsed = parseCartLines(body.items);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
      lines = parsed.lines;
    }
    const dishes = kind === 'pedido' ? await resolveDishes(tenant.id, [...new Set(lines.map((l) => l.id))]) : new Map();
    const priced = pricePayment(kind, lines, (id) => dishes.get(id) ?? null, { delivery: body.delivery === true });
    if (!priced.ok) return NextResponse.json({ error: priced.error }, { status: 409 });
    const amountNum = priced.amount;

    // Si el total que vio el cliente no coincide (precio cambiado en el panel), no se cobra a ciegas
    const expected = Math.round(Number(body.amount));
    if (Number.isFinite(expected) && expected > 0 && expected !== amountNum) {
      return NextResponse.json(
        { error: 'Los precios de tu pedido cambiaron. Recarga la página para ver el total actualizado.', amount: amountNum },
        { status: 409 }
      );
    }

    // Cada restaurante tiene su propio subdominio: se usa el origen de la petición
    const baseUrl = new URL(request.url).origin;
    // La vuelta solo puede ir al propio sitio del restaurante (evita redirecciones abiertas). En
    // desarrollo los modales usan una URL pública configurada, porque ePayco rechaza localhost.
    const allowedBases = [baseUrl, process.env.NEXT_PUBLIC_BASE_URL, process.env.NEXT_PUBLIC_APP_URL].filter(Boolean);
    const response =
      typeof redirectUrl === 'string' && allowedBases.some((b) => redirectUrl.startsWith(`${b}/`))
        ? redirectUrl
        : `${baseUrl}/payment/success`;

    const session = await createCheckoutSession({
      name: tenant.name,
      amount: amountNum,
      description: String(description).slice(0, 250),
      invoice: String(reference).slice(0, 60),
      responseUrl: response,
      confirmationUrl: `${baseUrl}/api/epayco/webhook`,
      extras: { extra1: String(reference), extra2: kind, extra3: tenant.slug },
      billing: { email: customerEmail, name: customerName, phone: customerPhone },
      credentials,
    });

    return NextResponse.json({ success: true, sessionId: session.sessionId, sessionToken: session.token, reference, amount: amountNum });
  } catch (error: unknown) {
    console.error('Error creating ePayco payment:', error);
    return NextResponse.json({ error: 'Error al crear el enlace de pago con ePayco' }, { status: 500 });
  }
}
