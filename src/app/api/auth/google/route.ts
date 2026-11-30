import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAuthUrl, isGoogleService } from "@/services/google/auth";

/**
 * Início do login: redireciona para o consentimento do Google.
 * Com ?servico=agenda|drive|gmail (usuário já logado), conecta só esse serviço.
 */
export async function GET(request: NextRequest) {
  const state = randomBytes(16).toString("base64url");
  const requested = request.nextUrl.searchParams.get("servico");
  const user = isGoogleService(requested) ? await getCurrentUser() : null;
  const service = user && isGoogleService(requested) ? requested : undefined;
  const { url, codeVerifier } = await createAuthUrl(state, { service, loginHint: user?.email });

  const response = NextResponse.redirect(url);
  response.cookies.set("google_oauth", JSON.stringify({ state, codeVerifier, service }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 10 * 60,
  });

  return response;
}
