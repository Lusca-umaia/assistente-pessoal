import type { DashboardData, NewsCard, PersonalTask, WeekDay } from "@/app/(dashboard)/types";
import type { Task, User } from "@/generated/prisma/client";
import { findConflicts } from "@/lib/agenda";
import { day, formatDayLong, previousBusinessDay, toDateKey, today as getToday } from "@/lib/date";
import { env } from "@/lib/env";
import { memo, withTimeout } from "@/lib/memo";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import type { DailySuggestion } from "@/services/ai/types";
import { getSettings } from "@/services/integrations/settings";
import { addressOf } from "@/services/jarvis/persona";
import { getNews } from "@/services/news/news";
import { refreshAgenda, releaseStuckRuns, toSyncRunView } from "@/services/sync/sync";
import { voiceName } from "@/services/voice/catalog";
import { installedVoices, resolveVoice } from "@/services/voice/piper";
import { getQuotes } from "@/services/world/markets";
import { getWeather } from "@/services/world/weather";

/** Quanto a página espera por cada fonte externa antes de seguir com o que já tem. */
const WAIT_MS = 4000;
const AGENDA_TTL_MS = 10 * 60_000;

/** Tarefa salva no app: identificada numa reunião ou cadastrada pela pessoa. */
const toPersonalTask = (t: Task & { meeting: { title: string } | null }): PersonalTask => ({
  key: `app-${t.id}`,
  id: t.id,
  title: t.description,
  done: t.done,
  date: t.dueDate,
  meetingTitle: t.meeting?.title ?? null,
});

export const agendaKey = (userId: number) => `agenda:${userId}`;

async function loadNews(): Promise<NewsCard[]> {
  const news = await withTimeout(getNews(), WAIT_MS * 2, []);
  return news.map(({ id, topic, title, link, source, image, publishedAt, text }) => ({
    id,
    topic,
    title,
    link,
    source,
    image,
    publishedAt,
    excerpt: text,
  }));
}

/** Monta tudo o que a central mostra. Usado pela página, pelo roteiro falado e pelo chat. */
export async function loadDashboard(user: User): Promise<DashboardData> {
  const today = getToday();
  const startOfToday = day(today).startOf("day").toDate();

  const { enabled, city, voice, treatment } = await getSettings(user.id);
  const calendar = enabled.agenda && user.googleRefreshToken !== null;

  // Agenda: atualiza se estiver velha, sem segurar a página por muito tempo.
  await Promise.all([
    releaseStuckRuns(user.id),
    calendar && withTimeout(memo(agendaKey(user.id), AGENDA_TTL_MS, () => refreshAgenda(user.id)), WAIT_MS, null),
  ]);

  const [storedAgenda, recentMeetings, tasks, suggestion, note, latestRun, lastSuccess, weather, quotes, news] = await Promise.all([
    prisma.meeting.findMany({
      where: { userId: user.id, date: today },
      include: meetingInclude,
      orderBy: [{ allDay: "desc" }, { startAt: "asc" }],
    }),
    prisma.meeting.findMany({
      where: { userId: user.id, allDay: false, date: { gte: previousBusinessDay(today), lte: today }, endAt: { lte: new Date() } },
      include: meetingInclude,
      orderBy: { startAt: "desc" },
    }),
    // As em aberto e as concluídas hoje.
    prisma.task.findMany({
      where: { userId: user.id, OR: [{ done: false }, { completedAt: { gte: startOfToday } }] },
      include: { meeting: { select: { title: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.dailySuggestion.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
    prisma.dailyNote.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
    prisma.syncRun.findFirst({ where: { userId: user.id }, orderBy: { id: "desc" } }),
    prisma.syncRun.findFirst({ where: { userId: user.id, status: "success" }, orderBy: { id: "desc" } }),
    enabled.clima ? withTimeout(getWeather(city), 6000, null) : null,
    enabled.cotacoes ? getQuotes() : null,
    enabled.noticias ? loadNews() : [],
  ]);

  // Agenda desligada: o histórico continua guardado, mas não aparece na central.
  const agenda = calendar ? storedAgenda : [];

  // --- Tarefas: atrasadas, de hoje, sem data e por dia da semana -------------
  const all = tasks.map(toPersonalTask);
  const open = all.filter((t) => !t.done);

  const week: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = day(today).add(i, "day");
    const date = d.format("YYYY-MM-DD");
    return {
      date,
      weekday: d.format("ddd").replace(".", ""),
      weekdayLong: d.format("dddd"),
      dayOfMonth: d.format("DD"),
      isToday: i === 0,
      tasks: all.filter((t) => t.date === date),
      weather: weather?.week.find((w) => w.date === date) ?? null,
    };
  });

  const [endHour, endMinute] = user.workEnd.split(":").map(Number);

  return {
    firstName: user.displayName ?? user.name?.split(" ")[0] ?? "",
    timeZone: env.timeZone,
    today,
    todayLabel: formatDayLong(today),
    calendar: { connected: calendar },
    agenda: agenda.map(toMeetingView),
    recentMeetings: recentMeetings.map(toMeetingView),
    agendaTimes: agenda.map((m) => ({ id: m.id, startAt: m.startAt.toISOString(), endAt: m.endAt.toISOString() })),
    conflictIds: findConflicts(agenda).flatMap((c) => [c.a.id, c.b.id]),
    suggestion: suggestion && {
      content: suggestion.content as unknown as DailySuggestion,
      model: suggestion.model,
      createdAt: suggestion.createdAt.toISOString(),
    },
    tasks: {
      overdue: open.filter((t) => t.date !== null && t.date < today),
      today: all.filter((t) => t.date === today),
      noDate: open.filter((t) => t.date === null),
    },
    week,
    weather,
    quotes,
    news,
    ai: { enabled: enabled.ia, treatment },
    // Um por dia na apresentação: se mudasse a cada carga, as falas seriam reescritas.
    address: addressOf(user, treatment, day(today).date() % 2 === 0),
    voice: {
      piper: enabled.voz && resolveVoice(voice) !== null,
      model: resolveVoice(voice),
      installed: installedVoices().map((id) => ({ id, name: voiceName(id) })),
    },
    workEnd: endHour * 60 + endMinute,
    note: note?.content ?? "",
    latestRun: toSyncRunView(latestRun),
    // Atualiza sozinho na primeira visita do dia.
    shouldAutoSync: !lastSuccess?.finishedAt || toDateKey(lastSuccess.finishedAt) !== today,
  };
}
