import { getCurrentUser } from "@/lib/session";
import { loadDashboard } from "@/lib/dashboard/load";
import { scriptFor } from "@/lib/jarvis/script";
import { trustedOrder } from "@/lib/jarvis/order";
import { isStepId } from "@/lib/jarvis/steps";

/** Fala de um passo da apresentação, escrita pela IA. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const { step, order } = (await request.json().catch(() => ({}))) as { step?: unknown; order?: unknown };
  if (!isStepId(step)) return new Response("Passo desconhecido.", { status: 400 });

  const data = await loadDashboard(user);
  const now = new Date();
  // A ordem é a que a tela está seguindo; se não bater com os passos de agora, vale a do servidor.
  return Response.json(await scriptFor(user, step, data, now, trustedOrder(data, now, order)));
}
