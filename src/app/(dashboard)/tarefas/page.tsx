import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { DashboardProvider } from "@/features/dashboard/context";
import { PlanView } from "@/features/tasks/tasks-view";

export const metadata: Metadata = { title: "Planejar" };

/** Visão mais ampla: semana, frentes, tarefas sem data, observações e análise da IA. */
export default async function PlanPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);

  return (
    <DashboardProvider data={data}>
      <PageHeader title="Planejar" description="A semana e o que ainda não tem dia" />
      <PlanView />
    </DashboardProvider>
  );
}
