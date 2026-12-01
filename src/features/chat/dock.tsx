"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpIcon,
  ExternalLinkIcon,
  MicIcon,
  PlayIcon,
  RotateCcwIcon,
  SettingsIcon,
  SkipForwardIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { setTreatmentAction } from "@/actions/day";
import { useDashboard } from "@/features/dashboard/context";
import { useVoiceLevel } from "@/features/show/core-panel";
import { useStored } from "@/lib/hooks";
import type { Chat } from "./use-chat";
import { DIRECT_KEY } from "./use-commands";
import type { Listener } from "@/features/voice/use-listen";
import type { Show } from "@/features/show/use-show";
import type { Voice, VoiceEngine } from "@/features/voice/use-voice";

const iconButton =
  "flex size-10 shrink-0 items-center justify-center rounded-sm text-gray-600 transition outline-none hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/60 disabled:pointer-events-none disabled:opacity-30 [&_svg]:size-4.5";

/** Barras que acompanham o volume da voz. */
function Waveform({ voice }: { voice: Voice }) {
  const ref = useVoiceLevel<HTMLSpanElement>(voice);
  return (
    <span ref={ref} className="flex h-6 items-center gap-[3px]" aria-hidden>
      {[0.45, 0.8, 1, 0.7, 0.4].map((weight, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full bg-hud-cyan transition-[height] duration-75"
          style={{ height: `calc(4px + var(--level, 0) * ${weight * 22}px)` }}
        />
      ))}
    </span>
  );
}

/** Conversa, com as fontes consultadas. */
function Conversation({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void end.current?.scrollIntoView({ block: "nearest" });
  }, [chat.messages, chat.status]);

  return (
    <section aria-label="Conversa com o Jarvis" className="jarvis-fade rounded-md border border-hud-cyan/20 bg-black/95">
      <div className="flex items-center justify-between border-b border-hud-cyan/10 py-1 pr-1 pl-4">
        <h2 className="text-sm font-medium text-gray-600">Conversa</h2>
        <button type="button" onClick={onClose} className={iconButton} aria-label="Fechar conversa" title="Fechar conversa">
          <XIcon />
        </button>
      </div>
      <div className="max-h-[38vh] space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
        {chat.messages.map((m) =>
          m.role === "user" ? (
            <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-md bg-hud-cyan/10 px-3 py-2 text-sm text-gray-900">
              {m.content}
            </p>
          ) : (
            <div key={m.id} className="max-w-[92%] space-y-2">
              {m.content && <p className={cn("text-[15px] leading-6", m.error ? "text-hud-red" : "text-gray-800")}>{m.content}</p>}
              {m.sources.length > 0 && (
                <ul className="space-y-1">
                  {m.sources.map((s) => (
                    <li key={s.url}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-baseline gap-1.5 text-xs text-gray-500 hover:text-hud-cyan"
                      >
                        <ExternalLinkIcon className="size-3 shrink-0 translate-y-0.5" aria-hidden />
                        <span className="truncate">{s.title}</span>
                        <span className="shrink-0 text-gray-400">{s.source}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
        )}
        {chat.status && (
          <p className="flex items-center gap-2 text-sm text-gray-500">
            <span className="size-1.5 animate-pulse rounded-full bg-hud-cyan" aria-hidden />
            {chat.status}
          </p>
        )}
        <div ref={end} />
      </div>
    </section>
  );
}

const selectClass =
  "h-9 min-w-0 truncate rounded-sm border border-hud-cyan/20 bg-black px-2 text-sm text-gray-700 outline-none focus:border-hud-cyan/60";

/** Escolha entre as vozes locais já baixadas. */
function LocalVoiceSelect() {
  const { data } = useDashboard();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const choose = (voice: string) =>
    startTransition(async () => {
      const response = await fetch("/api/voices", { method: "POST", body: JSON.stringify({ voice, action: "use" }) });
      if (response.ok) router.refresh();
      else toast.error(await response.text());
    });

  return (
    <label className="flex items-center gap-3">
      <span className="w-16">Timbre</span>
      <select
        value={data.voice.model ?? ""}
        disabled={pending}
        onChange={(e) => choose(e.target.value)}
        className={cn(selectClass, "flex-1")}
      >
        {data.voice.installed.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Nome, "senhor" ou "senhora". */
function TreatmentSelect() {
  const { data } = useDashboard();
  const [pending, startTransition] = useTransition();

  const choose = (treatment: string) =>
    startTransition(async () => {
      try {
        await setTreatmentAction(treatment);
      } catch {
        toast.error("Não foi possível mudar o tratamento. Tente de novo.");
      }
    });

  return (
    <label className="flex items-center gap-3">
      <span className="w-16">Me chame</span>
      <select value={data.ai.treatment} disabled={pending} onChange={(e) => choose(e.target.value)} className={cn(selectClass, "flex-1")}>
        <option value="nome">Pelo nome</option>
        <option value="senhor">De senhor</option>
        <option value="senhora">De senhora</option>
        <option value="nome_e_senhor">Pelo nome e de senhor</option>
        <option value="nome_e_senhora">Pelo nome e de senhora</option>
      </select>
    </label>
  );
}

/** Voz, tratamento e modo mãos livres. */
function Settings({ voice, listener }: { voice: Voice; listener: Listener }) {
  const [direct, setDirect] = useStored(DIRECT_KEY, "0");
  return (
    <section aria-label="Ajustes de voz" className="jarvis-fade grid gap-4 rounded-md border border-hud-cyan/20 bg-black/95 p-4 text-sm text-gray-600 sm:grid-cols-2">
      <div className="space-y-2">
        <label className="flex items-center gap-3">
          <span className="w-16">Voz</span>
          <select value={voice.engine} onChange={(e) => voice.setEngine(e.target.value as VoiceEngine)} className={cn(selectClass, "flex-1")}>
            <option value="piper" disabled={!voice.piperAvailable}>
              Jarvis local{voice.piperAvailable ? "" : " (indisponível)"}
            </option>
            <option value="browser">Navegador</option>
          </select>
        </label>
        {voice.engine === "piper" ? (
          <>
            <LocalVoiceSelect />
            <label className="flex cursor-pointer items-center gap-2 pl-[4.75rem]">
              <input type="checkbox" checked={voice.fx} onChange={(e) => voice.setFx(e.target.checked ? "1" : "0")} className="size-4 accent-hud-cyan" />
              Efeito de IA
            </label>
          </>
        ) : (
          <label className="flex items-center gap-3">
            <span className="w-16">Timbre</span>
            <select value={voice.voice?.voiceURI ?? ""} onChange={(e) => voice.setVoiceURI(e.target.value)} className={cn(selectClass, "flex-1")}>
              {voice.voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name.replace(/^(Microsoft|Google)\s*/, "").replace(/ Online \(Natural\).*$/, " (natural)")}
                </option>
              ))}
            </select>
          </label>
        )}
        <TreatmentSelect />
        <p className="text-xs text-gray-500">
          {voice.engine === "piper"
            ? "Gerada no seu computador, sem internet. Ouça e baixe outras em Integrações."
            : !voice.piperAvailable
              ? "A voz local está desligada ou não instalada. Veja em Integrações."
              : voice.hasNaturalVoices
                ? "As vozes (natural) são as neurais do Microsoft Edge."
                : "No Microsoft Edge aparecem vozes neurais mais realistas."}
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs text-gray-500">
          Comandos: “cria uma tarefa CG AP3 para sexta”, “organiza a semana”, “remarca as atrasadas”, “conclui essa”, “adia para sexta”, “troca de tarefa”, “desfaz”, “mostra as notícias”, “abre o planejar”,
          “fecha o dia”, “sincroniza”. Diga “ajuda” para ouvir a lista.
        </p>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={direct === "1"} onChange={(e) => setDirect(e.target.checked ? "1" : "0")} className="size-4 accent-hud-cyan" />
          Criar tarefa sem perguntar, quando o comando diz tudo
        </label>
        <label className={cn("flex items-center gap-2", listener.supported ? "cursor-pointer" : "opacity-50")}>
          <input
            type="checkbox"
            checked={listener.handsFree}
            disabled={!listener.supported}
            onChange={(e) => listener.setHandsFree(e.target.checked)}
            className="size-4 accent-hud-cyan"
          />
          Mãos livres: responder quando eu disser “Jarvis”
        </label>
        <p className="text-xs text-gray-500">
          {listener.supported
            ? "O reconhecimento de fala é do navegador: no Chrome e no Edge, o áudio do microfone é processado na nuvem deles. Com mãos livres, o microfone fica aberto."
            : "Este navegador não reconhece fala. Use o Chrome ou o Edge, ou digite a pergunta."}
        </p>
      </div>
    </section>
  );
}

interface DockProps {
  voice: Voice;
  show: Show;
  chat: Chat;
  listener: Listener;
  onAsk: (question: string) => void;
  onStopChat: () => void;
}

/** Barra do Jarvis: legenda, microfone, pergunta escrita e controles da apresentação. */
export function Dock({ voice, show, chat, listener, onAsk, onStopChat }: DockProps) {
  const [question, setQuestion] = useState("");
  const [settings, setSettings] = useState(false);
  const [open, setOpen] = useState(true);
  const running = show.phase === "running";
  // A conversa sai da frente quando a apresentação continua.
  const [wasRunning, setWasRunning] = useState(running);
  if (running !== wasRunning) {
    setWasRunning(running);
    if (running) setOpen(false);
  }
  const chatting = chat.status !== null || (voice.speaking && !running);
  const showConversation = open && chat.messages.length > 0 && !running;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = question.trim();
    if (!text) return;
    setQuestion("");
    setOpen(true);
    onAsk(text);
  };

  return (
    <div className="jarvis-fade sticky bottom-0 z-40 mt-6 -mb-6 bg-linear-to-t from-black from-60% to-transparent pt-10 pb-4">
      <div className="mx-auto max-w-3xl space-y-3">
        {showConversation && <Conversation chat={chat} onClose={() => setOpen(false)} />}
        {settings && <Settings voice={voice} listener={listener} />}

        {/* Legenda do que o Jarvis está dizendo, ou do que está ouvindo */}
        {(listener.listening || (running && show.caption)) && (
          <p className="px-4 text-center font-display text-lg leading-7 text-balance text-gray-900" aria-live="polite">
            {listener.listening ? listener.transcript || "Estou ouvindo…" : show.caption}
          </p>
        )}
        {listener.error && <p className="text-center text-sm text-hud-gold">{listener.error}</p>}

        <form onSubmit={submit} className="flex items-center gap-1 rounded-md border border-hud-cyan/25 bg-black p-1.5">
          <button
            type="button"
            onClick={() => {
              if (listener.listening) return listener.cancel();
              setOpen(true);
              listener.listen();
            }}
            aria-pressed={listener.listening}
            title={listener.listening ? "Cancelar" : "Falar com o Jarvis (barra de espaço)"}
            aria-label={listener.listening ? "Parar de ouvir" : "Falar com o Jarvis"}
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-full border transition outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/60 [&_svg]:size-5",
              listener.listening
                ? "animate-pulse border-hud-red bg-hud-red/20 text-hud-red"
                : "border-hud-cyan/50 bg-hud-cyan/10 text-hud-cyan hover:bg-hud-cyan/20",
              listener.handsFree && !listener.listening && "shadow-[0_0_16px_-2px_var(--color-hud-cyan)]",
            )}
          >
            <MicIcon />
          </button>

          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listener.handsFree ? "Diga “Jarvis” ou escreva aqui" : "Pergunte ou peça algo ao Jarvis"}
            aria-label="Pergunta para o Jarvis"
            maxLength={1000}
            className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[15px] text-gray-900 outline-none placeholder:text-gray-500"
          />

          {voice.speaking && <Waveform voice={voice} />}

          {question.trim() ? (
            <button type="submit" className={cn(iconButton, "text-hud-cyan")} aria-label="Enviar pergunta" title="Enviar">
              <ArrowUpIcon />
            </button>
          ) : (
            <>
              {running && (
                <>
                  <button type="button" onClick={show.skip} className={iconButton} aria-label="Próxima seção" title="Próxima seção (seta para a direita)">
                    <SkipForwardIcon />
                  </button>
                  <button type="button" onClick={show.finish} className={iconButton} aria-label="Encerrar apresentação" title="Encerrar e mostrar tudo (Esc)">
                    <SquareIcon />
                  </button>
                </>
              )}
              {chatting && (
                <button type="button" onClick={onStopChat} className={iconButton} aria-label="Interromper resposta" title="Interromper (Esc)">
                  <SquareIcon />
                </button>
              )}
              {show.phase === "paused" && !chatting && !listener.listening && (
                <button type="button" onClick={show.resume} className={cn(iconButton, "text-hud-cyan")} aria-label="Continuar apresentação" title="Continuar apresentação">
                  <PlayIcon />
                </button>
              )}
              {show.phase === "done" && !chatting && (
                <button type="button" onClick={show.restart} className={iconButton} aria-label="Repetir apresentação" title="Repetir apresentação">
                  <RotateCcwIcon />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSettings((v) => !v)}
                aria-expanded={settings}
                className={cn(iconButton, settings && "text-hud-cyan")}
                aria-label="Ajustes de voz"
                title="Ajustes de voz"
              >
                <SettingsIcon />
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
