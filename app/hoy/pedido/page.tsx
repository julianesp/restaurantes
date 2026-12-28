import Link from "next/link";
import Navbar from "@/components/Navbar/page";
import Footer from "@/containers/Footer/page";
import { notFound } from "next/navigation";
import { UtensilsCrossed } from "lucide-react";
import { getTenant } from "@/lib/tenant";
import { brandingFor } from "@/lib/branding";
import { loadDailyMeal } from "@/lib/daily-meals-db";
import { clampQuantity, cop, decodeSelection, priceSelection } from "@/lib/daily-meal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pedido de almuerzo", robots: { index: false } };

// Plato armado por un cliente, con las fotos de lo que eligió. Es el enlace que llega en el
// WhatsApp del pedido: el restaurante lo abre y ve exactamente qué servir. El precio se calcula aquí
// con los datos guardados, no con lo que diga el mensaje.
export default async function PedidoAlmuerzoPage({ searchParams }: { searchParams: Promise<{ m?: string; s?: string; n?: string }> }) {
  const tenant = await getTenant();
  if (!tenant) notFound();
  const { m = "", s = "", n = "1" } = await searchParams;
  const meal = m ? await loadDailyMeal(tenant.id, m) : null;
  const b = brandingFor(tenant);
  const quantity = clampQuantity(n);
  const priced = meal ? priceSelection(meal, decodeSelection(s)) : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950">
      <Navbar />
      <main className="px-4 pb-24 pt-28">
      <div className="mx-auto max-w-2xl">
        <p className="mb-1 text-sm font-semibold uppercase tracking-wide text-primary-700 dark:text-primary-400">{b.name}</p>
        <h1 className="mb-6 text-3xl font-bold text-gray-950 dark:text-white">Pedido de almuerzo</h1>

        {!meal || !priced?.ok ? (
          <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-gray-900">
            <p className="font-semibold text-gray-900 dark:text-white">
              {!meal ? "Este almuerzo ya no está publicado." : priced && !priced.ok ? priced.error : "No pudimos leer este pedido."}
            </p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">El mensaje de WhatsApp conserva lo que eligió el cliente.</p>
          </div>
        ) : (
          <article className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <header className="flex items-baseline justify-between gap-4 border-b border-gray-100 p-5 dark:border-gray-800">
              <h2 className="text-xl font-bold text-gray-950 dark:text-white">
                {meal.name}
                {quantity > 1 && <span className="ml-2 rounded-full bg-primary-100 px-2.5 py-0.5 align-middle text-base text-primary-800 dark:bg-primary-900/50 dark:text-primary-200">x {quantity}</span>}
              </h2>
              <p className="shrink-0 text-xl font-bold tabular-nums text-gray-950 dark:text-white">{cop(priced.unitPrice * quantity)}</p>
            </header>
            <div className="space-y-6 p-5">
              {priced.lines.map((line) => line.removed ? (
                <p key={line.section} className="rounded-xl bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-200">
                  Sin {line.section.charAt(0).toLowerCase() + line.section.slice(1)}
                </p>
              ) : (
                <section key={line.section}>
                  <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{line.section}</h3>
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {line.options.map((o) => (
                      <li key={o.id} className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700">
                        {o.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={o.image} alt={o.name} className="aspect-[4/3] w-full object-cover" />
                        ) : (
                          <span className="flex aspect-[4/3] w-full items-center justify-center bg-primary-50 text-primary-600 dark:bg-primary-950/40 dark:text-primary-300">
                            <UtensilsCrossed className="h-6 w-6" aria-hidden />
                          </span>
                        )}
                        <p className="px-3 py-2 text-sm font-semibold text-gray-900 dark:text-white">
                          {o.name}
                          {o.extra > 0 && <span className="block text-xs font-medium text-primary-700 dark:text-primary-400">+{cop(o.extra)}</span>}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            {quantity > 1 && (
              <p className="border-t border-gray-100 px-5 py-3 text-sm text-gray-600 dark:border-gray-800 dark:text-gray-400">
                {quantity} platos iguales de {cop(priced.unitPrice)} cada uno.
              </p>
            )}
          </article>
        )}

        <p className="mt-6 text-center">
          <Link href="/hoy" className="font-semibold text-primary-700 hover:underline dark:text-primary-400">Ver el menú de hoy</Link>
        </p>
      </div>
      </main>
      <Footer />
    </div>
  );
}
