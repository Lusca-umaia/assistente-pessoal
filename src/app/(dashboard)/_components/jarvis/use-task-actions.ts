"use client";

import { useCallback, useMemo, useRef } from "react";
import { toast } from "sonner";
import { moveTaskAction, setNotionTaskDoneAction } from "@/actions/notion";
import { setTaskDone } from "@/actions/tasks";
import { useDashboard } from "../../context";
import type { PersonalTask } from "../../types";

/** O que aconteceu, em uma frase que serve para a tela e para a voz. */
export interface ActionResult {
  ok: boolean;
  message: string;
}

const FAILED = "Não foi possível atualizar a tarefa. Tente de novo.";

async function setDone(task: PersonalTask, done: boolean): Promise<string | null> {
  try {
    if (task.source === "meeting") {
      await setTaskDone(task.id, done);
      return null;
    }
    // Ao reabrir, volta para o status que tinha (por exemplo, "Fazendo").
    const result = await setNotionTaskDoneAction(task.id, done, done ? undefined : (task.status ?? undefined));
    return result.ok ? null : result.error;
  } catch {
    return FAILED;
  }
}

async function move(task: PersonalTask, date: string | null) {
  try {
    return await moveTaskAction(task.id, date);
  } catch {
    return { ok: false as const, error: FAILED };
  }
}

/** Concluir, adiar e desfazer: as mesmas ações por botão e por voz. */
export function useTaskActions() {
  const { data } = useDashboard();
  const last = useRef<(() => Promise<ActionResult>) | null>(null);

  const undo = useCallback(async (): Promise<ActionResult> => {
    const action = last.current;
    if (!action) return { ok: false, message: "Não há nada para desfazer." };
    last.current = null;
    return action();
  }, []);

  /** Aviso na tela, com desfazer enquanto esta for a última ação. */
  const notify = useCallback(
    (message: string, revert: () => Promise<ActionResult>, description?: string) => {
      last.current = revert;
      toast.success(message, {
        description,
        action: {
          label: "Desfazer",
          onClick: () => {
            if (last.current === revert) last.current = null;
            void revert().then((r) => (r.ok ? toast.success(r.message) : toast.error(r.message)));
          },
        },
      });
    },
    [],
  );

  const complete = useCallback(
    async (task: PersonalTask): Promise<ActionResult> => {
      const error = await setDone(task, true);
      if (error) {
        toast.error(error);
        return { ok: false, message: error };
      }
      notify(`Concluída: ${task.title}`, async () => {
        const failed = await setDone(task, false);
        return failed ? { ok: false, message: failed } : { ok: true, message: `${task.title} foi reaberta.` };
      });
      return { ok: true, message: `Concluída: ${task.title}.` };
    },
    [notify],
  );

  const postpone = useCallback(
    async (task: PersonalTask, date: string, label: string): Promise<ActionResult> => {
      if (task.source === "meeting") {
        return { ok: false, message: `${task.title} veio de uma reunião e não tem data para mudar.` };
      }
      const result = await move(task, date);
      if (!result.ok) {
        toast.error(result.error);
        return { ok: false, message: result.error };
      }
      const dueBefore = task.dueDate !== null && task.dueDate < date;
      const note = dueBefore ? (task.dueDate! < data.today ? "O prazo dela já passou." : "Atenção: o prazo dela vence antes disso.") : undefined;
      notify(
        `${task.title} ficou para ${label}.`,
        async () => {
          const back = await move(task, result.data.previous);
          return back.ok ? { ok: true, message: `${task.title} voltou para a data anterior.` } : { ok: false, message: back.error };
        },
        note,
      );
      return { ok: true, message: `${task.title} ficou para ${label}.${note ? ` ${note}` : ""}` };
    },
    [data.today, notify],
  );

  return useMemo(() => ({ complete, postpone, undo }), [complete, postpone, undo]);
}

export type TaskActions = ReturnType<typeof useTaskActions>;
