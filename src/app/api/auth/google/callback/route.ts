import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { forget } from "@/lib/memo";
import { prisma } from "@/lib/prisma";
import { createSession, getCurrentUser, SESSION_COOKIE } from "@/lib/session";
import { exchangeCode, hasGmailScope, saveTokens } from "@/services/google/auth";
import { inboxKey } from "@/services/google/gmail";

interface OAuthCookie {
  state: string;
  codeVerifier: string;
  gmail?: boolean;
}

const redirectTo = (path: string) => NextResponse.redirect(new URL(path, env.appUrl));

/** Volta para a tela de onde o fluxo começou, com a mensagem de erro. */
const failure = (message: string, gmail = false) =>
  redirectTo(`${gmail ? "/integracoes?erro" : "/login?error"}=${encodeURIComponent(message)}`);

/** Retorno do Google: valida, salva tokens e abre a sessão. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const saved = request.cookies.get("google_oauth")?.value;

  if (!saved) return failure("Login expirado. Tente novamente.");
  const { state, codeVerifier, gmail = false } = JSON.parse(saved) as OAuthCookie;

  if (params.get("error")) return failure("Acesso não autorizado no Google.", gmail);
  if (!code) return failure("Login expirado. Tente novamente.", gmail);
  if (params.get("state") !== state) return failure("Falha de validação do login.", gmail);

  try {
    const { tokens, profile } = await exchangeCode(code, codeVerifier);

    // Conectar o Gmail não troca de conta: precisa ser a mesma do login.
    if (gmail) {
      const current = await getCurrentUser();
      if (current?.googleId !== profile.googleId) {
        return failure("Use a mesma conta Google com que você entrou no Jarvis.", true);
      }
      if (!hasGmailScope(tokens.scope)) {
        return failure("A leitura do Gmail não foi marcada na tela do Google. Tente de novo e deixe a opção marcada.", true);
      }

      await saveTokens(current.id, tokens);
      await prisma.user.update({ where: { id: current.id }, data: { gmailEnabled: true } });
      forget(inboxKey(current.id));

      const done = redirectTo("/integracoes");
      done.cookies.delete({ name: "google_oauth", path: "/api/auth/google" });
      return done;
    }

    const user = await prisma.user.upsert({
      where: { googleId: profile.googleId },
      create: { ...profile, displayName: profile.name },
      update: { email: profile.email, name: profile.name, picture: profile.picture },
    });
    await saveTokens(user.id, tokens);

    const session = await createSession(user.id);
    // Primeiro acesso passa pelo pré-cadastro.
    const response = redirectTo(user.onboardedAt ? "/" : "/cadastro");

    response.cookies.delete({ name: "google_oauth", path: "/api/auth/google" });
    response.cookies.set(SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: session.expiresAt,
    });

    return response;
  } catch (error) {
    console.error("Erro no login do Google:", error);
    return failure("Não foi possível concluir o login com o Google.", gmail);
  }
}
