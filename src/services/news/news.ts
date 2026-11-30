import { getText, memo } from "@/lib/memo";
import { type FeedItem, parseRss } from "./rss";

export const NEWS_TOPICS = ["tecnologia", "politica", "economia", "games"] as const;
export type NewsTopic = (typeof NEWS_TOPICS)[number];

export const TOPIC_LABELS: Record<NewsTopic, string> = {
  tecnologia: "Tecnologia",
  politica: "Política",
  economia: "Economia",
  games: "Games",
};

type SourcedItem = FeedItem & { source: string };

export interface NewsItem extends SourcedItem {
  id: string; // "tecnologia-0"
  topic: NewsTopic;
}

/** Fontes por tema: mais de uma, para a central não depender de um site só. */
const FEEDS: Record<NewsTopic, { source: string; url: string }[]> = {
  tecnologia: [
    { source: "g1", url: "https://g1.globo.com/rss/g1/tecnologia/" },
    { source: "TecMundo", url: "https://rss.tecmundo.com.br/feed" },
  ],
  politica: [
    { source: "g1", url: "https://g1.globo.com/rss/g1/politica/" },
    { source: "Agência Brasil", url: "https://agenciabrasil.ebc.com.br/rss/politica/feed.xml" },
  ],
  economia: [
    { source: "g1", url: "https://g1.globo.com/rss/g1/economia/" },
    { source: "Agência Brasil", url: "https://agenciabrasil.ebc.com.br/rss/economia/feed.xml" },
  ],
  games: [
    { source: "IGN Brasil", url: "https://br.ign.com/feed.xml" },
    { source: "Adrenaline", url: "https://www.adrenaline.com.br/feed/" },
  ],
};

const PER_TOPIC = 2;
/** Guarda reservas: a mesma notícia pode sair em dois temas. */
const POOL = 8;
const MAX_AGE_MS = 3 * 86_400_000;
/** Galerias e promoções não rendem um resumo. */
const SKIP = /\b(gallery|galeria|cupom|oferta|promo[çc][ãa]o|ao vivo|fotos)\b/i;
/** O Adrenaline cobre hardware também; para games, só o que fala de jogos. */
const GAMES_LINK = /adrenaline\.com\.br\/games\//i;

async function loadTopic(topic: NewsTopic): Promise<SourcedItem[]> {
  const feeds = await Promise.allSettled(
    FEEDS[topic].map(async ({ source, url }) => ({ source, items: parseRss(await getText(url, 7000)) })),
  );

  const perSource = feeds
    .filter((f) => f.status === "fulfilled")
    .map(({ value: { source, items } }) =>
      items
        .filter((i) => i.image && i.text.length > 60 && !SKIP.test(i.title))
        .filter((i) => source !== "Adrenaline" || GAMES_LINK.test(i.link))
        .filter((i) => !i.publishedAt || Date.now() - Date.parse(i.publishedAt) < MAX_AGE_MS)
        .map((i) => ({ ...i, source })),
    );
  if (perSource.length === 0) throw new Error(`sem resposta das fontes de ${topic}`);

  // Intercala as fontes: uma de cada, na ordem em que publicaram.
  const picked: SourcedItem[] = [];
  for (let i = 0; picked.length < POOL && i < 20; i++) {
    for (const items of perSource) {
      if (items[i] && picked.length < POOL) picked.push(items[i]);
    }
  }
  return picked;
}

/** Manchetes por tema, com imagem. Cache de 20 min por tema. */
export async function getNews(): Promise<NewsItem[]> {
  const topics = await Promise.all(NEWS_TOPICS.map((topic) => memo(`news:${topic}`, 20 * 60_000, () => loadTopic(topic))));

  const seen = new Set<string>();
  return NEWS_TOPICS.flatMap((topic, t) =>
    (topics[t] ?? [])
      .filter(({ title }) => !seen.has(title) && seen.add(title))
      .slice(0, PER_TOPIC)
      .map((item, i): NewsItem => ({ ...item, id: `${topic}-${i}`, topic })),
  );
}
