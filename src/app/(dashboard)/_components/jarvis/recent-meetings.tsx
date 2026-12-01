"use client";

import Link from "next/link";
import { MeetingRow } from "@/components/meeting-row";
import type { MeetingStatus } from "@/lib/meetings";
import { MeetingsProvider, useMeetings } from "../../reunioes/context";
import { useDashboard } from "../../context";
import { HudPanel } from "./hud";

const MAX_SHOWN = 5;

/** Primeiro o que tem resumo ou pede uma ação; por último as que ainda não têm transcrição. */
const ORDER: Record<MeetingStatus, number> = { "sem-resumo": 0, resumida: 1, "sem-transcricao": 2, agendada: 3 };

function List() {
  const { data } = useDashboard();
  const { workingOn, summarize } = useMeetings();
  // A lista já vem da mais recente para a mais antiga; a ordenação é estável.
  const meetings = [...data.recentMeetings].sort((a, b) => ORDER[a.status] - ORDER[b.status]).slice(0, MAX_SHOWN);

  if (meetings.length === 0) {
    return <p className="text-sm text-gray-500">Nenhuma reunião desde o último dia útil.</p>;
  }

  return (
    <>
      <ul className="divide-y">
        {meetings.map((m) => (
          <MeetingRow
            key={m.id}
            meeting={m}
            working={workingOn === m.id}
            busy={workingOn !== null}
            onSummarize={(redo) => summarize(m.id, redo)}
          />
        ))}
      </ul>
      <Link href="/reunioes" className="mt-4 inline-block text-sm text-hud-cyan hover:underline">
        Ver todas as reuniões →
      </Link>
    </>
  );
}

/** Reuniões que já aconteceram, com resumo ou com o botão para gerá-lo. */
export function RecentMeetingsPanel() {
  const { data } = useDashboard();
  const pending = data.recentMeetings.filter((m) => m.status === "sem-resumo").length;

  return (
    <HudPanel label="Reuniões recentes" code={pending > 0 ? `${pending} sem resumo` : undefined}>
      <MeetingsProvider>
        <List />
      </MeetingsProvider>
    </HudPanel>
  );
}
