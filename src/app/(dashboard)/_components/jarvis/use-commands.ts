"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { chooseTask, type Command, type DrawerId, findTask, isRefusal, parseCommand } from "@/services/jarvis/commands";
import { reasonSentence } from "@/services/focus/plan";
import { useDashboard } from "../../context";
import type { PersonalTask } from "../../types";
import type { Desk } from "./use-desk";
import type { Show } from "./use-show";

/** O que fazer com o que foi dito. */
export type Outcome =
  /** Responde em voz alta e, se havia apresentação, continua (`stay`: não continua). */
  | { kind: "reply"; text: string; stay?: boolean; after?: () => void }
  /** Já foi feito e não precisa de resposta. */
  | { kind: "silent" }
  /** Não é comando: vai para o chat. */
  | { kind: "chat" };

const CHAT: Outcome = { kind: "chat" };
const SILENT: Outcome = { kind: "silent" };
const reply = (text: string, extra: { stay?: boolean; after?: () => void } = {}): Outcome => ({ kind: "reply", text, ...extra });

const HELP =
  "Você pode dizer: conclui essa, adia para sexta, troca de tarefa, desfaz, mostra as notícias, abre o planejar, fecha o dia, sincroniza e repete a apresentação. O resto eu respondo como pergunta.";

const DRAWER_TEXT: Record<DrawerId, { open: string; missing: string }> = {
  clima: { open: "Aqui está o clima.", missing: "O clima está desconectado." },
  mercado: { open: "Aqui estão as cotações.", missing: "As cotações estão desconectadas." },
  email: { open: "Aqui estão os seus e-mails.", missing: "O Gmail está desconectado." },
  noticias: { open: "Aqui estão as notícias.", missing: "As notícias estão desconectadas." },
  semana: { open: "Aqui está a sua semana.", missing: "" },
};

type TaskCommand = Extract<Command, { type: "complete" | "postpone" }>;

/** O que foi dito, já interpretado. */
export type Intent = { kind: "command"; command: Command } | { kind: "choice"; command: TaskCommand; task: PersonalTask } | { kind: "refusal" };

const MAX_OPTIONS = 3;

/** Executa os comandos da mesa de trabalho e da apresentação. */
export function useCommands({ desk, show, openClosing }: { desk: Desk; show: Show; openClosing: () => void }) {
  const { data, startSync } = useDashboard();
  const router = useRouter();
  /** Comando que espera saber qual tarefa ("qual delas?"). */
  const pending = useRef<{ command: TaskCommand; options: PersonalTask[] } | null>(null);

  /** Tarefas em aberto que podem ser citadas pelo nome. */
  const openTasks = useCallback(() => {
    const { today, overdue, doing, backlog } = data.tasks;
    const all = [...overdue, ...today, ...doing, ...data.week.flatMap((d) => [...d.tasks, ...d.deadlines]), ...backlog];
    return [...new Map(all.filter((t) => t.statusGroup !== "done").map((t) => [t.key, t])).values()];
  }, [data]);

  /** A tarefa do comando, ou a resposta quando não dá para saber qual é. */
  const resolve = useCallback(
    (command: TaskCommand): { task: PersonalTask } | { outcome: Outcome } => {
      const { target: said, strict } = command;
      if (said === null) {
        const task = desk.plan?.focus?.task;
        return task ? { task } : { outcome: reply("Não há uma tarefa em foco agora. Diga o nome dela.") };
      }
      const match = findTask(said, openTasks());
      if (match.kind === "one") return { task: match.task };
      if (match.kind === "many") {
        const options = match.tasks.slice(0, MAX_OPTIONS);
        pending.current = { command, options };
        return { outcome: reply(`Há mais de uma: ${options.map((t) => t.title).join("; ")}. Qual delas?`, { stay: true }) };
      }
      return { outcome: strict ? reply(`Não encontrei nenhuma tarefa em aberto parecida com “${said}”.`) : CHAT };
    },
    [desk.plan, openTasks],
  );

  const apply = useCallback(
    async (command: TaskCommand, task: PersonalTask): Promise<Outcome> => {
      const { complete, postpone } = desk.actions;
      const result = await (command.type === "complete" ? complete(task) : postpone(task, command.date, command.label));
      return reply(result.message);
    },
    [desk.actions],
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
      if (intent.kind === "refusal") {
        if (!desk.closing.open) return reply("Tudo bem, não mudei nada.");
        desk.closing.close();
        return reply("Tudo bem, o dia continua aberto.");
      }
      if (intent.kind === "choice") return apply(intent.command, intent.task);

      const { command } = intent;
      switch (command.type) {
        case "complete":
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
            semana: true,
          };
          const text = DRAWER_TEXT[command.drawer];
          if (!available[command.drawer]) return reply(`${text.missing} Você pode conectar em Integrações.`);
          if (show.phase !== "done") show.finish();
          desk.setDrawer(command.drawer);
          return reply(text.open, { stay: true });
        }
        case "close":
          desk.setDrawer(null);
          desk.closing.close();
          return SILENT;
        case "go":
          return reply(`Abrindo ${command.label}.`, { stay: true, after: () => router.push(command.path) });

        case "closing":
          openClosing();
          return SILENT;
        case "confirm": {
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
    [apply, data, desk, openClosing, resolve, router, show, startSync, swap],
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
      if (desk.closing.open && isRefusal(text)) return { kind: "refusal" };
      const command = parseCommand(text, data.today);
      return command && { kind: "command", command };
    },
    [data.today, desk.closing.open],
  );

  return { parse, runCommand };
}
