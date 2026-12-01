"use client";

import { CalendarSearchIcon, FileTextIcon, Loader2Icon, RefreshCwIcon, SparklesIcon, VideoIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MeetingRow } from "@/components/meeting-row";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useMeetings } from "../context";
import type { MeetingDay } from "../types";

/** Como o resumo nasce, em três passos: responde "como eu gero isso?". */
function HowItWorks() {
  const steps = [
    { icon: VideoIcon, text: "A reunião acontece no Meet com a transcrição ligada" },
    { icon: FileTextIcon, text: "A transcrição é encontrada no seu Google Drive" },
    { icon: SparklesIcon, text: "A IA gera o resumo e separa as suas tarefas" },
  ];
  return (
    <ol className="mb-6 grid gap-3 sm:grid-cols-3">
      {steps.map(({ icon: Icon, text }, i) => (
        <li key={i} className="flex items-center gap-3 rounded-lg border px-4 py-3 text-sm text-gray-600">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-hud-cyan/10 text-xs font-semibold text-hud-cyan">
            {i + 1}
          </span>
          <Icon className="size-4 shrink-0 text-gray-500" aria-hidden />
          {text}
        </li>
      ))}
    </ol>
  );
}

export function MeetingsView({ days, pending }: { days: MeetingDay[]; pending: number }) {
  const { workingOn, isRefreshing, summarize, refreshAll } = useMeetings();

  return (
    <>
      <PageHeader
        title="Reuniões"
        description={
          pending > 0
            ? `${pending === 1 ? "1 reunião espera" : `${pending} reuniões esperam`} o próximo passo.`
            : "Resumos e tarefas das suas reuniões."
        }
        actions={
          <Button variant="outline" onClick={refreshAll} disabled={isRefreshing}>
            {isRefreshing ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
            Atualizar tudo
          </Button>
        }
      />

      <HowItWorks />

      {days.length === 0 ? (
        <EmptyState
          icon={<CalendarSearchIcon />}
          title="Nenhuma reunião por aqui ainda"
          description='Clique em "Atualizar tudo" para trazer as reuniões da sua agenda.'
        />
      ) : (
        <div className="space-y-6">
          {days.map((day) => (
            <section key={day.date}>
              <h2 className="mb-2 text-sm font-semibold text-gray-700">
                {day.label} <span className="font-normal text-gray-500">· {day.detail}</span>
              </h2>
              <Card className="py-4">
                <CardContent>
                  <ul className="divide-y">
                    {day.meetings.map((m) => (
                      <MeetingRow
                        key={m.id}
                        meeting={m}
                        working={workingOn === m.id}
                        busy={workingOn !== null}
                        onSummarize={(redo) => summarize(m.id, redo)}
                      />
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
