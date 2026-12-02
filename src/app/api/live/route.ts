import { getCurrentUser } from "@/lib/session";
import { getGeminiKey } from "@/services/ai/model";
import { loadDashboard } from "@/services/dashboard/load";
import { getSettings } from "@/services/integrations/settings";
import { createLiveToken, liveInstructions } from "@/services/jarvis/live";
import { LIVE_MODEL } from "@/services/jarvis/live-protocol";

/** Abre uma conversa ao vivo: token de uso único e as instruções do Jarvis para hoje. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const saved = await getGeminiKey(user.id);
  if (!saved) return new Response("A conversa ao vivo usa o Gemini: coloque a chave em Ajustes, Inteligência.", { status: 503 });

  try {
    const [token, data, settings] = await Promise.all([createLiveToken(saved.key, request.signal), loadDashboard(user), getSettings(user.id)]);
    const seesPrivate = settings.ai.allowPrivate;
    return Response.json({ token, model: LIVE_MODEL, instructions: liveInstructions(user, data, seesPrivate), seesPrivate }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.warn("[ao vivo]", error);
    return new Response(error instanceof Error ? error.message : "Não foi possível abrir a conversa ao vivo.", { status: 502 });
  }
}
