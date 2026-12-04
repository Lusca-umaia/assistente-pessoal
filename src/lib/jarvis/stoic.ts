import "server-only";
import { z } from "zod";
import { generateJson } from "@/lib/ai/llm";
import type { Model } from "@/lib/ai/model";
import { cachedQuery } from "@/lib/query-client";
import { fetchStoicQuotes } from "@/services/world/stoic";
import { pick } from "./story";
import type { StoicQuote } from "./steps";

/**
 * A frase que fecha a apresentação: uma por dia, de um estoico. Vem da
 * stoic-quotes.com e a IA traduz; sem uma das duas, vale uma destas.
 */
const RESERVE: StoicQuote[] = [
  { text: "Não é que tenhamos pouco tempo; é que perdemos muito dele.", author: "Sêneca" },
  { text: "Sofremos mais na imaginação do que na realidade.", author: "Sêneca" },
  { text: "Enquanto adiamos, a vida passa.", author: "Sêneca" },
  { text: "O que impede a ação faz a ação avançar. O que está no caminho se torna o caminho.", author: "Marco Aurélio" },
  { text: "A qualidade da sua vida depende da qualidade dos seus pensamentos.", author: "Marco Aurélio" },
  { text: "Não são as coisas que nos perturbam, mas o juízo que fazemos delas.", author: "Epicteto" },
  { text: "Diga a si mesmo, primeiro, o que você quer ser. Depois, faça o que precisa ser feito.", author: "Epicteto" },
  { text: "Ninguém é livre se não é senhor de si mesmo.", author: "Epicteto" },
];

const AUTHORS: Record<string, string> = {
  Seneca: "Sêneca",
  "Marcus Aurelius": "Marco Aurélio",
  Epictetus: "Epicteto",
  "Musonius Rufus": "Musônio Rufo",
  Zeno: "Zenão",
  Cleanthes: "Cleantes",
  Chrysippus: "Crisipo",
};

/** Curta o bastante para ser ouvida de uma vez. */
const MAX_WORDS = 24;
const words = (text: string) => text.trim().split(/\s+/).length;
/** Inglês que escapou da tradução. */
const ENGLISH = /\b(the|and|you|your|is|are|of|what|which|will|not)\b/i;

async function translate(model: Model, quote: StoicQuote): Promise<string | null> {
  const result = await generateJson(
    model,
    z.object({ frase: z.string() }),
    [
      {
        role: "system",
        content: "Você traduz frases de filósofos estoicos do inglês para o português do Brasil, com naturalidade e sem enfeitar. Não acrescente nada. Responda somente com um JSON com a chave \"frase\".",
      },
      { role: "user", content: quote.text },
    ],
    { kind: "extrair", background: true },
  );
  const text = result.frase.trim().replace(/^["“”']+|["“”']+$/g, "");
  const size = words(text);
  const ok = size >= Math.max(3, words(quote.text) * 0.5) && size <= words(quote.text) * 2 && !ENGLISH.test(text);
  return ok ? text : null;
}

/** A frase do dia. `model`: quem traduz; sem ele, vale a reserva. */
export async function stoicQuote(today: string, model: Model | null): Promise<StoicQuote> {
  const reserve = () => RESERVE.find((q) => q.text === pick(RESERVE.map((r) => r.text), today, "estoico"))!;
  if (!model) return reserve();
  const found = await cachedQuery(["estoico", today, model.name], 24 * 60 * 60_000, async () => {
    const quotes = (await fetchStoicQuotes()).filter((q) => words(q.text) <= MAX_WORDS && AUTHORS[q.author]);
    if (quotes.length === 0) return null;
    const chosen = quotes[0];
    const text = await translate(model, chosen);
    return text ? { text, author: AUTHORS[chosen.author] } : null;
  }).catch(() => null);
  return found ?? reserve();
}
