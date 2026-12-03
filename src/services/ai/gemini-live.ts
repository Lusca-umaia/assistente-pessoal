import "server-only";
import axios from "axios";
import { env } from "@/lib/env";

/**
 * Conversa ao vivo com o Gemini 3.8 Live: o Jarvis fala com a voz do Gemini e ouve o tempo
 * todo, para a pessoa interromper quando quiser. O áudio vai direto do navegador ao Google,
 * com um token de uso único criado aqui; a chave nunca sai do servidor.
 */

/** Um token vale para abrir uma conversa, e a conversa dura até 30 minutos. */
export async function createLiveToken(apiKey: string, signal?: AbortSignal) {
  const now = Date.now();
  try {
    const { data } = await axios.post<{ name?: string }>(
      `${env.gemini.baseUrl}/v1beta/auth_tokens`,
      { uses: 1, expireTime: new Date(now + 30 * 60_000).toISOString(), newSessionExpireTime: new Date(now + 60_000).toISOString() },
      { headers: { "x-goog-api-key": apiKey }, signal },
    );
    if (!data.name) throw new Error("O Gemini não devolveu o token da conversa.");
    return data.name;
  } catch (error) {
    if (!axios.isAxiosError(error) || !error.response) throw error;
    const { status, data } = error.response;
    const detail = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(status === 400 || status === 403 ? "A chave do Gemini não abre a conversa ao vivo." : detail || `O Gemini respondeu ${status}.`);
  }
}
