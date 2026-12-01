import { currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import { getStaffMember, getTenant, getTenantRole, getVerifiedEmails, isFallbackHost, isPlatformAdmin, isPlatformHost } from "@/lib/tenant";
import { platformUrl, tenantUrl } from "@/lib/tenant-host";
import { first } from "@/lib/db";
import { billingState } from "@/lib/billing";
import { LEGAL } from "@/lib/legal";

/** Lleva al /admin del restaurante del que la cuenta es miembro (dueño, admin o equipo), o a /registro. */
async function redirectToOwnRestaurant(): Promise<never> {
  const emails = await getVerifiedEmails();
  const owned = emails.length
    ? await first<{ slug: string }>(
        `SELECT r.slug FROM restaurant_members m JOIN restaurants r ON r.id = m.restaurant_id
         WHERE m.active = 1 AND m.email IN (${emails.map(() => "?").join(", ")}) LIMIT 1`,
        ...emails
      )
    : null;
  redirect(owned?.slug ? tenantUrl(owned.slug, "/admin") : "/registro");
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await currentUser();

  if (!user) {
    redirect("/sign-in");
  }

  // En el dominio raíz getTenant() cae en el restaurante por defecto: /admin ahí es el de la plataforma
  const tenant = (await isPlatformHost()) ? null : await getTenant();

  if (!tenant) {
    // Dominio raíz de la plataforma: los administradores de Brasaya van al panel de la plataforma;
    // los demás, a su restaurante o al registro
    if (await isPlatformAdmin()) redirect("/panel");
    return redirectToOwnRestaurant();
  }

  // Solo miembros de ESTE restaurante (o administradores de la plataforma) pueden entrar
  const role = await getTenantRole(tenant);
  if (!role) {
    // Meseros y chefs entran con su cuenta pero no administran: van a su propia vista
    const staff = await getStaffMember(tenant);
    if (staff) redirect(staff.role === "chef" ? "/cocina" : "/mesero");
    // localhost / *.workers.dev muestran la landing de Brasaya y su "Iniciar sesión" lleva a /admin, pero
    // aquí el restaurante es el de por defecto: quien no es de él va al suyo, como en el dominio raíz
    if (await isFallbackHost()) return redirectToOwnRestaurant();
    redirect("/?unauthorized=true");
  }
  // La cuenta de Brasaya no usa las opciones del restaurante: lo analiza desde su ficha en /panel
  if (role.role === "platform") {
    redirect(platformUrl(`/panel/restaurantes/${tenant.id}`));
  }

  // Serializar solo los datos necesarios para el Client Component
  const serializedUser = {
    firstName: user.firstName,
    lastName: user.lastName,
    emailAddresses: user.emailAddresses.map((email) => ({
      emailAddress: email.emailAddress,
    })),
  };

  // Estado de la suscripción: aviso de pago o bloqueo del panel (ver lib/billing.ts)
  const billing = billingState(tenant);

  // Términos nuevos sin aceptar: aviso con botón para dejar constancia
  const termsUpdated = tenant.settings?.terms_version === LEGAL.version ? null : LEGAL.updatedLabel;

  return (
    <AdminShell user={serializedUser} billing={billing} termsUpdated={termsUpdated}>
      {children}
    </AdminShell>
  );
}
