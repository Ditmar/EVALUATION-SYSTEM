import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { checkPublicRateLimit } from "@/lib/rate-limit-guard";
import { isAllowedRedirectUri } from "@/lib/mcp/oauth";

const MAX_BODY_CHARS = 20_000;
/** Un registro que nadie autorizó en este tiempo se da por abandonado. */
const ABANDONED_AFTER_MS = 90 * 86_400_000;

const RegisterSchema = z.object({
  client_name: z.string().trim().max(200).optional(),
  redirect_uris: z.array(z.string().max(2000)).min(1).max(20),
});

/**
 * Registro dinámico de clientes (RFC 7591). Es público por diseño: registrarse
 * no da acceso a nada hasta que un docente autoriza la aplicación.
 */
export async function POST(request: NextRequest) {
  const limited = checkPublicRateLimit(request, "oauth-register");
  if (limited) return limited;

  const text = await request.text();
  let body: unknown = null;
  try {
    body = text.length <= MAX_BODY_CHARS ? JSON.parse(text) : null;
  } catch {
    // Se responde abajo como metadatos inválidos.
  }
  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_client_metadata", error_description: "redirect_uris is required." }, { status: 400 });
  }
  const { client_name, redirect_uris } = parsed.data;
  if (!redirect_uris.every(isAllowedRedirectUri)) {
    return NextResponse.json(
      { error: "invalid_redirect_uri", error_description: "Redirect URIs must use https, or http on localhost." },
      { status: 400 }
    );
  }

  await prisma.mcpClient.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - ABANDONED_AFTER_MS) }, connections: { none: {} } },
  });
  const client = await prisma.mcpClient.create({
    data: { name: (client_name || "Aplicación sin nombre").slice(0, 80), redirectUris: redirect_uris },
  });

  return NextResponse.json(
    {
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
