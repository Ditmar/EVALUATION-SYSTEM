// URLs públicas del conector. Salen de la configuración y no de la petición:
// OAuth exige que `issuer` y `resource` sean idénticos en todas partes, y
// detrás de un proxy la app no ve su propia URL.

export const MCP_PATH = "/api/mcp";

/** Origen público de la app ("https://examenes.ejemplo.edu"), sin "/" final. */
export function appUrl(): string {
  // Acceso dinámico a propósito: Next incrusta NEXT_PUBLIC_* al compilar y
  // aquí importa el valor del servidor en ejecución.
  const legacyKey = "NEXT_PUBLIC_APP_URL";
  const configured =
    process.env.APP_URL?.trim() ||
    process.env[legacyKey]?.trim() ||
    // Railway la define sola con el dominio público del servicio, sin "https://".
    process.env.RAILWAY_PUBLIC_DOMAIN ||
    `http://localhost:${process.env.PORT || 3000}`;
  return new URL(/^https?:\/\//i.test(configured) ? configured : `https://${configured}`).origin;
}

export function mcpUrl(): string {
  return `${appUrl()}${MCP_PATH}`;
}

export function protectedResourceMetadataUrl(): string {
  return `${appUrl()}/.well-known/oauth-protected-resource${MCP_PATH}`;
}
