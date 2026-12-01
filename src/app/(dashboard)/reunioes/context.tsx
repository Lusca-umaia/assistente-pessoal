"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { refreshAllMeetings, summarizeMeeting } from "./actions";

interface MeetingsContextValue {
  /** Reunião sendo processada agora (só uma por vez: a IA local atende um pedido de cada vez). */
  workingOn: number | null;
  isRefreshing: boolean;
  summarize: (meetingId: number, redo?: boolean) => void;
  refreshAll: () => void;
}

const MeetingsContext = createContext<MeetingsContextValue | null>(null);

/** Estado e ações da tela de Reuniões. */
export function MeetingsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [workingOn, setWorkingOn] = useState<number | null>(null);
  const [isRefreshing, startRefresh] = useTransition();

  const summarize = async (meetingId: number, redo = false) => {
    if (workingOn !== null) return;
    setWorkingOn(meetingId);
    try {
      const result = await summarizeMeeting(meetingId, redo);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message, { duration: 8000 });
      router.refresh();
    } catch {
      toast.error("Não foi possível falar com o servidor.");
    } finally {
      setWorkingOn(null);
    }
  };

  const refreshAll = () =>
    startRefresh(async () => {
      const result = await refreshAllMeetings();
      if (result.ok) toast.info(result.message);
      else toast.error(result.message);
    });

  return (
    <MeetingsContext.Provider value={{ workingOn, isRefreshing, summarize: (id, redo) => void summarize(id, redo), refreshAll }}>
      {children}
    </MeetingsContext.Provider>
  );
}

export function useMeetings() {
  const context = useContext(MeetingsContext);
  if (!context) throw new Error("useMeetings precisa estar dentro de <MeetingsProvider>.");
  return context;
}
