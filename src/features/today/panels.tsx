"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarPlusIcon,
  CloudDrizzleIcon,
  CloudFogIcon,
  CloudIcon,
  CloudLightningIcon,
  CloudMoonIcon,
  CloudRainIcon,
  CloudSnowIcon,
  CloudSunIcon,
  DropletsIcon,
  FlagIcon,
  MoonIcon,
  SunIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  VideoIcon,
  WindIcon,
} from "lucide-react";
import { SuggestionContent } from "@/components/suggestion-content";
import { unreadCount } from "@/lib/unread";
import { cn } from "@/lib/utils";
import { useDashboard } from "@/features/dashboard/context";
import type { EmailSummary, NewsCard, NewsTopic, PersonalTask, WeatherDay } from "@/services/dashboard/types";
import type { UsefulEmail } from "@/services/jarvis/emails";
import { TOPIC_LABELS } from "@/services/news/topics";
import { areaColor, AreaChip, HudButton, HudPanel } from "@/components/hud";
import { useProposalContext } from "@/features/tasks/proposal-context";
import { TaskRow } from "@/features/tasks/task-row";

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

function TaskGroup({ title, tone, tasks, overdue }: { title: string; tone?: "red" | "cyan"; tasks: PersonalTask[]; overdue?: boolean }) {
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
          <TaskRow key={t.key} task={t} today={data.today} overdue={overdue} />
        ))}
      </ul>
    </div>
  );
}

function NotionSetup() {
  const { data } = useDashboard();
  if (data.notion.configured) {
    return data.notion.error ? (
      <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-hud-red/30 bg-hud-red/5 px-3 py-2 text-xs text-hud-red">
        <span className="min-w-0 flex-1">Notion: {data.notion.error}</span>
        <Link href="/integracoes" className="shrink-0 font-semibold underline-offset-2 hover:underline">
          Revisar conexão →
        </Link>
      </p>
    ) : null;
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-4 rounded-sm border border-hud-gold/30 bg-hud-gold/5 p-4">
      <div className="min-w-0 flex-1">
        <p className="font-display text-xs font-semibold tracking-[0.18em] text-hud-gold uppercase">Conectar o Notion</p>
        <p className="mt-1 text-xs leading-5 text-gray-600">
          Traga a sua base de tarefas (trabalho, faculdade, projetos) para a central. Leva um minuto.
        </p>
      </div>
      <Link
        href="/integracoes"
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-sm border border-hud-gold/50 bg-hud-gold/10 px-3.5 font-display text-xs font-semibold tracking-[0.14em] text-hud-gold uppercase transition hover:bg-hud-gold/20"
      >
        Conectar →
      </Link>
    </div>
  );
}

/** `showSetup`: mostra o convite para conectar o Notion (na mesa, o foco já convida quando está vazio). */
export function MissionsPanel({ showSetup = true }: { showSetup?: boolean }) {
  const { data, syncNotion, isSyncingNotion } = useDashboard();
  const { today, overdue, doing } = data.tasks;
  const openToday = today.filter((t) => t.statusGroup !== "done").length;
  const total = today.length;
  const progress = total ? Math.round(((total - openToday) / total) * 100) : 0;

  return (
    <HudPanel
      label="Tarefas de hoje"
      code={`${String(openToday).padStart(2, "0")}/${String(total).padStart(2, "0")}`}
     
      action={
        data.notion.configured && (
          <HudButton className="h-7 px-2.5 text-[10px]" onClick={() => syncNotion()} disabled={isSyncingNotion}>
            {isSyncingNotion ? "Sincronizando…" : "Notion ↻"}
          </HudButton>
        )
      }
    >
      {(showSetup || data.notion.configured) && <NotionSetup />}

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
        <TaskGroup title="Atrasadas" tone="red" tasks={overdue} overdue />
        <TaskGroup title="Hoje" tasks={today} />
        <TaskGroup title="Em andamento" tasks={doing} />
        {overdue.length + today.length + doing.length === 0 && (
          <p className="py-6 text-center text-sm text-gray-500">
            Nada planejado para hoje.
          </p>
        )}
      </div>
    </HudPanel>
  );
}

// --- Semana ------------------------------------------------------------------------

function WeekCell({ tasks, deadlines, weather, weekday, dayOfMonth, isToday }: {
  tasks: PersonalTask[];
  deadlines: PersonalTask[];
  weather: WeatherDay | null;
  weekday: string;
  dayOfMonth: string;
  isToday: boolean;
}) {
  const open = tasks.filter((t) => t.statusGroup !== "done");
  const dueOnly = deadlines.filter((d) => !tasks.some((t) => t.key === d.key) && d.statusGroup !== "done");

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
          <li key={t.key} className="flex items-center gap-1.5 text-[11px] leading-4 text-gray-700">
            <span className="size-1 shrink-0 rounded-full" style={{ background: areaColor(t.areaColor) }} />
            <span className="truncate" title={t.title}>
              {t.title}
            </span>
          </li>
        ))}
        {open.length > 4 && <li className="text-[11px] text-gray-500">+{open.length - 4}</li>}
        {dueOnly.map((t) => (
          <li key={`due-${t.key}`} className="flex items-center gap-1.5 text-[11px] leading-4 text-hud-gold">
            <FlagIcon className="size-3 shrink-0" aria-hidden />
            <span className="truncate" title={`Prazo: ${t.title}`}>
              {t.title}
            </span>
          </li>
        ))}
      </ul>
      {open.length === 0 && dueOnly.length === 0 && <p className="mt-2 text-[11px] text-gray-400">livre</p>}
    </li>
  );
}

export function WeekPanel() {
  const { data } = useDashboard();
  const total = data.week.reduce((n, d) => n + d.tasks.filter((t) => t.statusGroup !== "done").length, 0);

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

export function AreasPanel() {
  const { data } = useDashboard();
  const max = Math.max(1, ...data.areas.map((a) => a.open));

  return (
    <HudPanel label="Frentes" code="EM ABERTO">
      {data.areas.length === 0 ? (
        <p className="text-sm text-gray-500">Sem tarefas em aberto.</p>
      ) : (
        <ul className="space-y-2.5">
          {data.areas.map((a) => {
            const c = areaColor(a.color);
            return (
              <li key={a.name}>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-gray-700">{a.name}</span>
                  <span className="font-mono text-gray-500">
                    {a.today > 0 && <span style={{ color: c }}>{a.today} hoje · </span>}
                    {a.open}
                  </span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-white/[0.04]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${(a.open / max) * 100}%`, background: c, boxShadow: `0 0 8px ${c}80` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </HudPanel>
  );
}

export function BacklogPanel() {
  const { data } = useDashboard();
  const { backlog, backlogCount } = data.tasks;
  const proposal = useProposalContext();
  if (backlogCount === 0) return null;

  return (
    <HudPanel label="Sem data" code={`${backlogCount} NA FILA`}>
      <ul className="space-y-2">
        {backlog.map((t) => (
          <li key={t.key} className="flex items-center gap-2 text-sm">
            <a href={t.url ?? undefined} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-gray-700 hover:text-hud-cyan">
              {t.title}
            </a>
            {t.area && <AreaChip name={t.area} color={t.areaColor} />}
            {proposal && t.source === "notion" && (
              <button
                type="button"
                onClick={() => void proposal.openPlace(t)}
                title="Encaixar num dia"
                aria-label={`Encaixar "${t.title}" num dia`}
                className="shrink-0 rounded-sm p-1 text-gray-500 outline-none hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/60"
              >
                <CalendarPlusIcon className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {backlogCount > backlog.length && (
        <p className="mt-3 text-xs text-gray-500">+{backlogCount - backlog.length} outras sem data no Notion.</p>
      )}
    </HudPanel>
  );
}

/** Hábitos e manutenções sem dia marcado, como na visão "Recorrentes" da base. */
export function RecurringPanel() {
  const { data } = useDashboard();
  const { recurring } = data.tasks;
  if (recurring.length === 0) return null;

  return (
    <HudPanel label="Recorrentes" code={String(recurring.length).padStart(2, "0")}>
      <ul className="divide-y divide-hud-cyan/[0.07]">
        {recurring.map((t) => (
          <TaskRow key={t.key} task={t} today={data.today} />
        ))}
      </ul>
    </HudPanel>
  );
}

// --- E-mail ---------------------------------------------------------------------

/** "14:20" hoje; "29/11" nos outros dias. */
function receivedLabel(receivedAt: string, timeZone: string, today: string) {
  const received = new Date(receivedAt);
  return received.toLocaleDateString("sv-SE", { timeZone }) === today
    ? received.toLocaleTimeString("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" })
    : received.toLocaleDateString("pt-BR", { timeZone, day: "2-digit", month: "2-digit" });
}

function EmailRow({ email, timeZone, today }: { email: EmailSummary; timeZone: string; today: string }) {
  return (
    <li>
      <a
        href={email.url}
        target="_blank"
        rel="noreferrer"
        className="group block py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/60"
      >
        <div className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900 group-hover:text-hud-cyan">
            {email.important && (
              <span className="mr-2 inline-block size-1.5 rounded-full bg-hud-gold align-middle" aria-label="Importante" />
            )}
            {email.from}
          </span>
          <time dateTime={email.receivedAt} className="shrink-0 text-xs text-gray-500 tabular-nums">
            {receivedLabel(email.receivedAt, timeZone, today)}
          </time>
        </div>
        <p className="truncate text-sm text-gray-700">{email.subject}</p>
        {email.snippet && <p className="truncate text-xs text-gray-500">{email.snippet}</p>}
      </a>
    </li>
  );
}

/** E-mail que o Jarvis considerou útil, já resumido. */
function UsefulRow({ email, timeZone, today }: { email: UsefulEmail; timeZone: string; today: string }) {
  return (
    <li>
      <a
        href={email.url}
        target="_blank"
        rel="noreferrer"
        className="group block py-3 outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/60"
      >
        <div className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-sm text-gray-600 group-hover:text-hud-cyan">{email.from}</span>
          <time dateTime={email.receivedAt} className="shrink-0 text-xs text-gray-500 tabular-nums">
            {receivedLabel(email.receivedAt, timeZone, today)}
          </time>
        </div>
        <p className="mt-0.5 max-w-prose text-[15px] leading-6 text-gray-900">{email.summary}</p>
        {email.action && <p className="mt-0.5 text-sm text-hud-gold">{email.action}</p>}
      </a>
    </li>
  );
}

export function EmailPanel() {
  const { data, digest, loadDigest } = useDashboard();
  const [showOthers, setShowOthers] = useState(false);
  const { items, unread, error } = data.email;
  useEffect(() => loadDigest(), [loadDigest]);

  const useful = digest?.useful ?? [];
  const others = digest ? items.filter((e) => !useful.some((u) => u.id === e.id)) : items;
  // Sem triagem (IA desligada ou fora do ar), a lista aparece inteira.
  const listed = digest === null || showOthers;

  return (
    <HudPanel label="E-mail" code={`${unreadCount(unread)} NÃO LIDOS`}>
      {error ? (
        <p className="text-sm text-hud-red">
          {error}{" "}
          <Link href="/integracoes" className="underline underline-offset-2">
            Revisar em Integrações
          </Link>
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500">Nada novo na caixa principal.</p>
      ) : (
        <div className="space-y-3">
          {digest === undefined && (
            <p className="flex items-center gap-2 text-sm text-gray-500" role="status">
              <span className="size-1.5 animate-pulse rounded-full bg-hud-cyan" aria-hidden />
              Lendo os mais recentes para separar os úteis
            </p>
          )}
          {digest && useful.length === 0 && <p className="text-sm text-gray-600">Dos {digest.read} mais recentes, nenhum pede a sua atenção.</p>}
          {useful.length > 0 && (
            <ul className="-mt-3 divide-y divide-hud-cyan/[0.07]">
              {useful.map((e) => (
                <UsefulRow key={e.id} email={e} timeZone={data.timeZone} today={data.today} />
              ))}
            </ul>
          )}
          {digest !== null && others.length > 0 && (
            <button
              type="button"
              aria-expanded={showOthers}
              onClick={() => setShowOthers((v) => !v)}
              className="text-sm text-gray-500 underline underline-offset-2 outline-none hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/60"
            >
              {showOthers ? "Esconder a lista" : digest ? `Ver os outros ${others.length}` : `Ver os ${others.length} sem resumo`}
            </button>
          )}
          {listed && (
            <ul className="-mb-2.5 divide-y divide-hud-cyan/[0.07]">
              {others.map((e) => (
                <EmailRow key={e.id} email={e} timeZone={data.timeZone} today={data.today} />
              ))}
            </ul>
          )}
        </div>
      )}
    </HudPanel>
  );
}

// --- Notícias ----------------------------------------------------------------------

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
  summaries,
}: {
  topics: NewsTopic[];
  active: NewsTopic | null;
  summaries: Record<string, string>;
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
                  <NewsCardItem key={n.id} news={n} summary={summaries[n.id] ?? shortText(n.excerpt)} />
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
    <HudPanel label="Análise da IA" code={s ? s.model.toUpperCase() : "AGUARDANDO"}>
      {s ? (
        <SuggestionContent suggestion={s.content} />
      ) : (
        <p className="text-sm text-gray-500">
          {isSyncing
            ? "Processando agenda, reuniões e tarefas…"
            : 'Ainda não há análise para hoje. Use "Sincronizar" para a IA montar o seu dia.'}
        </p>
      )}
    </HudPanel>
  );
}

export function NotesPanel() {
  const { note, setNote, noteSaved, saveNote, isSavingNote, isSyncing } = useDashboard();

  return (
    <HudPanel label="Observações" code="DIÁRIO">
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
          Salvar e reanalisar
        </HudButton>
      </div>
    </HudPanel>
  );
}
