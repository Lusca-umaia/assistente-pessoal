"use client";

import {
  CloudDrizzleIcon,
  CloudFogIcon,
  CloudIcon,
  CloudLightningIcon,
  CloudMoonIcon,
  CloudRainIcon,
  CloudSnowIcon,
  CloudSunIcon,
  DropletsIcon,
  MoonIcon,
  SunIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  VideoIcon,
  WindIcon,
} from "lucide-react";
import { SuggestionContent } from "@/components/suggestion-content";
import { cn } from "@/lib/utils";
import { useDashboard } from "../../context";
import type { NewsCard, NewsTopic, PersonalTask, WeekDay } from "../../types";
import { TOPIC_LABELS } from "@/services/news/topics";
import { HudButton, HudPanel } from "./hud";
import { TaskRow } from "./task-row";

// --- Clima -------------------------------------------------------------------

export function WeatherIcon({ code, isDay = true, className }: { code: number; isDay?: boolean; className?: string }) {
  const Icon =
    code === 0 || code === 1
      ? isDay
        ? SunIcon
        : MoonIcon
      : code === 2
        ? isDay
          ? CloudSunIcon
          : CloudMoonIcon
        : code === 3
          ? CloudIcon
          : code <= 48
            ? CloudFogIcon
            : code <= 57
              ? CloudDrizzleIcon
              : code <= 67 || (code >= 80 && code <= 82)
                ? CloudRainIcon
                : code <= 86
                  ? CloudSnowIcon
                  : CloudLightningIcon;
  return <Icon className={className} aria-hidden />;
}

export function WeatherPanel() {
  const { data } = useDashboard();
  const w = data.weather;

  return (
    <HudPanel label="Clima" code={w ? w.city.toUpperCase() : "OFFLINE"} className="@container">
      {!w ? (
        <p className="text-sm text-gray-500">Sem dados de clima agora. Confira a cidade em Integrações.</p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <WeatherIcon code={w.code} isDay={w.isDay} className="size-11 text-hud-gold drop-shadow-[0_0_10px_rgba(255,193,77,.45)]" />
            <div>
              <p className="font-display text-4xl font-semibold text-gray-900 tabular-nums">
                {w.temperature}
                <span className="text-xl text-gray-500">°C</span>
              </p>
              <p className="text-sm text-gray-600 first-letter:uppercase">{w.description}</p>
            </div>
            <dl className="ml-auto space-y-1 text-right text-xs text-gray-500 tabular-nums">
              <div>
                <dt className="sr-only">Máxima e mínima</dt>
                <dd>
                  <span className="text-hud-gold">↑{w.today.max}°</span> <span className="text-hud-cyan">↓{w.today.min}°</span>
                </dd>
              </div>
              <div className="flex items-center justify-end gap-1">
                <DropletsIcon className="size-3" /> {w.today.rainChance}% · {w.humidity}% UR
              </div>
              <div className="flex items-center justify-end gap-1">
                <WindIcon className="size-3" /> {w.wind} km/h · sensação {w.feelsLike}°
              </div>
            </dl>
          </div>

          {/* Semana, quando há largura para ela */}
          <ol className="hidden grid-cols-7 gap-1 border-t border-hud-cyan/10 pt-4 @xs:grid @2xl:gap-3">
            {data.week.map((d) => (
              <li key={d.date} className="flex flex-col items-center gap-1 text-xs text-gray-500 tabular-nums">
                <span className={cn("first-letter:uppercase", d.isToday && "text-hud-cyan")}>{d.weekday}</span>
                {d.weather && (
                  <>
                    <WeatherIcon code={d.weather.code} className="size-6 text-hud-gold" />
                    <span className="text-sm text-gray-800 @max-md:text-xs">
                      {d.weather.max}° <span className="text-gray-500 @max-md:hidden">{d.weather.min}°</span>
                    </span>
                    <span>{d.weather.rainChance}%</span>
                  </>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </HudPanel>
  );
}

// --- Cotações ------------------------------------------------------------------

const brl = (value: number, digits = 2) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: digits, minimumFractionDigits: digits });

export function MarketsPanel() {
  const { data } = useDashboard();
  const quotes = data.quotes;

  return (
    <HudPanel label="Mercado" code="BRL" className="@container">
      {!quotes?.length ? (
        <p className="text-sm text-gray-500">Cotações indisponíveis no momento.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 @xs:grid-cols-3 @xs:gap-3">
          {quotes.map((q) => {
            const up = (q.changePct ?? 0) >= 0;
            return (
              <li key={q.code} className="min-w-0">
                <p className="font-display text-[11px] tracking-[0.2em] text-gray-500">{q.code}</p>
                <p className="truncate font-display text-lg font-semibold text-gray-900 tabular-nums" title={q.label}>
                  {q.code === "BTC"
                    ? q.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 0 })
                    : brl(q.value)}
                </p>
                {q.changePct != null && (
                  <p className={cn("flex items-center gap-1 text-xs tabular-nums", up ? "text-hud-green" : "text-hud-red")}>
                    {up ? <TrendingUpIcon className="size-3" /> : <TrendingDownIcon className="size-3" />}
                    {up ? "+" : ""}
                    {q.changePct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </HudPanel>
  );
}

// --- Tarefas -----------------------------------------------------------------------

function TaskGroup({ title, tone, tasks }: { title: string; tone?: "red" | "cyan"; tasks: PersonalTask[] }) {
  const { data } = useDashboard();
  if (tasks.length === 0) return null;
  return (
    <div>
      <p
        className={cn(
          "mb-1 flex items-center gap-2 font-display text-[11px] font-semibold tracking-[0.2em] uppercase",
          tone === "red" ? "text-hud-red" : "text-gray-500",
        )}
      >
        {title}
        <span className="font-mono tracking-normal opacity-70">[{String(tasks.length).padStart(2, "0")}]</span>
      </p>
      <ul className="divide-y divide-hud-cyan/[0.07]">
        {tasks.map((t) => (
          <TaskRow key={t.key} task={t} today={data.today} />
        ))}
      </ul>
    </div>
  );
}

/** Tarefas atrasadas e de hoje, com o progresso do dia. */
export function MissionsPanel() {
  const { data } = useDashboard();
  const { today, overdue } = data.tasks;
  const openToday = today.filter((t) => !t.done).length;
  const total = today.length;
  const progress = total ? Math.round(((total - openToday) / total) * 100) : 0;

  return (
    <HudPanel label="Tarefas de hoje" code={`${String(openToday).padStart(2, "0")}/${String(total).padStart(2, "0")}`}>
      {total > 0 && (
        <div className="mb-4">
          <div className="flex justify-between text-[11px] text-gray-500">
            <span>Progresso do dia</span>
            <span className="font-mono text-hud-cyan">{progress}%</span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-hud-cyan/10">
            <div
              className="h-full rounded-full bg-hud-cyan shadow-[0_0_10px_var(--color-hud-cyan)] transition-all duration-700"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      <div className="space-y-5">
        <TaskGroup title="Atrasadas" tone="red" tasks={overdue} />
        <TaskGroup title="Hoje" tasks={today} />
        {overdue.length + today.length === 0 && <p className="py-6 text-center text-sm text-gray-500">Nada planejado para hoje.</p>}
      </div>
    </HudPanel>
  );
}

// --- Semana ------------------------------------------------------------------------

function WeekCell({ tasks, weather, weekday, dayOfMonth, isToday }: WeekDay) {
  const open = tasks.filter((t) => !t.done);

  return (
    <li
      className={cn(
        "flex min-w-0 flex-col rounded-sm border p-2.5",
        isToday ? "border-hud-cyan/50 bg-hud-cyan/[0.06] shadow-[inset_0_0_24px_-12px_var(--color-hud-cyan)]" : "border-hud-cyan/10",
      )}
    >
      <div className="flex items-baseline justify-between">
        <span className={cn("font-display text-[11px] tracking-[0.2em] uppercase", isToday ? "text-hud-cyan" : "text-gray-500")}>
          {weekday}
        </span>
        <span className="font-display text-lg font-semibold text-gray-900 tabular-nums">{dayOfMonth}</span>
      </div>
      {weather && (
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500 tabular-nums">
          <WeatherIcon code={weather.code} className="size-3 text-hud-gold/80" />
          {weather.max}°/{weather.min}°
          {weather.rainChance >= 50 && <span className="text-hud-cyan">· {weather.rainChance}%</span>}
        </p>
      )}
      <ul className="mt-2 space-y-1">
        {open.slice(0, 4).map((t) => (
          <li key={t.key} className="truncate text-[11px] leading-4 text-gray-700" title={t.title}>
            {t.title}
          </li>
        ))}
        {open.length > 4 && <li className="text-[11px] text-gray-500">+{open.length - 4}</li>}
      </ul>
      {open.length === 0 && <p className="mt-2 text-[11px] text-gray-400">livre</p>}
    </li>
  );
}

export function WeekPanel() {
  const { data } = useDashboard();
  const total = data.week.reduce((n, d) => n + d.tasks.filter((t) => !t.done).length, 0);

  return (
    <HudPanel label="Semana" code={`${total} PLANEJADAS`}>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {data.week.map((d) => (
          <WeekCell key={d.date} {...d} />
        ))}
      </ol>
    </HudPanel>
  );
}

// --- Agenda ------------------------------------------------------------------------

export function AgendaPanel() {
  const { data } = useDashboard();
  const conflicts = new Set(data.conflictIds);

  return (
    <HudPanel label="Agenda" code={`${data.agenda.length} EVENTOS`}>
      {data.agenda.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhum compromisso hoje.</p>
      ) : (
        <ol className="relative space-y-3 border-l border-hud-cyan/15 pl-4">
          {data.agenda.map((m) => (
            <li key={m.id} className={cn("relative", m.ended && "opacity-45")}>
              <span
                className={cn(
                  "absolute top-1.5 -left-[19.5px] size-2 rounded-full border",
                  m.ended ? "border-gray-400 bg-black" : "border-hud-cyan bg-hud-cyan shadow-[0_0_8px_var(--color-hud-cyan)]",
                )}
              />
              <p className="font-mono text-[11px] text-hud-cyan/80">{m.time}</p>
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-sm text-gray-800">{m.title}</p>
                {conflicts.has(m.id) && <span className="text-[10px] tracking-wider text-hud-gold uppercase">conflito</span>}
                {m.meetLink && !m.ended && (
                  <a href={m.meetLink} target="_blank" rel="noreferrer" title="Entrar no Meet" className="text-gray-500 hover:text-hud-cyan">
                    <VideoIcon className="size-4" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </HudPanel>
  );
}

// --- Áreas e backlog ----------------------------------------------------------------

function NewsCardItem({ news, summary }: { news: NewsCard; summary: string }) {
  return (
    <a
      href={news.link}
      target="_blank"
      rel="noreferrer"
      className="group grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/60"
    >
      <span className="relative block aspect-[4/3] self-start overflow-hidden rounded-sm bg-gray-100">
        {news.image && (
          // eslint-disable-next-line @next/next/no-img-element -- imagens de vários sites de notícia
          <img
            src={news.image}
            alt=""
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            className="size-full object-cover opacity-85 transition duration-500 group-hover:scale-105 group-hover:opacity-100"
          />
        )}
      </span>
      <span className="min-w-0">
        <span className="line-clamp-3 text-sm leading-5 font-semibold text-gray-900 group-hover:text-hud-cyan">{news.title}</span>
        <span className="mt-1 line-clamp-3 block text-xs leading-[1.15rem] text-gray-600">{summary}</span>
        <span className="mt-1 block text-[11px] text-gray-500">{news.source}</span>
      </span>
    </a>
  );
}

/** Noticiário por tema; cada tema entra quando o Jarvis chega nele. */
export function NewsPanel({
  topics,
  active,
}: {
  topics: NewsTopic[];
  active: NewsTopic | null;
}) {
  const { data } = useDashboard();

  return (
    <HudPanel label="Notícias" code={`${topics.length} TEMAS`} className="@container">
      <div className={cn("grid gap-x-8 gap-y-6", topics.length > 1 && "@3xl:grid-cols-2")}>
        {topics.map((topic) => (
          <section
            key={topic}
            className={cn("jarvis-enter transition-opacity duration-500", active && active !== topic && "opacity-45")}
          >
            <h3 className={cn("mb-3 font-display text-base font-semibold", active === topic ? "text-hud-cyan" : "text-gray-700")}>
              {TOPIC_LABELS[topic]}
            </h3>
            <div className="grid gap-4">
              {data.news
                .filter((n) => n.topic === topic)
                .map((n) => (
                  <NewsCardItem key={n.id} news={n} summary={shortText(n.excerpt)} />
                ))}
            </div>
          </section>
        ))}
      </div>
    </HudPanel>
  );
}

const shortText = (text: string, max = 130) => (text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, "")}…`);

/** Mensagem que encerra o briefing. */
export function MotivationPanel({ lines }: { lines: string[] }) {
  return (
    <div className="hud-panel px-6 py-8 text-center">
      <p className="mx-auto max-w-3xl font-display text-xl leading-8 font-medium text-balance text-gray-900 sm:text-2xl sm:leading-9">
        {lines.length ? lines.join(" ") : "Um passo de cada vez."}
      </p>
    </div>
  );
}

// --- IA, observações e histórico -----------------------------------------------------

export function SuggestionPanel() {
  const { data, isSyncing } = useDashboard();
  const s = data.suggestion;

  return (
    <HudPanel label="Sugestão do dia" code={s ? s.model.toUpperCase() : undefined}>
      {s ? (
        <SuggestionContent suggestion={s.content} />
      ) : (
        <p className="text-sm text-gray-500">
          {isSyncing
            ? "Processando agenda, reuniões e tarefas…"
            : 'Ainda não há sugestão para hoje. Clique em "Atualizar", no topo, para a IA montar o seu dia.'}
        </p>
      )}
    </HudPanel>
  );
}

export function NotesPanel() {
  const { note, setNote, noteSaved, saveNote, isSavingNote, isSyncing } = useDashboard();

  return (
    <HudPanel label="Observações do dia">
      <textarea
        rows={4}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ex.: priorizar a entrega do relatório; sair às 17h…"
        maxLength={5000}
        aria-label="Observações do dia"
        className="w-full resize-y rounded-sm border border-hud-cyan/15 bg-black px-3 py-2 text-sm text-gray-800 placeholder:text-gray-400 focus:border-hud-cyan/50 focus:outline-none"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <HudButton disabled={noteSaved || isSavingNote} onClick={() => saveNote()}>
          Salvar
        </HudButton>
        <HudButton variant="primary" disabled={isSavingNote || isSyncing} onClick={() => saveNote({ andSync: true })}>
          Salvar e atualizar a sugestão
        </HudButton>
      </div>
    </HudPanel>
  );
}
