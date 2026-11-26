"use client";

import { useState } from "react";
import { AlertCircleIcon, Loader2Icon, RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useDashboard } from "../context";

const time = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Botão "Atualizar" + status da última atualização com o log. */
export function SyncButton() {
  const { isSyncing, startSync } = useDashboard();

  return (
    <Button onClick={() => startSync("manual")} disabled={isSyncing}>
      {isSyncing ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
      {isSyncing ? "Atualizando..." : "Atualizar agora"}
    </Button>
  );
}

export function SyncStatus() {
  const { run, isSyncing } = useDashboard();
  const [open, setOpen] = useState(false);

  if (!run) return null;

  const lastLine = run.log.split("\n").at(-1)?.replace(/^\[[^\]]+\] /, "");
  const stats = run.stats;

  // Ponto verde-limão: atualizado com sucesso.
  let icon = <span className="size-2 rounded-full bg-xor-lime ring-4 ring-xor-lime/20" />;
  let text = `Atualizado em ${time(run.finishedAt ?? run.startedAt)}`;
  if (stats) text += ` · ${stats.meetings} eventos · ${stats.analyzed} reuniões analisadas`;
  if (stats?.failed) text += ` · ${stats.failed} com falha`;

  if (isSyncing) {
    icon = <Loader2Icon className="size-4 animate-spin text-primary" />;
    text = lastLine || "Iniciando...";
  } else if (run.status === "error") {
    icon = <AlertCircleIcon className="size-4 text-destructive" />;
    text = `A última atualização falhou: ${run.error}`;
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mb-6">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {icon}
        <span>{text}</span>
        {run.log && (
          <CollapsibleTrigger className="font-medium text-xor-navy hover:underline">
            {open ? "ocultar detalhes" : "ver detalhes"}
          </CollapsibleTrigger>
        )}
      </div>
      <CollapsibleContent>
        <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
          {run.log}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}
