"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Controller } from "react-hook-form";
import { syncNotionAction } from "@/actions/notion";
import { Button } from "@/components/button";
import { Choice, Field, inputClass } from "@/components/form";
import { cn } from "@/utils/cn";
import type { NotionDatabaseInfo } from "@/lib/notion/databases";
import { FormNotionProvider, useFormNotion } from "@/context/form-notion-context";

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
          {status.source === "env" && ", do arquivo .env.local"}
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
            As propriedades são reconhecidas pelo tipo e pelo nome. Se alguma estiver errada, defina NOTION_PROP_* no .env.local. A duração das tarefas fica só aqui: o Notion não tem esse campo.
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

/** Token, base e conectar. O estado fica em FormNotionProvider. */
function ConnectForm({ status }: { status: NotionStatus }) {
  const { form, databases, error, hasToken, searching, connecting, search, submit, cancel } = useFormNotion();
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form;
  const link = watch("link");

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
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
            {...register("token")}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              search();
            }}
            placeholder={status.hasSavedToken ? `Em branco, mantém ${status.tokenMasked}` : "ntn_"}
            className={inputClass}
          />
        </Field>
        <Button onClick={search} busy={searching} disabled={!hasToken} className="h-10">
          Buscar bases
        </Button>
      </div>

      {databases && databases.length > 0 && (
        <Controller
          control={control}
          name="selected"
          render={({ field }) => (
            <Choice
              name="base-notion"
              legend="Base de tarefas"
              value={link ? "" : field.value}
              options={databases.map((d) => ({ value: d.id, title: d.title }))}
              onChange={(id) => {
                field.onChange(id);
                form.setValue("link", "");
              }}
            />
          )}
        />
      )}

      <Field label={databases ? "Ou o link da base" : "Link da base, se preferir colar"} error={errors.link?.message}>
        <input type="url" {...register("link")} aria-invalid={Boolean(errors.link)} className={inputClass} />
      </Field>

      {error && (
        <p role="alert" className="text-[15px] text-late">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" busy={connecting} disabled={!hasToken}>
          Conectar
        </Button>
        <Button onClick={cancel}>Cancelar</Button>
      </div>
      <p className="text-sm text-ink-3">O token fica só no banco deste computador e não volta para o navegador.</p>
    </form>
  );
}

export function NotionSettings({ status, onClose }: { status: NotionStatus; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  if (status.connected && !editing) return <Connected status={status} onEdit={() => setEditing(true)} />;
  return (
    <FormNotionProvider
      initialDatabase={status.database?.id ?? status.envDatabaseId ?? ""}
      hasSavedToken={status.hasSavedToken}
      onDone={status.connected ? () => setEditing(false) : onClose}
    >
      <ConnectForm status={status} />
    </FormNotionProvider>
  );
}
