"use client";

import { useState, useTransition } from "react";
import {
  CalendarDaysIcon,
  CloudSunIcon,
  CpuIcon,
  FileTextIcon,
  GlobeIcon,
  ListChecksIcon,
  Loader2Icon,
  type LucideIcon,
  MailIcon,
  NewspaperIcon,
  PlugIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
  TrendingUpIcon,
  UnplugIcon,
  Volume2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { type ConnectResult, connectIntegrationAction, disconnectIntegrationAction, setCityAction } from "@/actions/integrations";
import { cn } from "@/lib/utils";
import type { IntegrationKey } from "@/services/integrations/settings";
import type { IntegrationState, IntegrationView } from "@/services/integrations/status";
import { HudButton } from "../_components/jarvis/hud";
import { AiSettingsPanel, type AiStatus } from "./ai-settings";
import { NotionSettings, type NotionStatus } from "./notion-connect";
import { VoiceSettings } from "./voice-settings";

interface Info {
  name: string;
  icon: LucideIcon;
  description: string;
}

const INFO: Record<IntegrationKey, Info> = {
  agenda: { name: "Google Agenda", icon: CalendarDaysIcon, description: "Compromissos do dia no briefing e no chat." },
  drive: { name: "Google Drive", icon: FileTextIcon, description: "Transcrições das suas reuniões, para resumos e tarefas." },
  gmail: { name: "Gmail", icon: MailIcon, description: "E-mails não lidos no briefing. Somente leitura." },
  notion: { name: "Notion", icon: ListChecksIcon, description: "Sua base de tarefas. Concluir aqui conclui lá." },
  ia: { name: "IA", icon: CpuIcon, description: "Escreve as falas, responde no chat e analisa as reuniões. Neste computador ou com o Gemini." },
  voz: { name: "Voz local", icon: Volume2Icon, description: "Fala do Jarvis gerada aqui. Sem ela, usa a voz do navegador." },
  clima: { name: "Clima", icon: CloudSunIcon, description: "Tempo agora e previsão da semana, do Open-Meteo." },
  cotacoes: { name: "Cotações", icon: TrendingUpIcon, description: "Dólar, euro e bitcoin, da AwesomeAPI." },
  noticias: { name: "Notícias", icon: NewspaperIcon, description: "Tecnologia, política, economia e games." },
  busca: { name: "Busca na web", icon: GlobeIcon, description: "Respostas do chat com Google Notícias e Wikipédia." },
};

const GROUPS: { title: string; keys: IntegrationKey[] }[] = [
  { title: "Conta Google", keys: ["agenda", "drive", "gmail"] },
  { title: "Tarefas", keys: ["notion"] },
  { title: "Inteligência e voz", keys: ["ia", "voz"] },
  { title: "Informações da web", keys: ["clima", "cotacoes", "noticias", "busca"] },
];

const STATE: Record<IntegrationState, { label: string; text: string; dot: string }> = {
  connected: { label: "Conectada", text: "text-hud-green", dot: "bg-hud-green shadow-[0_0_8px_var(--color-hud-green)]" },
  disconnected: { label: "Desconectada", text: "text-gray-500", dot: "bg-gray-400" },
  error: { label: "Com erro", text: "text-hud-red", dot: "bg-hud-red shadow-[0_0_8px_var(--color-hud-red)]" },
  missing: { label: "Não instalada", text: "text-hud-gold", dot: "bg-hud-gold" },
};

const GOOGLE: IntegrationKey[] = ["agenda", "drive", "gmail"];

/** Cidade usada no clima. */
function CityForm({ city, onDone }: { city: string; onDone: () => void }) {
  const [value, setValue] = useState(city);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const result = await setCityAction(value);
      if (!result.ok) return setError(result.error);
      toast.success(`Clima de ${result.name}.`);
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="max-w-md space-y-2">
      <label htmlFor="cidade" className="text-sm text-gray-600">
        Cidade
      </label>
      <div className="flex gap-2">
        <input
          id="cidade"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          maxLength={80}
          className="h-10 min-w-0 flex-1 rounded-sm border border-hud-cyan/20 bg-black px-3 text-sm text-gray-800 outline-none focus:border-hud-cyan/60"
        />
        <HudButton type="submit" variant="primary" className="h-10" disabled={pending || !value.trim()}>
          {pending && <Loader2Icon className="animate-spin" />} Salvar
        </HudButton>
      </div>
      {error && <p className="text-sm text-hud-red">{error}</p>}
    </form>
  );
}

function IntegrationRow({ view, city, notion, ai }: { view: IntegrationView; city: string; notion: NotionStatus; ai: AiStatus }) {
  const { key, state } = view;
  const { name, icon: Icon, description } = INFO[key];
  const tone = STATE[state];
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const on = state === "connected" || state === "error";
  const hasSettings = key === "notion" ? on || open : (key === "clima" || key === "voz" || key === "ia") && on;
  const canOpen = key === "notion" || key === "clima" || key === "voz" || key === "ia";

  const run = (action: () => Promise<ConnectResult>, message: string) =>
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          setConfirming(false);
          toast.success(message);
        } else if (result.next === "redirect") window.location.assign(result.url);
        else if (result.next === "form") setOpen(true);
        else toast.error(result.error);
      } catch {
        toast.error(`Não foi possível alterar ${name}. Tente de novo.`);
      }
    });

  const connect = () => run(() => connectIntegrationAction(key), `${name}: conectada.`);
  const reconnect = () => run(() => connectIntegrationAction(key, GOOGLE.includes(key)), `${name}: reconectada.`);
  const disconnect = () => {
    // O Notion apaga o token salvo: pede confirmação. As outras voltam com um clique.
    if (key === "notion" && !confirming) return setConfirming(true);
    setOpen(false);
    run(() => disconnectIntegrationAction(key), `${name}: desconectada.`);
  };

  return (
    <li className="py-5 first:pt-4 last:pb-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-sm border transition-colors",
            state === "connected" ? "border-hud-cyan/40 text-hud-cyan" : state === "error" ? "border-hud-red/40 text-hud-red" : "border-gray-300 text-gray-500",
          )}
        >
          <Icon className="size-5" aria-hidden />
        </span>

        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <h3 className="text-base font-semibold text-gray-900">{name}</h3>
            <span className={cn("flex items-center gap-1.5 text-xs", tone.text)}>
              <span className={cn("size-1.5 rounded-full", tone.dot)} aria-hidden />
              {tone.label}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-gray-600">{description}</p>
          {view.detail && <p className="mt-0.5 truncate text-sm text-gray-800">{view.detail}</p>}
          {view.error && <p className={cn("mt-1 text-sm", state === "missing" ? "text-hud-gold" : "text-hud-red")}>{view.error}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          {hasSettings && (
            <HudButton onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              <SlidersHorizontalIcon /> Ajustar
            </HudButton>
          )}
          {state === "error" && (
            <HudButton variant="primary" onClick={reconnect} disabled={pending}>
              <RefreshCwIcon /> Reconectar
            </HudButton>
          )}
          {on ? (
            <HudButton
              variant={confirming ? "danger" : "ghost"}
              onClick={disconnect}
              disabled={pending}
              aria-label={confirming ? `Confirmar e desconectar ${name}` : `Desconectar ${name}`}
              className={cn(!confirming && "hover:border-hud-red/50 hover:text-hud-red")}
            >
              {pending ? <Loader2Icon className="animate-spin" /> : <UnplugIcon />} {confirming ? "Confirmar" : "Desconectar"}
            </HudButton>
          ) : (
            state === "disconnected" &&
            !open && (
              <HudButton variant="primary" onClick={connect} disabled={pending} aria-label={`Conectar ${name}`}>
                {pending ? <Loader2Icon className="animate-spin" /> : <PlugIcon />} Conectar
              </HudButton>
            )
          )}
          {state === "missing" && (
            <HudButton variant="primary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              <PlugIcon /> Instalar
            </HudButton>
          )}
          {confirming && <HudButton onClick={() => setConfirming(false)}>Cancelar</HudButton>}
        </div>
      </div>

      {confirming && (
        <p className="mt-3 text-sm text-gray-600 sm:pl-15">
          Apaga o token salvo e as tarefas copiadas para cá. Nada é apagado no Notion.
        </p>
      )}
      {open && canOpen && (on || (key !== "clima" && key !== "ia")) && (
        <div className="jarvis-fade mt-4 rounded-sm border border-hud-cyan/15 p-4 sm:ml-15 sm:p-5">
          {key === "notion" ? (
            <NotionSettings status={notion} onClose={() => setOpen(false)} />
          ) : key === "ia" ? (
            <AiSettingsPanel status={ai} onClose={() => setOpen(false)} />
          ) : key === "voz" ? (
            <VoiceSettings />
          ) : (
            <CityForm city={city} onDone={() => setOpen(false)} />
          )}
        </div>
      )}
    </li>
  );
}

interface Props {
  views: IntegrationView[];
  account: string;
  city: string;
  notion: NotionStatus;
  ai: AiStatus;
  /** Erro devolvido pela tela de autorização do Google. */
  flowError: string | null;
}

/** Todas as integrações, com conectar e desconectar em cada uma. */
export function IntegrationList({ views, account, city, notion, ai, flowError }: Props) {
  const total = views.length;
  const active = views.filter((v) => v.state === "connected").length;
  const problems = views.filter((v) => v.state === "error").length;

  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm text-gray-600">
        <span className="font-semibold text-gray-900 tabular-nums">
          {active} de {total}
        </span>{" "}
        conectadas
        {problems > 0 && <span className="text-hud-red">, {problems} com erro</span>}. Desconectar faz o Jarvis parar de usar a fonte, e
        ela sai da central e do briefing.
      </p>

      {flowError && (
        <p role="alert" className="rounded-sm border border-hud-red/30 bg-hud-red/5 px-4 py-3 text-sm text-hud-red">
          {flowError}
        </p>
      )}

      {GROUPS.map(({ title, keys }) => (
        <section key={title} aria-label={title}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 className="font-display text-lg font-semibold text-gray-900">{title}</h2>
            {title === "Conta Google" && <p className="text-sm text-gray-500">{account}</p>}
          </div>
          <ul className="mt-2 divide-y divide-hud-cyan/10 border-y border-hud-cyan/15">
            {keys.map((key) => {
              const view = views.find((v) => v.key === key);
              return view && <IntegrationRow key={key} view={view} city={city} notion={notion} ai={ai} />;
            })}
          </ul>
          {title === "Conta Google" && (
            <p className="mt-2 text-xs text-gray-500">
              Para retirar a permissão também no Google, use{" "}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noreferrer"
                className="text-gray-700 underline underline-offset-2 hover:text-hud-cyan"
              >
                myaccount.google.com/permissions
              </a>
              .
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
