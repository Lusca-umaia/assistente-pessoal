import type { ListenerView } from "@/app/api/stt/install/route";
import type { VoiceView } from "@/app/api/voices/route";
import { apiInternal } from "@/services/api-internal";

/** As vozes locais, com o andamento dos downloads. */
export async function getVoices() {
  const { data } = await apiInternal.get<VoiceView[]>("/voices");
  return data;
}

/** Baixa, escolhe ou remove uma voz. Devolve a lista atualizada. */
export async function changeVoice(voice: string, action: "install" | "use" | "remove") {
  const { data } = await apiInternal.post<VoiceView[]>("/voices", { voice, action });
  return data;
}

/** Fala sintetizada na voz local, como áudio para o Web Audio. */
export async function synthesize(body: { text: string; voice?: string; speed: number }, signal?: AbortSignal) {
  const { data } = await apiInternal.post<ArrayBuffer>("/tts", body, { responseType: "arraybuffer", signal });
  return data;
}

/** O reconhecimento de fala deste computador: instalado, baixando ou indisponível. */
export async function getListener() {
  const { data } = await apiInternal.get<ListenerView>("/stt/install");
  return data;
}

/** Começa a baixar o reconhecimento de fala. */
export async function installListener() {
  const { data } = await apiInternal.post<ListenerView>("/stt/install");
  return data;
}

/** Texto de um trecho de fala (PCM de 16 bits). */
export async function transcribe(audio: Int16Array, rate: number, partial: boolean, signal: AbortSignal) {
  const { data } = await apiInternal.post<{ text: string }>("/stt", audio.buffer, {
    headers: { "Content-Type": "application/octet-stream", "x-sample-rate": String(rate), ...(partial && { "x-partial": "1" }) },
    signal,
  });
  return data.text;
}

/** Deixa o modelo de escuta carregado, para a primeira frase não esperar. */
export const warmListener = () => void apiInternal.post("/stt").catch(() => {});
