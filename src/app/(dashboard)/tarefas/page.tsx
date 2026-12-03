import type { Metadata } from "next";
import { DashboardProvider } from "@/context/dashboard-context";
import { TasksView } from "./components/tasks-view";
import { isTasksView } from "@/app/(dashboard)/tarefas/utils/views";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/lib/dashboard/load";
import { loadDoneTasks } from "@/lib/tasks/personal";

export const metadata: Metadata = { title: "Tarefas" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ ver?: string; editar?: string; nova?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ ver, editar, nova }, data, done] = await Promise.all([searchParams, loadDashboard(user), loadDoneTasks(user.id)]);

  return (
    <DashboardProvider data={data}>
      <TasksView done={done} view={isTasksView(ver) ? ver : "semana"} editAreas={editar === "1"} newArea={typeof nova === "string" ? nova.slice(0, 40) : ""} />
    </DashboardProvider>
  );
}
