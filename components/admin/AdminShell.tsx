"use client";

import { usePathname } from "next/navigation";
import AdminNavbar, { hidesTabBar } from "@/components/admin/AdminNavbar";
import { BillingBanner, BillingBlocked } from "@/components/admin/BillingNotice";
import type { BillingState } from "@/lib/billing";
import TermsNotice from "@/components/admin/TermsNotice";

type User = Parameters<typeof AdminNavbar>[0]["user"];

/** Estructura del admin: barra superior (y pestañas abajo en el celular) + contenido. */
export default function AdminShell({
  user,
  billing,
  termsUpdated,
  children,
}: {
  user: User;
  billing: BillingState;
  /** Fecha de los términos nuevos que este restaurante aún no ha aceptado (null = al día). */
  termsUpdated?: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Cuenta suspendida por falta de pago: solo queda disponible la página de suscripción
  const blocked = billing.blocked && pathname !== "/admin/suscripcion";

  return (
    <div className="min-h-screen bg-gradient-to-b from-stone-100 via-stone-50 to-primary-50/60 dark:from-stone-950 dark:via-stone-900 dark:to-primary-950/40">
      <AdminNavbar user={user} />
      {/* pt-12 / md:pt-16 = barra superior; pb-20 = pestañas fijas abajo en el celular */}
      <main className={`pt-12 md:pt-16 md:pb-0 ${hidesTabBar(pathname) ? "" : "pb-20"}`}>
        {!blocked && pathname !== "/admin/suscripcion" && <BillingBanner state={billing} />}
        {termsUpdated && <TermsNotice updatedLabel={termsUpdated} />}
        {blocked ? <BillingBlocked state={billing} /> : children}
      </main>
    </div>
  );
}
