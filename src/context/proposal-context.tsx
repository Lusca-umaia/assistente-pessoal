"use client";

import { createContext, useContext } from "react";
import type { ProposalState } from "@/hooks/use-proposal";

/** Deixa qualquer tarefa da tela abrir uma proposta (levar para as tarefas, encaixar num dia). */
const ProposalContext = createContext<ProposalState | null>(null);

export const ProposalProvider = ProposalContext.Provider;

/** Null onde não dá para propor, como na apresentação. */
export const useProposalContext = () => useContext(ProposalContext);
