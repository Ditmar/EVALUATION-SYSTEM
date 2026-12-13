import type { McpClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorizationRedirect, isOwnResource, matchesRedirectUri } from "./oauth";
import { MCP_SCOPES, type McpScope } from "./scopes";

/** Parámetros de la petición que el formulario de consentimiento reenvía tal cual. */
export const AUTHORIZE_PARAMS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "scope",
  "state",
  "resource",
] as const;

export type AuthorizeRequest =
  /** No hay un destino verificado al que volver: el error se muestra aquí. */
  | { kind: "invalid"; message: string }
  | { kind: "redirect"; url: string }
  | { kind: "ok"; client: McpClient; redirectUri: string; state: string | null; codeChallenge: string; requestedScopes: McpScope[] };

/** Valida la petición; se usa al mostrar el consentimiento y otra vez al aceptarlo. */
export async function readAuthorizeRequest(get: (name: string) => string | null): Promise<AuthorizeRequest> {
  const clientId = get("client_id");
  const client = clientId ? await prisma.mcpClient.findUnique({ where: { id: clientId } }) : null;
  if (!client) {
    return { kind: "invalid", message: "La aplicación no está registrada. Elimina el conector en tu IA y vuelve a agregarlo." };
  }

  const redirectUri = get("redirect_uri");
  if (!redirectUri || !matchesRedirectUri(client.redirectUris, redirectUri)) {
    return { kind: "invalid", message: "La dirección de retorno no coincide con la que registró la aplicación." };
  }

  const state = get("state");
  const fail = (error: string, description: string): AuthorizeRequest => ({
    kind: "redirect",
    url: authorizationRedirect(redirectUri, state, { error, error_description: description }),
  });

  if (get("response_type") !== "code") return fail("unsupported_response_type", "Only response_type=code is supported.");
  const codeChallenge = get("code_challenge");
  if (get("code_challenge_method") !== "S256" || !codeChallenge || !/^[A-Za-z0-9\-_]{43}$/.test(codeChallenge)) {
    return fail("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  if (!isOwnResource(get("resource"))) return fail("invalid_target", "Unknown resource.");

  // Sin permisos reconocibles (p. ej. solo `offline_access`) se ofrecen todos: decide el docente.
  const asked = new Set((get("scope") ?? "").split(/\s+/));
  const known = MCP_SCOPES.filter((scope) => asked.has(scope));
  return { kind: "ok", client, redirectUri, state, codeChallenge, requestedScopes: known.length > 0 ? known : [...MCP_SCOPES] };
}
