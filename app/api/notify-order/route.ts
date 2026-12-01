import { NextResponse } from 'next/server';
import { notifyNewOrder, targetFor } from '../../../lib/notificationService';
import { publicCtx } from '@/lib/tenant';
import { whatsappNewOrder } from '@/lib/whatsapp';
import { limitRequest } from '@/lib/rate-limit';
import { verifiedCustomerPayment } from '@/lib/customer-payment';

export async function POST(request: Request) {
  try {
    const ctx = await publicCtx();
    if (!ctx.ok) return ctx.res;

    const limited = await limitRequest(request, 'notify-order', ctx.tenant.id, 10, 15 * 60_000);
    if (limited) return limited;

    const body = await request.json();

    const { reference, customerName, customerPhone, customerEmail, address, city, items, serviceType, notes, transactionId } = body;

    if (!reference || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Faltan datos del pedido' }, { status: 400 });
    }

    // Solo se avisa de un pedido PAGADO si ePayco lo confirma; el total es el que cobró ePayco
    const tx = await verifiedCustomerPayment(ctx.tenant, reference, transactionId);
    if (!tx) return NextResponse.json({ error: 'Pago no confirmado' }, { status: 402 });
    const total = tx.amount;

    await notifyNewOrder({
      reference,
      customerName: customerName || 'Cliente',
      customerPhone: customerPhone || 'No especificado',
      customerEmail,
      address,
      city,
      items,
      total,
      serviceType,
      notes,
      transactionId,
    }, targetFor(ctx.tenant));

    // Aviso por WhatsApp al restaurante (si lo activó). Se envía una vez por referencia aunque
    // también llegue por el webhook de ePayco.
    await whatsappNewOrder(ctx.tenant, {
      reference,
      customerName: customerName || 'Cliente',
      total,
      serviceType,
    }).catch((error) => console.error('[WHATSAPP] aviso de pedido:', error));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error sending order notification:', error);
    return NextResponse.json({ error: 'Error al enviar notificación' }, { status: 500 });
  }
}
