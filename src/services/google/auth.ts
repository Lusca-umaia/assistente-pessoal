import "server-only";
import { google, Auth } from "googleapis";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import type { GoogleProfile } from "@/@types/google";

/** Escopos mínimos do login: identidade + leitura da agenda e do Drive. */
const SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/drive.readonly",
];

/** Serviços do Google que a tela Ajustes conecta, com a permissão de cada um. */
const GOOGLE_SERVICES = {
  agenda: "https://www.googleapis.com/auth/calendar.readonly",
  drive: "https://www.googleapis.com/auth/drive.readonly",
  gmail: "https://www.googleapis.com/auth/gmail.readonly",
} as const;
export type GoogleService = keyof typeof GOOGLE_SERVICES;

export const isGoogleService = (value: unknown): value is GoogleService =>
  typeof value === "string" && Object.hasOwn(GOOGLE_SERVICES, value);

/** A permissão do serviço foi concedida? Logins antigos não guardavam a lista: só têm a do login. */
export function hasScope(scopes: string | null | undefined, service: GoogleService) {
  return (scopes ?? SCOPES.join(" ")).split(" ").includes(GOOGLE_SERVICES[service]);
}

const createClient = () =>
  new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    `${env.appUrl}/api/auth/google/callback`,
  );

/** URL de consentimento do Google (com PKCE). */
export async function createAuthUrl(state: string, options: { service?: GoogleService; loginHint?: string } = {}) {
  const client = createClient();
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();

  const url = client.generateAuthUrl({
    access_type: "offline", // devolve o refresh_token
    prompt: "consent",
    scope: options.service ? [...new Set([...SCOPES, GOOGLE_SERVICES[options.service]])] : SCOPES,
    include_granted_scopes: true, // um novo login não perde o que já foi autorizado
    ...(options.loginHint && { login_hint: options.loginHint }),
    state,
    code_challenge: codeChallenge!,
    code_challenge_method: Auth.CodeChallengeMethod.S256,
  });

  return { url, codeVerifier };
}

/** Troca o código do login pelos tokens e lê o perfil da conta. */
export async function exchangeCode(code: string, codeVerifier: string) {
  const client = createClient();
  const { tokens } = await client.getToken({ code, codeVerifier });
  client.setCredentials(tokens);

  const { data } = await google.oauth2({ version: "v2", auth: client }).userinfo.get();
  if (!data.id || !data.email) throw new Error("Perfil da conta Google indisponível.");

  const profile: GoogleProfile = {
    googleId: data.id,
    email: data.email,
    name: data.name ?? null,
    picture: data.picture ?? null,
  };

  return { tokens, profile };
}

const API_NAMES: Record<GoogleService, string> = {
  agenda: "Google Calendar API",
  drive: "Google Drive API",
  gmail: "Gmail API",
};

/** Erros comuns do Google em linguagem de quem usa. */
export function explainGoogleError(error: unknown, service: GoogleService) {
  const message = error instanceof Error ? error.message : String(error);
  if (/has not been used|is disabled|accessNotConfigured/i.test(message))
    return `A ${API_NAMES[service]} está desativada no Google Cloud. Ative em APIs e serviços, Biblioteca.`;
  if (/insufficient/i.test(message)) return "A permissão não foi concedida. Reconecte e deixe a opção marcada.";
  if (/invalid_grant|invalid_token|não conectada/i.test(message)) return "O acesso ao Google expirou. Reconecte em Ajustes.";
  return message;
}

/** Salva os tokens sem apagar o refresh_token quando o Google não o reenvia. */
export async function saveTokens(userId: number, tokens: Auth.Credentials) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      googleAccessToken: tokens.access_token ?? undefined,
      googleRefreshToken: tokens.refresh_token ?? undefined,
      googleTokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : undefined,
      googleScopes: tokens.scope ?? undefined,
    },
  });
}

/** Cliente autenticado em nome do usuário; renova o token sozinho. */
export async function getGoogleClient(userId: number) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  if (!user.googleRefreshToken) {
    throw new Error("Conta Google não conectada. Saia e entre novamente.");
  }

  const client = createClient();
  client.setCredentials({
    access_token: user.googleAccessToken,
    refresh_token: user.googleRefreshToken,
    expiry_date: user.googleTokenExpiry?.getTime(),
  });
  client.on("tokens", (tokens) => void saveTokens(userId, tokens));

  return client;
}
