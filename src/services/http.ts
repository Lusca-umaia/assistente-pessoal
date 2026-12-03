import "server-only";
import axios from "axios";

/**
 * Cliente para as APIs públicas sem chave (Open-Meteo, AwesomeAPI, RSS,
 * Wikipédia, páginas de notícia). Cada API com chave tem o seu, na própria pasta.
 */
export const http = axios.create({
  timeout: 6000,
  headers: { "User-Agent": "Mozilla/5.0 (compatible; JarvisAssistente/1.0)" },
});

/** O erro do axios com o código e o site, em vez da mensagem genérica. */
http.interceptors.response.use(undefined, (error) => {
  if (axios.isAxiosError(error)) {
    const host = error.config?.url ? new URL(error.config.url).host : "?";
    return Promise.reject(new Error(error.response ? `${error.response.status} em ${host}` : `${error.code ?? "falha"} em ${host}`));
  }
  return Promise.reject(error);
});

/** GET de JSON com tempo limite. */
export async function getJson<T>(url: string, timeoutMs = 6000): Promise<T> {
  const { data } = await http.get<T>(url, { timeout: timeoutMs });
  return data;
}

/** GET de texto (RSS, HTML) com tempo limite. */
export async function getText(url: string, timeoutMs = 6000): Promise<string> {
  const { data } = await http.get<string>(url, { timeout: timeoutMs, responseType: "text" });
  return data;
}
