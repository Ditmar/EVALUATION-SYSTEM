import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";
import { mcpUrl } from "@/lib/mcp/config";
import { MCP_SCOPES, normalizeScopes } from "@/lib/mcp/scopes";
import { createPersonalConnection } from "@/lib/mcp/tokens";

/** Las IAs conectadas a la cuenta del docente y la dirección que debe pegar en ellas. */
export async function GET(request: NextRequest) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const connections = await prisma.mcpConnection.findMany({
    where: { userId: auth.session.userId },
    orderBy: { createdAt: "desc" },
    // El token vigente más duradero marca hasta cuándo sirve la conexión.
    include: { tokens: { where: { kind: { not: "ACCESS" }, rotatedAt: null }, orderBy: { expiresAt: "desc" }, take: 1 } },
  });

  return NextResponse.json({
    mcpUrl: mcpUrl(),
    connections: connections.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.clientId ? "oauth" : "token",
      scopes: normalizeScopes(c.scopes),
      createdAt: c.createdAt,
      lastUsedAt: c.lastUsedAt,
      expiresAt: c.tokens[0]?.expiresAt ?? null,
    })),
  });
}

const MAX_PERSONAL_TOKENS = 20;

const CreateSchema = z.object({
  name: z.string().trim().min(1, "Ponle un nombre al token.").max(80),
  scopes: z.array(z.enum(MCP_SCOPES)),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]),
});

/** Crea un token personal, para clientes sin OAuth. Es la única respuesta que lo contiene. */
export async function POST(request: NextRequest) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const parsed = CreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });

  const existing = await prisma.mcpConnection.count({ where: { userId: auth.session.userId, clientId: null } });
  if (existing >= MAX_PERSONAL_TOKENS) {
    return NextResponse.json({ error: `Máximo ${MAX_PERSONAL_TOKENS} tokens. Elimina los que ya no uses.` }, { status: 409 });
  }

  const { name, scopes, expiresInDays } = parsed.data;
  const { connection, token } = await createPersonalConnection(auth.session.userId, name, normalizeScopes(scopes), expiresInDays);
  return NextResponse.json({ connection: { id: connection.id }, token }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
