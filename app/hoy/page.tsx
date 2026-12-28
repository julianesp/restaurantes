import { notFound } from "next/navigation";
import SteamingPlate from "@/components/SteamingPlate";
import { CalendarDays, Sparkles } from "lucide-react";
import { getTenant, isTenantServing } from "@/lib/tenant";
import { brandingFor } from "@/lib/branding";
import { loadDailyMeals, loadSpecials } from "@/lib/daily-meals-db";
import MealBuilder from "@/components/meal/MealBuilder";
import DishWhatsAppButton from "@/components/DishWhatsAppButton";
import Navbar from "@/components/Navbar/page";
import Footer from "@/containers/Footer/page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Menú de hoy" };

/** "lunes 1 de diciembre" en hora de Colombia. */
const todayLabel = () => {
  const t = new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// Menú del día: el cliente arma su almuerzo con fotos y lo pide; abajo, los platos del día sueltos.
// Es el enlace que el restaurante comparte por WhatsApp (botón "Compartir el menú de hoy" del panel).
export default async function HoyPage() {
  const tenant = await getTenant();
  if (!tenant) notFound();
  if (!isTenantServing(tenant)) notFound();

  const [meals, specials] = await Promise.all([loadDailyMeals(tenant.id), loadSpecials(tenant.id)]);
  const b = brandingFor(tenant);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-28 sm:px-6">
        <p className="mb-2 flex items-center gap-2 text-sm font-medium text-primary-700 dark:text-primary-400">
          <CalendarDays className="h-4 w-4" aria-hidden /> {todayLabel()}
        </p>
        <h1 className="mb-2 text-4xl font-bold text-gray-950 dark:text-white">Menú de hoy</h1>
        <p className="mb-10 max-w-2xl text-lg text-gray-600 dark:text-gray-300">
          {meals.length > 0
            ? `Arma tu plato en ${b.name}: mira las fotos, elige lo que quieras y pídelo.`
            : `Lo que sale hoy de la cocina de ${b.name}.`}
        </p>

        {meals.length > 0 && (
          <div className="mb-14 space-y-10">
            {meals.map((meal) => <MealBuilder key={meal.id} meal={meal} />)}
          </div>
        )}

        {specials.length > 0 && (
          <section aria-labelledby="especiales">
            <h2 id="especiales" className="mb-4 text-2xl font-bold text-gray-950 dark:text-white">
              {meals.length > 0 ? "También hoy" : "Platos del día"}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {specials.map((dish) => (
                <article key={dish.id} className="relative mt-3 flex gap-4 rounded-3xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 sm:p-5">
                          <SteamingPlate className="absolute -top-3 right-4 z-10" />
                  {dish.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={dish.image} alt={dish.name} loading="lazy" className="h-28 w-28 shrink-0 rounded-2xl object-cover sm:h-32 sm:w-32" />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
                      <Sparkles className="h-5 w-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-semibold text-gray-950 dark:text-white">{dish.name}</h3>
                      {dish.price && <p className="shrink-0 font-semibold tabular-nums text-primary-600 dark:text-primary-400">{dish.price}</p>}
                    </div>
                    {dish.description && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{dish.description}</p>}
                    <DishWhatsAppButton name={dish.name} price={dish.price} className="mt-4" label="Pedir por WhatsApp" />
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {meals.length === 0 && specials.length === 0 && (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white/70 p-10 text-center dark:border-gray-700 dark:bg-gray-900/60">
            <p className="text-lg font-semibold text-gray-900 dark:text-white">Aún no publicamos el menú de hoy</p>
            <p className="mt-1 text-gray-600 dark:text-gray-400">Mientras tanto, puedes ver nuestra carta completa.</p>
            <a href="/menu" className="btn-press mt-5 inline-flex rounded-full bg-primary-600 px-6 py-3 font-semibold text-white hover:bg-primary-700">Ver la carta</a>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
