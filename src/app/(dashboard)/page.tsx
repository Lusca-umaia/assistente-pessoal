import { DashboardProvider } from "@/features/dashboard/context";
import { TodayView } from "@/features/today/today-view";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { needsGpu } from "@/services/voice/catalog";
import { warmChatterbox } from "@/services/voice/chatterbox";

export default async function TodayPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);
  // Carregar a voz avançada leva uns segundos: começa antes da primeira fala.
  if (data.voice.piper && data.voice.model && needsGpu(data.voice.model)) void warmChatterbox().catch((error) => console.warn("[voz]", error));

  return (
    <DashboardProvider data={data}>
      <TodayView />
    </DashboardProvider>
  );
}
