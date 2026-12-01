"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { connectNotionAction, listNotionDatabasesAction, syncNotionAction } from "@/actions/notion";
import { Button } from "@/components/button";
import { Choice, Field, inputClass } from "@/components/form";
import { cn } from "@/lib/utils";
import type { NotionDatabaseInfo } from "@/services/notion/databases";

export interface NotionStatus {
  connected: boolean;
  source: "app" | "env" | null;
  tokenMasked: string | null;
  hasSavedToken: boolean;
  database: NotionDatabaseInfo | null;
  databaseTitle: string | null;
  checkError: string | null;
  syncedAt: string | null;
  envDatabaseId: string | null;
  timeZone: string;
}

const PROPERTIES: Record<keyof NotionDatabaseInfo["mapping"], { label: string; required?: boolean }> = {
  titulo: { label: "Título", required: true },
  status: { label: "Status", required: true },
  quando: { label: "Quando" },
  prazo: { label: "Prazo" },
  area: { label: "Área" },
  prioridade: { label: "Prioridade" },
  esforco: { label: "Esforço" },
  recorrencia: { label: "Recorrência" },
};

/** A base conectada e o que foi encontrado nela. */
function Connected({ status, onEdit }: { status: NotionStatus; onEdit: () => void }) {
  const router = useRouter();
  const [syncing, startSync] = useTransition();
  const db = status.database;

  const sync = () =>
    startSync(async () => {
      const result = await syncNotionAction(true);
      if (result.ok) toast.success(`${result.count ?? 0} tarefas sincronizadas.`);
      else toast.error(result.error ?? "Falha ao sincronizar.");
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <p className="text-[15px]">
        {db ? (
          <a href={db.url} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-4">
            {db.title}
          </a>
        ) : (
          <span className="text-ink">{status.databaseTitle ?? "Base do Notion"}</span>
        )}
        {status.syncedAt &&
          `, sincronizada em ${new Date(status.syncedAt).toLocaleString("pt-BR", { timeZone: status.timeZone, dateStyle: "short", timeStyle: "short" })}`}
        <span className="block text-sm text-ink-3">
          Token {status.tokenMasked}
          {status.source === "env" && ", do arquivo .env"}
        </span>
      </p>

      {status.checkError && <p className="text-[15px] text-late">{status.checkError}</p>}

      {db && (
        <div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
            {(Object.keys(PROPERTIES) as (keyof typeof PROPERTIES)[]).map((key) => {
              const { label, required } = PROPERTIES[key];
              const value = db.mapping[key];
              return (
                <div key={key} className="min-w-0">
                  <dt className="text-sm text-ink-3">{label}</dt>
                  <dd className={cn("truncate text-[15px]", value ? "text-ink" : required ? "text-late" : "text-ink-3")}>
                    {value ?? (required ? "não encontrada" : "não usada")}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-3 max-w-prose text-sm text-ink-3">
            As propriedades são reconhecidas pelo tipo e pelo nome. Se alguma estiver errada, defina NOTION_PROP_* no .env.local.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={sync} busy={syncing}>
          Sincronizar
        </Button>
        <Button onClick={onEdit}>Trocar base ou token</Button>
      </div>
    </div>
  );
}

/** Token, base e conectar. */
function ConnectForm({ status, onCancel }: { status: NotionStatus; onCancel: () => void }) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [databases, setDatabases] = useState<{ id: string; title: string; url: string }[] | null>(null);
  const [selected, setSelected] = useState(status.database?.id ?? status.envDatabaseId ?? "");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [connecting, startConnect] = useTransition();
  const hasToken = token.trim() !== "" || status.hasSavedToken;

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
      onCancel();
    });

  return (
    <div className="space-y-6">
      <ol className="max-w-prose list-decimal space-y-1.5 pl-5 text-[15px] leading-6">
        <li>
          Crie uma integração interna em{" "}
          <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noreferrer" className="text-ink underline underline-offset-4">
            notion.so/profile/integrations
          </a>{" "}
          e copie o token.
        </li>
        <li>Na base de tarefas, abra o menu ••• e, em Conexões, adicione a integração.</li>
        <li>Cole o token aqui, busque as bases e escolha a sua.</li>
      </ol>

      <div className="flex items-end gap-2">
        <Field label="Token da integração" className="flex-1">
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && search()}
            placeholder={status.hasSavedToken ? `Em branco, mantém ${status.tokenMasked}` : "ntn_"}
            className={inputClass}
          />
        </Field>
        <Button onClick={search} busy={searching} disabled={!hasToken} className="h-10">
          Buscar bases
        </Button>
      </div>

      {databases && databases.length > 0 && (
        <Choice
          name="base-notion"
          legend="Base de tarefas"
          value={link ? "" : selected}
          options={databases.map((d) => ({ value: d.id, title: d.title }))}
          onChange={(id) => {
            setSelected(id);
            setLink("");
          }}
        />
      )}

      <Field label={databases ? "Ou o link da base" : "Link da base, se preferir colar"}>
        <input type="url" value={link} onChange={(e) => setLink(e.target.value)} className={inputClass} />
      </Field>

      {error && (
        <p role="alert" className="text-[15px] text-late">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={connect} busy={connecting} disabled={!hasToken || (!selected && !link.trim())}>
          Conectar
        </Button>
        <Button onClick={onCancel}>Cancelar</Button>
      </div>
      <p className="text-sm text-ink-3">O token fica só no banco deste computador e não volta para o navegador.</p>
    </div>
  );
}

export function NotionSettings({ status, onClose }: { status: NotionStatus; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  if (status.connected && !editing) return <Connected status={status} onEdit={() => setEditing(true)} />;
  return <ConnectForm status={status} onCancel={status.connected ? () => setEditing(false) : onClose} />;
}
