"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PlayIcon, SquareIcon } from "lucide-react";
import { toast } from "sonner";
import type { VoiceView } from "@/app/api/voices/route";
import { Button } from "@/components/button";
import { JarvisAudio } from "@/features/voice/audio";
import { useStored } from "@/lib/hooks";

const SAMPLE = "Bom dia. Hoje você tem três compromissos, e a chance de chuva é de quarenta por cento.";
const POLL_MS = 800;

/** As vozes locais: ouvir, baixar e escolher. */
export function VoiceList() {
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

  if (failed && !voices) return <p className="text-[15px] text-late">Não foi possível carregar as vozes. Recarregue a página.</p>;
  if (!voices) return <p className="text-[15px] text-ink-3">Carregando as vozes…</p>;

  return (
    <ul className="divide-y">
      {voices.map((v) => (
        <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-[15px] text-ink">
              {v.name}
              {v.active && <span className="ml-3 text-sm text-arc">em uso</span>}
            </p>
            <p className="text-sm text-ink-3">
              {v.description}, {v.sizeMb} MB, {v.license}
            </p>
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
                <Button onClick={() => void send(v, "use")} aria-label={`Usar a voz ${v.name}`}>
                  Usar
                </Button>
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
