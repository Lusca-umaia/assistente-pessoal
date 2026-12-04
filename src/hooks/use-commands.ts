"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { chooseTask, type Command, type DrawerId, findTask, isRefusal, normalize, parseCommand } from "@/lib/jarvis/commands";
import { reasonSentence } from "@/lib/focus/plan";
import { describe } from "@/lib/tasks/arrange";
import { draftTaskAction } from "@/actions/proposal";
import { type GuessedField, guessByRule } from "@/lib/tasks/infer";
import { newTaskRequest, parseNewTask } from "@/lib/tasks/parse";
import { dateLabel, parseDate, parseMinutes, parseTime } from "@/lib/tasks/dates";
import { LIVE_TOOLS } from "@/lib/jarvis/live-protocol";
import { createItem, deleteItem, editItem, MAX_MINUTES, MIN_MINUTES, newItemId, type Proposal, type ProposalItem, type TaskFields } from "@/lib/tasks/proposal";
import { problemOf } from "@/utils/validations/task-schema";
import { useDashboard } from "@/context/dashboard-context";
import type { PersonalTask } from "@/@types/dashboard";
import { readStored, writeStored } from "@/hooks";
import type { Desk } from "@/hooks/use-desk";
import type { Show } from "@/hooks/use-show";
import { firstOccurrence, parseRepeat } from "@/lib/tasks/repeat";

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
  "Você pode dizer: cria uma tarefa, muda a prioridade de uma tarefa, apaga uma tarefa, organiza a semana, remarca as atrasadas, conclui essa, adia para sexta, troca de tarefa, desfaz, mostra as notícias, abre as tarefas, fecha o dia, sincroniza e repete a apresentação. O resto eu respondo como pergunta, inclusive sobre reuniões anteriores.";

const DRAWER_TEXT: Record<DrawerId, { name: string; open: string; missing: string }> = {
  clima: { name: "o clima", open: "Aqui está o clima.", missing: "O clima está desconectado." },
  mercado: { name: "as cotações", open: "Aqui estão as cotações.", missing: "As cotações estão desconectadas." },
  email: { name: "os seus e-mails", open: "Aqui estão os seus e-mails.", missing: "O Gmail está desconectado." },
  noticias: { name: "as notícias", open: "Aqui estão as notícias.", missing: "As notícias estão desconectadas." },
};

/** Pedido para a tela Hoje feito de outra seção: ela cumpre ao abrir. */
export const TODAY_REQUEST_KEY = "jarvis:pedido-hoje";
export type TodayRequest = DrawerId | "fechamento" | "apresentacao";

type TaskCommand = Extract<Command, { type: "complete" | "postpone" | "place" }>;

/** O que foi dito, já interpretado. */
type Intent =
  | { kind: "create"; request: string }
  | { kind: "command"; command: Command } | { kind: "choice"; command: TaskCommand; task: PersonalTask } | { kind: "refusal" };

const MAX_OPTIONS = 3;

/**
 * Executa os comandos da mesa de trabalho e da apresentação. Sem `show` (fora da tela
 * Hoje), o que só existe lá (gavetas, fechamento, apresentação) leva para lá.
 */
export function useCommands({ desk, show, openClosing }: { desk: Desk; show: Show | null; openClosing: () => void }) {
  const { data, startSync } = useDashboard();
  const router = useRouter();
  /** Encerra a apresentação, se ela estiver acontecendo. */
  const endShow = useCallback(() => {
    if (show && show.phase !== "done") show.finish();
  }, [show]);
  /** Abre a tela Hoje e deixa o pedido para ela cumprir. */
  const toToday = useCallback(
    (request: TodayRequest) => () => {
      writeStored(TODAY_REQUEST_KEY, request, "session");
      router.push("/");
    },
    [router],
  );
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
        if (task.source === "meeting") return reply(`${task.title} veio de uma reunião. Leve para as tarefas antes de marcar um dia.`);
        endShow();
        return reply((await desk.proposal.openPlace(task)).message, { stay: true });
      }
      const result = await (command.type === "complete" ? complete(task) : postpone(task, command.date, command.label));
      return reply(result.message);
    },
    [desk.actions, desk.proposal, endShow],
  );

  /**
   * "Cria uma tarefa…": a ficha abre na hora com o que a regra entendeu, e a IA completa
   * título, área, dia, prioridade e esforço. Grava direto se a pessoa preferir e nada faltar.
   */
  const create = useCallback(
    async (request: string): Promise<Outcome> => {
      const options = data.taskOptions;
      endShow();
      desk.setDrawer(null);
      desk.closing.close();

      const { fields, guessedArea } = parseNewTask(request, data.today, options, [...data.tasks.open, ...data.tasks.doneToday]);
      // O que a pessoa disse com todas as letras vale mais que o que a IA deduzir.
      const said: Partial<TaskFields> = {
        ...(fields.area && !guessedArea && { area: fields.area }),
        ...(fields.priority && { priority: fields.priority }),
        ...(fields.effort && { effort: fields.effort }),
        ...(fields.repeat && { repeat: fields.repeat }),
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
    [data, desk, endShow],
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
          if (!show) return reply(`Abrindo ${text.name} na tela Hoje.`, { stay: true, after: toToday(command.drawer) });
          endShow();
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
          if (!show) return reply("Vamos fechar o dia na tela Hoje.", { stay: true, after: toToday("fechamento") });
          openClosing();
          return SILENT;
        case "arrange": {
          const area = command.area === null ? null : data.taskOptions.areas.find((a) => normalize(a.name) === command.area);
          if (area === undefined) return CHAT; // não é o nome de uma área
          endShow();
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
          if (!show) return reply("Abrindo a apresentação.", { stay: true, after: toToday("apresentacao") });
          desk.setDrawer(null);
          show.restart();
          return SILENT;
        case "next":
          if (!show || show.phase === "done") return swap();
          show.skip();
          return SILENT;
        case "resume":
          if (show?.phase !== "paused") return CHAT;
          show.resume();
          return SILENT;
        case "quiet":
          return SILENT;
      }
    },
    [apply, create, data, desk, endShow, openClosing, resolve, router, show, startSync, swap, toToday],
  );

  /** Mostra a proposta preparada pela conversa ao vivo e diz o que foi preparado. */
  const propose = useCallback(
    (items: ProposalItem[]): Outcome => {
      endShow();
      desk.setDrawer(null);
      desk.closing.close();
      const proposal: Proposal = { origin: "ia", message: describe(items, data.today), items };
      desk.proposal.open(proposal);
      return reply(proposal.message, { stay: true });
    },
    [data.today, desk, endShow],
  );

  /**
   * Funções com campos tipados da conversa ao vivo. O Gemini já tirou os campos do
   * que foi dito; aqui eles são conferidos com as opções e viram uma proposta, como
   * as do chat. Null: não é uma delas.
   */
  const runTool = useCallback(
    async (name: string, args: Record<string, unknown>): Promise<Outcome | null> => {
      const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string).trim() : "");
      const options = data.taskOptions;
      const pick = (key: string, list: string[]) => {
        const value = text(key);
        return value ? (list.find((o) => normalize(o) === normalize(value)) ?? null) : null;
      };
      /** Uma data dita; null para "nenhum"; undefined se não foi dita ou não deu para entender. */
      const dateOf = (key: string) => {
        const value = text(key);
        if (!value) return undefined;
        if (/^(nenhum|nenhuma|sem|tirar|remover)\b/i.test(value)) return null;
        const date = parseDate(value, data.today);
        return date && date >= data.today ? date : undefined;
      };
      /** Minutos, em número ou dito ("1 hora e meia"); null se não veio. */
      const minutesOf = () => {
        const raw = args.duracao;
        const value = typeof raw === "number" ? raw : typeof raw === "string" ? parseMinutes(raw) : null;
        return value && value > 0 ? Math.min(Math.max(Math.round(value), MIN_MINUTES), MAX_MINUTES) : null;
      };
      /** Hora marcada; null para "nenhum"; undefined se não veio ou não deu para entender. */
      const timeOf = () => {
        const value = text("horario");
        if (!value) return undefined;
        if (/^(nenhum|nenhuma|sem|tirar|remover)\b/i.test(value)) return null;
        return parseTime(value) ?? undefined;
      };
      /** Repetição dita; null para "nenhuma"; undefined se não veio ou não deu para entender. */
      const repeatOf = (date: string) => {
        const value = text("repeticao");
        return value ? parseRepeat(value, date) : undefined;
      };
      /** A tarefa com esse nome; ou a resposta quando não dá para saber qual é. */
      const taskNamed = (said: string) => {
        const match = findTask(said, data.tasks.open);
        if (match.kind === "many") return reply(`Há mais de uma: ${match.tasks.slice(0, MAX_OPTIONS).map((t) => t.title).join("; ")}. Qual delas?`, { stay: true });
        if (match.kind === "none") return reply(`Não encontrei nenhuma tarefa em aberto parecida com “${said}”.`);
        if (match.task.source === "meeting") return reply(`${match.task.title} veio de uma reunião. Leve para as tarefas antes de mudar.`);
        return match.task;
      };

      switch (name) {
        case LIVE_TOOLS.complete:
          return runCommand({ kind: "command", command: { type: "complete", target: text("tarefa") || null, strict: true } });
        case LIVE_TOOLS.postpone: {
          const date = dateOf("para");
          if (!date) return reply("Não entendi para quando.");
          return runCommand({ kind: "command", command: { type: "postpone", target: text("tarefa") || null, date, label: dateLabel(date, data.today), strict: true } });
        }
        case LIVE_TOOLS.create: {
          const title = text("titulo");
          if (!title) return reply("Qual é a tarefa?", { stay: true });
          const when = dateOf("quando") ?? null;
          const repeat = repeatOf(when ?? data.today) ?? null;
          const fields: Partial<TaskFields> = {
            title: title.charAt(0).toUpperCase() + title.slice(1),
            area: pick("area", options.areas.map((a) => a.name)),
            // Repete sem dia dito: começa na primeira ocorrência.
            when: when ?? (repeat && firstOccurrence(repeat, data.today)),
            repeat,
            due: dateOf("prazo") ?? null,
            priority: pick("prioridade", options.priorities),
            effort: pick("esforco", options.efforts),
            minutes: minutesOf(),
            time: timeOf() ?? null,
          };
          // O que o Gemini não preencheu, a regra sugere, marcado como deduzido.
          const hint = guessByRule(fields.title!, options);
          const guessed: GuessedField[] = [];
          if (!fields.priority && hint.priority) guessed.push("priority");
          if (!fields.effort && hint.effort) guessed.push("effort");
          const item = createItem(
            { ...fields, priority: fields.priority ?? hint.priority, effort: fields.effort ?? hint.effort },
            { guessed, reason: guessed.length > 0 ? hint.reason : null },
          );
          return propose([item]);
        }
        case LIVE_TOOLS.edit: {
          const task = taskNamed(text("tarefa"));
          if (!("id" in task)) return task;
          const rename = text("novo_titulo");
          const when = dateOf("quando");
          const due = dateOf("prazo");
          if ((text("quando") && when === undefined) || (text("prazo") && due === undefined)) return reply("Não entendi a data. Diga o dia, como sexta ou dia 15.");
          const item = editItem(task, {
            ...(rename && { title: rename.charAt(0).toUpperCase() + rename.slice(1) }),
            area: pick("area", options.areas.map((a) => a.name)) ?? undefined,
            when,
            due,
            priority: pick("prioridade", options.priorities) ?? undefined,
            effort: pick("esforco", options.efforts) ?? undefined,
            minutes: minutesOf() ?? undefined,
            time: timeOf(),
            repeat: repeatOf(when ?? task.when ?? data.today),
          });
          if (!item) return reply(`${task.title} já está assim.`);
          // Só o dia muda: é uma remarcação.
          const keys = Object.keys(item.changes);
          if (keys.length === 1 && keys[0] === "when") {
            return propose([{ kind: "move", id: newItemId(), taskId: task.id, title: task.title, from: task.when, to: item.changes.when ?? null, due: task.dueDate, note: null }]);
          }
          return propose([item]);
        }
        case LIVE_TOOLS.remove: {
          const task = taskNamed(text("tarefa"));
          if (!("id" in task)) return task;
          return propose([deleteItem(task)]);
        }
        default:
          return null;
      }
    },
    [data, propose, runCommand],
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

  return { parse, runCommand, runTool };
}
