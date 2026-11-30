import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAuthUrl } from "@/services/google/auth";

/**
 * Início do login: redireciona para o consentimento do Google.
 * Com ?gmail=1 (usuário já logado), pede também a leitura do Gmail.
 */
export async function GET(request: NextRequest) {
  const state = randomBytes(16).toString("base64url");
  const user = request.nextUrl.searchParams.get("gmail") === "1" ? await getCurrentUser() : null;
  const gmail = user !== null;
  const { url, codeVerifier } = await createAuthUrl(state, { gmail, loginHint: user?.email });

  const response = NextResponse.redirect(url);
  response.cookies.set("google_oauth", JSON.stringify({ state, codeVerifier, gmail }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 10 * 60,
  });

  return response;
}
