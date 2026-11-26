import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createAuthUrl } from "@/services/google/auth";

/** Início do login: redireciona para o consentimento do Google. */
export async function GET() {
  const state = randomBytes(16).toString("base64url");
  const { url, codeVerifier } = await createAuthUrl(state);

  const response = NextResponse.redirect(url);
  response.cookies.set("google_oauth", JSON.stringify({ state, codeVerifier }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 10 * 60,
  });

  return response;
}
