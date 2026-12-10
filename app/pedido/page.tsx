import Link from "next/link";
import Navbar from "@/components/Navbar/page";
import Footer from "@/containers/Footer/page";
import { notFound } from "next/navigation";
import { Bike, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { getTenant } from "@/lib/tenant";
import { brandingFor } from "@/lib/branding";
import { resolveDishes, type CatalogDish } from "@/lib/order-catalog";
import { DELIVERY_FEE_COP, ORDER_SERVICES, parseOrderLink } from "@/lib/order-pricing";
import { cop } from "@/lib/daily-meal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pedido", robots: { index: false } };

type Search = { i?: string | string[]; e?: string; d?: string };

// Pedido de un cliente, con fotos. Es el enlace que llega en el WhatsApp del pedido: el restaurante
// lo abre y ve qué preparar. Lleva solo ids y cantidades (los datos del cliente van en el mensaje);
// nombres, fotos y precios salen del menú guardado.
export default async function PedidoPage({ searchParams }: { searchParams: Promise<Search> }) {
  const tenant = await getTenant();
  if (!tenant) notFound();
  const b = brandingFor(tenant);
  const { lines, service, delivery } = parseOrderLink(await searchParams);
  const dishes: Map<string, CatalogDish> = lines.length ? await resolveDishes(tenant.id, lines.map((l) => l.id)) : new Map();

  const rows = lines.flatMap((l) => {
    const dish = dishes.get(l.id);
    return dish && dish.unitPrice > 0 ? [{ ...dish, key: l.id, quantity: l.quantity }] : [];
  });
  const missing = lines.length - rows.length;
  const units = rows.reduce((n, r) => n + r.quantity, 0);
  const subtotal = rows.reduce((sum, r) => sum + r.unitPrice * r.quantity, 0);
  const total = subtotal + (delivery ? DELIVERY_FEE_COP : 0);
  const ServiceIcon = service === "recoger" ? ShoppingBag : Bike;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950">
      <Navbar />
      <main className="px-4 pb-24 pt-28">
      <div className="mx-auto max-w-2xl">
        <p className="mb-1 text-sm font-semibold uppercase tracking-wide text-primary-700 dark:text-primary-400">{b.name}</p>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold text-gray-950 dark:text-white">Pedido</h1>
          {service && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-900 px-3 py-1 text-sm font-medium text-white dark:bg-white dark:text-gray-900">
              <ServiceIcon className="h-4 w-4" aria-hidden /> {ORDER_SERVICES[service]}
            </span>
          )}
        </div>

        {rows.length === 0 ? (
          <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-gray-900">
            <p className="font-semibold text-gray-900 dark:text-white">
              {lines.length ? "Los platos de este pedido ya no están en el menú." : "No pudimos leer este pedido."}
            </p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">El mensaje de WhatsApp conserva lo que pidió el cliente.</p>
          </div>
        ) : (
          <article className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <header className="flex items-baseline justify-between gap-4 border-b border-gray-100 px-5 py-4 dark:border-gray-800">
              <h2 className="font-semibold text-gray-700 dark:text-gray-300">
                {units} {units === 1 ? "plato" : "platos"}
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">Precios del menú de hoy</p>
            </header>

            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {rows.map((r) => (
                <li key={r.key} className="flex gap-4 p-5">
                  {r.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.image} alt={r.name} className="h-24 w-24 shrink-0 rounded-2xl object-cover sm:h-28 sm:w-28" />
                  ) : (
                    <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 sm:h-28 sm:w-28 dark:bg-primary-950/40 dark:text-primary-300">
                      <UtensilsCrossed className="h-7 w-7" aria-hidden />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-lg font-semibold leading-snug text-gray-950 dark:text-white">
                        <span className="mr-2 inline-flex min-w-8 justify-center rounded-lg bg-primary-100 px-2 py-0.5 text-base tabular-nums text-primary-800 dark:bg-primary-900/50 dark:text-primary-200">
                          {r.quantity}×
                        </span>
                        {r.name}
                      </p>
                      <p className="shrink-0 font-semibold tabular-nums text-gray-950 dark:text-white">{cop(r.unitPrice * r.quantity)}</p>
                    </div>
                    {r.details.length > 0 && (
                      <ul className="mt-2 space-y-0.5 text-sm text-gray-600 dark:text-gray-300">
                        {r.details.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    )}
                    {r.quantity > 1 && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{cop(r.unitPrice)} cada uno</p>}
                  </div>
                </li>
              ))}
            </ul>

            <dl className="space-y-1.5 border-t border-gray-100 bg-gray-50 px-5 py-4 dark:border-gray-800 dark:bg-gray-950/40">
              {delivery && (
                <>
                  <div className="flex justify-between text-gray-600 dark:text-gray-300">
                    <dt>Subtotal</dt>
                    <dd className="tabular-nums">{cop(subtotal)}</dd>
                  </div>
                  <div className="flex justify-between text-gray-600 dark:text-gray-300">
                    <dt>Envío</dt>
                    <dd className="tabular-nums">{cop(DELIVERY_FEE_COP)}</dd>
                  </div>
                </>
              )}
              <div className="flex justify-between text-xl font-bold text-gray-950 dark:text-white">
                <dt>Total</dt>
                <dd className="tabular-nums">{cop(total)}</dd>
              </div>
            </dl>
          </article>
        )}

        {missing > 0 && rows.length > 0 && (
          <p className="mt-4 rounded-2xl bg-yellow-50 px-4 py-3 text-sm text-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-200">
            {missing === 1 ? "Un plato del pedido ya no está" : `${missing} platos del pedido ya no están`} en el menú; míralos en el mensaje de WhatsApp.
          </p>
        )}
        <p className="mt-4 text-center text-sm text-gray-500 dark:text-gray-400">
          Nombre, teléfono y dirección del cliente están en el mensaje de WhatsApp.
        </p>
        <p className="mt-4 text-center">
          <Link href="/menu" className="font-semibold text-primary-700 hover:underline dark:text-primary-400">Ver el menú</Link>
        </p>
      </div>
      </main>
      <Footer />
    </div>
  );
}
