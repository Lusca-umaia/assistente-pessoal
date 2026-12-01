"use client";

import { Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { cn } from "@/lib/utils";
import type { NewsCard, NewsTopic } from "@/services/dashboard/types";
import { shortExcerpt } from "@/services/jarvis/facts";
import { TOPIC_LABELS } from "@/services/news/topics";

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

/** Notícias por tema. Na apresentação, cada tema entra quando o Jarvis chega nele. */
export function News({ topics, active, summaries }: { topics: NewsTopic[]; active: NewsTopic | null; summaries: Record<string, string> }) {
  const { data } = useDashboard();
  return (
    <div className={cn("grid gap-x-14 gap-y-10", topics.length > 1 && "lg:grid-cols-2")}>
      {topics.map((topic) => (
        <Section key={topic} title={TOPIC_LABELS[topic]} className={cn("transition-opacity duration-500", active && active !== topic && "opacity-40")}>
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
