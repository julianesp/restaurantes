/**
 * Recordatorio de la mensualidad por Telegram: 3 días antes de que venza el mes pagado (o la
 * prueba gratis), el cron diario (worker/index.ts) le escribe al chat de Telegram del restaurante.
 * Se envía una sola vez por periodo: la fecha de vencimiento avisada queda en
 * `settings.billing_reminder_sent` (clave del sistema, no editable desde el panel).
 */
import { all, run } from "@/lib/db";
import { billingState, formatBillingDate, formatCop, type BillingInfo } from "@/lib/billing";
import { notifyBillingReminder, targetFor } from "@/lib/notificationService";
import { tenantUrl } from "@/lib/tenant-host";

/** Días antes del vencimiento en que se envía el recordatorio. */
export const REMINDER_DAYS = 3;

type ReminderTenant = BillingInfo & { id: string; slug: string; name: string; settings: Record<string, unknown> };

/**
 * ¿Toca recordar hoy? Sí cuando el mes pagado (o la prueba) vence en 1 a 3 días y aún no se avisó
 * de ese vencimiento. Si el cron falla un día, el siguiente lo envía (hasta el día anterior).
 */
export function dueReminder(t: ReminderTenant, now: Date): { accessUntil: string; trial: boolean } | null {
  const state = billingState(t, now);
  if (state.status !== "trial" && state.status !== "active") return null;
  if (!state.accessUntil || state.daysLeft === null) return null;
  if (state.daysLeft < 1 || state.daysLeft > REMINDER_DAYS) return null;
  if (t.settings?.billing_reminder_sent === state.accessUntil) return null;
  return { accessUntil: state.accessUntil, trial: state.status === "trial" };
}

export interface ReminderResult {
  slug: string;
  status: "sent" | "failed";
}

export async function sendBillingReminders(now = new Date()): Promise<ReminderResult[]> {
  // all() ya convierte la columna settings de JSON a objeto
  const restaurants = await all<ReminderTenant>(
    `SELECT id, slug, name, status, plan, trial_ends_at, paid_until, settings, monthly_price_cop
     FROM restaurants WHERE plan <> 'legacy'`
  );

  const results: ReminderResult[] = [];
  for (const t of restaurants) {
    const due = dueReminder(t, now);
    if (!due) continue;
    const target = targetFor(t);
    // Sin Telegram conectado no hay a dónde escribir (el panel ya muestra el aviso de pago)
    if (!target.chatId) continue;

    const ok = await notifyBillingReminder(
      {
        endsLabel: formatBillingDate(due.accessUntil),
        trial: due.trial,
        price: formatCop(billingState(t, now).price),
        payUrl: tenantUrl(t.slug, "/admin/suscripcion"),
      },
      target
    ).catch(() => false);

    // Solo se marca como avisado si Telegram lo recibió: si falló, el cron lo reintenta mañana
    if (ok) {
      await run(
        "UPDATE restaurants SET settings = json_set(COALESCE(settings, '{}'), '$.billing_reminder_sent', ?) WHERE id = ?",
        due.accessUntil,
        t.id
      );
    }
    results.push({ slug: t.slug, status: ok ? "sent" : "failed" });
  }
  return results;
}
