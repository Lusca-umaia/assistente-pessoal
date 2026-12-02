"use client";

import { Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { cn } from "@/lib/utils";
import type { NewsCard, NewsTopic } from "@/services/dashboard/types";
import { shortExcerpt } from "@/services/jarvis/facts";
import { NEWS_TOPICS, TOPIC_LABELS } from "@/services/news/topics";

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

/** O noticiário em destaque: o tema da vez grande, e a lista dos temas para saber onde está. */
function Stage({ topic, summaries }: { topic: NewsTopic; summaries: Record<string, string> }) {
  const { data } = useDashboard();
  const topics = NEWS_TOPICS.filter((t) => data.news.some((n) => n.topic === t));
  const at = topics.indexOf(topic);
  const stories = data.news.filter((n) => n.topic === topic);

  return (
    <section aria-label="Notícias" className="py-2">
      <ol aria-label="Temas" className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
        {topics.map((t, i) => (
          <li key={t} aria-current={t === topic ? "step" : undefined} className={cn("transition-colors duration-500", t === topic ? "text-ink" : i < at ? "text-ink-3" : "text-ink-3/50")}>
            {TOPIC_LABELS[t]}
          </li>
        ))}
      </ol>
      <div key={topic} className="appear">
        <h2 className="wide mt-6 mb-8 text-4xl leading-none sm:text-5xl">{TOPIC_LABELS[topic]}</h2>
        <ul className={cn("grid gap-x-12 gap-y-12", stories.length > 1 && "md:grid-cols-2")}>
          {stories.map((n) => (
            <Headline key={n.id} news={n} summary={summaries[n.id] ?? shortExcerpt(n.excerpt)} />
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * Notícias por tema. Na apresentação, o tema de que o Jarvis está falando ocupa a tela;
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
