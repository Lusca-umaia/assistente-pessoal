"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getListener, getVoices } from "@/services/internal/voices";
import { LISTENER_QUERY_KEY, VOICES_QUERY_KEY } from "@/utils/consts/query-keys";

/** Enquanto algo baixa, a lista é relida a cada intervalo. */
const POLL_MS = 800;

/** Quando um download termina, a página é atualizada (a voz ou a escuta passam a valer). */
function useRefreshWhenDone(downloading: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!downloading) return;
    return () => router.refresh();
  }, [downloading, router]);
}

/** As vozes locais, com o andamento dos downloads. */
export function useFetchVoices() {
  const query = useQuery({
    queryKey: VOICES_QUERY_KEY,
    queryFn: getVoices,
    refetchInterval: (q) => (q.state.data?.some((v) => v.progress !== null) ? POLL_MS : false),
  });
  useRefreshWhenDone(query.data?.some((v) => v.progress !== null) ?? false);
  return query;
}

/** O reconhecimento de fala deste computador. */
export function useFetchListener() {
  const query = useQuery({
    queryKey: LISTENER_QUERY_KEY,
    queryFn: getListener,
    refetchInterval: (q) => (q.state.data?.progress != null ? POLL_MS : false),
  });
  useRefreshWhenDone(query.data?.progress != null);
  return query;
}
