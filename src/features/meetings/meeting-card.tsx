import Link from "next/link";
import { FileTextIcon, UsersIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { MeetingView } from "@/lib/meetings";
import { TaskItem } from "./meeting-task";

function Section({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">{title}</h4>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-gray-700 marker:text-xor-slate/50">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Reunião com resumo, decisões, pendências e as tarefas do usuário. */
export function MeetingCard({ meeting }: { meeting: MeetingView }) {
  const analyzed = !!meeting.summary;

  return (
    <article className="py-6 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <Link href={`/reunioes/${meeting.id}`} className="font-semibold text-gray-900 hover:text-xor-navy hover:underline">
            {meeting.title}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
            <span className="font-medium tabular-nums">{meeting.time}</span>
            {meeting.participants.length > 0 && (
              <span className="flex items-center gap-1">
                <UsersIcon className="size-3.5" />
                {meeting.participants.slice(0, 4).join(", ")}
                {meeting.participants.length > 4 && ` +${meeting.participants.length - 4}`}
              </span>
            )}
            {meeting.transcripts.map((t) => (
              <a
                key={t.id}
                href={t.webLink ?? "#"}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 hover:text-xor-navy"
              >
                <FileTextIcon className="size-3.5" />
                {t.title}
              </a>
            ))}
          </div>
        </div>
        {!analyzed && (
          <Badge variant="secondary" className="rounded-md">
            {meeting.transcripts.length > 0 ? "Aguardando análise" : "Sem transcrição"}
          </Badge>
        )}
      </div>

      {analyzed && (
        <>
          <p className="mt-3 text-sm leading-6 text-gray-700">{meeting.summary}</p>
          <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {meeting.tasks.length > 0 && (
              <div className="rounded-xl bg-xor-navy/3 p-3 ring-1 ring-xor-navy/10 ring-inset sm:col-span-2">
                <h4 className="text-[11px] font-semibold tracking-wide text-xor-navy uppercase">Suas tarefas</h4>
                <ul className="mt-1">
                  {meeting.tasks.map((task) => (
                    <TaskItem key={task.id} task={task} />
                  ))}
                </ul>
              </div>
            )}
            <Section title="Decisões" items={meeting.decisions} />
            <Section title="Pendências" items={meeting.pendingItems} />
            <Section title="Assuntos" items={meeting.topics} />
          </div>
        </>
      )}
    </article>
  );
}
