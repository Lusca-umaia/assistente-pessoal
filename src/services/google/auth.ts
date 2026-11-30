import { google, Auth } from "googleapis";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import type { GoogleProfile } from "./types";

/** Escopos mínimos do login: identidade + leitura da agenda e do Drive. */
const SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/drive.readonly",
];

/** Gmail é opcional: só é pedido quando o usuário conecta na tela Integrações. */
const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

export const hasGmailScope = (scopes: string | null | undefined) => (scopes ?? "").split(" ").includes(GMAIL_SCOPE);

const createClient = () =>
  new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    `${env.appUrl}/api/auth/google/callback`,
  );

/** URL de consentimento do Google (com PKCE). */
export async function createAuthUrl(state: string, options: { gmail?: boolean; loginHint?: string } = {}) {
  const client = createClient();
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();

  const url = client.generateAuthUrl({
    access_type: "offline", // devolve o refresh_token
    prompt: "consent",
    scope: options.gmail ? [...SCOPES, GMAIL_SCOPE] : SCOPES,
    include_granted_scopes: true, // um novo login não perde o Gmail já autorizado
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
