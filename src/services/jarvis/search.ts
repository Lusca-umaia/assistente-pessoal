import { getJson, getText } from "@/lib/memo";
import { decodeEntities, parseRss, toPlainText } from "@/services/news/rss";

/** Trecho encontrado para responder uma pergunta. */
export interface Finding {
  title: string;
  url: string;
  source: string;
  text: string;
}

const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; JarvisAssistente/1.0)" };

/** Notícias recentes sobre um assunto (Google Notícias, RSS público). */
export async function searchNews(query: string, max = 6): Promise<Finding[]> {
  const params = new URLSearchParams({ q: `${query} when:14d`, hl: "pt-BR", gl: "BR", ceid: "BR:pt-419" });
  const items = parseRss(await getText(`https://news.google.com/rss/search?${params}`, 7000));

  return items.slice(0, max).map((item) => {
    // O título vem como "Manchete - Veículo".
    const split = item.title.lastIndexOf(" - ");
    const when = item.publishedAt ? new Date(item.publishedAt).toLocaleDateString("pt-BR") : "";
    return {
      title: split > 0 ? item.title.slice(0, split) : item.title,
      source: split > 0 ? item.title.slice(split + 3) : "Google Notícias",
      url: item.link,
      text: when && `Publicada em ${when}.`,
    };
  });
}

interface WikiSearch {
  query?: { pages?: Record<string, { title: string; extract?: string; fullurl?: string; index?: number }> };
}

/** Verbetes da Wikipédia em português. */
export async function searchWikipedia(query: string, max = 3): Promise<Finding[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: query,
    gsrlimit: String(max),
    prop: "extracts|info",
    inprop: "url",
    exintro: "1",
    explaintext: "1",
    exchars: "1200",
    exlimit: String(max),
  });
  const data = await getJson<WikiSearch>(`https://pt.wikipedia.org/w/api.php?${params}`, 7000);

  return Object.values(data.query?.pages ?? {})
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .filter((p) => p.extract && p.fullurl)
    .map((p) => ({ title: p.title, url: p.fullurl!, source: "Wikipédia", text: p.extract!.replace(/\s+/g, " ").trim() }));
}

/** Texto de uma matéria, para o Jarvis contar mais sobre uma notícia da tela. */
export async function getArticleText(url: string, maxChars = 3500): Promise<string> {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status} em ${new URL(url).host}`);
  const html = (await response.text()).replace(/<(script|style|nav|aside|footer|header|form)[\s\S]*?<\/\1>/gi, " ");

  const paragraphs = [...html.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)]
    .map((m) => toPlainText(m[1]))
    .filter((p) => p.length > 60);
  return decodeEntities(paragraphs.join("\n")).slice(0, maxChars);
}
