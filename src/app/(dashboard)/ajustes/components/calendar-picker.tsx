"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { setCalendarsAction } from "@/actions/integrations";
import { Button } from "@/components/button";
import { Toggle } from "@/components/form";
import type { CalendarInfo } from "@/services/google/calendar";

/** As agendas da conta e as que o Jarvis lê. */
export interface CalendarChoice {
  all: CalendarInfo[];
  chosen: string[];
}

const hintOf = (calendar: CalendarInfo) =>
  calendar.primary ? "A principal. As reuniões dela vão para Reuniões, com resumo da transcrição." : "Ocupa o horário no dia. Só vai para Reuniões o que tiver link do Meet.";

/** Liga e desliga cada agenda do Google: o que estiver ligado entra no dia e no plano. */
export function CalendarPicker({ choice, onClose }: { choice: CalendarChoice; onClose: () => void }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(() => new Set(choice.chosen));
  const [pending, startTransition] = useTransition();
  const changed = chosen.size !== choice.chosen.length || choice.chosen.some((id) => !chosen.has(id));

  const toggle = (id: string, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const save = () =>
    startTransition(async () => {
      const result = await setCalendarsAction([...chosen]);
      if (!result.ok) return void toast.error(result.error);
      toast.success(chosen.size === 1 ? "O Jarvis lê 1 agenda." : `O Jarvis lê ${chosen.size} agendas.`);
      router.refresh();
      onClose();
    });

  return (
    <section aria-label="Agendas que o Jarvis lê">
      <p className="mb-4 max-w-prose text-sm text-ink-3">Os compromissos das agendas ligadas entram no dia, no plano e nas respostas do Jarvis.</p>
      <ul className="space-y-4">
        {choice.all.map((calendar) => (
          <li key={calendar.id}>
            <Toggle
              label={calendar.primary ? "Principal" : calendar.name}
              hint={hintOf(calendar)}
              checked={chosen.has(calendar.id)}
              disabled={pending}
              onChange={(on) => toggle(calendar.id, on)}
            />
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={save} busy={pending} disabled={!changed || chosen.size === 0}>
          Salvar agendas
        </Button>
        <Button onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        {chosen.size === 0 && <p className="text-sm text-late">Ligue pelo menos uma agenda.</p>}
      </div>
    </section>
  );
}
