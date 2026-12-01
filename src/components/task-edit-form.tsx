"use client";

import { useState, useTransition } from "react";
import { CheckIcon, Loader2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { updateTaskAction } from "@/actions/tasks";
import { cn } from "@/lib/utils";

const field =
  "rounded-sm border border-hud-cyan/25 bg-black px-2.5 py-1.5 text-sm text-gray-800 focus:border-hud-cyan/60 focus:outline-none";

/** Edição de uma tarefa na própria linha: texto e dia. Enter salva, Esc cancela. */
export function TaskEditForm({
  taskId,
  description,
  date,
  onDone,
}: {
  taskId: number;
  description: string;
  date: string | null;
  /** Fecha o formulário (depois de salvar ou cancelar). */
  onDone: () => void;
}) {
  const [text, setText] = useState(description);
  const [day, setDay] = useState(date ?? "");
  const [saving, startSave] = useTransition();
  const unchanged = text.trim() === description && (day || null) === date;

  const save = () => {
    if (unchanged) return onDone();
    startSave(async () => {
      const result = await updateTaskAction(taskId, { description: text.trim(), date: day || null }).catch(() => null);
      if (!result?.ok) return void toast.error(result?.error ?? "Não foi possível salvar a tarefa.");
      toast.success("Tarefa atualizada.");
      onDone();
    });
  };

  return (
    <form
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => e.key === "Escape" && onDone()}
    >
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={200}
        aria-label="Texto da tarefa"
        className={cn(field, "min-w-0 flex-1 basis-48")}
      />
      <input
        type="date"
        value={day}
        onChange={(e) => setDay(e.target.value)}
        aria-label="Dia da tarefa"
        className={cn(field, "w-38 [color-scheme:dark]")}
      />
      <button
        type="submit"
        disabled={saving || text.trim().length < 2}
        aria-label="Salvar"
        title="Salvar (Enter)"
        className="rounded-sm p-1.5 text-hud-cyan hover:bg-hud-cyan/10 disabled:opacity-40"
      >
        {saving ? <Loader2Icon className="size-4 animate-spin" /> : <CheckIcon className="size-4" />}
      </button>
      <button type="button" onClick={onDone} aria-label="Cancelar" title="Cancelar (Esc)" className="rounded-sm p-1.5 text-gray-500 hover:text-gray-800">
        <XIcon className="size-4" />
      </button>
      {!day && <p className="basis-full text-[11px] text-gray-500">Sem dia, a tarefa fica em “Sem data”.</p>}
    </form>
  );
}
