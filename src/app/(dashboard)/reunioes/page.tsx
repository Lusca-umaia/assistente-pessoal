import Link from "next/link";
import { CalendarDaysIcon, CalendarSearchIcon, SparklesIcon, UsersIcon } from "lucide-react";
import { CardHeading } from "@/components/card-heading";
import { EmptyState } from "@/components/empty-state";
import { MeetingCard } from "@/features/meetings/meeting-card";
import { PageHeader } from "@/components/page-header";
import { SuggestionContent } from "@/components/suggestion-content";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDayLong, formatDayShort, isDateKey, previousBusinessDay, today } from "@/lib/date";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import type { DailySuggestion } from "@/services/ai/types";

/** Histórico: reuniões e sugestão de uma data já sincronizada. */
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const user = await requireOnboardedUser();

  // Datas com reuniões, mais recentes primeiro.
  const dates = await prisma.meeting.groupBy({
    by: ["date"],
    where: { userId: user.id, allDay: false },
    _count: { _all: true, summary: true },
    orderBy: { date: "desc" },
    take: 60,
  });

  const { data: requested } = await searchParams;
  const date = isDateKey(requested) ? requested : (dates[0]?.date ?? previousBusinessDay(today()));

  const [meetings, suggestion] = await Promise.all([
    prisma.meeting.findMany({
      where: { userId: user.id, date, allDay: false },
      include: meetingInclude,
      orderBy: { startAt: "asc" },
    }),
    prisma.dailySuggestion.findUnique({ where: { userId_date: { userId: user.id, date } } }),
  ]);

  return (
    <>
      <PageHeader
        title="Histórico"
        description={formatDayLong(date)}
        actions={
          <form className="flex gap-2">
            <Input type="date" name="data" defaultValue={date} max={today()} className="w-auto" />
            <Button type="submit" variant="outline">
              Ver
            </Button>
          </form>
        }
      />

      <div className="grid gap-6 lg:grid-cols-4">
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeading icon={<UsersIcon />} title="Reuniões" description={`${meetings.length} no dia`} />
            <CardContent>
              {meetings.length === 0 ? (
                <EmptyState
                  icon={<CalendarSearchIcon />}
                  title="Nenhuma reunião nesta data"
                  description="Só aparecem datas que já foram sincronizadas."
                />
              ) : (
                <div className="divide-y divide-gray-100">
                  {meetings.map((m) => (
                    <MeetingCard key={m.id} meeting={toMeetingView(m)} />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {suggestion && (
            <Card>
              <CardHeading icon={<SparklesIcon />} title="Sugestão do dia" />
              <CardContent>
                <SuggestionContent suggestion={suggestion.content as unknown as DailySuggestion} />
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <CardHeading icon={<CalendarDaysIcon />} title="Datas" />
          <CardContent>
            {dates.length === 0 ? (
              <p className="text-sm text-gray-500">Nada sincronizado ainda.</p>
            ) : (
              <ul className="-mx-2 space-y-0.5">
                {dates.map((d) => (
                  <li key={d.date}>
                    <Link
                      href={`/reunioes?data=${d.date}`}
                      className={cn(
                        "relative flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm font-medium",
                        d.date === date
                          ? "bg-xor-navy/10 text-xor-navy"
                          : "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
                      )}
                    >
                      {d.date === date && (
                        <span aria-hidden className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-xor-navy" />
                      )}
                      {formatDayShort(d.date)}
                      <span className="text-xs text-gray-400" title="reuniões resumidas / total">
                        {d._count.summary}/{d._count._all}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
