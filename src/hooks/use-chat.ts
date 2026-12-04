"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SentenceBuffer, splitSentences } from "@/utils/speech-text";
import type { ChatEvent, ChatSource } from "@/lib/jarvis/chat";
import type { Proposal } from "@/lib/tasks/proposal";
import type { Voice } from "@/hooks/use-voice";
import { chatStream } from "@/services/internal/jarvis";
import { readStored, writeStored } from "@/hooks";

interface ChatMessageView {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: ChatSource[];
  error?: boolean;
  /** Traz conteúdo de e-mail. */
  private?: boolean;
}

/** Cada modelo usa até onde dá conta. */
const MAX_TURNS = 24;

/** A conversa desta aba, para seguir de uma seção para outra. */
const SAVED_KEY = "jarvis:conversa";
const MAX_SAVED = 40;

function loadSaved(): ChatMessageView[] {
  try {
    const saved = JSON.parse(readStored(SAVED_KEY, "session") ?? "[]");
    return Array.isArray(saved) ? (saved as ChatMessageView[]) : [];
  } catch {
    return [];
  }
}

/** Resposta da central, sem fala: para outra voz dizer (a conversa ao vivo). */
export interface Consultation {
  text: string;
  /** Traz e-mails ou o que a pessoa guardou só neste computador. */
  private: boolean;
  error: boolean;
}

/** Fila em que as frases entram conforme são escritas e saem conforme são faladas. */
class SentenceQueue implements AsyncIterable<string> {
  private items: string[] = [];
  private closed = false;
  private wake: (() => void) | null = null;

  push(items: string[]) {
    this.items.push(...items);
    this.wake?.();
  }

  close() {
    this.closed = true;
    this.wake?.();
  }

  async *[Symbol.asyncIterator]() {
    while (true) {
      const next = this.items.shift();
      if (next !== undefined) yield next;
      else if (this.closed) return;
      else await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }
}

/** Conversa com o Jarvis: a resposta aparece e é falada enquanto é escrita. */
export function useChat({ voice, silent, onProposal }: { voice: Voice; silent: boolean; onProposal: (proposal: Proposal) => void }) {
  // No servidor não há nada guardado; quem mostra a conversa espera o navegador.
  const [saved] = useState(loadSaved);
  const [messages, setMessages] = useState<ChatMessageView[]>(saved);
  const [status, setStatus] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const history = useRef<ChatMessageView[]>(saved);
  const counter = useRef(saved.reduce((max, m) => Math.max(max, m.id), 0));

  const update = useCallback((change: (list: ChatMessageView[]) => ChatMessageView[]) => {
    history.current = change(history.current);
    setMessages(history.current);
  }, []);

  /** Guarda ao fim de cada resposta (não a cada pedaço escrito), sem as que ficaram vazias. */
  const save = useCallback(() => {
    const kept = history.current.filter((m) => m.content).slice(-MAX_SAVED);
    writeStored(SAVED_KEY, JSON.stringify(kept), "session");
  }, []);

  const stop = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setStatus(null);
    voice.stop();
  }, [voice]);

  /** Pergunta e, se `speak`, fala a resposta enquanto ela é escrita. */
  const run = useCallback(
    async (question: string, speak: boolean): Promise<{ completed: boolean; result: Consultation }> => {
      // Sem falar, quem está falando (o Gemini avisando que vai consultar) continua.
      if (speak) stop();
      else abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      const { signal } = controller;

      const answerId = ++counter.current;
      update((list) => [
        ...list,
        { id: ++counter.current, role: "user", content: question, sources: [] },
        { id: answerId, role: "assistant", content: "", sources: [] },
      ]);
      const patch = (change: (m: ChatMessageView) => ChatMessageView) =>
        update((list) => list.map((m) => (m.id === answerId ? change(m) : m)));

      setStatus("Entendendo a pergunta");
      const sentences = new SentenceBuffer();
      const queue = new SentenceQueue();
      const speech = silent || !speak ? Promise.resolve(true) : voice.say(queue);
      const result: Consultation = { text: "", private: false, error: false };

      const onEvent = (event: ChatEvent) => {
        if (event.type === "status") setStatus(event.text);
        else if (event.type === "sources") patch((m) => ({ ...m, sources: event.items }));
        else if (event.type === "proposal") onProposal(event.proposal);
        else if (event.type === "private") {
          result.private = true;
          patch((m) => ({ ...m, private: true }));
        } else if (event.type === "delta") {
          setStatus(null);
          result.text += event.text;
          patch((m) => ({ ...m, content: m.content + event.text }));
          queue.push(sentences.push(event.text));
        } else throw new Error(event.text);
      };

      try {
        const turns = history.current
          .filter((m) => m.content && !m.error)
          .slice(-MAX_TURNS)
          .map(({ role, content, private: isPrivate }) => ({ role, content, private: isPrivate }));
        const stream = await chatStream(turns, signal);
        const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
        let pending = "";
        for (let part = await reader.read(); !part.done; part = await reader.read()) {
          pending += part.value;
          const lines = pending.split("\n");
          pending = lines.pop() ?? "";
          for (const line of lines) if (line) onEvent(JSON.parse(line) as ChatEvent);
        }
        queue.push(sentences.flush());
      } catch (error) {
        if (signal.aborted) return { completed: false, result: { text: "", private: false, error: true } };
        const text = error instanceof Error ? error.message : "Não foi possível responder.";
        patch((m) => ({ ...m, content: text, error: true }));
        queue.push([text]);
        Object.assign(result, { text, error: true });
      } finally {
        queue.close();
        if (!signal.aborted) setStatus(null);
        save();
      }

      const completed = await speech;
      return { completed: completed && !signal.aborted, result };
    },
    [onProposal, save, silent, stop, update, voice],
  );

  /** Pergunta e fala a resposta. Devolve true se foi até o fim. */
  const ask = useCallback(async (question: string) => (await run(question, true)).completed, [run]);

  /** Pergunta sem falar: a resposta fica na conversa e volta para quem perguntou. */
  const consult = useCallback(async (question: string) => (await run(question, false)).result, [run]);

  /** Resposta pronta (de um comando): mostra e fala, sem passar pela IA. */
  const answer = useCallback(
    async (question: string, text: string) => {
      stop();
      const controller = new AbortController();
      abort.current = controller;
      update((list) => [
        ...list,
        { id: ++counter.current, role: "user", content: question, sources: [] },
        { id: ++counter.current, role: "assistant", content: text, sources: [] },
      ]);
      save();
      const completed = silent || (await voice.say(splitSentences(text)));
      return completed && !controller.signal.aborted;
    },
    [save, silent, stop, update, voice],
  );

  const clear = useCallback(() => {
    stop();
    update(() => []);
    save();
  }, [save, stop, update]);

  useEffect(() => () => abort.current?.abort(), []);

  return { messages, status, ask, consult, answer, stop, clear };
}

export type Chat = ReturnType<typeof useChat>;
