import { getCurrentUser } from "@/lib/session";
import { isPiperInstalled, piper } from "@/services/voice/piper";

/** Converte uma frase em áudio (.wav) com a voz local do Jarvis. */
export async function POST(request: Request) {
  if (!(await getCurrentUser())) return new Response("Não autenticado.", { status: 401 });
  if (!isPiperInstalled()) {
    return new Response("Voz local não instalada. Rode: npm run voice:install", { status: 503 });
  }

  const { text } = (await request.json().catch(() => ({}))) as { text?: unknown };
  if (typeof text !== "string" || !text.trim()) return new Response("Texto vazio.", { status: 400 });

  try {
    const wav = await piper.synthesize(text);
    return new Response(new Uint8Array(wav), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
    });
  } catch (error) {
    return new Response(error instanceof Error ? error.message : "Falha na síntese de voz.", { status: 500 });
  }
}
