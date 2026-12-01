"use client";

import { useTransition } from "react";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { deleteTaskAction, restoreTaskAction } from "@/actions/tasks";
import { cn } from "@/lib/utils";

/**
 * Exclui uma tarefa (inclusive as que vieram de reuniões), com "Desfazer" no aviso.
 * `onRemoved` esconde a linha na hora; `onRestored` a mostra de novo se der erro.
 */
export function DeleteTaskButton({
  taskId,
  title,
  onRemoved,
  onRestored,
  className,
}: {
  taskId: number;
  title: string;
  onRemoved: () => void;
  onRestored: () => void;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();

  const remove = () =>
    startTransition(async () => {
      onRemoved();
      const result = await deleteTaskAction(taskId).catch(() => null);
      if (!result?.ok) {
        onRestored();
        toast.error(result?.error ?? "Não foi possível excluir a tarefa.");
        return;
      }
      toast.success(`Excluída: ${title}`, {
        action: {
          label: "Desfazer",
          onClick: () =>
            void restoreTaskAction(result.data).then((r) =>
              r.ok ? toast.success(`${title} voltou.`) : toast.error(r.error),
            ),
        },
      });
    });

  return (
    <button
      type="button"
      onClick={remove}
      disabled={pending}
      title="Excluir tarefa"
      aria-label={`Excluir "${title}"`}
      className={cn(
        "mt-0.5 shrink-0 rounded-sm p-1 text-gray-400 transition outline-none hover:text-hud-red focus-visible:ring-2 focus-visible:ring-hud-red/50",
        className,
      )}
    >
      <Trash2Icon className="size-3.5" />
    </button>
  );
}
