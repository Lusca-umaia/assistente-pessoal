import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, FileTextIcon } from "lucide-react";
import { CardHeading } from "@/components/card-heading";
import { MeetingCard } from "@/features/meetings/meeting-card";
import { Card, CardContent } from "@/components/ui/card";
import { formatDayShort } from "@/lib/date";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";

/** Detalhe da reunião com o texto completo das transcrições. */
export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireOnboardedUser();
  const id = Number((await params).id);

  const meeting = Number.isInteger(id)
    ? await prisma.meeting.findFirst({ where: { id, userId: user.id }, include: meetingInclude })
    : null;
  if (!meeting) notFound();

  const transcripts = await prisma.transcript.findMany({
    where: { meetingId: meeting.id },
    select: { id: true, title: true, content: true },
    orderBy: { id: "asc" },
  });

  return (
    <div className="space-y-6">
      <Link
        href={`/reunioes?data=${meeting.date}`}
        className="inline-flex items-center gap-1 text-sm font-medium text-gray-500 hover:text-xor-navy"
      >
        <ArrowLeftIcon className="size-4" /> {formatDayShort(meeting.date)}
      </Link>

      <Card>
        <CardContent>
          <MeetingCard meeting={toMeetingView(meeting)} />
          {meeting.analysisModel && (
            <p className="mt-4 text-xs text-muted-foreground">Análise gerada por {meeting.analysisModel}</p>
          )}
        </CardContent>
      </Card>

      {transcripts.map((t) => (
        <Card key={t.id}>
          <CardHeading icon={<FileTextIcon />} title={t.title} />
          <CardContent>
            <div className="max-h-[32rem] overflow-auto rounded-xl bg-gray-50 p-4 text-sm leading-6 text-gray-700 ring-1 ring-gray-100 ring-inset whitespace-pre-wrap">
              {t.content}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
