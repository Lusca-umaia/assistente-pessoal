import type { Metadata } from "next";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { DashboardProvider } from "../context";
import { TasksView } from "./tasks-view";

export const metadata: Metadata = { title: "Tarefas" };

/** Todas as tarefas num lugar só: cadastrar, ver por dia e concluir. */
export default async function TasksPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);

  return (
    <DashboardProvider data={data}>
      <TasksView />
    </DashboardProvider>
  );
}
