import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { readAuthorizeRequest } from "@/lib/mcp/authorize-request";
import { authorizationRedirect } from "@/lib/mcp/oauth";
import { normalizeScopes } from "@/lib/mcp/scopes";
import { createAuthCode } from "@/lib/mcp/tokens";

/** El formulario solo vale enviado desde nuestra propia página de consentimiento (CSRF). */
function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Decisión del docente en /oauth/authorize: devuelve a la IA un código de un solo uso, o la negativa. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;
  if (auth.session.role !== "TEACHER") {
    return NextResponse.json({ error: "Solo los docentes pueden conectar una IA." }, { status: 403 });
  }

  const form = new URLSearchParams(await request.text());
  const authorize = await readAuthorizeRequest((name) => form.get(name));
  if (authorize.kind === "invalid") return NextResponse.json({ error: authorize.message }, { status: 400 });
  if (authorize.kind === "redirect") return NextResponse.redirect(authorize.url, 303);

  const { client, redirectUri, state, codeChallenge, requestedScopes } = authorize;
  if (form.get("decision") !== "allow") {
    const denied = { error: "access_denied", error_description: "The teacher denied the request." };
    return NextResponse.redirect(authorizationRedirect(redirectUri, state, denied), 303);
  }

  const granted = normalizeScopes(form.getAll("grant").filter((scope) => (requestedScopes as string[]).includes(scope)));
  const code = await createAuthCode({ clientId: client.id, userId: auth.session.userId, redirectUri, codeChallenge, scopes: granted });
  return NextResponse.redirect(authorizationRedirect(redirectUri, state, { code }), 303);
}
