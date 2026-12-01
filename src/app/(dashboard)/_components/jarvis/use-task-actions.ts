"use client";

import { useCallback, useMemo, useRef } from "react";
import { toast } from "sonner";
import { moveAppTaskAction, setTaskDone } from "@/actions/tasks";
import type { PersonalTask } from "../../types";

export type ActionResult = { ok: boolean; message: string };

const FAILED = "Não foi possível atualizar a tarefa. Tente de novo.";

async function setDone(task: PersonalTask, done: boolean): Promise<string | null> {
  try {
    await setTaskDone(task.id, done);
    return null;
  } catch {
    return FAILED;
  }
}

/** Concluir e adiar tarefas, com "Desfazer" no aviso. */
export function useTaskActions() {
  const last = useRef<(() => Promise<ActionResult>) | null>(null);

  /** Aviso na tela, com desfazer enquanto esta for a última ação. */
  const notify = useCallback((message: string, revert: () => Promise<ActionResult>) => {
    last.current = revert;
    toast.success(message, {
      action: {
        label: "Desfazer",
        onClick: () => {
          if (last.current === revert) last.current = null;
          void revert().then((r) => (r.ok ? toast.success(r.message) : toast.error(r.message)));
        },
      },
    });
  }, []);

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

  /** Muda o dia da tarefa. `label`: como o dia aparece no aviso ("amanhã"). */
  const postpone = useCallback(
    async (task: PersonalTask, date: string, label: string): Promise<ActionResult> => {
      const result = await moveAppTaskAction(task.id, date).catch(() => ({ ok: false as const, error: FAILED }));
      if (!result.ok) {
        toast.error(result.error);
        return { ok: false, message: result.error };
      }
      notify(`${task.title} ficou para ${label}.`, async () => {
        const back = await moveAppTaskAction(task.id, result.data.previous).catch(() => ({ ok: false as const, error: FAILED }));
        return back.ok ? { ok: true, message: `${task.title} voltou para a data anterior.` } : { ok: false, message: back.error };
      });
      return { ok: true, message: `${task.title} ficou para ${label}.` };
    },
    [notify],
  );

  return useMemo(() => ({ complete, postpone }), [complete, postpone]);
}

export type TaskActions = ReturnType<typeof useTaskActions>;
