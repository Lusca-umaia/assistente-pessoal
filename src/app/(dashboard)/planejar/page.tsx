import type { Metadata } from "next";
import { requireOnboardedUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { DashboardProvider } from "../context";
import { PlanView } from "./plan-view";

export const metadata: Metadata = { title: "Semana" };

/** Os próximos dias e o que ainda não tem data. */
export default async function PlanPage() {
  const user = await requireOnboardedUser();
  const data = await loadDashboard(user);

  return (
    <DashboardProvider data={data}>
      <PlanView />
    </DashboardProvider>
  );
}
