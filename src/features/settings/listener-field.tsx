"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ListenerView } from "@/app/api/stt/install/route";
import { Button } from "@/components/button";
import { Choice } from "@/components/form";

const POLL_MS = 800;

interface Props {
  /** O deste computador está em uso. */
  local: boolean;
  onChoose: (listener: string) => void;
}

/** Quem reconhece a fala, com o download do deste computador. */
export function ListenerField({ local, onChoose }: Props) {
  const router = useRouter();
  const [view, setView] = useState<ListenerView | null>(null);

  const load = useCallback(async (method: "GET" | "POST" = "GET") => {
    try {
      const response = await fetch("/api/stt/install", { method });
      if (!response.ok) throw new Error(await response.text());
      setView((await response.json()) as ListenerView);
    } catch {
      if (method === "POST") toast.error("Não foi possível começar a baixar. Tente de novo.");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  // Acompanha o download e, quando termina, atualiza a página.
  const downloading = view?.progress != null;
  useEffect(() => {
    if (!downloading) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => {
      clearInterval(timer);
      router.refresh();
    };
  }, [downloading, load, router]);

  if (!view?.supported) return null;
  if (view.installed) {
    return (
      <Choice
        name="escuta"
        legend="Quem entende a sua voz"
        value={local ? "local" : "browser"}
        onChange={onChoose}
        options={[
          { value: "local", title: "Este computador", text: "Parakeet, sem internet. O áudio não sai daqui." },
          { value: "browser", title: "O navegador", text: "No Chrome e no Edge, o áudio é processado na nuvem deles." },
        ]}
      />
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-[15px] text-ink">Entender a sua voz neste computador</p>
        <p className="text-sm text-ink-3">Parakeet, 700 MB, CC BY 4.0. Sem internet, e o áudio não sai daqui.</p>
        {view.error && <p className="text-sm text-late">{view.error}</p>}
      </div>
      {view.progress !== null ? (
        <progress value={view.progress} max={1} aria-label="Baixando o reconhecimento de fala" className="h-1.5 w-40 accent-arc" />
      ) : (
        <Button onClick={() => void load("POST")} aria-label="Baixar o reconhecimento de fala">
          Baixar
        </Button>
      )}
    </div>
  );
}
