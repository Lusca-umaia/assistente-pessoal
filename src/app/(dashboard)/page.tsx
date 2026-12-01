import { DashboardProvider } from "@/features/dashboard/context";
import { TodayView } from "@/features/today/today-view";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { warmVoice } from "@/services/voice/voices";

export default async function TodayPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);
  // Carregar o modelo da voz leva uns segundos: começa antes da primeira fala.
  if (data.voice.piper && data.voice.model) void warmVoice(data.voice.model).catch((error) => console.warn("[voz]", error));

  return (
    <DashboardProvider data={data}>
      <TodayView />
    </DashboardProvider>
  );
}
