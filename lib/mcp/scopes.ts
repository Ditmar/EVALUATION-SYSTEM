// Permisos de una conexión. Sin Prisma ni Node: lo usan servidor y cliente.

export const MCP_SCOPES = ["content:read", "content:write", "content:publish", "submissions:review"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

export const SCOPE_INFO: Record<McpScope, { label: string; description: string }> = {
  "content:read": {
    label: "Leer tu contenido",
    description: "Materias, gestiones, exámenes (con sus respuestas correctas), laboratorios, diapositivas, artículos e imágenes.",
  },
  "content:write": {
    label: "Crear y editar borradores",
    description: "Todo lo nuevo queda como borrador hasta que tú lo publiques. No puede eliminar nada.",
  },
  "content:publish": {
    label: "Publicar y modificar lo publicado",
    description: "Lo que haga será visible para los estudiantes de inmediato, sin que lo revises antes.",
  },
  "submissions:review": {
    label: "Revisar entregas de estudiantes",
    description:
      "Lee las respuestas de exámenes y laboratorios, sin nombre, CI ni correo, y sugiere puntajes y comentarios. La nota la pones tú.",
  },
};

/** Lo marcado por defecto al conectar: publicar y mostrar entregas a la IA los activa el docente. */
export const DEFAULT_SCOPES: McpScope[] = ["content:read", "content:write"];

/** Descarta permisos desconocidos y deja siempre el de lectura, base de los demás. */
export function normalizeScopes(raw: Iterable<string>): McpScope[] {
  const requested = new Set(raw);
  return MCP_SCOPES.filter((scope) => scope === "content:read" || requested.has(scope));
}
