import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isOwnResource } from "@/lib/mcp/oauth";
import { OAuthError, exchangeAuthCode, refreshTokens } from "@/lib/mcp/tokens";

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };

/** Endpoint de tokens (OAuth 2.1): códigos con PKCE y refresh tokens rotativos, para clientes públicos. */
export async function POST(request: NextRequest) {
  try {
    const form = new URLSearchParams(await request.text());
    const field = (name: string) => {
      const value = form.get(name);
      if (!value) throw new OAuthError("invalid_request", `Missing parameter: ${name}.`);
      return value;
    };

    const clientId = field("client_id");
    const client = await prisma.mcpClient.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!client) throw new OAuthError("invalid_client", "Unknown client.", 401);
    if (!isOwnResource(form.get("resource"))) throw new OAuthError("invalid_target", "Unknown resource.");

    const grantType = field("grant_type");
    if (grantType === "authorization_code") {
      const tokens = await exchangeAuthCode({
        code: field("code"),
        clientId,
        redirectUri: field("redirect_uri"),
        codeVerifier: field("code_verifier"),
      });
      return NextResponse.json(tokens, { headers: NO_STORE });
    }
    if (grantType === "refresh_token") {
      return NextResponse.json(await refreshTokens(field("refresh_token"), clientId), { headers: NO_STORE });
    }
    throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  } catch (error) {
    if (!(error instanceof OAuthError)) throw error;
    return NextResponse.json({ error: error.code, error_description: error.message }, { status: error.status, headers: NO_STORE });
  }
}
