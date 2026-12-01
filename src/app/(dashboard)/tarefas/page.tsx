import type { Metadata } from "next";
import { DashboardProvider } from "@/features/dashboard/context";
import { TasksView } from "@/features/tasks/tasks-view";
import { isTasksView } from "@/features/tasks/views";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";

export const metadata: Metadata = { title: "Tarefas" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ ver?: string; editar?: string; nova?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ ver, editar, nova }, data] = await Promise.all([searchParams, loadDashboard(user)]);

  return (
    <DashboardProvider data={data}>
      <TasksView view={isTasksView(ver) ? ver : "semana"} editAreas={editar === "1"} newArea={typeof nova === "string" ? nova.slice(0, 40) : ""} />
    </DashboardProvider>
  );
}
