import Link from "next/link";
import { CalendarClock, MessageCircle, Mail } from "lucide-react";
import { requirePlatformAdmin, loadRestaurants, billingPayments, whatsappLink, money } from "@/lib/platform-stats";
import {
  upcomingCharges, chargeForecast, buildLedger, abandonedCheckouts, lastMonths, monthStartMs,
  type ChargeKind, type MonthState, type LedgerRestaurant,
} from "@/lib/billing-overview";
import { formatBillingDate, formatCop } from "@/lib/billing";
import { tenantUrl } from "@/lib/tenant-host";
import { PageTitle, StatCard, Card, StatusBadge, formatDay, formatDateTime, th, td, tableWrap, tbody } from "@/components/platform/ui";

const KIND: Record<ChargeKind, { text: string; className: string }> = {
  renewal: { text: "Renovación", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  trial_end: { text: "Fin de prueba", className: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300" },
  overdue: { text: "Vencido", className: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300" },
};

const CELL: Record<MonthState, { text: string; className: string }> = {
  paid: { text: "Pagado", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  courtesy: { text: "Cortesía", className: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300" },
  trial: { text: "Prueba", className: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300" },
  unpaid: { text: "Sin pagar", className: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300" },
  none: { text: "—", className: "text-stone-400 dark:text-stone-600" },
};

const monthLabel = (key: string) =>
  new Date(`${key}-15T12:00:00Z`).toLocaleDateString("es-CO", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Mensaje de recordatorio listo para enviar por WhatsApp o correo. */
function reminder(r: LedgerRestaurant, kind: ChargeKind | "checkout", due?: string) {
  const link = tenantUrl(r.slug, "/admin/suscripcion");
  const when = due ? formatBillingDate(due) : "";
  const price = formatCop(r.billing.price);
  const body = {
    renewal: `su mensualidad de Brasaya (${price}) vence el ${when}. Puede renovarla aquí para que su sitio siga en línea:`,
    trial_end: `su prueba gratis de Brasaya termina el ${when}. Si le ha servido, puede activar la mensualidad (${price}) aquí:`,
    overdue: `su mensualidad de Brasaya venció el ${when}. Su sitio sigue en línea unos días más; puede pagarla aquí para que no se suspenda:`,
    checkout: `vimos que empezó el pago de la mensualidad de Brasaya pero no se completó. ¿Tuvo algún problema? Puede intentarlo de nuevo aquí:`,
  }[kind];
  return `Hola, ${r.name}: ${body} ${link}`;
}

function Contact({ r, text }: { r: LedgerRestaurant; text: string }) {
  const wa = whatsappLink(r.settings);
  const btn = "inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium";
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {wa && (
        <a href={`${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={`${btn} text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40`}>
          <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
        </a>
      )}
      <a
        href={`mailto:${r.owner_email}?subject=${encodeURIComponent("Su mensualidad de Brasaya")}&body=${encodeURIComponent(text)}`}
        className={`${btn} text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800`}
      >
        <Mail className="h-3.5 w-3.5" /> Correo
      </a>
    </div>
  );
}

// Facturación de todos los restaurantes: qué se espera cobrar, quién está al día mes a mes y pagos sin terminar
export default async function FacturacionPage({ searchParams }: { searchParams: Promise<{ meses?: string }> }) {
  await requirePlatformAdmin();
  const { meses } = await searchParams;
  const monthCount = meses === "12" ? 12 : 6;
  const now = new Date();
  // Cobros desde el inicio del primer mes de la cartera (cubre también los 60 días de checkouts)
  const since = new Date(monthStartMs(lastMonths(monthCount, now)[0])).toISOString();
  const [restaurants, payments] = await Promise.all([loadRestaurants(), billingPayments(since)]);

  const charges = upcomingCharges(restaurants);
  const f = chargeForecast(charges);
  const ledger = buildLedger(restaurants, payments, monthCount, now);
  const abandoned = abandonedCheckouts(restaurants, payments, now);
  const open = abandoned.filter((a) => !a.paidLater);

  return (
    <>
      <PageTitle icon={CalendarClock} title="Facturación" subtitle="Lo que se espera cobrar, quién está al día mes a mes y los pagos que quedaron a medias." />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Renovaciones en 7 días" value={money(f.renewals7)} tone="green" hint="Restaurantes que ya pagan" />
        <StatCard label="Renovaciones en 30 días" value={money(f.renewals30)} tone="brand" hint={(() => { const n = charges.filter((c) => c.kind === "renewal").length; return `${n} ${n === 1 ? "restaurante" : "restaurantes"}`; })()} />
        <StatCard label="Vencidos por cobrar" value={money(f.overdue)} tone={f.overdue ? "red" : "default"} hint="En días de gracia" />
        <StatCard label="Pruebas que terminan" value={money(f.trials30)} tone="amber" hint="Si todas se convierten (30 días)" />
      </div>

      <Card title="Próximos cobros (30 días)" className="mb-6">
        <div className={tableWrap}>
          <table className="w-full min-w-[760px]">
            <thead className="border-b border-stone-200 dark:border-stone-800">
              <tr>
                <th className={th}>Restaurante</th>
                <th className={th}>Tipo</th>
                <th className={th}>Vence</th>
                <th className={`${th} text-right`}>Esperado</th>
                <th className={`${th} text-right`}>Recordar</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {charges.map((c) => {
                const r = c.restaurant;
                return (
                  <tr key={r.id}>
                    <td className={td}>
                      <Link href={`/panel/restaurantes/${encodeURIComponent(r.id)}`} className="font-medium text-stone-900 hover:underline dark:text-white">{r.name}</Link>
                      <p className="text-xs text-stone-500">{r.owner_email}</p>
                    </td>
                    <td className={td}><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${KIND[c.kind].className}`}>{KIND[c.kind].text}</span></td>
                    <td className={`${td} whitespace-nowrap`}>
                      {formatDay(c.due)}
                      <p className={`text-xs ${c.daysLeft < 0 ? "text-red-600" : c.daysLeft <= 5 ? "text-yellow-600" : "text-stone-500"}`}>
                        {c.daysLeft < 0
                          ? `Venció hace ${-c.daysLeft} ${c.daysLeft === -1 ? "día" : "días"}${c.graceUntil ? ` · se suspende el ${formatDay(c.graceUntil)}` : ""}`
                          : c.daysLeft === 0 ? "Vence hoy" : `En ${c.daysLeft} ${c.daysLeft === 1 ? "día" : "días"}`}
                      </p>
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>{c.kind === "trial_end" ? <span className="text-stone-500">{formatCop(r.billing.price)}?</span> : formatCop(r.billing.price)}</td>
                    <td className={td}><Contact r={r} text={reminder(r, c.kind, c.due)} /></td>
                  </tr>
                );
              })}
              {charges.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-stone-500">Nadie vence en los próximos 30 días.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-4 py-3 dark:border-stone-800">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Cartera por mes</h2>
          <div className="flex gap-1 text-xs" role="group" aria-label="Meses a mostrar">
            {[6, 12].map((n) => (
              <Link
                key={n}
                href={n === 6 ? "/panel/facturacion" : "/panel/facturacion?meses=12"}
                aria-current={monthCount === n ? "page" : undefined}
                className={`rounded-lg px-2.5 py-1 font-medium ${monthCount === n ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"}`}
              >
                {n} meses
              </Link>
            ))}
          </div>
        </div>
        <div className={tableWrap}>
          <table className="w-full border-separate border-spacing-0" style={{ minWidth: 220 + monthCount * 88 }}>
            <thead>
              <tr>
                <th className={`${th} sticky left-0 z-10 border-b border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900`}>Restaurante</th>
                {ledger.months.map((m) => <th key={m} className={`${th} whitespace-nowrap border-b border-stone-200 text-center dark:border-stone-800`}>{monthLabel(m)}</th>)}
              </tr>
            </thead>
            <tbody>
              {ledger.rows.map(({ restaurant: r, cells }) => (
                <tr key={r.id}>
                  <td className={`${td} sticky left-0 z-10 border-b border-stone-100 bg-white dark:border-stone-800 dark:bg-stone-900`}>
                    <Link href={`/panel/restaurantes/${encodeURIComponent(r.id)}`} className="font-medium text-stone-900 hover:underline dark:text-white">{r.name}</Link>
                    <div className="mt-0.5"><StatusBadge status={r.billing.status} /></div>
                  </td>
                  {cells.map((c) => {
                    const title = [
                      CELL[c.state].text,
                      c.collected ? `cobrado ${money(c.collected)}` : "",
                      c.state !== "none" && c.state !== "unpaid" && c.gapDays > 0 ? `${c.gapDays} días sin cubrir` : "",
                    ].filter(Boolean).join(" · ");
                    return (
                      <td key={c.month} className="border-b border-stone-100 px-1 py-3 text-center align-top dark:border-stone-800" title={title}>
                        <span className={`inline-block rounded-md px-1.5 py-0.5 text-xs font-medium ${CELL[c.state].className}`}>
                          {CELL[c.state].text}
                          {c.state !== "none" && c.state !== "unpaid" && c.gapDays > 0 && <span aria-hidden> *</span>}
                        </span>
                        {c.collected > 0 && <p className="mt-0.5 text-[11px] text-stone-500">{money(c.collected)}</p>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {ledger.rows.length === 0 && <tr><td colSpan={monthCount + 1} className="px-4 py-8 text-center text-sm text-stone-500">Aún no hay restaurantes registrados.</td></tr>}
            </tbody>
            <tfoot>
              <tr>
                <td className={`${td} sticky left-0 z-10 bg-white font-semibold text-stone-900 dark:bg-stone-900 dark:text-white`}>Cobrado en el mes</td>
                {ledger.totals.map((t, i) => <td key={ledger.months[i]} className="whitespace-nowrap px-1 py-3 text-center text-xs font-semibold text-stone-900 dark:text-white">{t ? money(t) : "—"}</td>)}
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-500 dark:border-stone-800">
          Cada mes muestra lo que cubrió el acceso del restaurante: <strong>Pagado</strong> (un pago aprobado), <strong>Cortesía</strong> (acceso extendido desde la plataforma, sin pago), <strong>Prueba</strong> o <strong>Sin pagar</strong>. El asterisco marca meses cubiertos solo en parte; pase el cursor para ver cuántos días quedaron sin cubrir. El monto debajo es lo cobrado ese mes.
        </p>
      </Card>

      <Card title={`Checkouts abandonados${open.length ? ` (${open.length} sin resolver)` : ""}`}>
        <div className={tableWrap}>
          <table className="w-full min-w-[760px]">
            <thead className="border-b border-stone-200 dark:border-stone-800">
              <tr>
                <th className={th}>Fecha</th>
                <th className={th}>Restaurante</th>
                <th className={`${th} text-right`}>Monto</th>
                <th className={th}>Referencia</th>
                <th className={`${th} text-right`}>Seguimiento</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {abandoned.map(({ payment: p, restaurant: r, paidLater }) => (
                <tr key={p.id} className={paidLater ? "opacity-60" : undefined}>
                  <td className={`${td} whitespace-nowrap`}>{formatDateTime(p.created_at)}</td>
                  <td className={td}>
                    <Link href={`/panel/restaurantes/${encodeURIComponent(r.id)}`} className="font-medium text-stone-900 hover:underline dark:text-white">{r.name}</Link>
                    <div className="mt-0.5"><StatusBadge status={r.billing.status} /></div>
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>{money(p.amount)}<p className="text-xs text-stone-500">{p.months} {p.months === 1 ? "mes" : "meses"}</p></td>
                  <td className={`${td} max-w-xs break-all font-mono text-xs`}>{p.reference}</td>
                  <td className={td}>
                    {paidLater ? (
                      <p className="text-right text-xs text-emerald-700 dark:text-emerald-400">Pagó después</p>
                    ) : (
                      <>
                        <Contact r={r} text={reminder(r, "checkout")} />
                        <p className="mt-1 text-right text-xs text-stone-500">
                          ¿Dice que pagó? <Link href="/panel/reconciliar" className="font-medium text-primary-600 hover:underline">Reconciliar</Link>
                        </p>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {abandoned.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-stone-500">No hay pagos a medias en los últimos 60 días.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-500 dark:border-stone-800">
          Pagos de la mensualidad que se abrieron en ePayco hace más de una hora y siguen pendientes. Si el dueño dice que sí pagó, búsquelo en ePayco y aplíquelo en Reconciliar.
        </p>
      </Card>
    </>
  );
}
