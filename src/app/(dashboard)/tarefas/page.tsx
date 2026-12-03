import type { Metadata } from "next";
import { DashboardProvider } from "@/context/dashboard-context";
import { TasksView } from "./components/tasks-view";
import { isTasksView } from "@/app/(dashboard)/tarefas/utils/views";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/lib/dashboard/load";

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
