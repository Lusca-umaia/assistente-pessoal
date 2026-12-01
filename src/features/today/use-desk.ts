"use client";

import { useCallback, useMemo, useState } from "react";
import { buildDayPlan } from "@/services/focus/plan";
import type { DrawerId } from "@/services/jarvis/commands";
import { useDashboard } from "@/features/dashboard/context";
import { useClosing } from "./use-closing";
import { useMinute } from "@/lib/hooks";
import { useProposal } from "@/features/tasks/use-proposal";
import { useTaskActions } from "@/features/tasks/use-task-actions";

/** Estado da mesa de trabalho: o plano do dia, a fila de foco, a gaveta aberta, o fechamento e a proposta de tarefas. */
export function useDesk() {
  const { data } = useDashboard();
  const minute = useMinute();
  const actions = useTaskActions();
  const closing = useClosing(actions);
  const proposal = useProposal(actions);
  const [drawer, setDrawer] = useState<DrawerId | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);

  // Recalcula a cada minuto e a cada mudança nas tarefas.
  const plan = useMemo(
    () => (minute === null ? null : buildDayPlan(data, new Date(minute * 60_000), skipped)),
    [data, minute, skipped],
  );

  const total = plan?.candidates.length ?? 0;
  const skip = useCallback(
    (key: string) =>
      setSkipped((list) => {
        const next = [...list.filter((k) => k !== key), key];
        // Deu a volta em todas: começa de novo pela ordem original.
        return next.length >= total ? [] : next;
      }),
    [total],
  );

  return { plan, skip, drawer, setDrawer, actions, closing, proposal };
}

export type Desk = ReturnType<typeof useDesk>;
