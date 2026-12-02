"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { chooseTask, type Command, type DrawerId, findTask, isRefusal, normalize, parseCommand } from "@/services/jarvis/commands";
import { reasonSentence } from "@/services/focus/plan";
import { describe } from "@/services/tasks/arrange";
import { draftTaskAction } from "@/actions/proposal";
import { type GuessedField, guessByRule } from "@/services/tasks/infer";
import { newTaskRequest, parseNewTask } from "@/services/tasks/parse";
import { createItem, problemOf, type Proposal, type TaskFields } from "@/services/tasks/proposal";
import { useDashboard } from "@/features/dashboard/context";
import type { PersonalTask } from "@/services/dashboard/types";
import { readStored } from "@/lib/hooks";
import type { Desk } from "@/features/today/use-desk";
import type { Show } from "@/features/show/use-show";

/** O que fazer com o que foi dito. */
type Outcome =
  /** Responde em voz alta e, se havia apresentação, continua (`stay`: não continua). */
  | { kind: "reply"; text: string; stay?: boolean; after?: () => void }
  /** Já foi feito e não precisa de resposta. */
  | { kind: "silent" }
  /** Não é comando: vai para o chat. */
  | { kind: "chat" };

/** Preferência: gravar sem perguntar quando o comando diz tudo. */
export const DIRECT_KEY = "jarvis:criar-direto";

const CHAT: Outcome = { kind: "chat" };
const SILENT: Outcome = { kind: "silent" };
const reply = (text: string, extra: { stay?: boolean; after?: () => void } = {}): Outcome => ({ kind: "reply", text, ...extra });

const HELP =
  "Você pode dizer: cria uma tarefa, organiza a semana, remarca as atrasadas, conclui essa, adia para sexta, troca de tarefa, desfaz, mostra as notícias, abre as tarefas, fecha o dia, sincroniza e repete a apresentação. O resto eu respondo como pergunta.";

const DRAWER_TEXT: Record<DrawerId, { open: string; missing: string }> = {
  clima: { open: "Aqui está o clima.", missing: "O clima está desconectado." },
  mercado: { open: "Aqui estão as cotações.", missing: "As cotações estão desconectadas." },
  email: { open: "Aqui estão os seus e-mails.", missing: "O Gmail está desconectado." },
  noticias: { open: "Aqui estão as notícias.", missing: "As notícias estão desconectadas." },
};

type TaskCommand = Extract<Command, { type: "complete" | "postpone" | "place" }>;

/** O que foi dito, já interpretado. */
type Intent =
  | { kind: "create"; request: string }
  | { kind: "command"; command: Command } | { kind: "choice"; command: TaskCommand; task: PersonalTask } | { kind: "refusal" };

const MAX_OPTIONS = 3;

/** Executa os comandos da mesa de trabalho e da apresentação. */
export function useCommands({ desk, show, openClosing }: { desk: Desk; show: Show; openClosing: () => void }) {
  const { data, startSync } = useDashboard();
  const router = useRouter();
  /** Comando que espera saber qual tarefa ("qual delas?"). */
  const pending = useRef<{ command: TaskCommand; options: PersonalTask[] } | null>(null);

  /** A tarefa do comando, ou a resposta quando não dá para saber qual é. */
  const resolve = useCallback(
    (command: TaskCommand): { task: PersonalTask } | { outcome: Outcome } => {
      const { target: said } = command;
      const strict = command.type === "place" || command.strict;
      if (said === null) {
        const task = desk.plan?.focus?.task;
        return task ? { task } : { outcome: reply("Não há uma tarefa em foco agora. Diga o nome dela.") };
      }
      const match = findTask(said, data.tasks.open);
      if (match.kind === "one") return { task: match.task };
      if (match.kind === "many") {
        const options = match.tasks.slice(0, MAX_OPTIONS);
        pending.current = { command, options };
        return { outcome: reply(`Há mais de uma: ${options.map((t) => t.title).join("; ")}. Qual delas?`, { stay: true }) };
      }
      return { outcome: strict ? reply(`Não encontrei nenhuma tarefa em aberto parecida com “${said}”.`) : CHAT };
    },
    [data.tasks.open, desk.plan],
  );

  const apply = useCallback(
    async (command: TaskCommand, task: PersonalTask): Promise<Outcome> => {
      const { complete, postpone } = desk.actions;
      if (command.type === "place") {
        if (task.source === "meeting") return reply(`${task.title} veio de uma reunião. Leve para o Notion antes de marcar um dia.`);
        if (show.phase !== "done") show.finish();
        return reply((await desk.proposal.openPlace(task)).message, { stay: true });
      }
      const result = await (command.type === "complete" ? complete(task) : postpone(task, command.date, command.label));
      return reply(result.message);
    },
    [desk.actions, desk.proposal, show],
  );

  /**
   * "Cria uma tarefa…": a ficha abre na hora com o que a regra entendeu, e a IA completa
   * título, área, dia, prioridade e esforço. Grava direto se a pessoa preferir e nada faltar.
   */
  const create = useCallback(
    async (request: string): Promise<Outcome> => {
      const options = data.taskOptions;
      if (!options) return reply("O Notion está desconectado. Conecte em Ajustes para eu criar tarefas.");
      if (show.phase !== "done") show.finish();
      desk.setDrawer(null);
      desk.closing.close();

      const { fields, guessedArea } = parseNewTask(request, data.today, options, [...data.tasks.open, ...data.tasks.doneToday]);
      // O que a pessoa disse com todas as letras vale mais que o que a IA deduzir.
      const said: Partial<TaskFields> = {
        ...(fields.area && !guessedArea && { area: fields.area }),
        ...(fields.priority && { priority: fields.priority }),
        ...(fields.effort && { effort: fields.effort }),
        ...(fields.recurrence && { recurrence: fields.recurrence }),
      };
      const hint = guessByRule(fields.title, options);
      const guessed: GuessedField[] = guessedArea && fields.area ? ["area"] : [];
      if (!fields.priority && hint.priority) guessed.push("priority");
      if (!fields.effort && hint.effort) guessed.push("effort");
      const items = [
        createItem(
          { ...fields, priority: fields.priority ?? hint.priority, effort: fields.effort ?? hint.effort },
          { guessed, reason: guessed.some((f) => f !== "area") ? hint.reason : null },
        ),
      ];
      const draft: Proposal = { origin: "pessoa", message: describe(items, data.today), items, pending: data.ai.enabled && fields.title !== "" };
      desk.proposal.open(draft);
      if (!fields.title) return reply("Qual é a tarefa?", { stay: true });

      let proposal = draft;
      if (draft.pending) {
        const drafted = await draftTaskAction(request).catch(() => null);
        const better = drafted?.proposal?.items.map((i) =>
          i.kind === "create" && drafted.proposal?.items.length === 1 ? { ...i, fields: { ...i.fields, ...said }, guessed: i.guessed.filter((f) => !(f in said)) } : i,
        );
        const next: Proposal = better ? { origin: "ia", message: describe(better, data.today), items: better } : { ...draft, pending: false };
        // A pessoa já mexeu na ficha (ou fechou): fica o que ela fez.
        if (!desk.proposal.replace(draft, next)) return SILENT;
        proposal = next;
      }

      const only = proposal.items.length === 1 ? proposal.items[0] : null;
      const sure = only?.kind === "create" && !only.guessed.includes("area") && problemOf(only, options) === null;
      if (readStored(DIRECT_KEY) === "1" && sure) return reply((await desk.proposal.apply(proposal)).message);
      return reply(proposal.message, { stay: true });
    },
    [data, desk, show],
  );

  const swap = useCallback((): Outcome => {
    const focus = desk.plan?.focus;
    const next = desk.plan?.candidates.find((c) => c.task.key !== focus?.task.key);
    if (!focus || !next) return reply("Não há outra tarefa para colocar no lugar.");
    desk.skip(focus.task.key);
    return reply(`${next.task.title}. ${reasonSentence(next.reasons)}`);
  }, [desk]);

  const runCommand = useCallback(
    async (intent: Intent): Promise<Outcome> => {
      if (intent.kind === "create") return create(intent.request);
      if (intent.kind === "refusal") {
        if (desk.proposal.proposal) {
          desk.proposal.close();
          return reply("Tudo bem, não gravei nada.");
        }
        if (!desk.closing.open) return reply("Tudo bem, não mudei nada.");
        desk.closing.close();
        return reply("Tudo bem, o dia continua aberto.");
      }
      if (intent.kind === "choice") return apply(intent.command, intent.task);

      const { command } = intent;
      switch (command.type) {
        case "complete":
        case "place":
        case "postpone": {
          const found = resolve(command);
          return "task" in found ? apply(command, found.task) : found.outcome;
        }
        case "undo":
          return reply((await desk.actions.undo()).message);
        case "swap":
          return swap();

        case "open": {
          const available: Record<DrawerId, boolean> = {
            clima: data.weather !== null,
            mercado: Boolean(data.quotes?.length),
            email: data.email.connected,
            noticias: data.news.length > 0,
          };
          const text = DRAWER_TEXT[command.drawer];
          if (!available[command.drawer]) return reply(`${text.missing} Dá para conectar em Ajustes.`);
          if (show.phase !== "done") show.finish();
          desk.setDrawer(command.drawer);
          return reply(text.open, { stay: true });
        }
        case "close":
          desk.setDrawer(null);
          desk.closing.close();
          desk.proposal.close();
          return SILENT;
        case "go":
          return reply(`Abrindo ${command.label}.`, { stay: true, after: () => router.push(command.path) });

        case "closing":
          openClosing();
          return SILENT;
        case "arrange": {
          if (!data.taskOptions) return reply("O Notion está desconectado. Conecte em Ajustes para eu remarcar tarefas.");
          const area = command.area === null ? null : data.taskOptions.areas.find((a) => normalize(a.name) === command.area);
          if (area === undefined) return CHAT; // não é o nome de uma área
          if (show.phase !== "done") show.finish();
          desk.setDrawer(null);
          desk.closing.close();
          return reply((await desk.proposal.openArrange(command.scope, area?.name ?? null)).message, { stay: true });
        }
        case "confirm": {
          if (desk.proposal.proposal) return desk.proposal.saving ? SILENT : reply((await desk.proposal.confirm()).message);
          if (!desk.closing.open) return CHAT;
          if (desk.closing.loading) return reply("Ainda estou consultando a agenda. Um instante.");
          if (desk.closing.saving) return SILENT;
          return reply((await desk.closing.confirm()).message);
        }

        case "sync":
          void startSync("manual");
          return reply("Sincronizando.");
        case "help":
          return reply(HELP);

        case "replay":
          desk.setDrawer(null);
          show.restart();
          return SILENT;
        case "next":
          if (show.phase === "done") return swap();
          show.skip();
          return SILENT;
        case "resume":
          if (show.phase !== "paused") return CHAT;
          show.resume();
          return SILENT;
        case "quiet":
          return SILENT;
      }
    },
    [apply, create, data, desk, openClosing, resolve, router, show, startSync, swap],
  );

  /** Interpreta o que foi dito. `null` quando é pergunta para o chat. */
  const parse = useCallback(
    (text: string): Intent | null => {
      const waiting = pending.current;
      pending.current = null; // a resposta vale só para a próxima fala
      if (waiting) {
        if (isRefusal(text)) return { kind: "refusal" };
        const task = chooseTask(text, waiting.options);
        if (task) return { kind: "choice", command: waiting.command, task };
      }
      if ((desk.closing.open || desk.proposal.proposal) && isRefusal(text)) return { kind: "refusal" };
      const request = newTaskRequest(text);
      if (request !== null) return { kind: "create", request };
      const command = parseCommand(text, data.today);
      return command && { kind: "command", command };
    },
    [data.today, desk.closing.open, desk.proposal.proposal],
  );

  return { parse, runCommand };
}
