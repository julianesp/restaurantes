import { currentUser } from "@clerk/nextjs/server";
import AdminDashboard from "../../components/admin/AdminDashboard";
import DashboardIntro from "@/components/admin/DashboardIntro";
import OnboardingChecklist from "@/components/admin/OnboardingChecklist";
import { getTenant } from "@/lib/tenant";
import { billingState } from "@/lib/billing";

export default async function AdminPage() {
  // La autenticación y verificación de admin se hace en el layout.tsx
  const [tenant, user] = await Promise.all([getTenant(), currentUser()]);
  return (
    <AdminDashboard
      intro={tenant ? <DashboardIntro firstName={user?.firstName ?? null} billing={billingState(tenant)} /> : undefined}
    >
      {tenant && <OnboardingChecklist tenant={tenant} />}
    </AdminDashboard>
  );
}
