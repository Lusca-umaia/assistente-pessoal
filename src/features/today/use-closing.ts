"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { closingText, type ClosingItem, dayOptions, type Moves, nextDay, pendingItems, type UpcomingEvent } from "@/services/focus/closing";
import { getUpcomingAction } from "@/actions/day";
import { useDashboard } from "@/features/dashboard/context";
import type { ActionResult, TaskActions } from "@/features/tasks/use-task-actions";

/** Fechamento do dia: sugestões, o que a pessoa mudou nelas e a confirmação. */
export function useClosing(actions: TaskActions) {
  const { data } = useDashboard();
  const [open, setOpen] = useState(false);
  /** undefined: carregando; null: sem agenda. */
  const [upcoming, setUpcoming] = useState<UpcomingEvent[] | null | undefined>(undefined);
  const [choices, setChoices] = useState<Moves>({});
  const [chosenStart, setStartWith] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const request = useRef(0);

  const events = useMemo(() => upcoming ?? [], [upcoming]);
  const options = useMemo(() => dayOptions(data), [data]);
  const items = useMemo(() => pendingItems(data, events), [data, events]);
  const done = data.tasks.doneToday;

  /** Escolha da pessoa ou, sem ela, a sugestão. */
  const moves = useMemo(
    () =>
      Object.fromEntries(
        items.filter((i) => i.movable).map(({ task, suggestion }) => [task.key, task.key in choices ? choices[task.key] : (suggestion?.date ?? null)]),
      ) as Moves,
    [choices, items],
  );
  const next = useMemo(() => nextDay(data, events, moves), [data, events, moves]);
  const startWith = next.tasks.some((c) => c.task.key === chosenStart) ? chosenStart : (next.tasks[0]?.task.key ?? null);

  const close = useCallback(() => {
    request.current++;
    setOpen(false);
  }, []);

  /** Abre e devolve o resumo falado (null se fechou antes de carregar). */
  const start = useCallback(async () => {
    const id = ++request.current;
    setChoices({});
    setStartWith(null);
    setUpcoming(undefined);
    setOpen(true);
    const loaded = await getUpcomingAction().catch(() => null);
    if (request.current !== id) return null;
    setUpcoming(loaded);
    const suggested = pendingItems(data, loaded ?? []);
    const byKey = Object.fromEntries(suggested.map((i: ClosingItem) => [i.task.key, i.suggestion?.date ?? null]));
    return closingText(data.tasks.doneToday, suggested, nextDay(data, loaded ?? [], byKey));
  }, [data]);

  const choose = useCallback((key: string, date: string | null) => setChoices((c) => ({ ...c, [key]: date })), []);

  const confirm = useCallback(async (): Promise<ActionResult> => {
    setSaving(true);
    try {
      const list = items.flatMap(({ task }) => (moves[task.key] ? [{ task, date: moves[task.key]! }] : []));
      const result = await actions.closeDay({ moves: list, done: done.length, startWith });
      if (result.ok) close();
      return result;
    } finally {
      setSaving(false);
    }
  }, [actions, close, done.length, items, moves, startWith]);

  return {
    open,
    loading: upcoming === undefined,
    /** A agenda não está disponível. */
    withoutAgenda: upcoming === null,
    items,
    done,
    options,
    moves,
    next,
    startWith,
    saving,
    start,
    close,
    choose,
    setStartWith,
    confirm,
  };
}

export type Closing = ReturnType<typeof useClosing>;
