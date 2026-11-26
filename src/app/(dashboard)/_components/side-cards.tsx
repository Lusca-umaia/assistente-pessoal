"use client";

import { CalendarDaysIcon, ListChecksIcon, NotebookPenIcon, VideoIcon } from "lucide-react";
import { CardHeading } from "@/components/card-heading";
import { TaskItem } from "@/components/task-item";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDashboard } from "../context";

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl border-2 border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500">
    {children}
  </p>
);

/** Compromissos de hoje, com conflitos destacados. */
export function AgendaCard() {
  const { data } = useDashboard();
  const conflicts = new Set(data.conflictIds);

  return (
    <Card>
      <CardHeading
        icon={<CalendarDaysIcon />}
        title="Agenda de hoje"
        description={`${data.agenda.length} compromisso${data.agenda.length === 1 ? "" : "s"}${conflicts.size ? " · há conflitos" : ""}`}
      />
      <CardContent>
        {data.agenda.length === 0 ? (
          <Empty>Nenhum compromisso hoje.</Empty>
        ) : (
          <ul className="-my-2 divide-y divide-gray-100">
            {data.agenda.map((m) => (
              <li key={m.id} className={cn("flex items-center gap-3 py-2.5", m.ended && "opacity-50")}>
                <span className="w-24 shrink-0 text-xs font-medium text-gray-500 tabular-nums">{m.time}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">{m.title}</span>
                {conflicts.has(m.id) && <Badge variant="warning">conflito</Badge>}
                {m.meetLink && !m.ended && (
                  <a
                    href={m.meetLink}
                    target="_blank"
                    rel="noreferrer"
                    title="Entrar no Meet"
                    className="rounded-md p-1 text-gray-400 hover:bg-xor-navy/5 hover:text-xor-navy"
                  >
                    <VideoIcon className="size-4" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** Tarefas do usuário ainda em aberto. */
export function TasksCard() {
  const { data } = useDashboard();

  return (
    <Card>
      <CardHeading
        icon={<ListChecksIcon />}
        title="Suas tarefas"
        description="Identificadas nas reuniões"
        action={data.openTasks.length > 0 && <Badge variant="lime">{data.openTasks.length}</Badge>}
      />
      <CardContent>
        {data.openTasks.length === 0 ? (
          <Empty>Nenhuma tarefa pendente.</Empty>
        ) : (
          <ul className="-my-2 divide-y divide-gray-100">
            {data.openTasks.map((task) => (
              <TaskItem key={task.id} task={task} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** Observações do dia; entram na sugestão da IA. */
export function NotesCard() {
  const { note, setNote, noteSaved, saveNote, isSavingNote, isSyncing } = useDashboard();

  return (
    <Card>
      <CardHeading icon={<NotebookPenIcon />} title="Observações do dia" description="A IA considera isso na sugestão" />
      <CardContent className="space-y-3">
        <Textarea
          rows={4}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex.: priorizar a entrega do relatório; sair às 17h..."
          maxLength={5000}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={noteSaved || isSavingNote} onClick={() => saveNote()}>
            Salvar
          </Button>
          <Button size="sm" disabled={isSavingNote || isSyncing} onClick={() => saveNote({ andSync: true })}>
            Salvar e atualizar sugestão
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
