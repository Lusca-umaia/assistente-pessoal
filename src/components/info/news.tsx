"use client";

import { Section } from "@/components/section";
import { useDashboard } from "@/context/dashboard-context";
import { cn } from "@/utils/cn";
import type { NewsCard, NewsTopic } from "@/@types/dashboard";
import { shortExcerpt } from "@/lib/jarvis/facts";
import { TOPIC_LABELS } from "@/lib/news/topics";

function Story({ news, summary }: { news: NewsCard; summary: string }) {
  return (
    <li>
      <a href={news.link} target="_blank" rel="noreferrer" className="group flex gap-4">
        {news.image && (
          // eslint-disable-next-line @next/next/no-img-element -- imagens de vários sites de notícia
          <img src={news.image} alt="" decoding="async" referrerPolicy="no-referrer" className="aspect-square size-20 shrink-0 rounded-md bg-raise object-cover" />
        )}
        <span className="min-w-0">
          <span className="block text-[15px] leading-5 font-medium text-ink group-hover:underline group-hover:underline-offset-4">{news.title}</span>
          <span className="mt-1.5 line-clamp-3 block text-sm leading-5 text-ink-2">{summary}</span>
          <span className="mt-1.5 block text-sm text-ink-3">{news.source}</span>
        </span>
      </a>
    </li>
  );
}

/** A notícia em tamanho de palco, enquanto o Jarvis fala dela. */
function Headline({ news, summary }: { news: NewsCard; summary: string }) {
  return (
    <li>
      <a href={news.link} target="_blank" rel="noreferrer" className="group block">
        {news.image && (
          // eslint-disable-next-line @next/next/no-img-element -- imagens de vários sites de notícia
          <img src={news.image} alt="" decoding="async" referrerPolicy="no-referrer" className="mb-5 aspect-video max-h-[38svh] w-full rounded-lg bg-raise object-cover" />
        )}
        <span className="wide block text-2xl leading-tight text-balance group-hover:underline group-hover:decoration-2 group-hover:underline-offset-[6px] sm:text-[1.75rem]">
          {news.title}
        </span>
        <span className="mt-3 line-clamp-4 block max-w-prose text-lg leading-7 text-ink-2">{summary}</span>
        <span className="mt-3 block text-[15px] text-ink-3">{news.source}</span>
      </a>
    </li>
  );
}

/** Na apresentação, a notícia da vez ocupa a tela: a mais relevante de cada tema, uma depois da outra, sem o nome do tema. */
function Stage({ topic, summaries }: { topic: NewsTopic; summaries: Record<string, string> }) {
  const { data } = useDashboard();
  const story = data.news.find((n) => n.topic === topic);
  if (!story) return null;
  return (
    <section aria-label="Notícia" className="py-2">
      <ul key={story.id} className="appear max-w-4xl">
        <Headline news={story} summary={summaries[story.id] ?? shortExcerpt(story.excerpt)} />
      </ul>
    </section>
  );
}

/**
 * Notícias por tema. Na apresentação, a notícia de que o Jarvis está falando ocupa a tela;
 * depois o noticiário volta ao tamanho de sempre.
 */
export function News({ topics, active, summaries }: { topics: NewsTopic[]; active: NewsTopic | null; summaries: Record<string, string> }) {
  const { data } = useDashboard();
  if (active) return <Stage topic={active} summaries={summaries} />;
  return (
    <div className={cn("grid gap-x-14 gap-y-10", topics.length > 1 && "lg:grid-cols-2")}>
      {topics.map((topic) => (
        <Section key={topic} title={TOPIC_LABELS[topic]}>
          <ul className="space-y-6">
            {data.news
              .filter((n) => n.topic === topic)
              .map((n) => (
                <Story key={n.id} news={n} summary={summaries[n.id] ?? shortExcerpt(n.excerpt)} />
              ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}
