"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRightIcon, CheckIcon, DatabaseIcon, KeyRoundIcon, Loader2Icon, RefreshCwIcon, SearchIcon, UnplugIcon } from "lucide-react";
import { toast } from "sonner";
import {
  connectNotionAction,
  disconnectNotionAction,
  listNotionDatabasesAction,
  syncNotionAction,
} from "@/actions/notion";
import { cn } from "@/lib/utils";
import type { NotionDatabaseInfo } from "@/services/notion/tasks";
import { HudButton, HudPanel } from "../_components/jarvis/hud";

export interface NotionStatus {
  connected: boolean;
  source: "app" | "env" | null;
  tokenMasked: string | null;
  hasSavedToken: boolean;
  database: NotionDatabaseInfo | null;
  databaseTitle: string | null;
  checkError: string | null;
  syncedAt: string | null;
  syncError: string | null;
  taskCount: number;
  envDatabaseId: string | null;
}

const MAPPING_LABELS: Record<keyof NotionDatabaseInfo["mapping"], { label: string; required?: boolean }> = {
  titulo: { label: "Título", required: true },
  status: { label: "Status", required: true },
  quando: { label: "Quando (dia de fazer)" },
  prazo: { label: "Prazo" },
  area: { label: "Área / categoria" },
  prioridade: { label: "Prioridade" },
  esforco: { label: "Esforço" },
};

const inputClass =
  "h-10 w-full rounded-sm border border-hud-cyan/20 bg-black px-3 font-mono text-sm text-gray-800 placeholder:font-sans placeholder:text-gray-400 focus:border-hud-cyan/60 focus:outline-none";

const time = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Situação atual da conexão. */
function ConnectionSummary({ status, onEdit }: { status: NotionStatus; onEdit: () => void }) {
  const router = useRouter();
  const [syncing, startSync] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [disconnecting, startDisconnect] = useTransition();
  const db = status.database;

  const sync = () =>
    startSync(async () => {
      const result = await syncNotionAction(true);
      if (result.ok) toast.success(`${result.count ?? 0} tarefas sincronizadas.`);
      else toast.error(result.error ?? "Falha ao sincronizar.");
      router.refresh();
    });

  const disconnect = () =>
    startDisconnect(async () => {
      await disconnectNotionAction();
      setConfirming(false);
      toast.success("Notion desconectado.");
      router.refresh();
    });

  const error = status.checkError ?? status.syncError;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-4">
        <span
          className={cn(
            "flex size-11 items-center justify-center rounded-sm border",
            error ? "border-hud-red/40 text-hud-red" : "border-hud-green/40 text-hud-green",
          )}
        >
          {error ? <UnplugIcon className="size-5" /> : <CheckIcon className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-semibold text-gray-900">
            {status.databaseTitle ?? "Base do Notion"}
            {db && (
              <a href={db.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex text-gray-500 hover:text-hud-cyan" title="Abrir no Notion">
                <ArrowUpRightIcon className="size-4" />
              </a>
            )}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            {status.source === "env" ? "Configurado pelo arquivo .env" : "Conectado pela interface"} · token {status.tokenMasked}
            {" · "}
            {status.taskCount} tarefas{status.syncedAt && ` · sincronizado ${time(status.syncedAt)}`}
          </p>
        </div>
      </div>

      {error && <p className="rounded-sm border border-hud-red/30 bg-hud-red/5 px-3 py-2 text-sm text-hud-red">{error}</p>}

      {db && (
        <div>
          <p className="hud-label mb-2">Propriedades encontradas</p>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(MAPPING_LABELS) as (keyof typeof MAPPING_LABELS)[]).map((key) => {
              const value = db.mapping[key];
              const { label, required } = MAPPING_LABELS[key];
              return (
                <div key={key} className="rounded-sm border border-hud-cyan/10 px-3 py-2">
                  <dt className="text-[11px] tracking-wide text-gray-500 uppercase">{label}</dt>
                  <dd className={cn("truncate text-sm", value ? "text-gray-800" : required ? "text-hud-red" : "text-gray-400")}>
                    {value ?? (required ? "não encontrada" : "—")}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-2 text-[11px] text-gray-400">
            Detectadas pelo tipo e pelo nome. Se alguma estiver errada, defina NOTION_PROP_* no .env.local.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <HudButton variant="primary" onClick={sync} disabled={syncing}>
          {syncing ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Sincronizar agora
        </HudButton>
        <HudButton onClick={onEdit}>Trocar base ou token</HudButton>
        {status.source === "app" &&
          (confirming ? (
            <>
              <HudButton variant="danger" onClick={disconnect} disabled={disconnecting}>
                {disconnecting ? <Loader2Icon className="animate-spin" /> : <UnplugIcon />} Confirmar
              </HudButton>
              <HudButton onClick={() => setConfirming(false)}>Cancelar</HudButton>
            </>
          ) : (
            <HudButton variant="danger" onClick={() => setConfirming(true)}>
              <UnplugIcon /> Desconectar
            </HudButton>
          ))}
      </div>
      {confirming && (
        <p className="text-xs text-gray-500">
          Remove o token salvo e as tarefas copiadas para cá. Nada é apagado no Notion.
          {status.envDatabaseId && " Se o .env tiver um token, ele volta a ser usado."}
        </p>
      )}
    </div>
  );
}

/** Formulário: token → escolher a base → conectar. */
function ConnectForm({ status, onCancel }: { status: NotionStatus; onCancel?: () => void }) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [databases, setDatabases] = useState<{ id: string; title: string; url: string }[] | null>(null);
  const [selected, setSelected] = useState(status.database?.id ?? status.envDatabaseId ?? "");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [connecting, startConnect] = useTransition();
  const canUseSaved = status.hasSavedToken;

  const search = () =>
    startSearch(async () => {
      setError(null);
      const result = await listNotionDatabasesAction(token);
      if (!result.ok) return setError(result.error);
      setDatabases(result.data);
      if (!result.data.some((d) => d.id === selected)) setSelected(result.data[0]?.id ?? "");
    });

  const connect = () =>
    startConnect(async () => {
      setError(null);
      const result = await connectNotionAction({ token, database: link.trim() || selected });
      if (!result.ok) return setError(result.error);
      toast.success(`Conectado a "${result.data.title}": ${result.data.count} tarefas.`);
      router.refresh();
      onCancel?.();
    });

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="space-y-6">
        {/* 1. Token */}
        <div>
          <label htmlFor="notion-token" className="hud-label flex items-center gap-2">
            <KeyRoundIcon className="size-3.5" /> 1. Token da integração
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="notion-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && search()}
              placeholder={canUseSaved ? `Deixe vazio para manter o token salvo (${status.tokenMasked})` : "ntn_…"}
              className={inputClass}
            />
            <HudButton onClick={search} disabled={searching || (!token.trim() && !canUseSaved)} className="h-10 shrink-0">
              {searching ? <Loader2Icon className="animate-spin" /> : <SearchIcon />} Buscar bases
            </HudButton>
          </div>
        </div>

        {/* 2. Base */}
        <div>
          <p className="hud-label flex items-center gap-2">
            <DatabaseIcon className="size-3.5" /> 2. Base de tarefas
          </p>
          {databases ? (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Bases do Notion">
              {databases.map((db) => (
                <li key={db.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected === db.id && !link}
                    onClick={() => {
                      setSelected(db.id);
                      setLink("");
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-sm border px-3 py-2.5 text-left text-sm transition",
                      selected === db.id && !link
                        ? "border-hud-cyan/60 bg-hud-cyan/10 text-hud-cyan"
                        : "border-hud-cyan/10 text-gray-700 hover:border-hud-cyan/30",
                    )}
                  >
                    <span
                      className={cn(
                        "size-3 shrink-0 rounded-full border",
                        selected === db.id && !link ? "border-hud-cyan bg-hud-cyan" : "border-gray-400",
                      )}
                    />
                    <span className="truncate">{db.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-gray-500">Busque as bases para escolher, ou cole o link abaixo.</p>
          )}
          <input
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="…ou cole o link da base (notion.so/…)"
            aria-label="Link da base do Notion"
            className={cn(inputClass, "mt-3 font-sans")}
          />
        </div>

        {error && <p className="rounded-sm border border-hud-red/30 bg-hud-red/5 px-3 py-2 text-sm text-hud-red">{error}</p>}

        <div className="flex flex-wrap gap-2">
          <HudButton
            variant="primary"
            onClick={connect}
            disabled={connecting || (!token.trim() && !canUseSaved) || (!selected && !link.trim())}
          >
            {connecting ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Conectar e sincronizar
          </HudButton>
          {onCancel && <HudButton onClick={onCancel}>Cancelar</HudButton>}
        </div>
      </div>

      {/* Passo a passo */}
      <aside className="rounded-sm border border-hud-gold/25 bg-hud-gold/[0.04] p-4 text-sm text-gray-600">
        <p className="font-display text-xs font-semibold tracking-[0.18em] text-hud-gold uppercase">Como conseguir o token</p>
        <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5">
          <li>
            Abra{" "}
            <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noreferrer" className="text-hud-cyan hover:underline">
              notion.so/profile/integrations
            </a>{" "}
            e crie uma integração <strong>interna</strong> (ex.: &quot;Jarvis&quot;).
          </li>
          <li>Copie o <strong>token interno</strong> (começa com ntn_) e cole ao lado.</li>
          <li>
            Na sua base de tarefas, abra <strong>••• → Conexões</strong> e adicione a integração. Sem isso ela não aparece na busca.
          </li>
        </ol>
        <p className="mt-3 text-[11px] text-gray-400">
          O token fica salvo só no banco local deste computador e nunca é enviado de volta para o navegador.
        </p>
      </aside>
    </div>
  );
}

export function NotionConnect({ status }: { status: NotionStatus }) {
  const [editing, setEditing] = useState(false);

  return (
    <HudPanel
      label="Notion"
      code={status.connected ? (status.checkError || status.syncError ? "ERRO" : "CONECTADO") : "DESCONECTADO"}
      bodyClassName="p-5"
    >
      {status.connected && !editing ? (
        <ConnectionSummary status={status} onEdit={() => setEditing(true)} />
      ) : (
        <ConnectForm status={status} onCancel={status.connected ? () => setEditing(false) : undefined} />
      )}
    </HudPanel>
  );
}
