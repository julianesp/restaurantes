import { notFound } from "next/navigation";
import { Ticket } from "lucide-react";
import { getTenant, isTenantServing } from "@/lib/tenant";
import { brandingFor } from "@/lib/branding";
import { all, first, type Row } from "@/lib/db";
import { firstName, isAccessToken, mealSlots, type TiqueteraMove } from "@/lib/tiquetera";
import MealCard from "@/components/tiquetera/MealCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi tiquetera", robots: { index: false, follow: false } };

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" });

// Tiquetera del cliente por su enlace personal: ve cuántas comidas lleva y cuáles le quedan, sin
// cuenta ni correo. Solo muestra su primer nombre y sus comidas (nada de contacto ni del panel).
export default async function TiqueteraPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isAccessToken(token)) notFound();
  const tenant = await getTenant();
  if (!tenant || !isTenantServing(tenant)) notFound();

  const t = await first<Row>(
    "SELECT id, cliente_nombre, comidas_total, comidas_usadas, activa, created_at FROM tiqueteras WHERE access_token = ? AND restaurant_id = ?",
    token, tenant.id
  );
  if (!t) notFound();
  const moves = await all<Row>(
    "SELECT tipo, cantidad, created_at FROM tiquetera_movimientos WHERE tiquetera_id = ? AND restaurant_id = ? ORDER BY created_at ASC",
    String(t.id), tenant.id
  );

  const total = Number(t.comidas_total);
  const used = Number(t.comidas_usadas);
  const slots = mealSlots(total, used, moves as unknown as TiqueteraMove[]);
  const left = Math.max(0, total - used);
  const eaten = slots.filter((s) => s.eaten && s.date).reverse();
  const b = brandingFor(tenant);

  return (
    <main className="min-h-screen bg-gradient-to-br from-primary-50 to-orange-50 px-4 py-10 dark:from-gray-900 dark:to-gray-800">
      <div className="mx-auto max-w-xl">
        <header className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary-500 text-white shadow-lg">
            <Ticket className="h-7 w-7" aria-hidden />
          </div>
          <p className="text-sm font-medium text-primary-700 dark:text-primary-400">{b.name}</p>
          <h1 className="text-3xl font-bold text-gray-950 dark:text-white">Tiquetera de {firstName(String(t.cliente_nombre))}</h1>
        </header>

        <section className="rounded-3xl border border-white/60 bg-white/80 p-5 shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-stone-900/70">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-300">Te quedan</p>
              <p className={`text-5xl font-extrabold tabular-nums ${left === 0 ? "text-red-600" : left <= 5 ? "text-yellow-600" : "text-primary-600 dark:text-primary-400"}`}>{left}</p>
              <p className="text-sm text-gray-600 dark:text-gray-300">de {total} comidas</p>
            </div>
            <p className="text-right text-sm text-gray-600 dark:text-gray-300">
              <span className="block text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{used}</span>
              {used === 1 ? "comida consumida" : "comidas consumidas"}
            </p>
          </div>
          {!t.activa && (
            <p className="mb-4 rounded-xl bg-gray-100 px-3 py-2 text-sm text-gray-700 dark:bg-gray-800 dark:text-gray-300">
              Esta tiquetera está pausada. Pregunta en el restaurante.
            </p>
          )}
          <MealCard slots={slots} />
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Cada casilla es una comida. El restaurante marca la tuya cuando comes; aquí la ves con la fecha.
          </p>
        </section>

        {eaten.length > 0 && (
          <section className="mt-6" aria-labelledby="historial">
            <h2 id="historial" className="mb-2 font-semibold text-gray-900 dark:text-white">Tus comidas</h2>
            <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl bg-white dark:divide-gray-800 dark:bg-gray-900">
              {eaten.slice(0, 40).map((s) => (
                <li key={s.n} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-gray-900 first-letter:uppercase dark:text-white">{longDate(s.date!)}</span>
                  <span className="text-gray-500 dark:text-gray-400">Comida {s.n}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-8 text-center text-xs text-gray-500 dark:text-gray-400">
          Guarda este enlace: es personal, no lo compartas.
        </p>
      </div>
    </main>
  );
}
