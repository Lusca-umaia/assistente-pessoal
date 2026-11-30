"use client";

import Link from "next/link";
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
import { MeetingCard } from "@/components/meeting-card";
import { SuggestionContent } from "@/components/suggestion-content";
import { cn } from "@/lib/utils";
import { useDashboard } from "../../context";
import type { PersonalTask, WeatherDay } from "../../types";
import { areaColor, AreaChip, HudButton, HudPanel } from "./hud";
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

export function WeatherPanel({ delay }: { delay?: number }) {
  const { data } = useDashboard();
  const w = data.weather;

  return (
    <HudPanel label="Clima" code={w ? w.city.toUpperCase() : "OFFLINE"} delay={delay}>
      {!w ? (
        <p className="text-sm text-gray-500">Sem dados de clima agora. Confira WEATHER_CITY no .env.local.</p>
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
        </div>
      )}
    </HudPanel>
  );
}

// --- Cotações ------------------------------------------------------------------

const brl = (value: number, digits = 2) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: digits, minimumFractionDigits: digits });

export function MarketsPanel({ delay }: { delay?: number }) {
  const { data } = useDashboard();
  const quotes = data.quotes;

  return (
    <HudPanel label="Mercado" code="BRL" delay={delay}>
      {!quotes?.length ? (
        <p className="text-sm text-gray-500">Cotações indisponíveis no momento.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-3">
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

export function MissionsPanel({ delay }: { delay?: number }) {
  const { data, syncNotion, isSyncingNotion } = useDashboard();
  const { today, overdue, doing } = data.tasks;
  const openToday = today.filter((t) => t.statusGroup !== "done").length;
  const total = today.length;
  const progress = total ? Math.round(((total - openToday) / total) * 100) : 0;

  return (
    <HudPanel
      label="Missões de hoje"
      code={`${String(openToday).padStart(2, "0")}/${String(total).padStart(2, "0")}`}
      delay={delay}
      action={
        data.notion.configured && (
          <HudButton className="h-7 px-2.5 text-[10px]" onClick={() => syncNotion()} disabled={isSyncingNotion}>
            {isSyncingNotion ? "Sincronizando…" : "Notion ↻"}
          </HudButton>
        )
      }
    >
      <NotionSetup />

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
            Nada planejado para hoje. Aproveite para adiantar algo da semana.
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
            <span className="shrink-0">⚑</span>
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

export function WeekPanel({ delay }: { delay?: number }) {
  const { data } = useDashboard();
  const total = data.week.reduce((n, d) => n + d.tasks.filter((t) => t.statusGroup !== "done").length, 0);

  return (
    <HudPanel label="Semana" code={`${total} PLANEJADAS`} delay={delay}>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {data.week.map((d) => (
          <WeekCell key={d.date} {...d} />
        ))}
      </ol>
    </HudPanel>
  );
}

// --- Agenda ------------------------------------------------------------------------

export function AgendaPanel({ delay }: { delay?: number }) {
  const { data } = useDashboard();
  const conflicts = new Set(data.conflictIds);

  return (
    <HudPanel label="Agenda" code={`${data.agenda.length} EVENTOS`} delay={delay}>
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

export function AreasPanel({ delay }: { delay?: number }) {
  const { data } = useDashboard();
  const max = Math.max(1, ...data.areas.map((a) => a.open));

  return (
    <HudPanel label="Frentes" code="EM ABERTO" delay={delay}>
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

export function BacklogPanel({ delay }: { delay?: number }) {
  const { data } = useDashboard();
  const { backlog, backlogCount } = data.tasks;
  if (backlogCount === 0) return null;

  return (
    <HudPanel label="Sem data" code={`${backlogCount} NA FILA`} delay={delay}>
      <ul className="space-y-2">
        {backlog.map((t) => (
          <li key={t.key} className="flex items-center gap-2 text-sm">
            <a href={t.url ?? undefined} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-gray-700 hover:text-hud-cyan">
              {t.title}
            </a>
            {t.area && <AreaChip name={t.area} color={t.areaColor} />}
          </li>
        ))}
      </ul>
      {backlogCount > backlog.length && (
        <p className="mt-3 text-xs text-gray-500">+{backlogCount - backlog.length} outras sem data no Notion.</p>
      )}
    </HudPanel>
  );
}

// --- IA, observações e histórico -----------------------------------------------------

export function SuggestionPanel({ delay }: { delay?: number }) {
  const { data, isSyncing } = useDashboard();
  const s = data.suggestion;

  return (
    <HudPanel label="Análise da IA" code={s ? s.model.toUpperCase() : "AGUARDANDO"} delay={delay}>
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

export function NotesPanel({ delay }: { delay?: number }) {
  const { note, setNote, noteSaved, saveNote, isSavingNote, isSyncing } = useDashboard();

  return (
    <HudPanel label="Observações" code="DIÁRIO" delay={delay}>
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

export function PreviousMeetingsPanel({ delay }: { delay?: number }) {
  const { data } = useDashboard();
  if (data.previousMeetings.length === 0) return null;

  return (
    <HudPanel
      label="Reuniões anteriores"
      code={data.previousDayLabel.toUpperCase()}
      delay={delay}
      action={
        <Link href="/reunioes" className="text-[11px] tracking-wider text-gray-500 uppercase hover:text-hud-cyan">
          histórico →
        </Link>
      }
    >
      <div className="divide-y divide-hud-cyan/[0.07]">
        {data.previousMeetings.map((m) => (
          <MeetingCard key={m.id} meeting={m} />
        ))}
      </div>
    </HudPanel>
  );
}
