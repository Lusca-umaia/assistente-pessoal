"use client";

import { useCallback, useMemo, useState } from "react";
import { buildDayPlan } from "@/services/focus/plan";
import { useDashboard } from "../../context";
import { useMinute } from "./hooks";
import { useTaskActions } from "./use-task-actions";

/** Painéis que abrem pelos chips do topo da tela Hoje. */
export type DrawerId = "clima" | "mercado" | "noticias" | "semana";

/** Estado da mesa de trabalho: o plano do dia, a fila de foco e a gaveta aberta. */
export function useDesk() {
  const { data } = useDashboard();
  const minute = useMinute();
  const actions = useTaskActions();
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

  return { plan, skip, drawer, setDrawer, actions };
}

export type Desk = ReturnType<typeof useDesk>;
