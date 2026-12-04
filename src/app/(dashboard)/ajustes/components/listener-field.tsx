"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/button";
import { Choice } from "@/components/form";
import { useFetchListener } from "@/hooks/use-fetch-voices";
import { installListener } from "@/services/internal/voices";
import { LISTENER_QUERY_KEY } from "@/utils/consts/query-keys";

interface Props {
  /** O deste computador está em uso. */
  local: boolean;
  onChoose: (listener: string) => void;
}

/** Quem reconhece a fala, com o download do deste computador. */
export function ListenerField({ local, onChoose }: Props) {
  const queryClient = useQueryClient();
  const { data: view } = useFetchListener();
  const install = useMutation({
    mutationFn: installListener,
    onSuccess: (data) => queryClient.setQueryData(LISTENER_QUERY_KEY, data),
    onError: () => toast.error("Não foi possível começar a baixar. Tente de novo."),
  });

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
        <Button onClick={() => install.mutate()} busy={install.isPending} aria-label="Baixar o reconhecimento de fala">
          Baixar
        </Button>
      )}
    </div>
  );
}
