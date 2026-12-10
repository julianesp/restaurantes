import Link from "next/link";
import { CreditCard } from "lucide-react";
import { formatCop, type BillingState } from "@/lib/billing";

const TZ = "America/Bogota";

/** "Buenos días / Buenas tardes / Buenas noches" según la hora de Colombia. */
function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(now));
  if (hour >= 5 && hour < 12) return "Buenos días";
  if (hour >= 12 && hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

const longDate = (d: Date, withYear = false) =>
  d.toLocaleDateString("es-CO", { weekday: withYear ? undefined : "long", day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: TZ });

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const inDays = (days: number) => (days <= 0 ? "hoy" : days === 1 ? "mañana" : `en ${days} días`);

/**
 * Encabezado de /admin: fecha y saludo con el nombre de quien entra, y una línea con el estado de
 * la suscripción (prueba gratis o mes pagado, cuándo vence y el botón para pagar).
 * Componente de servidor: la hora sale de Colombia, sin desajuste de hidratación.
 */
export default function DashboardIntro({ firstName, billing }: { firstName: string | null; billing: BillingState }) {
  const now = new Date();
  const name = firstName?.trim().split(/\s+/)[0];

  // El aviso amarillo/rojo de AdminShell ya cubre los últimos días y la gracia: aquí no se repite
  const showPlan = !billing.shouldWarn && (billing.status === "trial" || billing.status === "active") && billing.accessUntil;
  const end = billing.accessUntil ? new Date(billing.accessUntil) : null;
  const days = billing.daysLeft ?? 0;

  return (
    <div className="mb-6">
      <p className="text-sm text-gray-500 dark:text-gray-400">{capitalize(longDate(now))}</p>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
        {greeting(now)}
        {name ? `, ${name}` : ""}
      </h1>

      {showPlan && end && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <p className="flex items-center gap-3 text-sm text-gray-700 dark:text-gray-200">
            <CreditCard className="h-5 w-5 shrink-0 text-gray-500 dark:text-gray-400" />
            <span>
              {billing.status === "trial" ? "Tu prueba gratis vence el " : "Tu plan está pagado hasta el "}
              <strong className="font-semibold text-gray-900 dark:text-white">{longDate(end, true)}</strong>{" "}
              <span className="text-gray-500 dark:text-gray-400">({inDays(days)})</span>
            </span>
          </p>
          <Link
            href="/admin/suscripcion"
            className="btn-press rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white dark:hover:bg-gray-700"
          >
            {billing.status === "trial" ? `Activar mi plan · ${formatCop(billing.price)}` : "Ver mi suscripción"}
          </Link>
        </div>
      )}
    </div>
  );
}
