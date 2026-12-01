import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { JarvisView } from "@/features/today/today-view";
import { DashboardProvider } from "@/features/dashboard/context";

export default async function DashboardPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);

  return (
    <DashboardProvider data={data}>
      <JarvisView />
    </DashboardProvider>
  );
}
