"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, Loader2Icon, MailIcon, UnplugIcon } from "lucide-react";
import { toast } from "sonner";
import { disconnectGmailAction } from "@/actions/gmail";
import { HudButton, HudPanel } from "../_components/jarvis/hud";

export interface GmailStatus {
  connected: boolean;
  account: string;
  unread: number | null;
  error: string | null;
}

const linkClass =
  "inline-flex h-9 items-center gap-2 rounded-sm border border-hud-cyan/60 bg-hud-cyan/10 px-3.5 font-display text-xs font-semibold tracking-[0.14em] text-hud-cyan uppercase transition hover:bg-hud-cyan/20 focus-visible:ring-2 focus-visible:ring-hud-cyan/60 focus-visible:outline-none [&_svg]:size-4";

/** Conexão com o Gmail (somente leitura, opcional). */
export function GmailConnect({ status, flowError }: { status: GmailStatus; flowError: string | null }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const error = flowError ?? status.error;

  const disconnect = () =>
    startTransition(async () => {
      await disconnectGmailAction();
      setConfirming(false);
      toast.success("Gmail desconectado.");
      router.refresh();
    });

  return (
    <HudPanel label="Gmail" code={status.connected ? (status.error ? "ERRO" : "CONECTADO") : "DESCONECTADO"} bodyClassName="space-y-4 p-5">
      <div className="flex items-start gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-sm border border-hud-cyan/30 text-hud-cyan">
          {status.connected && !status.error ? <CheckIcon className="size-5" /> : <MailIcon className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-semibold text-gray-900">{status.connected ? status.account : "Leia seus e-mails na central"}</p>
          <p className="mt-0.5 max-w-prose text-sm text-gray-500">
            {status.connected
              ? status.unread === null
                ? "Conectado. Ainda não foi possível ler a caixa de entrada."
                : `${status.unread} ${status.unread === 1 ? "e-mail não lido" : "e-mails não lidos"} na aba Principal, nos últimos 3 dias.`
              : "O Jarvis resume os e-mails não lidos no briefing e responde perguntas sobre eles. O acesso é somente leitura: ele não envia, apaga nem marca nada."}
          </p>
        </div>
      </div>

      {error && <p className="rounded-sm border border-hud-red/30 bg-hud-red/5 px-3 py-2 text-sm text-hud-red">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {/* <a> comum: a rota redireciona para o Google. */}
        {(!status.connected || status.error) && (
          <a href="/api/auth/google?gmail=1" className={linkClass}>
            <MailIcon /> {status.connected ? "Conectar de novo" : "Conectar o Gmail"}
          </a>
        )}
        {status.connected &&
          (confirming ? (
            <>
              <HudButton variant="danger" onClick={disconnect} disabled={pending}>
                {pending ? <Loader2Icon className="animate-spin" /> : <UnplugIcon />} Confirmar
              </HudButton>
              <HudButton onClick={() => setConfirming(false)}>Cancelar</HudButton>
            </>
          ) : (
            <HudButton variant="danger" onClick={() => setConfirming(true)}>
              <UnplugIcon /> Desconectar
            </HudButton>
          ))}
      </div>

      <p className="max-w-prose text-xs text-gray-500">
        {status.connected
          ? "Desconectar faz o Jarvis parar de ler o Gmail. Para revogar a permissão de vez, use myaccount.google.com/permissions."
          : "Antes de conectar, ative a Gmail API no mesmo projeto do Google Cloud em que você criou o login."}
      </p>
    </HudPanel>
  );
}
