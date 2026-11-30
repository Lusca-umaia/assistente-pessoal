import { getCurrentUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { scriptFor } from "@/services/jarvis/script";
import { isStepId } from "@/services/jarvis/steps";

/** Fala de um passo da apresentação, escrita pela IA. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const { step } = (await request.json().catch(() => ({}))) as { step?: unknown };
  if (!isStepId(step)) return new Response("Passo desconhecido.", { status: 400 });

  return Response.json(await scriptFor(user, step, await loadDashboard(user)));
}
