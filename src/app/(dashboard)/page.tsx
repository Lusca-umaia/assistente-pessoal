import { findConflicts } from "@/lib/agenda";
import { formatDayLong, previousBusinessDay, toDateKey, today as getToday } from "@/lib/date";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import type { DailySuggestion } from "@/services/ai/types";
import { toSyncRunView } from "@/services/sync/sync";
import { DashboardView } from "./_components/dashboard-view";
import { DashboardProvider } from "./context";
import type { DashboardData } from "./types";

export default async function DashboardPage() {
  const user = await requireOnboardedUser();
  const today = getToday();
  const previousDay = previousBusinessDay(today);

  const [agenda, previous, openTasks, suggestion, note, latestRun, lastSuccess] = await Promise.all([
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
    prisma.dailySuggestion.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
    prisma.dailyNote.findUnique({ where: { userId_date: { userId: user.id, date: today } } }),
    prisma.syncRun.findFirst({ where: { userId: user.id }, orderBy: { id: "desc" } }),
    prisma.syncRun.findFirst({ where: { userId: user.id, status: "success" }, orderBy: { id: "desc" } }),
  ]);

  const data: DashboardData = {
    firstName: user.displayName ?? user.name?.split(" ")[0] ?? "",
    todayLabel: formatDayLong(today),
    previousDayLabel: formatDayLong(previousDay),
    agenda: agenda.map(toMeetingView),
    conflictIds: findConflicts(agenda).flatMap((c) => [c.a.id, c.b.id]),
    previousMeetings: previous.map(toMeetingView),
    suggestion: suggestion && {
      content: suggestion.content as unknown as DailySuggestion,
      model: suggestion.model,
      createdAt: suggestion.createdAt.toISOString(),
    },
    openTasks: openTasks.map((t) => ({
      id: t.id,
      description: t.description,
      dueDate: t.dueDate,
      done: t.done,
      meetingTitle: t.meeting?.title ?? null,
    })),
    note: note?.content ?? "",
    latestRun: toSyncRunView(latestRun),
    // Atualiza sozinho na primeira visita do dia.
    shouldAutoSync: !lastSuccess?.finishedAt || toDateKey(lastSuccess.finishedAt) !== today,
  };

  return (
    <DashboardProvider data={data}>
      <DashboardView />
    </DashboardProvider>
  );
}
