import { getCurrentUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { buildBriefing } from "@/services/jarvis/briefing";

/** Roteiro completo da apresentação: as falas de todas as seções. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  return Response.json(await buildBriefing(user, await loadDashboard(user)));
}
