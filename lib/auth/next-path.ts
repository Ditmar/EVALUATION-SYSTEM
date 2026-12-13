/**
 * `?next=` del login: solo rutas internas, para que un enlace al login no
 * pueda terminar en otro sitio (redirección abierta).
 */
export function safeNextPath(raw: string | null, fallback: string): string {
  if (!raw || !raw.startsWith("/")) return fallback;
  const base = "http://internal.invalid";
  try {
    const url = new URL(raw, base); // normaliza "//host", "/\host" y similares
    return url.origin === base ? `${url.pathname}${url.search}` : fallback;
  } catch {
    return fallback;
  }
}
