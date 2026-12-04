"use client";

import { useState } from "react";
import { ArrowUpIcon, AudioLinesIcon, MicIcon, PlayIcon, RotateCcwIcon, SkipForwardIcon, SquareIcon } from "lucide-react";
import { IconButton } from "@/components/button";
import type { Live } from "@/hooks/use-live";
import type { Show } from "@/hooks/use-show";
import type { Listener } from "@/hooks/use-listen";
import type { Voice } from "@/hooks/use-voice";
import { useVoiceLevel } from "@/hooks/use-voice-level";
import { cn } from "@/utils/cn";
import { Conversation } from "./conversation";
import type { Chat } from "@/hooks/use-chat";

/** Linha que cresce com o volume da voz. */
function Level({ voice }: { voice: Voice }) {
  const ref = useVoiceLevel<HTMLSpanElement>(voice);
  return (
    <span ref={ref} aria-hidden className="absolute inset-x-6 -top-px h-px origin-center bg-arc" style={{ transform: "scaleX(calc(0.08 + var(--level, 0) * 0.92))" }} />
  );
}

interface Props {
  voice: Voice;
  /** A apresentação, na tela Hoje; null nas outras seções. */
  show: Show | null;
  chat: Chat;
  listener: Listener;
  live: Live;
  /** Liga ou desliga a conversa ao vivo. */
  onLive: () => void;
  onAsk: (question: string) => void;
  onStopChat: () => void;
}

/** A barra do Jarvis: falar, escrever e, na tela Hoje, conduzir a apresentação. */
export function Dock({ voice, show, chat, listener, live, onLive, onAsk, onStopChat }: Props) {
  const [question, setQuestion] = useState("");
  const [open, setOpen] = useState(true);
  const running = show?.phase === "running";
  // A conversa sai da frente quando a apresentação continua.
  const [wasRunning, setWasRunning] = useState(running);
  if (running !== wasRunning) {
    setWasRunning(running);
    if (running) setOpen(false);
  }
  // Resposta nova na conversa (também as consultas da conversa ao vivo): mostra.
  const [count, setCount] = useState(chat.messages.length);
  if (chat.messages.length !== count) {
    setCount(chat.messages.length);
    if (chat.messages.length > count) setOpen(true);
  }
  const chatting = chat.status !== null || (voice.speaking && !running);
  const line = listener.listening ? listener.transcript || "Estou ouvindo" : running && show?.caption ? show.caption : live.caption;
  const placeholder = live.status === "connecting" ? "Abrindo a conversa ao vivo" : live.on ? "Ao vivo: fale quando quiser ou escreva" : listener.handsFree ? "Diga “Jarvis” ou escreva" : "Pergunte ou peça algo";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = question.trim();
    if (!text) return;
    setQuestion("");
    setOpen(true);
    onAsk(text);
  };

  return (
    <div className="sticky bottom-0 z-40 mt-12 -mb-16 bg-linear-to-t from-black from-70% to-transparent pt-8 pb-5">
      <div className="mx-auto max-w-3xl space-y-3">
        {open && chat.messages.length > 0 && !running && <Conversation chat={chat} onClose={() => setOpen(false)} />}

        {line && (
          <p className="wide px-2 text-center text-xl leading-8 text-balance" aria-live="polite">
            {line}
          </p>
        )}
        {(live.error ?? listener.error) && <p className="text-center text-sm text-late">{live.error ?? listener.error}</p>}

        <form onSubmit={submit} className="relative flex items-center gap-1 rounded-full border bg-raise p-1.5 focus-within:border-ink-3">
          {voice.speaking && <Level voice={voice} />}
          {live.on ? (
            <button
              type="button"
              onClick={onLive}
              aria-label="Encerrar a conversa ao vivo"
              title="Encerrar a conversa ao vivo: o microfone para de ir para o Gemini"
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-full bg-arc text-black transition-colors hover:bg-ink",
                live.status === "connecting" && "animate-pulse",
              )}
            >
              <AudioLinesIcon className="size-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (listener.listening) return listener.cancel();
                setOpen(true);
                // A voz do Google vem primeiro: abre a conversa ao vivo, que ouve o tempo todo.
                if (live.wanted) return onLive();
                listener.listen();
              }}
              aria-pressed={listener.listening}
              aria-label={listener.listening ? "Parar de ouvir" : "Falar com o Jarvis"}
              title={listener.listening ? "Parar de ouvir" : live.wanted ? "Falar com o Jarvis, com a voz do Google (barra de espaço)" : "Falar com o Jarvis (barra de espaço)"}
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-full transition-colors",
                listener.listening ? "bg-late text-black" : "bg-arc text-black hover:bg-ink",
              )}
            >
              <MicIcon className="size-5" />
            </button>
          )}

          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={placeholder}
            aria-label="Pergunta para o Jarvis"
            maxLength={1000}
            className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base text-ink outline-none placeholder:text-ink-3"
          />

          {question.trim() ? (
            <button type="submit" aria-label="Enviar" title="Enviar" className="flex size-11 items-center justify-center rounded-full bg-ink text-black hover:bg-arc">
              <ArrowUpIcon className="size-5" />
            </button>
          ) : (
            <>
              {!live.on && (
                <IconButton label="Conversa ao vivo com o Gemini: interrompa quando quiser" onClick={onLive}>
                  <AudioLinesIcon />
                </IconButton>
              )}
              {show && running && (
                <>
                  <IconButton label="Próxima seção" onClick={show.skip}>
                    <SkipForwardIcon />
                  </IconButton>
                  <IconButton label="Encerrar apresentação" onClick={show.finish}>
                    <SquareIcon />
                  </IconButton>
                </>
              )}
              {chatting && (
                <IconButton label="Interromper resposta" onClick={onStopChat}>
                  <SquareIcon />
                </IconButton>
              )}
              {show?.phase === "paused" && !chatting && !listener.listening && (
                <IconButton label="Continuar apresentação" onClick={show.resume}>
                  <PlayIcon />
                </IconButton>
              )}
              {show?.phase === "done" && !chatting && (
                <IconButton label="Repetir apresentação" onClick={show.restart}>
                  <RotateCcwIcon />
                </IconButton>
              )}
            </>
          )}
        </form>
      </div>
    </div>
  );
}
