import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, Section } from "@/components/section";
import { WithAssistant } from "@/components/chat/assistant";
import { DashboardProvider } from "@/context/dashboard-context";
import { loadDashboard } from "@/lib/dashboard/load";
import { MeetingTask } from "./components/meeting-task";
import { SummaryButton } from "./components/summary-button";
import { formatDayLong } from "@/utils/date";
import { meetingInclude, toMeetingView } from "@/lib/meetings";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";

export const metadata: Metadata = { title: "Reunião" };

/** Sem nome no convite, fica o começo do e-mail. */
const shortName = (name: string) => name.split("@")[0];

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <Section title={title}>
      <ul className="max-w-prose list-disc space-y-1.5 pl-5 text-[15px] leading-6 marker:text-ink-3">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </Section>
  );
}

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireOnboardedUser();
  const id = Number((await params).id);
  const stored = Number.isInteger(id) ? await prisma.meeting.findFirst({ where: { id, userId: user.id }, include: meetingInclude }) : null;
  if (!stored) notFound();

  const meeting = toMeetingView(stored);
  const [data, transcripts] = await Promise.all([
    loadDashboard(user),
    prisma.transcript.findMany({
      where: { meetingId: id },
      select: { id: true, title: true, content: true, webLink: true },
      orderBy: { id: "asc" },
    }),
  ]);

  return (
    <DashboardProvider data={data}>
      <WithAssistant>
        <article className="max-w-3xl">
          <Link href="/reunioes" className="text-sm text-ink-3 underline underline-offset-4 hover:text-ink">
            Todas as reuniões
          </Link>
          <h1 className="wide mt-6 text-3xl leading-tight text-balance sm:text-4xl">{meeting.title}</h1>
          <p className="mt-3 text-[15px] text-ink-3 first-letter:uppercase">
            {formatDayLong(meeting.date)}, {meeting.time.toLowerCase()}
          </p>
          {meeting.participants.length > 0 && <p className="mt-1 text-sm text-ink-3">Com {meeting.participants.map(shortName).join(", ")}</p>}

          <div className="mt-10 space-y-10">
            {meeting.summary ? (
              <p className="max-w-prose text-[17px] leading-7 text-ink">{meeting.summary}</p>
            ) : transcripts.length > 0 ? (
              <div className="space-y-4">
                <Empty>A transcrição já chegou e ainda não foi resumida. Ela também é resumida na próxima atualização, em Hoje.</Empty>
                <SummaryButton meetingId={meeting.id} redo={false} />
              </div>
            ) : (
              <Empty>Esta reunião não tem transcrição.</Empty>
            )}

            {meeting.tasks.length > 0 && (
              <Section title="Suas tarefas">
                <ul className="divide-y">
                  {meeting.tasks.map((task) => (
                    <MeetingTask key={task.id} task={task} />
                  ))}
                </ul>
              </Section>
            )}
            <List title="Decisões" items={meeting.decisions} />
            <List title="Pendências" items={meeting.pendingItems} />
            <List title="Assuntos" items={meeting.topics} />

            {transcripts.map((t) => (
              <details key={t.id} className="border-t pt-4">
                <summary className="cursor-pointer text-[15px] text-ink">{t.title}</summary>
                {t.webLink && (
                  <a href={t.webLink} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-ink-3 underline underline-offset-4 hover:text-ink">
                    Abrir no Drive
                  </a>
                )}
                <p className="mt-4 max-w-prose text-[15px] leading-7 whitespace-pre-wrap">{t.content}</p>
              </details>
            ))}

            {meeting.summary && transcripts.length > 0 && (
              <div className="space-y-3 border-t pt-6">
                {meeting.analysisModel && <p className="text-sm text-ink-3">Resumo feito por {meeting.analysisModel}.</p>}
                <SummaryButton meetingId={meeting.id} redo />
              </div>
            )}
          </div>
        </article>
      </WithAssistant>
    </DashboardProvider>
  );
}
