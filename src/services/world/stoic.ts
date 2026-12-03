import "server-only";
import { getJson } from "@/services/http";

export interface RawQuote {
  text: string;
  author: string;
}

/** Frases de estoicos, em inglês (stoic-quotes.com, sem chave). */
export async function fetchStoicQuotes(count = 10): Promise<RawQuote[]> {
  const data = await getJson<unknown>(`https://www.stoic-quotes.com/api/quotes?num=${count}`);
  if (!Array.isArray(data)) throw new Error("resposta inesperada das frases estoicas");
  return data.filter((q): q is RawQuote => typeof q?.text === "string" && typeof q?.author === "string");
}
