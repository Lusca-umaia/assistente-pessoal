import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { getSettings, setVoice } from "@/services/integrations/settings";
import { getGeminiKey } from "@/services/ai/model";
import { unloadLocal } from "@/services/ai/ollama";
import { ADVANCED, needsGpu, VOICES } from "@/services/voice/catalog";
import { chatterboxSupported, stopChatterbox, warmChatterbox } from "@/services/voice/chatterbox";
import { installJob, removeChatterbox, startInstall } from "@/services/voice/install";
import { installedVoices, isVoiceInstalled, resolveVoice } from "@/services/voice/voices";

export interface VoiceView {
  id: string;
  name: string;
  description: string;
  sizeMb: number;
  license: string;
  installed: boolean;
  active: boolean;
  /** Ocupa a placa de vídeo e deixa a IA deste computador de fora. */
  advanced: boolean;
  /** De 0 a 1 enquanto baixa; null quando não está baixando. */
  progress: number | null;
  error: string | null;
}

async function list(userId: number): Promise<VoiceView[]> {
  const active = resolveVoice((await getSettings(userId)).voice);
  return [...VOICES, ...(chatterboxSupported() ? [ADVANCED] : [])].map((v) => {
    const job = installJob(v.id);
    return {
      ...v,
      installed: isVoiceInstalled(v.id),
      active: v.id === active,
      advanced: needsGpu(v.id),
      progress: job?.running ? job.progress : null,
      error: job?.error ?? null,
    };
  });
}

/** Vozes em português: instaladas, baixando e em uso. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });
  return Response.json(await list(user.id));
}

const bodySchema = z.object({
  voice: z.string().refine((id) => VOICES.some((v) => v.id === id) || (id === ADVANCED.id && chatterboxSupported()) || installedVoices().includes(id)),
  action: z.enum(["install", "use", "remove"]),
});

/** A voz avançada toma o lugar da IA deste computador: sem o Gemini, o Jarvis ficaria sem nenhuma. */
async function switchToAdvanced(userId: number) {
  const { ai } = await getSettings(userId);
  if (ai.provider !== "gemini" || !ai.geminiModel || !(await getGeminiKey(userId))) {
    return "Esta voz ocupa a placa de vídeo e desliga a IA deste computador. Antes, escolha o Gemini em Inteligência.";
  }
  await setVoice(userId, ADVANCED.id);
  await unloadLocal();
  void warmChatterbox().catch((error) => console.warn("[voz]", error));
  return null;
}

/** Baixa uma voz do catálogo, passa a usá-la ou apaga a avançada. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response("Pedido inválido.", { status: 400 });

  const { voice, action } = body.data;
  const inUse = resolveVoice((await getSettings(user.id)).voice) === voice;
  if (action === "install") startInstall(voice);
  else if (action === "remove") {
    if (!needsGpu(voice)) return new Response("Pedido inválido.", { status: 400 });
    if (inUse) return new Response("Escolha outra voz antes de apagar esta.", { status: 409 });
    await removeChatterbox();
  } else if (!isVoiceInstalled(voice)) return new Response("Essa voz ainda não foi baixada.", { status: 409 });
  else if (needsGpu(voice)) {
    const problem = await switchToAdvanced(user.id);
    if (problem) return new Response(problem, { status: 409 });
  } else {
    await setVoice(user.id, voice);
    stopChatterbox();
  }

  return Response.json(await list(user.id));
}
