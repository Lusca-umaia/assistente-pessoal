"use client";

import { HistoryIcon, SparklesIcon } from "lucide-react";
import { CardHeading } from "@/components/card-heading";
import { EmptyState } from "@/components/empty-state";
import { MeetingCard } from "@/components/meeting-card";
import { PageHeader } from "@/components/page-header";
import { SuggestionContent } from "@/components/suggestion-content";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useDashboard } from "../context";
import { AgendaCard, NotesCard, TasksCard } from "./side-cards";
import { SyncButton, SyncStatus } from "./sync-status";

function SuggestionCard() {
  const { data, isSyncing } = useDashboard();
  const s = data.suggestion;

  return (
    <Card>
      <CardHeading
        icon={<SparklesIcon />}
        title="Sugestão do dia"
        description={
          s
            ? `Gerada por ${s.model} às ${new Date(s.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
            : "Com base na agenda, nas reuniões e nas suas observações"
        }
      />
      <CardContent>
        {s ? (
          <SuggestionContent suggestion={s.content} />
        ) : isSyncing ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : (
          <EmptyState
            icon={<SparklesIcon />}
            title="Ainda não há sugestão para hoje"
            description='Clique em "Atualizar agora" para a IA montar o seu dia.'
          />
        )}
      </CardContent>
    </Card>
  );
}

function PreviousMeetingsCard() {
  const { data } = useDashboard();

  return (
    <Card>
      <CardHeading icon={<HistoryIcon />} title="Reuniões anteriores" description={data.previousDayLabel} />
      <CardContent>
        {data.previousMeetings.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon />}
            title="Nenhuma reunião nesse dia"
            description="Quando houver reuniões com transcrição, os resumos aparecem aqui."
          />
        ) : (
          <div className="divide-y divide-gray-100">
            {data.previousMeetings.map((m) => (
              <MeetingCard key={m.id} meeting={m} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Página "Hoje": sugestão, reuniões anteriores, agenda, tarefas e observações. */
export function DashboardView() {
  const { data } = useDashboard();

  return (
    <>
      <PageHeader
        title={`Bom dia${data.firstName ? `, ${data.firstName}` : ""}`}
        description={data.todayLabel}
        actions={<SyncButton />}
      />
      <SyncStatus />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <SuggestionCard />
          <PreviousMeetingsCard />
        </div>
        <div className="space-y-6">
          <AgendaCard />
          <TasksCard />
          <NotesCard />
        </div>
      </div>
    </>
  );
}
