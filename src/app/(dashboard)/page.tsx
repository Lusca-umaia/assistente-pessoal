import { DashboardProvider } from "@/features/dashboard/context";
import { TodayView } from "@/features/today/today-view";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";

export default async function TodayPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);

  return (
    <DashboardProvider data={data}>
      <TodayView />
    </DashboardProvider>
  );
}
