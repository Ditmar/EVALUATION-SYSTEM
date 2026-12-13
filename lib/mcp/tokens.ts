import type { McpTokenKind, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_CODE_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  hashSecret,
  matchesRedirectUri,
  newSecret,
  verifyPkce,
} from "./oauth";
import { normalizeScopes, type McpScope } from "./scopes";

const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000);

/** Error del endpoint de tokens (RFC 6749 §5.2). */
export class OAuthError extends Error {
  constructor(readonly code: string, message: string, readonly status = 400) {
    super(message);
  }
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

async function createToken(tx: Prisma.TransactionClient, connectionId: string, kind: McpTokenKind, ttlSeconds: number) {
  const secret = newSecret(kind.toLowerCase() as "access" | "refresh" | "personal");
  await tx.mcpToken.create({ data: { connectionId, kind, tokenHash: hashSecret(secret), expiresAt: inSeconds(ttlSeconds) } });
  return secret;
}

async function issueTokenPair(tx: Prisma.TransactionClient, connection: { id: string; scopes: string[] }): Promise<TokenResponse> {
  await tx.mcpToken.deleteMany({ where: { connectionId: connection.id, expiresAt: { lt: new Date() } } });
  return {
    access_token: await createToken(tx, connection.id, "ACCESS", ACCESS_TOKEN_TTL_SECONDS),
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: await createToken(tx, connection.id, "REFRESH", REFRESH_TOKEN_TTL_SECONDS),
    scope: connection.scopes.join(" "),
  };
}

export async function createAuthCode(input: {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: McpScope[];
}): Promise<string> {
  const code = newSecret("code");
  // Los usados se conservan un día para detectar reutilizaciones.
  await prisma.mcpAuthCode.deleteMany({ where: { expiresAt: { lt: inSeconds(-86_400) } } });
  await prisma.mcpAuthCode.create({ data: { ...input, codeHash: hashSecret(code), expiresAt: inSeconds(AUTH_CODE_TTL_SECONDS) } });
  return code;
}

export async function exchangeAuthCode(input: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<TokenResponse> {
  const invalid = () => new OAuthError("invalid_grant", "The authorization code is invalid or expired.");
  const code = await prisma.mcpAuthCode.findUnique({ where: { codeHash: hashSecret(input.code) }, include: { client: true } });
  if (
    !code ||
    code.clientId !== input.clientId ||
    !matchesRedirectUri([code.redirectUri], input.redirectUri) ||
    !verifyPkce(input.codeVerifier, code.codeChallenge)
  ) {
    throw invalid();
  }
  if (code.usedAt) {
    // Un código canjeado dos veces pudo haber sido robado: se corta lo que emitió.
    if (code.connectionId) await prisma.mcpConnection.deleteMany({ where: { id: code.connectionId } });
    throw invalid();
  }
  if (code.expiresAt <= new Date()) throw invalid();

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.mcpAuthCode.updateMany({ where: { id: code.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count === 0) throw invalid();
    // Volver a conectar la misma aplicación reemplaza la conexión anterior.
    await tx.mcpConnection.deleteMany({ where: { userId: code.userId, clientId: code.clientId } });
    const connection = await tx.mcpConnection.create({
      data: { userId: code.userId, clientId: code.clientId, name: code.client.name, scopes: code.scopes },
    });
    await tx.mcpAuthCode.update({ where: { id: code.id }, data: { connectionId: connection.id } });
    return issueTokenPair(tx, connection);
  });
}

/** Reintentos de red: un refresh token recién canjeado aún sirve unos segundos. */
const ROTATION_GRACE_MS = 30_000;

export async function refreshTokens(refreshToken: string, clientId: string): Promise<TokenResponse> {
  const invalid = () => new OAuthError("invalid_grant", "The refresh token is invalid or expired.");
  const token = await prisma.mcpToken.findUnique({ where: { tokenHash: hashSecret(refreshToken) }, include: { connection: true } });
  if (!token || token.kind !== "REFRESH" || token.connection.clientId !== clientId || token.expiresAt <= new Date()) throw invalid();

  if (token.rotatedAt && Date.now() - token.rotatedAt.getTime() > ROTATION_GRACE_MS) {
    // Reutilizar uno viejo indica que alguien más lo tiene: se corta la conexión.
    await prisma.mcpConnection.deleteMany({ where: { id: token.connectionId } });
    throw invalid();
  }

  return prisma.$transaction(async (tx) => {
    await tx.mcpToken.updateMany({ where: { id: token.id, rotatedAt: null }, data: { rotatedAt: new Date() } });
    return issueTokenPair(tx, token.connection);
  });
}

export async function createPersonalConnection(userId: string, name: string, scopes: McpScope[], days: number) {
  return prisma.$transaction(async (tx) => {
    const connection = await tx.mcpConnection.create({ data: { userId, name, scopes } });
    return { connection, token: await createToken(tx, connection.id, "PERSONAL", days * 86_400) };
  });
}

export interface McpPrincipal {
  userId: string;
  connectionId: string;
  scopes: McpScope[];
}

/**
 * Quién hace la petición. Se consulta la base en cada una, igual que en
 * `requireAdminSession`: desconectar la IA o desactivar la cuenta surte efecto
 * de inmediato. Solo docentes: un ayudante no crea contenido.
 */
export async function authenticateMcpToken(secret: string): Promise<McpPrincipal | null> {
  const token = await prisma.mcpToken.findUnique({
    where: { tokenHash: hashSecret(secret) },
    include: { connection: { include: { user: { select: { active: true, role: true } } } } },
  });
  if (!token || token.kind === "REFRESH" || token.expiresAt <= new Date()) return null;
  const { connection } = token;
  if (!connection.user.active || connection.user.role !== "TEACHER") return null;

  // "Último uso" con precisión de un minuto, para no escribir en cada llamada.
  if (!connection.lastUsedAt || Date.now() - connection.lastUsedAt.getTime() > 60_000) {
    await prisma.mcpConnection.updateMany({ where: { id: connection.id }, data: { lastUsedAt: new Date() } });
  }
  return { userId: connection.userId, connectionId: connection.id, scopes: normalizeScopes(connection.scopes) };
}
