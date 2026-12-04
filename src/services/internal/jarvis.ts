import type { EmailDigest } from "@/lib/jarvis/emails";
import type { LiveFunction } from "@/lib/jarvis/live-protocol";
import type { StepId, StepScript } from "@/lib/jarvis/steps";
import { apiInternal } from "@/services/api-internal";

/** A triagem dos e-mails não lidos. Null sem IA ou sem Gmail. */
export async function getEmailDigest() {
  const { data } = await apiInternal.get<EmailDigest | null>("/jarvis/emails");
  return data;
}

/** A fala de uma seção da apresentação. `order`: a ordem em que a tela apresenta, para a fala ligar as partes certas. */
export async function getStepScript(step: StepId, order: StepId[]) {
  const { data } = await apiInternal.post<StepScript>("/jarvis/script", { step, order });
  return data;
}

/** A resposta da conversa, em stream: um JSON por linha. O adaptador fetch é o que permite ler aos poucos. */
export async function chatStream(messages: { role: string; content: string; private?: boolean }[], signal: AbortSignal) {
  const { data } = await apiInternal.post<ReadableStream<Uint8Array<ArrayBuffer>>>("/jarvis/chat", { messages }, { responseType: "stream", adapter: "fetch", signal });
  return data;
}

/** Abre a conversa ao vivo: token de uso único e instruções do dia. */
export async function openLive(signal: AbortSignal) {
  const { data } = await apiInternal.post<{ token: string; model: string; instructions: string; tools: LiveFunction[]; seesPrivate: boolean }>("/live", undefined, { signal });
  return data;
}
