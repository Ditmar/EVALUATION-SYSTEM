import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { MCP_SCOPES } from "./scopes";
import { appUrl, mcpUrl } from "./config";

// Reglas de OAuth 2.1 del conector, sin base de datos (ver docs/specs/mcp-connector.md).

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 60;
export const AUTH_CODE_TTL_SECONDS = 60 * 5;

export function authorizationServerMetadata() {
  const issuer = appUrl();
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/api/oauth/token`,
    registration_endpoint: `${issuer}/api/oauth/register`,
    scopes_supported: [...MCP_SCOPES],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  };
}

export function protectedResourceMetadata() {
  return {
    resource: mcpUrl(),
    authorization_servers: [appUrl()],
    scopes_supported: [...MCP_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Sistema de Evaluación",
  };
}

/** Prefijo reconocible (para detectar tokens filtrados) + 256 bits aleatorios. */
export function newSecret(prefix: "code" | "access" | "refresh" | "personal"): string {
  return `evs_${prefix}_${randomBytes(32).toString("base64url")}`;
}

/** SHA-256 sin sal: los secretos son aleatorios de 256 bits, no contraseñas. */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** PKCE S256: BASE64URL(SHA256(verifier)) === challenge. */
export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const computed = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** HTTPS, o HTTP hacia la propia máquina del docente (Claude Code, inspectores). */
export function isAllowedRedirectUri(uri: string): boolean {
  const url = parseUrl(uri);
  if (!url || uri.includes("#") || url.username || url.password) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname));
}

/**
 * Coincidencia exacta con lo registrado; en loopback se ignora el puerto,
 * porque las aplicaciones de escritorio abren uno al azar (RFC 8252 §7.3).
 */
export function matchesRedirectUri(registered: string[], uri: string): boolean {
  if (!isAllowedRedirectUri(uri)) return false;
  if (registered.includes(uri)) return true;
  const url = parseUrl(uri)!;
  if (url.protocol !== "http:") return false;
  url.port = "";
  return registered.some((candidate) => {
    const other = parseUrl(candidate);
    if (!other || other.protocol !== "http:") return false;
    other.port = "";
    return other.href === url.href;
  });
}

export type RedirectTrust = "known" | "local" | "unknown";

const KNOWN_REDIRECT_HOSTS = new Set(["claude.ai", "claude.com", "chatgpt.com"]);

/** Qué tan confiable es el destino, para lo que el consentimiento le advierte al docente. */
export function describeRedirect(uri: string): { host: string; trust: RedirectTrust } {
  const { hostname, host } = new URL(uri);
  if (LOOPBACK_HOSTS.has(hostname)) return { host, trust: "local" };
  return { host, trust: KNOWN_REDIRECT_HOSTS.has(hostname) ? "known" : "unknown" };
}

/** El cliente declara a qué servidor va dirigido el token (RFC 8707); solo emitimos para este MCP. */
export function isOwnResource(resource: string | null): boolean {
  return resource === null || resource.replace(/\/$/, "") === mcpUrl();
}

/** URL de vuelta a la aplicación, siempre con `iss` (RFC 9207) y su `state`. */
export function authorizationRedirect(redirectUri: string, state: string | null, params: Record<string, string>): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (state !== null) url.searchParams.set("state", state);
  url.searchParams.set("iss", appUrl());
  return url.toString();
}
