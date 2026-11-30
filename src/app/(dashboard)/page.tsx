import type { NotionTask, Task } from "@/generated/prisma/client";
import { findConflicts } from "@/lib/agenda";
import { day, formatDayLong, previousBusinessDay, toDateKey, today as getToday } from "@/lib/date";
import { env } from "@/lib/env";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import type { DailySuggestion } from "@/services/ai/types";
import { getNotionConfig } from "@/services/notion/client";
import { syncNotionTasks } from "@/services/notion/sync";
import { toSyncRunView } from "@/services/sync/sync";
import { isPiperInstalled } from "@/services/voice/piper";
import { getQuotes } from "@/services/world/markets";
import { getWeather } from "@/services/world/weather";
import { JarvisView } from "./_components/jarvis/jarvis-view";
import { DashboardProvider } from "./context";
import type { AreaSummary, DashboardData, PersonalTask, WeekDay } from "./types";

/** Quanto a abertura da página espera pelo Notion antes de mostrar o que já tem. */
const NOTION_WAIT_MS = 4000;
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

export default async function DashboardPage() {
  const user = await requireOnboardedUser();
  const today = getToday();
  const previousDay = previousBusinessDay(today);

  // Notion: sincroniza se estiver desatualizado, sem segurar a página por muito tempo.
  await Promise.race([syncNotionTasks(user.id), new Promise((r) => setTimeout(r, NOTION_WAIT_MS))]);

  const [agenda, previous, meetingTasks, notionTasks, suggestion, note, latestRun, lastSuccess, freshUser, notionConfig, weather, quotes] =
    await Promise.all([
      prisma.meeting.findMany({
        where: { userId: user.id, date: today },
        include: meetingInclude,
        orderBy: [{ allDay: "desc" }, { startAt: "asc" }],
      }),
      prisma.meeting.findMany({
        where: { userId: user.id, date: previousDay, allDay: false },
        include: meetingInclude,
        orderBy: { startAt: "asc" },
      }),
      prisma.task.findMany({
        where: { userId: user.id, done: false },
        include: { meeting: { select: { title: true } } },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.notionTask.findMany({ where: { userId: user.id } }),
      prisma.dailySuggestion.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
      prisma.dailyNote.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
      prisma.syncRun.findFirst({ where: { userId: user.id }, orderBy: { id: "desc" } }),
      prisma.syncRun.findFirst({ where: { userId: user.id, status: "success" }, orderBy: { id: "desc" } }),
      prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { notionSyncedAt: true, notionSyncError: true } }),
      getNotionConfig(user.id),
      getWeather(),
      getQuotes(),
    ]);

  // --- Tarefas ---------------------------------------------------------------
  const all = [...notionTasks.map(fromNotion), ...meetingTasks.map(fromMeeting)];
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

  const areaMap = new Map<string, AreaSummary>();
  for (const t of open) {
    const name = t.area ?? "Sem área";
    const entry = areaMap.get(name) ?? { name, color: t.areaColor, open: 0, today: 0 };
    entry.open++;
    if (todayKeys.has(t.key) || overdueKeys.has(t.key)) entry.today++;
    areaMap.set(name, entry);
  }

  const data: DashboardData = {
    firstName: user.displayName ?? user.name?.split(" ")[0] ?? "",
    timeZone: env.timeZone,
    today,
    todayLabel: formatDayLong(today),
    previousDayLabel: formatDayLong(previousDay),
    agenda: agenda.map(toMeetingView),
    agendaTimes: agenda.map((m) => ({ id: m.id, startAt: m.startAt.toISOString(), endAt: m.endAt.toISOString() })),
    conflictIds: findConflicts(agenda).flatMap((c) => [c.a.id, c.b.id]),
    previousMeetings: previous.map(toMeetingView),
    suggestion: suggestion && {
      content: suggestion.content as unknown as DailySuggestion,
      model: suggestion.model,
      createdAt: suggestion.createdAt.toISOString(),
    },
    tasks: { today: todayTasks, overdue, doing, backlog: backlog.slice(0, 8), backlogCount: backlog.length },
    week,
    areas: [...areaMap.values()].sort((a, b) => b.open - a.open),
    weather,
    quotes,
    notion: {
      configured: notionConfig !== null,
      syncedAt: freshUser.notionSyncedAt?.toISOString() ?? null,
      error: freshUser.notionSyncError,
      count: notionTasks.length,
    },
    voice: { piper: isPiperInstalled(), model: env.voice.model },
    note: note?.content ?? "",
    latestRun: toSyncRunView(latestRun),
    // Atualiza sozinho na primeira visita do dia.
    shouldAutoSync: !lastSuccess?.finishedAt || toDateKey(lastSuccess.finishedAt) !== today,
  };

  return (
    <DashboardProvider data={data}>
      <JarvisView />
    </DashboardProvider>
  );
}
