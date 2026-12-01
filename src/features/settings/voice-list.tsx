"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PlayIcon, SquareIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import type { VoiceView } from "@/app/api/voices/route";
import { Button, IconButton } from "@/components/button";
import { DEFAULT_FX, FX_KEY, JarvisAudio } from "@/features/voice/audio";
import { SPEED_KEY } from "@/features/voice/use-voice";
import { useStored } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const SAMPLE = "Bom dia. Jarvis à disposição. Hoje você tem três compromissos, e a chance de chuva é de quarenta por cento.";
const POLL_MS = 800;

/** 1650 → "1,7 GB"; 63 → "63 MB". */
const sizeLabel = (mb: number) => (mb < 1000 ? `${mb} MB` : `${(mb / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`);

interface Props {
  /** O Gemini está escolhido e com chave: a voz avançada depende dele. */
  gemini: boolean;
}

/** As vozes locais: ouvir, baixar e escolher. */
export function VoiceList({ gemini }: Props) {
  const router = useRouter();
  const [voices, setVoices] = useState<VoiceView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [fx] = useStored(FX_KEY, DEFAULT_FX);
  const [speed] = useStored(SPEED_KEY, "1");
  const audio = useRef<JarvisAudio | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/voices");
      if (!response.ok) throw new Error(String(response.status));
      setVoices((await response.json()) as VoiceView[]);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  // Acompanha o download e, quando termina, atualiza a página.
  const downloading = voices?.some((v) => v.progress !== null) ?? false;
  useEffect(() => {
    if (!downloading) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => {
      clearInterval(timer);
      router.refresh();
    };
  }, [downloading, load, router]);

  const stop = useCallback(() => {
    request.current++;
    try {
      source.current?.stop();
    } catch {}
    source.current = null;
    setPlaying(null);
    setLoading(null);
  }, []);

  useEffect(
    () => () => {
      try {
        source.current?.stop();
      } catch {}
      void audio.current?.ctx.close();
      audio.current = null;
    },
    [],
  );

  const listen = async (voice: VoiceView) => {
    const same = playing === voice.id || loading === voice.id;
    stop();
    if (same) return;

    const id = ++request.current;
    audio.current ??= new JarvisAudio();
    const { ctx } = audio.current;
    const output = audio.current.voice(fx);
    void ctx.resume();
    setLoading(voice.id);
    try {
      const response = await fetch("/api/tts", { method: "POST", body: JSON.stringify({ text: SAMPLE, voice: voice.id, speed: Number(speed) }) });
      if (!response.ok) throw new Error(await response.text());
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (request.current !== id) return;

      const node = new AudioBufferSourceNode(ctx, { buffer });
      node.connect(output);
      node.onended = () => {
        if (request.current === id) setPlaying(null);
      };
      source.current = node;
      node.start();
      setLoading(null);
      setPlaying(voice.id);
    } catch (error) {
      if (request.current !== id) return;
      setLoading(null);
      toast.error(error instanceof Error ? error.message : "Não foi possível tocar a amostra.");
    }
  };

  const [busy, setBusy] = useState<string | null>(null);
  const send = async (voice: VoiceView, action: "install" | "use" | "remove") => {
    setBusy(voice.id);
    try {
      const response = await fetch("/api/voices", { method: "POST", body: JSON.stringify({ voice: voice.id, action }) });
      if (!response.ok) throw new Error(await response.text());
      setVoices((await response.json()) as VoiceView[]);
      if (action === "use") {
        toast.success(`O Jarvis agora fala com a voz ${voice.name}.`);
        router.refresh();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar a voz.");
    } finally {
      setBusy(null);
    }
  };

  if (failed && !voices) return <p className="text-[15px] text-late">Não foi possível carregar as vozes. Recarregue a página.</p>;
  if (!voices) return <p className="text-[15px] text-ink-3">Carregando as vozes…</p>;

  return (
    <ul className="divide-y">
      {voices.map((v, i) => (
        <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          {v.engine !== voices[i - 1]?.engine && <h3 className={cn("w-full text-sm text-ink-3", i > 0 && "mt-5")}>{v.engine}</h3>}
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-[15px] text-ink">
              {v.name}
              {v.active && <span className="ml-3 text-sm text-arc">em uso</span>}
            </p>
            <p className="text-sm text-ink-3">
              {v.engine === "Kokoro" && v.installed ? `${v.description}, ${v.license}` : `${v.description}, ${sizeLabel(v.sizeMb)}, ${v.license}`}
            </p>
            {v.advanced && (
              <p className="mt-1 max-w-prose text-sm leading-5 text-ink-3">
                {v.active
                  ? "A IA deste computador está desligada. Para ela voltar, escolha outra voz."
                  : "Ocupa a placa de vídeo: enquanto estiver em uso, a IA deste computador fica desligada e tudo depende do Gemini. Na bateria, pode falar com pausas."}
                {!gemini && !v.active && (
                  <>
                    {" "}
                    <Link href="/ajustes/inteligencia" className="underline underline-offset-4 hover:text-ink">
                      Escolha o Gemini
                    </Link>{" "}
                    para poder usar.
                  </>
                )}
              </p>
            )}
            {v.error && <p className="text-sm text-late">{v.error}</p>}
          </div>

          {v.progress !== null ? (
            <progress value={v.progress} max={1} aria-label={`Baixando a voz ${v.name}`} className="h-1.5 w-40 accent-arc" />
          ) : v.installed ? (
            <div className="flex items-center gap-2">
              <Button
                onClick={() => void listen(v)}
                busy={loading === v.id}
                icon={playing === v.id ? <SquareIcon /> : <PlayIcon />}
                aria-label={`${playing === v.id ? "Parar" : "Ouvir"} a voz ${v.name}`}
              >
                {playing === v.id ? "Parar" : "Ouvir"}
              </Button>
              {!v.active && (
                <Button onClick={() => void send(v, "use")} busy={busy === v.id} disabled={v.advanced && !gemini} aria-label={`Usar a voz ${v.name}${v.advanced ? " e desligar a IA deste computador" : ""}`}>
                  Usar
                </Button>
              )}
              {v.advanced && !v.active && (
                <IconButton label={`Apagar a voz ${v.name} e liberar ${sizeLabel(v.sizeMb)}`} onClick={() => void send(v, "remove")} disabled={busy === v.id} className="hover:text-late">
                  <Trash2Icon />
                </IconButton>
              )}
            </div>
          ) : (
            <Button onClick={() => void send(v, "install")} aria-label={`Baixar a voz ${v.name}`}>
              Baixar
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
