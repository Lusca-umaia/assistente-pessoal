"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcwIcon, SparklesIcon } from "lucide-react";
import { toast } from "sonner";
import { summarizeMeetingAction } from "@/actions/meetings";
import { Button } from "@/components/button";

/** Gera o resumo agora, ou refaz o que já existe (as tarefas da reunião são recriadas). */
export function SummaryButton({ meetingId, redo }: { meetingId: number; redo: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      const result = await summarizeMeetingAction(meetingId, redo).catch(() => null);
      if (!result?.ok) return void toast.error(result?.error ?? "Não foi possível resumir a reunião.");
      toast.success(result.message);
      router.refresh();
    });

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant={redo ? "quiet" : "primary"} onClick={run} busy={pending} icon={redo ? <RotateCcwIcon /> : <SparklesIcon />}>
        {pending ? "Lendo a transcrição…" : redo ? "Refazer resumo" : "Gerar resumo"}
      </Button>
      {redo && !pending && <p className="text-sm text-ink-3">Refazer recria as tarefas desta reunião.</p>}
    </div>
  );
}
