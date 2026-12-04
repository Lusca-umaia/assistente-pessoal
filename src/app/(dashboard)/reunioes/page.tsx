import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageTitle } from "@/components/section";
import { WithAssistant } from "@/components/chat/assistant";
import { DashboardProvider } from "@/context/dashboard-context";
import { loadDashboard } from "@/lib/dashboard/load";
import { meetingsOnly } from "@/lib/meetings";
import { formatDayLong, formatTime, today } from "@/utils/date";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { plural } from "@/utils/speech-text";

export const metadata: Metadata = { title: "Reuniões" };

const MAX_MEETINGS = 100;

export default async function MeetingsPage() {
  const user = await requireOnboardedUser();
  const [data, meetings] = await Promise.all([
    loadDashboard(user),
    prisma.meeting.findMany({
      where: { userId: user.id, allDay: false, endAt: { lte: new Date() }, ...meetingsOnly },
      select: {
        id: true,
        title: true,
        date: true,
        startAt: true,
        endAt: true,
        summary: true,
        _count: { select: { transcripts: true, tasks: { where: { done: false } } } },
      },
      orderBy: { startAt: "desc" },
      take: MAX_MEETINGS,
    }),
  ]);

  const days = new Map<string, typeof meetings>();
  for (const m of meetings) days.set(m.date, [...(days.get(m.date) ?? []), m]);

  return (
    <DashboardProvider data={data}>
      <WithAssistant>
          <PageTitle title="Reuniões" />
          {meetings.length === 0 && (
            <Empty>Nenhuma reunião por aqui ainda. Com a Google Agenda conectada, as que terminam aparecem com o resumo da transcrição.</Empty>
          )}
          <div className="max-w-4xl space-y-12">
            {[...days.entries()].map(([date, list]) => (
              <section key={date}>
                <h2 className="mb-2 text-[15px] font-semibold text-ink first-letter:uppercase">{date === today() ? "hoje" : formatDayLong(date)}</h2>
                <ul className="divide-y">
                  {list.map((m) => (
                    <li key={m.id}>
                      <Link href={`/reunioes/${m.id}`} className="group grid gap-x-6 py-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
                        <span className="narrow text-[15px] leading-6 text-ink-3">
                          {formatTime(m.startAt)} às {formatTime(m.endAt)}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[15px] leading-6 text-ink group-hover:underline group-hover:underline-offset-4">{m.title}</span>
                          <span className="line-clamp-2 max-w-prose text-sm leading-5 text-ink-3">
                            {m.summary ?? (m._count.transcripts > 0 ? "Transcrição ainda sem resumo." : "Sem transcrição.")}
                          </span>
                          {m._count.tasks > 0 && (
                            <span className="mt-0.5 block text-sm text-due">{plural(m._count.tasks, "tarefa sua em aberto", "tarefas suas em aberto")}</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
      </WithAssistant>
    </DashboardProvider>
  );
}
