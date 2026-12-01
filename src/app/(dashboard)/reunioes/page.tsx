import { day, today as getToday } from "@/lib/date";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { MeetingsView } from "./_components/meetings-view";
import { MeetingsProvider } from "./context";
import type { MeetingDay } from "./types";

export const metadata = { title: "Reuniões" };

/** Quantos dias para trás a lista mostra. */
const DAYS_BACK = 30;

/** Reuniões dos últimos dias, agrupadas por dia, da mais recente para a mais antiga. */
export default async function MeetingsPage() {
  const user = await requireOnboardedUser();
  const today = getToday();
  const yesterday = day(today).subtract(1, "day").format("YYYY-MM-DD");

  const meetings = await prisma.meeting.findMany({
    where: {
      userId: user.id,
      allDay: false,
      date: { gte: day(today).subtract(DAYS_BACK, "day").format("YYYY-MM-DD"), lte: today },
    },
    include: meetingInclude,
    orderBy: [{ date: "desc" }, { startAt: "asc" }],
  });

  const days: MeetingDay[] = [];
  for (const meeting of meetings.map(toMeetingView)) {
    let group = days.at(-1);
    if (group?.date !== meeting.date) {
      const d = day(meeting.date);
      const label = meeting.date === today ? "Hoje" : meeting.date === yesterday ? "Ontem" : d.format("dddd");
      group = { date: meeting.date, label: label.charAt(0).toUpperCase() + label.slice(1), detail: d.format("DD/MM"), meetings: [] };
      days.push(group);
    }
    group.meetings.push(meeting);
  }

  const pending = days.flatMap((d) => d.meetings).filter((m) => m.status === "sem-resumo" || m.status === "sem-transcricao").length;

  return (
    <MeetingsProvider>
      <MeetingsView days={days} pending={pending} />
    </MeetingsProvider>
  );
}
