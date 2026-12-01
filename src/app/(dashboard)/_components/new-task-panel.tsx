"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, PencilIcon, PlusIcon, SparklesIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { createTasksAction, draftTasksAction } from "@/actions/tasks";
import { cn } from "@/lib/utils";
import type { DraftTask } from "@/services/tasks/draft";
import { HudButton, HudPanel } from "./jarvis/hud";

const field =
  "rounded-sm border border-hud-cyan/15 bg-black px-3 py-2 text-sm text-gray-800 placeholder:text-gray-400 focus:border-hud-cyan/50 focus:outline-none";

const EMPTY: DraftTask = { description: "", date: null };

/**
 * Cadastro de tarefas no próprio app, de dois jeitos que terminam no mesmo
 * lugar: uma lista que a pessoa confere antes de salvar.
 * - Escrever: digita a tarefa e escolhe o dia.
 * - Pedir à IA: descreve em texto livre e a IA preenche a lista.
 */
export function NewTaskPanel({ today, onClose }: { today: string; onClose: () => void }) {
  const [mode, setMode] = useState<"write" | "ai">("write");
  const [rows, setRows] = useState<DraftTask[]>([EMPTY]);
  const [request, setRequest] = useState("");
  const [isDrafting, startDraft] = useTransition();
  const [isSaving, startSave] = useTransition();

  const filled = rows.filter((r) => r.description.trim().length >= 2);
  const update = (i: number, patch: Partial<DraftTask>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const askAi = () =>
    startDraft(async () => {
      const result = await draftTasksAction(request);
      if (!result.ok) return void toast.error(result.error);
      setRows(result.data);
      toast.success("Confira a lista e ajuste o que precisar antes de salvar.");
    });

  const save = () =>
    startSave(async () => {
      const result = await createTasksAction(filled.map((r) => ({ description: r.description.trim(), date: r.date || null })));
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.data.created === 1 ? "Tarefa criada." : `${result.data.created} tarefas criadas.`);
      onClose();
    });

  const tab = (id: "write" | "ai", icon: React.ReactNode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(id)}
      aria-pressed={mode === id}
      className={cn(
        "inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm transition-colors [&_svg]:size-4",
        mode === id ? "bg-hud-cyan/10 text-hud-cyan" : "text-gray-500 hover:text-gray-800",
      )}
    >
      {icon} {label}
    </button>
  );

  return (
    <HudPanel
      label="Nova tarefa"
      className="jarvis-enter"
      action={
        <button type="button" onClick={onClose} className="text-gray-500 hover:text-hud-cyan" aria-label="Fechar" title="Fechar (Esc)">
          <XIcon className="size-4" />
        </button>
      }
    >
      <div className="mb-4 flex gap-1">
        {tab("write", <PencilIcon />, "Escrever")}
        {tab("ai", <SparklesIcon />, "Pedir à IA")}
      </div>

      {mode === "ai" && (
        <div className="mb-4 space-y-2">
          <textarea
            rows={3}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            placeholder="Ex.: preciso mandar o relatório na sexta, marcar o dentista e revisar o PR do checkout amanhã"
            maxLength={1000}
            aria-label="Descreva as tarefas"
            className={cn(field, "w-full resize-y")}
          />
          <HudButton onClick={askAi} disabled={isDrafting || request.trim().length < 3}>
            {isDrafting ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
            {isDrafting ? "A IA está montando a lista…" : "Montar lista"}
          </HudButton>
        </div>
      )}

      {(mode === "write" || filled.length > 0) && (
        <>
          {mode === "ai" && <p className="mb-2 text-xs text-gray-500">Confira antes de salvar:</p>}
          <ul className="space-y-2">
            {rows.map((row, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <input
                  value={row.description}
                  onChange={(e) => update(i, { description: e.target.value })}
                  placeholder="O que precisa ser feito"
                  maxLength={200}
                  aria-label={`Tarefa ${i + 1}`}
                  className={cn(field, "min-w-0 flex-1 basis-56")}
                />
                <input
                  type="date"
                  value={row.date ?? ""}
                  min={today}
                  onChange={(e) => update(i, { date: e.target.value || null })}
                  aria-label={`Dia da tarefa ${i + 1}`}
                  className={cn(field, "w-40 [color-scheme:dark]")}
                />
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setRows((all) => all.filter((_, j) => j !== i))}
                    className="p-2 text-gray-500 hover:text-hud-red"
                    aria-label={`Remover tarefa ${i + 1}`}
                  >
                    <Trash2Icon className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <HudButton onClick={() => setRows((all) => [...all, EMPTY])} disabled={rows.length >= 20}>
              <PlusIcon /> Outra tarefa
            </HudButton>
            <HudButton variant="primary" className="ml-auto" onClick={save} disabled={isSaving || filled.length === 0}>
              {isSaving && <Loader2Icon className="animate-spin" />}
              {filled.length > 1 ? `Salvar ${filled.length} tarefas` : "Salvar tarefa"}
            </HudButton>
          </div>
          <p className="mt-2 text-xs text-gray-500">Sem dia, a tarefa fica em “Sem data”, na tela Semana.</p>
        </>
      )}
    </HudPanel>
  );
}
