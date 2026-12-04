"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setCityAction } from "@/actions/integrations";
import { Button } from "@/components/button";
import { inputClass, Toggle } from "@/components/form";
import { Section } from "@/components/section";
import { cn } from "@/utils/cn";
import type { IntegrationKey } from "@/lib/integrations/settings";
import type { IntegrationView } from "@/lib/integrations/status";
import { NotionSettings, type NotionStatus } from "./notion-settings";
import { type CalendarChoice, CalendarPicker } from "./calendar-picker";
import { useConnection } from "@/app/(dashboard)/ajustes/hooks/use-connection";

const INFO = {
  agenda: { name: "Google Agenda", text: "Os compromissos do dia." },
  drive: { name: "Google Drive", text: "As transcrições das reuniões, de onde saem os resumos e as suas tarefas." },
  gmail: { name: "Gmail", text: "Os e-mails não lidos, só para leitura." },
  notion: { name: "Notion", text: "Uma cópia das suas tarefas numa base do Notion. O que muda aqui vai para lá, e o que muda lá volta. Sem ele, as tarefas continuam aqui." },
  clima: { name: "Clima", text: "Tempo e previsão da semana, do Open-Meteo." },
  cotacoes: { name: "Cotações", text: "Dólar, euro e bitcoin, da AwesomeAPI." },
  noticias: { name: "Notícias", text: "Tecnologia, política, economia e games." },
  busca: { name: "Busca na web", text: "Para as perguntas da conversa, no Google Notícias e na Wikipédia." },
} satisfies Partial<Record<IntegrationKey, { name: string; text: string }>>;

type Key = keyof typeof INFO;

const isOn = (view: IntegrationView) => view.state === "connected" || view.state === "error";

function CityForm({ city }: { city: string }) {
  const [value, setValue] = useState(city);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const result = await setCityAction(value);
      if (!result.ok) return setError(result.error);
      setError(null);
      toast.success(`Clima de ${result.name}.`);
    });
  };

  return (
    <form onSubmit={submit} className="mt-3 max-w-xs pl-12">
      <div className="flex gap-2">
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={80} aria-label="Cidade" className={inputClass} />
        {value.trim() !== city && (
          <Button type="submit" busy={pending} disabled={!value.trim()} className="h-10">
            Salvar
          </Button>
        )}
      </div>
      {error && <p className="mt-1.5 text-sm text-late">{error}</p>}
    </form>
  );
}

/** Conta: precisa de autorização para entrar em uso. */
function Account({ view, notion, calendars }: { view: IntegrationView; notion?: NotionStatus; calendars?: CalendarChoice | null }) {
  const { name, text } = INFO[view.key as Key];
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { pending, connect, disconnect } = useConnection(view.key, name, () => setOpen(true));
  const on = isOn(view);

  const turnOff = () => {
    // O Notion apaga o token salvo; as outras voltam com um clique.
    if (notion && !confirming) return setConfirming(true);
    setOpen(false);
    setConfirming(false);
    disconnect();
  };

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-44">
          <h3 className={cn("text-[15px]", on ? "text-ink" : "text-ink-2")}>{name}</h3>
          <p className="text-sm text-ink-3">{view.detail ?? text}</p>
          {view.error && <p className="text-sm text-late">{view.error}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <Button variant="danger" onClick={turnOff} busy={pending}>
                Desconectar
              </Button>
              <Button onClick={() => setConfirming(false)}>Cancelar</Button>
            </>
          ) : on ? (
            <>
              {view.state === "error" && (
                <Button variant="primary" onClick={() => connect(!notion)} busy={pending}>
                  Reconectar
                </Button>
              )}
              {notion && (
                <Button onClick={() => setOpen(!open)} aria-expanded={open}>
                  Base de tarefas
                </Button>
              )}
              {calendars && (
                <Button onClick={() => setOpen(!open)} aria-expanded={open}>
                  Agendas
                </Button>
              )}
              <Button onClick={turnOff} disabled={pending} aria-label={`Desconectar ${name}`}>
                Desconectar
              </Button>
            </>
          ) : (
            !open && (
              <Button variant="primary" onClick={() => connect()} busy={pending} aria-label={`Conectar ${name}`}>
                Conectar
              </Button>
            )
          )}
        </div>
      </div>
      {confirming && <p className="mt-3 text-sm text-ink-2">Apaga o token. As tarefas ficam aqui, e nada é apagado no Notion.</p>}
      {open && notion && (
        <div className="appear mt-6 mb-2">
          <NotionSettings status={notion} onClose={() => setOpen(false)} />
        </div>
      )}
      {open && on && calendars && (
        <div className="appear mt-6 mb-2">
          <CalendarPicker choice={calendars} onClose={() => setOpen(false)} />
        </div>
      )}
    </li>
  );
}

/** Fonte pública: é só ligar ou desligar. */
function Source({ view, city }: { view: IntegrationView; city?: string }) {
  const { name, text } = INFO[view.key as Key];
  const { pending, connect, disconnect } = useConnection(view.key, name);
  const on = isOn(view);
  return (
    <li className="py-4">
      <Toggle label={name} hint={text} checked={on} disabled={pending} onChange={(next) => (next ? connect() : disconnect())} />
      {view.error && <p className="mt-1 pl-12 text-sm text-late">{view.error}</p>}
      {on && city !== undefined && <CityForm key={city} city={city} />}
    </li>
  );
}

interface Props {
  views: IntegrationView[];
  account: string;
  city: string;
  notion: NotionStatus;
  /** As agendas do Google; null com a Agenda desligada ou sem resposta. */
  calendars: CalendarChoice | null;
  /** Erro devolvido pela tela de autorização do Google. */
  flowError: string | null;
}

/** De onde o Jarvis lê. Desligar uma fonte a tira da tela, da fala e da conversa. */
export function Connections({ views, account, city, notion, calendars, flowError }: Props) {
  const of = (...keys: Key[]) => views.filter((v) => keys.includes(v.key as Key));
  return (
    <div className="space-y-12">
      {flowError && (
        <p role="alert" className="text-[15px] text-late">
          {flowError}
        </p>
      )}
      <Section title="Conta Google" aside={account}>
        <ul className="divide-y">
          {of("agenda", "drive", "gmail").map((v) => (
            <Account key={v.key} view={v} calendars={v.key === "agenda" ? calendars : undefined} />
          ))}
        </ul>
        <p className="mt-2 text-sm text-ink-3">
          Para retirar a permissão também no Google, use a página de{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-ink">
            permissões da conta
          </a>
          .
        </p>
      </Section>
      <Section title="Tarefas">
        <ul>
          {of("notion").map((v) => (
            <Account key={v.key} view={v} notion={notion} />
          ))}
        </ul>
      </Section>
      <Section title="Da web">
        <ul>
          {of("clima", "cotacoes", "noticias", "busca").map((v) => (
            <Source key={v.key} view={v} city={v.key === "clima" ? city : undefined} />
          ))}
        </ul>
      </Section>
    </div>
  );
}
