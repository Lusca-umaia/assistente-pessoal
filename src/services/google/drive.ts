import "server-only";
import { google, type Auth, type drive_v3 } from "googleapis";
import type { DriveFile } from "@/@types/google";

export const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";
const FIELDS = "id, name, mimeType, modifiedTime, webViewLink";

const toDriveFile = (f: drive_v3.Schema$File): DriveFile => ({
  id: f.id!,
  name: f.name ?? "Documento",
  mimeType: f.mimeType ?? "",
  modifiedTime: f.modifiedTime ?? null,
  webViewLink: f.webViewLink ?? null,
});

export async function getFile(auth: Auth.OAuth2Client, fileId: string) {
  const { data } = await google
    .drive({ version: "v3", auth })
    .files.get({ fileId, fields: FIELDS, supportsAllDrives: true });

  return toDriveFile(data);
}

/** Google Docs cujo nome contém `text`, modificados depois de `after` (ISO). */
export async function searchDocuments(auth: Auth.OAuth2Client, text: string, after: string) {
  const escaped = text.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

  const { data } = await google.drive({ version: "v3", auth }).files.list({
    q: `mimeType = '${GOOGLE_DOC_MIME}' and name contains '${escaped}' and modifiedTime > '${after}' and trashed = false`,
    fields: `files(${FIELDS})`,
    orderBy: "modifiedTime desc",
    pageSize: 10,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  return (data.files ?? []).map(toDriveFile);
}

/** Texto puro de um Google Doc. */
export async function exportDocumentText(auth: Auth.OAuth2Client, fileId: string) {
  const { data } = await google
    .drive({ version: "v3", auth })
    .files.export({ fileId, mimeType: "text/plain" }, { responseType: "text" });

  return String(data).replace(/^﻿/, "").trim();
}

/** Chamada leve, só para saber se o serviço responde. */
export async function pingDrive(auth: Auth.OAuth2Client) {
  await google.drive({ version: "v3", auth }).about.get({ fields: "user(emailAddress)" });
}
