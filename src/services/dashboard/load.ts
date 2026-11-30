import type { AreaSummary, DashboardData, NewsCard, PersonalTask, WeekDay } from "@/app/(dashboard)/types";
import type { NotionTask, Task, User } from "@/generated/prisma/client";
import { findConflicts } from "@/lib/agenda";
import { day, formatDayLong, toDateKey, today as getToday } from "@/lib/date";
import { env } from "@/lib/env";
import { memo, withTimeout } from "@/lib/memo";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import type { DailySuggestion } from "@/services/ai/types";
import { getInbox, isGmailConnected } from "@/services/google/gmail";
import { getSettings } from "@/services/integrations/settings";
import { addressOf } from "@/services/jarvis/persona";
import { getNews } from "@/services/news/news";
import { getNotionConfig } from "@/services/notion/client";
import { syncNotionTasks } from "@/services/notion/sync";
import { refreshAgenda, releaseStuckRuns, toSyncRunView } from "@/services/sync/sync";
import { voiceName } from "@/services/voice/catalog";
import { installedVoices, resolveVoice } from "@/services/voice/piper";
import { getQuotes } from "@/services/world/markets";
import { getWeather } from "@/services/world/weather";

/** Quanto a página espera por cada fonte externa antes de seguir com o que já tem. */
const WAIT_MS = 4000;
const AGENDA_TTL_MS = 10 * 60_000;
const CLOSING_DAYS = 4;
const PRIORITY: Record<string, number> = { alta: 0, high: 0, média: 1, media: 1, medium: 1, baixa: 2, low: 2 };
const STATUS_ORDER = { doing: 0, todo: 1, done: 2 };

const priorityRank = (t: PersonalTask) => PRIORITY[t.priority?.toLowerCase() ?? ""] ?? 3;
const byImportance = (a: PersonalTask, b: PersonalTask) =>
  STATUS_ORDER[a.statusGroup] - STATUS_ORDER[b.statusGroup] ||
  priorityRank(a) - priorityRank(b) ||
  a.title.localeCompare(b.title, "pt-BR");

const fromNotion = (t: NotionTask): PersonalTask => ({
  key: `notion-${t.id}`,
  id: t.id,
  source: "notion",
  title: t.title,
  status: t.status,
  statusGroup: t.statusGroup as PersonalTask["statusGroup"],
  area: t.area,
  areaColor: t.areaColor,
  priority: t.priority,
  effort: t.effort,
  date: t.scheduledDate ?? t.dueDate,
  dueDate: t.dueDate,
  url: t.url,
});

const fromMeeting = (t: Task & { meeting: { title: string } | null }): PersonalTask => ({
  key: `meeting-${t.id}`,
  id: t.id,
  source: "meeting",
  title: t.description,
  status: t.done ? "Feito" : "A fazer",
  statusGroup: t.done ? "done" : "todo",
  area: "Reuniões",
  areaColor: "blue",
  priority: null,
  effort: null,
  date: t.dueDate,
  dueDate: t.dueDate,
  url: null,
});

export const agendaKey = (userId: number) => `agenda:${userId}`;

const NO_INBOX = { inbox: null, error: null };

async function loadEmails(userId: number): Promise<DashboardData["email"]> {
  if (!(await isGmailConnected(userId))) return { connected: false, unread: 0, items: [], error: null };
  const { inbox, error } = await withTimeout(getInbox(userId), WAIT_MS, NO_INBOX);
  return { connected: true, unread: inbox?.unread ?? 0, items: inbox?.emails ?? [], error };
}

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
  // Um fechamento de sexta ainda vale na segunda.
  const since = day(today).subtract(CLOSING_DAYS, "day").format("YYYY-MM-DD");

  const { enabled, city, voice, treatment } = await getSettings(user.id);
  const calendar = enabled.agenda && user.googleRefreshToken !== null;

  // Notion e agenda: atualiza o que estiver velho, sem segurar a página por muito tempo.
  await Promise.all([
    releaseStuckRuns(user.id),
    withTimeout(syncNotionTasks(user.id), WAIT_MS, null),
    calendar && withTimeout(memo(agendaKey(user.id), AGENDA_TTL_MS, () => refreshAgenda(user.id)), WAIT_MS, null),
  ]);

  const [storedAgenda, meetingTasks, doneMeetingTasks, notionTasks, closings, suggestion, note, latestRun, lastSuccess, freshUser, notionConfig, weather, quotes, email, news] =
    await Promise.all([
      prisma.meeting.findMany({
        where: { userId: user.id, date: today },
        include: meetingInclude,
        orderBy: [{ allDay: "desc" }, { startAt: "asc" }],
      }),
      prisma.task.findMany({
        where: { userId: user.id, done: false },
        include: { meeting: { select: { title: true } } },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.task.findMany({
        where: { userId: user.id, done: true, completedAt: { gte: startOfToday } },
        include: { meeting: { select: { title: true } } },
      }),
      prisma.notionTask.findMany({ where: { userId: user.id } }),
      prisma.dailyClosing.findMany({ where: { userId: user.id, date: { gte: since, lte: today } }, orderBy: { date: "desc" } }),
      prisma.dailySuggestion.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
      prisma.dailyNote.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
      prisma.syncRun.findFirst({ where: { userId: user.id }, orderBy: { id: "desc" } }),
      prisma.syncRun.findFirst({ where: { userId: user.id, status: "success" }, orderBy: { id: "desc" } }),
      prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { notionSyncedAt: true, notionSyncError: true } }),
      getNotionConfig(user.id),
      enabled.clima ? withTimeout(getWeather(city), 6000, null) : null,
      enabled.cotacoes ? getQuotes() : null,
      loadEmails(user.id),
      enabled.noticias ? loadNews() : [],
    ]);

  // Agenda desligada: o histórico continua guardado, mas não aparece na central.
  const agenda = calendar ? storedAgenda : [];

  // --- Tarefas ---------------------------------------------------------------
  const all = [...notionTasks.map(fromNotion), ...meetingTasks.map(fromMeeting), ...doneMeetingTasks.map(fromMeeting)];
  const open = all.filter((t) => t.statusGroup !== "done");

  const overdue = open.filter((t) => t.date && t.date < today).sort((a, b) => a.date!.localeCompare(b.date!));
  const overdueKeys = new Set(overdue.map((t) => t.key));
  const todayTasks = all
    .filter((t) => !overdueKeys.has(t.key) && (t.date === today || t.dueDate === today))
    .sort(byImportance);
  const todayKeys = new Set(todayTasks.map((t) => t.key));
  const doing = open.filter((t) => t.statusGroup === "doing" && !todayKeys.has(t.key) && !overdueKeys.has(t.key));
  const backlog = open.filter((t) => !t.date && t.statusGroup !== "doing").sort(byImportance);

  const week: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = day(today).add(i, "day");
    const date = d.format("YYYY-MM-DD");
    return {
      date,
      weekday: d.format("ddd").replace(".", ""),
      weekdayLong: d.format("dddd"),
      dayOfMonth: d.format("DD"),
      isToday: i === 0,
      tasks: (i === 0 ? todayTasks : all.filter((t) => t.date === date)).sort(byImportance),
      deadlines: all.filter((t) => t.dueDate === date),
      weather: weather?.week.find((w) => w.date === date) ?? null,
    };
  });

  const doneToday = [
    ...notionTasks.filter((t) => t.statusGroup === "done" && t.completedAt && t.completedAt >= startOfToday).map(fromNotion),
    ...doneMeetingTasks.map(fromMeeting),
  ];
  const closing = closings.find((c) => c.date === today) ?? null;
  const [endHour, endMinute] = user.workEnd.split(":").map(Number);

  const areaMap = new Map<string, AreaSummary>();
  for (const t of open) {
    const name = t.area ?? "Sem área";
    const entry = areaMap.get(name) ?? { name, color: t.areaColor, open: 0, today: 0 };
    entry.open++;
    if (todayKeys.has(t.key) || overdueKeys.has(t.key)) entry.today++;
    areaMap.set(name, entry);
  }

  return {
    firstName: user.displayName ?? user.name?.split(" ")[0] ?? "",
    timeZone: env.timeZone,
    today,
    todayLabel: formatDayLong(today),
    calendar: { connected: calendar },
    agenda: agenda.map(toMeetingView),
    agendaTimes: agenda.map((m) => ({ id: m.id, startAt: m.startAt.toISOString(), endAt: m.endAt.toISOString() })),
    conflictIds: findConflicts(agenda).flatMap((c) => [c.a.id, c.b.id]),
    suggestion: suggestion && {
      content: suggestion.content as unknown as DailySuggestion,
      model: suggestion.model,
      createdAt: suggestion.createdAt.toISOString(),
    },
    tasks: { today: todayTasks, overdue, doing, backlog: backlog.slice(0, 8), backlogCount: backlog.length, doneToday },
    week,
    areas: [...areaMap.values()].sort((a, b) => b.open - a.open),
    weather,
    quotes,
    email,
    news,
    notion: {
      configured: notionConfig !== null,
      disabled: !enabled.notion,
      syncedAt: freshUser.notionSyncedAt?.toISOString() ?? null,
      error: freshUser.notionSyncError,
      count: notionTasks.length,
    },
    ai: { enabled: enabled.ia, treatment },
    // Um por dia na apresentação: se mudasse a cada carga, as falas seriam reescritas.
    address: addressOf(user, treatment, day(today).date() % 2 === 0),
    voice: {
      piper: enabled.voz && resolveVoice(voice) !== null,
      model: resolveVoice(voice),
      installed: installedVoices().map((id) => ({ id, name: voiceName(id) })),
    },
    workEnd: endHour * 60 + endMinute,
    closing: closing && { done: closing.done, moved: closing.moved, startWith: closing.startWith },
    startWith: closings.find((c) => c.date < today)?.startWith ?? null,
    note: note?.content ?? "",
    latestRun: toSyncRunView(latestRun),
    // Atualiza sozinho na primeira visita do dia.
    shouldAutoSync: !lastSuccess?.finishedAt || toDateKey(lastSuccess.finishedAt) !== today,
  };
}
