import { NextRequest, NextResponse } from "next/server";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { appUrl, protectedResourceMetadataUrl } from "@/lib/mcp/config";
import { buildMcpServer } from "@/lib/mcp/server";
import { authenticateMcpToken, type McpPrincipal } from "@/lib/mcp/tokens";
import { RateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Por conexión: de sobra para un agente trabajando, y frena uno que entre en bucle. */
const limiter = new RateLimiter(120, 60_000);

// Sin estado: cada petición arma un servidor con solo las herramientas que
// permite esa conexión. Atiende el protocolo 2026-07-28 y los de 2025.
const handler = createMcpHandler(({ authInfo }) => buildMcpServer(authInfo!.extra!.principal as McpPrincipal), {
  onerror: (error) => console.error("[mcp]", error),
});

function unauthorized(hadToken: boolean): NextResponse {
  const challenge = [
    ...(hadToken ? ['error="invalid_token"', 'error_description="The access token is invalid or expired"'] : []),
    `resource_metadata="${protectedResourceMetadataUrl()}"`,
  ].join(", ");
  return NextResponse.json(
    { error: hadToken ? "invalid_token" : "unauthorized" },
    { status: 401, headers: { "WWW-Authenticate": `Bearer ${challenge}` } }
  );
}

async function serve(request: NextRequest): Promise<Response> {
  // Los clientes llaman de servidor a servidor, sin `Origin`; una página web ajena no debe poder usar esto.
  const origin = request.headers.get("origin");
  if (origin && origin !== appUrl()) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });

  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const principal = token ? await authenticateMcpToken(token) : null;
  if (!token || !principal) return unauthorized(Boolean(token));

  if (!limiter.check(principal.connectionId).allowed) {
    return NextResponse.json({ error: "Demasiadas solicitudes." }, { status: 429, headers: { "Retry-After": "60" } });
  }

  return handler.fetch(request, {
    authInfo: { token, clientId: principal.connectionId, scopes: principal.scopes, extra: { principal } },
  });
}

export { serve as GET, serve as POST, serve as DELETE };
