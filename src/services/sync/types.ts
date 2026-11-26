export type SyncTrigger = "manual" | "auto" | "script";
export type SyncStatus = "running" | "success" | "error";

export interface SyncStats {
  meetings: number;
  transcripts: number;
  analyzed: number;
  unchanged: number;
  failed: number;
  suggestion: "generated" | "unchanged" | "failed";
}

/** Formato enviado ao navegador para acompanhar a atualização. */
export interface SyncRunView {
  id: number;
  status: SyncStatus;
  startedAt: string;
  finishedAt: string | null;
  stats: SyncStats | null;
  log: string;
  error: string | null;
}
