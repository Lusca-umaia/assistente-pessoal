import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { createSession, SESSION_COOKIE } from "@/lib/session";
import { exchangeCode, saveTokens } from "@/services/google/auth";

const loginError = (message: string) =>
  NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, env.appUrl));

/** Retorno do Google: valida, salva tokens e abre a sessão. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const saved = request.cookies.get("google_oauth")?.value;

  if (params.get("error")) return loginError("Acesso não autorizado no Google.");
  if (!code || !saved) return loginError("Login expirado. Tente novamente.");

  const { state, codeVerifier } = JSON.parse(saved) as { state: string; codeVerifier: string };
  if (params.get("state") !== state) return loginError("Falha de validação do login.");

  try {
    const { tokens, profile } = await exchangeCode(code, codeVerifier);

    const user = await prisma.user.upsert({
      where: { googleId: profile.googleId },
      create: { ...profile, displayName: profile.name },
      update: { email: profile.email, name: profile.name, picture: profile.picture },
    });
    await saveTokens(user.id, tokens);

    const session = await createSession(user.id);
    // Primeiro acesso passa pelo pré-cadastro.
    const response = NextResponse.redirect(new URL(user.onboardedAt ? "/" : "/cadastro", env.appUrl));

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
    return loginError("Não foi possível concluir o login com o Google.");
  }
}
