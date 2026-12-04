"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { applyProposalAction, undoProposalAction } from "@/actions/proposal";
import { arrange, arrangeOne, type ArrangeScope, describeDone } from "@/lib/tasks/arrange";
import { createItem, MAX_ITEMS, type Proposal, type TaskFields } from "@/lib/tasks/proposal";
import { problemOf } from "@/utils/validations/task-schema";
import { getUpcomingAction } from "@/actions/day";
import { useDashboard } from "@/context/dashboard-context";
import type { PersonalTask } from "@/@types/dashboard";
import type { ActionResult, TaskActions } from "./use-task-actions";

const FAILED = "Não foi possível gravar. Tente de novo.";

/** A proposta aberta: correções, confirmação e desfazer. */
export function useProposal(actions: TaskActions) {
  const { data } = useDashboard();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [saving, setSaving] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const { remember } = actions;
  const latest = useRef(proposal);
  useEffect(() => {
    latest.current = proposal;
  });

  const open = useCallback((next: Proposal) => {
    setShowProblems(false);
    setProposal(next);
  }, []);
  const close = useCallback(() => setProposal(null), []);
  /** Troca o rascunho pela versão completa, se a pessoa ainda não mexeu nele. */
  const replace = useCallback((from: Proposal, to: Proposal) => {
    if (latest.current !== from) return false;
    latest.current = to;
    setProposal((p) => (p === from ? to : p));
    return true;
  }, []);

  const openBlank = useCallback(() => open({ origin: "pessoa", message: "", items: [createItem({})] }), [open]);

  /** Leva uma tarefa de reunião para as tarefas, com área, dia e prioridade. */
  const openFromMeeting = useCallback(
    (task: PersonalTask) =>
      open({
        origin: "pessoa",
        message: "",
        items: [createItem({ title: task.title, due: task.dueDate && task.dueDate >= data.today ? task.dueDate : null }, { meetingTaskId: task.id, note: "Veio de uma reunião." })],
      }),
    [data.today, open],
  );

  /** Sugere dias por regra. Devolve o que dizer. */
  const openArrange = useCallback(
    async (scope: ArrangeScope, area: string | null = null): Promise<ActionResult> => {
      setArranging(true);
      try {
        const events = (await getUpcomingAction().catch(() => null)) ?? [];
        const next = arrange(data, events, scope, area);
        if (!next) {
          const message = area ? `Não há o que marcar em ${area}.` : "Não há o que remarcar: está tudo com dia marcado.";
          toast.info(message);
          return { ok: false, message };
        }
        open(next);
        return { ok: true, message: next.message };
      } finally {
        setArranging(false);
      }
    },
    [data, open],
  );

  const openPlace = useCallback(
    async (task: PersonalTask): Promise<ActionResult> => {
      const events = (await getUpcomingAction().catch(() => null)) ?? [];
      const next = arrangeOne(data, events, task);
      open(next);
      return { ok: true, message: next.message };
    },
    [data, open],
  );

  const change = useCallback((edit: (items: Proposal["items"]) => Proposal["items"]) => {
    setProposal((p) => {
      if (!p) return p;
      const items = edit(p.items);
      // Mexeu: o que a pessoa escolheu vale mais que o que a IA ainda vai sugerir.
      return items.length > 0 ? { ...p, items, pending: false } : null;
    });
  }, []);
  const patch = useCallback(
    (id: string, fields: Partial<TaskFields>) =>
      change((items) =>
        items.map((i) =>
          i.id === id && i.kind === "create" ? { ...i, fields: { ...i.fields, ...fields }, guessed: i.guessed.filter((f) => !(f in fields)) } : i,
        ),
      ),
    [change],
  );
  /** A área deixou de existir: quem a usava precisa escolher outra. */
  const dropArea = useCallback(
    (area: string) => change((items) => items.map((i) => (i.kind === "create" && i.fields.area === area ? { ...i, fields: { ...i.fields, area: null } } : i))),
    [change],
  );
  /** Corrige o valor novo de um campo numa tarefa que vai mudar. */
  const patchEdit = useCallback(
    (id: string, fields: Partial<TaskFields>) => change((items) => items.map((i) => (i.id === id && i.kind === "edit" ? { ...i, changes: { ...i.changes, ...fields } } : i))),
    [change],
  );
  const setDay = useCallback((id: string, to: string | null) => change((items) => items.map((i) => (i.id === id && i.kind === "move" ? { ...i, to } : i))), [change]);
  const remove = useCallback((id: string) => change((items) => items.filter((i) => i.id !== id)), [change]);
  const addBlank = useCallback(() => change((items) => (items.length < MAX_ITEMS ? [...items, createItem({})] : items)), [change]);

  /** Grava a proposta (ou a que for passada, sem abrir). */
  const apply = useCallback(
    async (target: Proposal): Promise<ActionResult> => {
      const problem = target.items.map((i) => problemOf(i, data.taskOptions)).find(Boolean);
      if (problem) {
        setShowProblems(true);
        return { ok: false, message: problem };
      }
      setSaving(true);
      try {
        const result = await applyProposalAction({
          origin: target.origin,
          items: target.items.map((i) => {
            switch (i.kind) {
              case "create":
                return { kind: "create" as const, fields: i.fields, meetingTaskId: i.meetingTaskId };
              case "move":
                return { kind: "move" as const, taskId: i.taskId, to: i.to };
              case "edit":
                return { kind: "edit" as const, taskId: i.taskId, changes: i.changes };
              case "delete":
                return { kind: "delete" as const, taskId: i.taskId };
            }
          }),
        });
        if (!result.ok) {
          toast.error(result.error);
          return { ok: false, message: result.error };
        }
        const { failed, changeIds } = result.data;
        const done = describeDone(result.data);
        if (changeIds.length > 0) {
          remember(done, async () => {
            const undone = await undoProposalAction(changeIds).catch(() => null);
            if (!undone?.ok) return { ok: false, message: undone?.error ?? FAILED };
            return undone.data.failed > 0
              ? { ok: false, message: "Parte das mudanças não pôde ser desfeita." }
              : { ok: true, message: "Desfeito. As tarefas estão como antes." };
          });
        }
        if (failed.length > 0) {
          const first = target.items[failed[0].index];
          const message = `${first ? (first.kind === "create" ? first.fields.title : first.title) : failed[0].title}: ${failed[0].error}`;
          toast.error(message);
          // Fica na tela só o que não foi gravado.
          const left = new Set(failed.map((f) => target.items[f.index]?.id));
          setProposal((p) => p && { ...p, items: p.items.filter((i) => left.has(i.id)) });
          return { ok: false, message: `${changeIds.length > 0 ? `${done} ` : ""}Não consegui gravar ${message}` };
        }
        setProposal(null);
        return { ok: true, message: done };
      } catch {
        toast.error(FAILED);
        return { ok: false, message: FAILED };
      } finally {
        setSaving(false);
      }
    },
    [data.taskOptions, remember],
  );

  const confirm = useCallback(
    async (): Promise<ActionResult> => (proposal ? apply(proposal) : { ok: false, message: "Não há nada para confirmar." }),
    [apply, proposal],
  );

  return useMemo(
    () => ({ proposal, saving, arranging, showProblems, open, close, replace, openBlank, openFromMeeting, openArrange, openPlace, patch, patchEdit, dropArea, setDay, remove, addBlank, apply, confirm }),
    [addBlank, apply, arranging, close, confirm, dropArea, open, openArrange, openBlank, openFromMeeting, openPlace, patch, patchEdit, proposal, remove, replace, saving, setDay, showProblems],
  );
}

export type ProposalState = ReturnType<typeof useProposal>;
