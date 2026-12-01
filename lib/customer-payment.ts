import { validateTransaction, type EpaycoTransaction } from "@/lib/epayco";
import { restaurantCredentials } from "@/lib/payment-accounts";
import type { Tenant } from "@/lib/tenant";

/**
 * Pago de un cliente confirmado por ePayco (no por el navegador): aceptado, cobrado en la cuenta de
 * ESTE restaurante, con esta referencia y no de prueba en producción. Lo usan los avisos de
 * "pedido / reserva pagada" que la página de regreso pide enviar, para que nadie pueda mandarle al
 * restaurante un aviso de pago falso.
 */
export async function verifiedCustomerPayment(
  tenant: Pick<Tenant, "id" | "slug">,
  reference: unknown,
  refPayco: unknown
): Promise<EpaycoTransaction | null> {
  if (typeof reference !== "string" || !reference || typeof refPayco !== "string" || !refPayco) return null;
  const tx = await validateTransaction(refPayco, await restaurantCredentials(tenant.id));
  if (!tx || tx.codResponse !== 1) return null;
  if (tx.extra3 !== tenant.slug) return null;
  if (tx.invoice !== reference && tx.extra1 !== reference) return null;
  if (tx.isTest && process.env.NEXT_PUBLIC_EPAYCO_TEST_MODE !== "true") return null;
  return tx;
}
