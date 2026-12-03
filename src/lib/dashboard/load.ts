import type { DashboardData, NewsCard, PersonalTask, WeekDay } from "@/@types/dashboard";
import type { Task, TaskItem, User } from "@/generated/prisma/client";
import { findConflicts } from "@/utils/agenda";
import { day, formatDayLong, toDateKey, today as getToday } from "@/utils/date";
import { env } from "@/lib/env";
import { cachedQuery } from "@/lib/query-client";
import { withTimeout } from "@/utils/promise";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import { toRhythm } from "@/lib/rhythm";
import { isGmailConnected } from "@/services/google/gmail";
import { getInbox } from "@/lib/inbox";
import { getSettings } from "@/lib/integrations/settings";
import { addressOf } from "@/lib/jarvis/persona";
import { getNews } from "@/lib/news/news";
import { getNotionConfig } from "@/lib/notion/config";
import { syncNotionTasks } from "@/lib/notion/sync";
import { agendaKey, refreshAgenda } from "@/lib/sync/agenda";
import { previousMeetings } from "@/lib/jarvis/meetings";
import { releaseStuckRuns, toSyncRunView } from "@/lib/sync/sync";
import { areaRank } from "@/lib/tasks/areas";
import { areaOrderSchema } from "@/utils/validations/area-schema";
import { getTaskOptions } from "@/lib/tasks/options";
import { voiceName } from "@/lib/voice/catalog";
import { isParakeetInstalled } from "@/lib/voice/parakeet";
import { installedVoices, resolveVoice } from "@/lib/voice/voices";
import { getQuotes, getWeather } from "@/lib/world";

/** Quanto a página espera por cada fonte externa antes de seguir com o que já tem. */
const WAIT_MS = 4000;
const AGENDA_TTL_MS = 10 * 60_000;
const CLOSING_DAYS = 4;
const PRIORITY: Record<string, number> = { alta: 0, high: 0, média: 1, media: 1, medium: 1, baixa: 2, low: 2 };
const EFFORT: Record<string, number> = { profundo: 0, deep: 0, médio: 1, medio: 1, medium: 1, raso: 2, shallow: 2 };
const STATUS_ORDER = { doing: 0, todo: 1, done: 2 };

const priorityRank = (t: PersonalTask) => PRIORITY[t.priority?.toLowerCase() ?? ""] ?? 3;
const effortRank = (t: PersonalTask) => EFFORT[t.effort?.toLowerCase() ?? ""] ?? 3;
/** A ordem da visão "Hoje" da base: prioridade, esforço, área (na ordem da pessoa) e data. */
const importance = (areas: string[]) => (a: PersonalTask, b: PersonalTask) =>
  STATUS_ORDER[a.statusGroup] - STATUS_ORDER[b.statusGroup] ||
  priorityRank(a) - priorityRank(b) ||
  effortRank(a) - effortRank(b) ||
  areaRank(areas, a.area) - areaRank(areas, b.area) ||
  (a.area ?? "").localeCompare(b.area ?? "", "pt-BR") ||
  (a.date ?? "9999").localeCompare(b.date ?? "9999") ||
  a.title.localeCompare(b.title, "pt-BR");

const isRecurring = (t: PersonalTask) => t.recurrence !== null && !/^(única|unica|once)$/i.test(t.recurrence);

const fromItem = (t: TaskItem): PersonalTask => ({
  key: `local-${t.id}`,
  id: t.id,
  source: "local",
  title: t.title,
  status: t.status,
  statusGroup: t.statusGroup as PersonalTask["statusGroup"],
  area: t.area,
  areaColor: t.areaColor,
  priority: t.priority,
  effort: t.effort,
  recurrence: t.recurrence,
  minutes: t.minutes,
  when: t.scheduledDate,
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
  area: null,
  areaColor: null,
  priority: null,
  effort: null,
  recurrence: null,
  minutes: null,
  when: null,
  date: t.dueDate,
  dueDate: t.dueDate,
  url: null,
});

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

/** Monta os dados do dia. Usado pelas páginas, pelo roteiro falado e pelo chat. */
export async function loadDashboard(user: User): Promise<DashboardData> {
  const today = getToday();
  const startOfToday = day(today).startOf("day").toDate();
  // Um fechamento de sexta ainda vale na segunda.
  const since = day(today).subtract(CLOSING_DAYS, "day").format("YYYY-MM-DD");

  const { enabled, city, voice, treatment } = await getSettings(user.id);
  const calendar = enabled.agenda && user.googleRefreshToken !== null;

  // Cópia no Notion e agenda: atualiza o que estiver velho, sem segurar a página por muito tempo.
  await Promise.all([
    releaseStuckRuns(user.id),
    withTimeout(syncNotionTasks(user.id), WAIT_MS, null),
    calendar && withTimeout(cachedQuery(agendaKey(user.id), AGENDA_TTL_MS, () => refreshAgenda(user.id)), WAIT_MS, null),
  ]);

  const [storedAgenda, meetingTasks, doneMeetingTasks, items, closings, note, latestRun, lastSuccess, freshUser, notionConfig, weather, quotes, email, news, taskOptions] =
    await Promise.all([
      prisma.meeting.findMany({
        where: { userId: user.id, date: today },
        include: meetingInclude,
        orderBy: [{ allDay: "desc" }, { startAt: "asc" }],
      }),
      prisma.task.findMany({
        where: { userId: user.id, done: false, taskItemId: null },
        include: { meeting: { select: { title: true } } },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.task.findMany({
        where: { userId: user.id, done: true, taskItemId: null, completedAt: { gte: startOfToday } },
        include: { meeting: { select: { title: true } } },
      }),
      // Concluídas: só as mexidas na última semana. As antigas ficam guardadas, fora do dia.
      prisma.taskItem.findMany({
        where: { userId: user.id, OR: [{ statusGroup: { not: "done" } }, { updatedAt: { gte: day(today).subtract(7, "day").toDate() } }] },
      }),
      prisma.dailyClosing.findMany({ where: { userId: user.id, date: { gte: since, lte: today } }, orderBy: { date: "desc" } }),
      prisma.dailyNote.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
      prisma.syncRun.findFirst({ where: { userId: user.id }, orderBy: { id: "desc" } }),
      prisma.syncRun.findFirst({ where: { userId: user.id, status: "success" }, orderBy: { id: "desc" } }),
      prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { notionSyncedAt: true, notionSyncError: true, geminiApiKey: true } }),
      getNotionConfig(user.id),
      enabled.clima ? withTimeout(getWeather(city), 6000, null) : null,
      enabled.cotacoes ? getQuotes() : null,
      loadEmails(user.id),
      enabled.noticias ? loadNews() : [],
      getTaskOptions(user.id),
    ]);

  // Agenda desligada: o histórico continua guardado, mas não aparece em Hoje.
  const agenda = calendar ? storedAgenda : [];
  const previous = await previousMeetings(user.id, today, agenda).catch(() => []);

  const rhythm = toRhythm(user);
  const savedOrder = areaOrderSchema.safeParse(user.areaOrder);
  const areaOrder = savedOrder.success ? savedOrder.data : [];
  const byImportance = importance(areaOrder);

  const all = [...items.map(fromItem), ...meetingTasks.map(fromMeeting), ...doneMeetingTasks.map(fromMeeting)];
  const open = all.filter((t) => t.statusGroup !== "done").sort(byImportance);

  // Como na visão "Hoje": vale o que chegou pelo Quando ou pelo Prazo.
  const lateSince = (t: PersonalTask) => [t.date, t.dueDate].filter((d): d is string => d !== null && d < today).sort()[0];
  const overdue = open.filter((t) => lateSince(t) !== undefined).sort((a, b) => lateSince(a)!.localeCompare(lateSince(b)!));
  const overdueKeys = new Set(overdue.map((t) => t.key));
  const todayTasks = all
    .filter((t) => !overdueKeys.has(t.key) && (t.date === today || t.dueDate === today))
    .sort(byImportance);
  const todayKeys = new Set(todayTasks.map((t) => t.key));
  // Em andamento sem dia: só as avulsas (uma recorrente "Fazendo" é hábito em aberto).
  const doing = open.filter(
    (t) => t.statusGroup === "doing" && !todayKeys.has(t.key) && !overdueKeys.has(t.key) && (t.date !== null || !isRecurring(t)),
  );
  const undated = open.filter((t) => !t.date && (t.statusGroup !== "doing" || isRecurring(t)));
  const backlog = undated.filter((t) => !isRecurring(t));
  const recurring = undated.filter(isRecurring);

  const week: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = day(today).add(i, "day");
    const date = d.format("YYYY-MM-DD");
    return {
      date,
      weekday: d.format("ddd").replace(".", ""),
      weekdayLong: d.format("dddd"),
      dayOfMonth: d.format("DD"),
      isToday: i === 0,
      rest: rhythm.restDays.includes(d.day()),
      tasks: (i === 0 ? todayTasks : all.filter((t) => t.date === date)).sort(byImportance),
      deadlines: all.filter((t) => t.dueDate === date),
      weather: weather?.week.find((w) => w.date === date) ?? null,
    };
  });

  const doneToday = [
    ...items.filter((t) => t.statusGroup === "done" && t.completedAt && t.completedAt >= startOfToday).map(fromItem),
    ...doneMeetingTasks.map(fromMeeting),
  ];
  const closing = closings.find((c) => c.date === today) ?? null;
  const [endHour, endMinute] = user.workEnd.split(":").map(Number);

  return {
    firstName: user.displayName ?? user.name?.split(" ")[0] ?? "",
    timeZone: env.timeZone,
    today,
    todayLabel: formatDayLong(today),
    calendar: { connected: calendar },
    agenda: agenda.map(toMeetingView),
    agendaTimes: agenda.map((m) => ({ id: m.id, startAt: m.startAt.toISOString(), endAt: m.endAt.toISOString() })),
    conflictIds: findConflicts(agenda).flatMap((c) => [c.a.id, c.b.id]),
    previousMeetings: previous,
    tasks: { open, today: todayTasks, overdue, doing, backlog, recurring, doneToday },
    week,
    rhythm,
    areaOrder,
    taskOptions: {
      ...taskOptions,
      areas: [...taskOptions.areas].sort((a, b) => areaRank(areaOrder, a.name) - areaRank(areaOrder, b.name)),
    },
    weather,
    quotes,
    email,
    news,
    notion: {
      configured: notionConfig !== null,
      disabled: !enabled.notion,
      syncedAt: freshUser.notionSyncedAt?.toISOString() ?? null,
      error: freshUser.notionSyncError,
      count: items.filter((t) => t.notionPageId !== null).length,
    },
    ai: { enabled: enabled.ia, treatment },
    // Um por dia na apresentação: se mudasse a cada carga, as falas seriam reescritas.
    address: addressOf(user, treatment, day(today).date() % 2 === 0),
    voice: {
      piper: enabled.voz && resolveVoice(voice) !== null,
      model: resolveVoice(voice),
      listener: isParakeetInstalled(),
      // Só se há chave, nunca a chave: a voz do Google precisa dela.
      google: freshUser.geminiApiKey !== null || Boolean(env.gemini.key),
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
