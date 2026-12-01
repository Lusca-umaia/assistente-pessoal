"use client";

import { useState } from "react";
import { ArrowUpIcon, MicIcon, PlayIcon, RotateCcwIcon, SkipForwardIcon, SquareIcon } from "lucide-react";
import { IconButton } from "@/components/button";
import type { Show } from "@/features/show/use-show";
import type { Listener } from "@/features/voice/use-listen";
import type { Voice } from "@/features/voice/use-voice";
import { useVoiceLevel } from "@/features/voice/use-voice-level";
import { cn } from "@/lib/utils";
import { Conversation } from "./conversation";
import type { Chat } from "./use-chat";

/** Linha que cresce com o volume da voz. */
function Level({ voice }: { voice: Voice }) {
  const ref = useVoiceLevel<HTMLSpanElement>(voice);
  return (
    <span ref={ref} aria-hidden className="absolute inset-x-6 -top-px h-px origin-center bg-arc" style={{ transform: "scaleX(calc(0.08 + var(--level, 0) * 0.92))" }} />
  );
}

interface Props {
  voice: Voice;
  show: Show;
  chat: Chat;
  listener: Listener;
  onAsk: (question: string) => void;
  onStopChat: () => void;
}

/** A barra do Jarvis: falar, escrever e conduzir a apresentação. */
export function Dock({ voice, show, chat, listener, onAsk, onStopChat }: Props) {
  const [question, setQuestion] = useState("");
  const [open, setOpen] = useState(true);
  const running = show.phase === "running";
  // A conversa sai da frente quando a apresentação continua.
  const [wasRunning, setWasRunning] = useState(running);
  if (running !== wasRunning) {
    setWasRunning(running);
    if (running) setOpen(false);
  }
  const chatting = chat.status !== null || (voice.speaking && !running);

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

        {(listener.listening || (running && show.caption)) && (
          <p className="wide px-2 text-center text-xl leading-8 text-balance" aria-live="polite">
            {listener.listening ? listener.transcript || "Estou ouvindo" : show.caption}
          </p>
        )}
        {listener.error && <p className="text-center text-sm text-late">{listener.error}</p>}

        <form onSubmit={submit} className="relative flex items-center gap-1 rounded-full border bg-raise p-1.5 focus-within:border-ink-3">
          {voice.speaking && <Level voice={voice} />}
          <button
            type="button"
            onClick={() => {
              if (listener.listening) return listener.cancel();
              setOpen(true);
              listener.listen();
            }}
            aria-pressed={listener.listening}
            aria-label={listener.listening ? "Parar de ouvir" : "Falar com o Jarvis"}
            title={listener.listening ? "Parar de ouvir" : "Falar com o Jarvis (barra de espaço)"}
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-full transition-colors",
              listener.listening ? "bg-late text-black" : "bg-arc text-black hover:bg-ink",
            )}
          >
            <MicIcon className="size-5" />
          </button>

          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listener.handsFree ? "Diga “Jarvis” ou escreva" : "Pergunte ou peça algo"}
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
              {running && (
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
              {show.phase === "paused" && !chatting && !listener.listening && (
                <IconButton label="Continuar apresentação" onClick={show.resume}>
                  <PlayIcon />
                </IconButton>
              )}
              {show.phase === "done" && !chatting && (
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
