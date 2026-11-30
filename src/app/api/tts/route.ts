import { getCurrentUser } from "@/lib/session";
import { getSettings } from "@/services/integrations/settings";
import { installedVoices, resolveVoice, synthesize } from "@/services/voice/piper";

/**
 * Converte uma frase em áudio (.wav) com a voz local do Jarvis.
 * Sem `voice`, usa a escolhida pelo usuário; com `voice`, é uma amostra.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const settings = await getSettings(user.id);
  if (!settings.enabled.voz) return new Response("Voz local desconectada.", { status: 503 });

  const { text, voice: sample } = (await request.json().catch(() => ({}))) as { text?: unknown; voice?: unknown };
  if (typeof text !== "string" || !text.trim()) return new Response("Texto vazio.", { status: 400 });

  const voice = sample === undefined ? resolveVoice(settings.voice) : installedVoices().find((v) => v === sample);
  if (!voice) return new Response("Voz local não instalada. Baixe uma em Integrações.", { status: 503 });

  try {
    const wav = await synthesize(voice, text);
    return new Response(new Uint8Array(wav), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
    });
  } catch (error) {
    return new Response(error instanceof Error ? error.message : "Falha na síntese de voz.", { status: 500 });
  }
}
