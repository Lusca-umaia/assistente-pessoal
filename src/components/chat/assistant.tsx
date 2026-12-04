"use client";

import { useSyncExternalStore } from "react";
import { Dock } from "@/components/chat/dock";
import { ProposalPanel } from "@/components/tasks/proposal-panel";
import { ProposalProvider } from "@/context/proposal-context";
import { useAssistant, useSpeaker } from "@/hooks/use-assistant";
import { type Desk, useDesk } from "@/hooks/use-desk";

const subscribeNothing = () => () => {};

/**
 * A barra do Jarvis fora da tela Hoje: as mesmas perguntas, comandos e conversa ao vivo,
 * sem a apresentação. As propostas de tarefas abrem na ficha da `desk`.
 */
export function Assistant({ desk }: { desk: Desk }) {
  const speaker = useSpeaker();
  const assistant = useAssistant({ speaker, desk, show: null });
  // A conversa desta aba volta guardada: a barra só aparece no navegador, para não divergir na hidratação.
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  if (!mounted) return null;

  return (
    <>
      {/* Com pouco conteúdo, a barra fica no pé da tela. */}
      <div aria-hidden className="flex-1" />
      <Dock
        voice={speaker.voice}
        show={null}
        chat={assistant.chat}
        listener={assistant.listener}
        live={speaker.live}
        onLive={assistant.toggleLive}
        onAsk={(q) => void assistant.ask(q)}
        onStopChat={assistant.stopAnswer}
      />
    </>
  );
}

/** Seção sem ficha de proposta própria: a ficha no alto, o conteúdo e a barra do Jarvis no pé. */
export function WithAssistant({ children }: { children: React.ReactNode }) {
  const desk = useDesk();
  const { proposal } = desk;
  return (
    <ProposalProvider value={proposal}>
      {proposal.proposal && (
        <div className="mb-12">
          <ProposalPanel state={proposal} onClose={proposal.close} />
        </div>
      )}
      {children}
      <Assistant desk={desk} />
    </ProposalProvider>
  );
}
