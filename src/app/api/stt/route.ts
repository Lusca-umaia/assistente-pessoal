import { getCurrentUser } from "@/lib/session";
import { isParakeetInstalled, transcribe, warmParakeet } from "@/services/voice/parakeet";

/** Uns 30 segundos a 48 kHz, em 16 bits. */
const MAX_BYTES = 3_000_000;

/**
 * Áudio do microfone (16 bits, um canal) em texto, neste computador.
 * Sem áudio, só deixa o modelo carregado.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });
  if (!isParakeetInstalled()) return new Response("O reconhecimento deste computador não está instalado.", { status: 503 });

  if (Number(request.headers.get("content-length")) > MAX_BYTES) return new Response("Áudio longo demais.", { status: 413 });
  const audio = Buffer.from(await request.arrayBuffer());
  if (audio.length > MAX_BYTES) return new Response("Áudio longo demais.", { status: 413 });

  try {
    if (audio.length === 0) {
      await warmParakeet();
      return new Response(null, { status: 204 });
    }
    const rate = Number(request.headers.get("x-sample-rate"));
    if (!Number.isInteger(rate) || rate < 8000 || rate > 48_000) return new Response("Áudio inválido.", { status: 400 });
    return Response.json({ text: await transcribe(audio, rate, { signal: request.signal, partial: request.headers.has("x-partial") }) });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.warn("[escuta]", error);
    return new Response("O reconhecimento deste computador falhou.", { status: 500 });
  }
}
