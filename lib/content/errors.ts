import { NextResponse } from "next/server";

// Servicios de contenido (exámenes, laboratorios, diapositivas, artículos)
// compartidos por las rutas del panel (/api/admin/*) y el conector de IA
// (lib/mcp): las reglas viven aquí una sola vez y fallan con `ContentError`.

export class ContentError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Detalle de validación: textos o `{ message, path? }`, según el formato. */
    readonly issues?: unknown[]
  ) {
    super(message);
  }
}

/** Traduce un `ContentError` a la respuesta JSON del panel; cualquier otro error se propaga. */
export function contentErrorResponse(error: unknown): NextResponse {
  if (!(error instanceof ContentError)) throw error;
  return NextResponse.json({ error: error.message, ...(error.issues ? { issues: error.issues } : {}) }, { status: error.status });
}

/** Cada detalle como una línea legible ("questions.0.points: ..."). */
export function issueLines(issues: unknown[] | undefined): string[] {
  return (issues ?? []).map((issue) => {
    if (typeof issue === "string") return issue;
    const { message, path } = issue as { message?: string; path?: Array<string | number> };
    return path?.length ? `${path.join(".")}: ${message}` : String(message);
  });
}

/**
 * Concurrencia optimista: `expected` es el `updatedAt` que leyó quien edita. Si
 * ya no coincide, alguien guardó entretanto y sobrescribir perdería su trabajo.
 */
export function assertNotModified(current: Date, expected: string | undefined, message: string): void {
  if (expected && new Date(expected).getTime() !== current.getTime()) throw new ContentError(message, 409);
}
