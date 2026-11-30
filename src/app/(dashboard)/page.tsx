import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { JarvisView } from "./_components/jarvis/jarvis-view";
import { DashboardProvider } from "./context";

export default async function DashboardPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);

  return (
    <DashboardProvider data={data}>
      <JarvisView />
    </DashboardProvider>
  );
}
