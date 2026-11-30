"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, DownloadIcon, Loader2Icon, PlayIcon, SquareIcon } from "lucide-react";
import { toast } from "sonner";
import type { VoiceView } from "@/app/api/voices/route";
import { cn } from "@/lib/utils";
import { JarvisAudio } from "../_components/jarvis/audio";
import { useStored } from "../_components/jarvis/hooks";
import { HudButton } from "../_components/jarvis/hud";

const SAMPLE = "Sistemas online. Bom dia. Hoje você tem três compromissos, e a chance de chuva é de quarenta por cento.";
const POLL_MS = 800;

/** Escolha da voz local, com amostra e download. */
export function VoiceSettings() {
  const router = useRouter();
  const [voices, setVoices] = useState<VoiceView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [storedFx] = useStored("jarvis:efeito", "1");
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

  // Acompanha o download e, quando termina, atualiza a situação da página.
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
    const { ctx, voiceFx, voiceDry } = audio.current;
    void ctx.resume();
    setLoading(voice.id);
    try {
      const response = await fetch("/api/tts", { method: "POST", body: JSON.stringify({ text: SAMPLE, voice: voice.id }) });
      if (!response.ok) throw new Error(await response.text());
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (request.current !== id) return;

      const node = new AudioBufferSourceNode(ctx, { buffer });
      node.connect(storedFx === "1" ? voiceFx : voiceDry);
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

  const send = async (voice: VoiceView, action: "install" | "use") => {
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
    }
  };

  if (failed && !voices) return <p className="text-sm text-hud-red">Não foi possível carregar as vozes. Feche e abra de novo.</p>;
  if (!voices) return <p className="text-sm text-gray-500">Carregando as vozes…</p>;

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-hud-cyan/10">
        {voices.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1 basis-44">
              <p className={cn("text-base font-semibold", v.active ? "text-hud-cyan" : "text-gray-900")}>{v.name}</p>
              <p className="text-sm text-gray-500">
                {v.description}, {v.sizeMb} MB, {v.license}
              </p>
              {v.error && <p className="mt-1 text-sm text-hud-red">{v.error}</p>}
            </div>

            {v.progress !== null ? (
              <div
                role="progressbar"
                aria-label={`Baixando a voz ${v.name}`}
                aria-valuenow={Math.round(v.progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="flex w-48 items-center gap-3"
              >
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-hud-cyan/15">
                  <span className="block h-full rounded-full bg-hud-cyan transition-[width]" style={{ width: `${v.progress * 100}%` }} />
                </span>
                <span className="w-10 text-right text-sm text-gray-700 tabular-nums">{Math.round(v.progress * 100)}%</span>
              </div>
            ) : v.installed ? (
              <div className="flex items-center gap-2">
                <HudButton onClick={() => void listen(v)} aria-label={`${playing === v.id ? "Parar" : "Ouvir"} a voz ${v.name}`}>
                  {loading === v.id ? <Loader2Icon className="animate-spin" /> : playing === v.id ? <SquareIcon /> : <PlayIcon />}
                  {playing === v.id ? "Parar" : "Ouvir"}
                </HudButton>
                {v.active ? (
                  <span className="flex h-9 items-center gap-2 px-3 text-sm text-hud-green">
                    <CheckIcon className="size-4" aria-hidden /> Em uso
                  </span>
                ) : (
                  <HudButton variant="primary" onClick={() => void send(v, "use")} aria-label={`Usar a voz ${v.name}`}>
                    Usar
                  </HudButton>
                )}
              </div>
            ) : (
              <HudButton variant="primary" onClick={() => void send(v, "install")} aria-label={`Baixar a voz ${v.name}`}>
                <DownloadIcon /> Baixar
              </HudButton>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">
        Vozes do catálogo oficial do Piper, gravadas e publicadas para uso livre. A amostra toca com o efeito de IA, se ele estiver
        ligado nos ajustes da barra do Jarvis.
      </p>
    </div>
  );
}
