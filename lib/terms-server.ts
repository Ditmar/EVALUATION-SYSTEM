import { NextResponse } from "next/server";
import type { AcademicTerm } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ContentError, contentErrorResponse } from "@/lib/content/errors";
import { termLabel } from "@/lib/terms";

/**
 * Busca una gestión del docente. Con `requireOpen`, rechaza las cerradas: en
 * una gestión cerrada no se crean exámenes, laboratorios ni inscripciones.
 */
export async function findOwnedTerm(
  userId: string,
  termId: unknown,
  { requireOpen = false }: { requireOpen?: boolean } = {}
): Promise<AcademicTerm> {
  if (typeof termId !== "string" || termId.length === 0) throw new ContentError("Selecciona una gestión.", 400);
  const term = await prisma.academicTerm.findFirst({ where: { id: termId, createdById: userId } });
  if (!term) throw new ContentError("Gestión no encontrada.", 404);
  if (requireOpen && term.status !== "OPEN") {
    throw new ContentError(`La gestión ${termLabel(term)} está cerrada. Reábrela para hacer cambios en ella.`, 409);
  }
  return term;
}

/** `findOwnedTerm` para las rutas del panel: devuelve la respuesta de error en vez de lanzarla. */
export async function requireOwnedTerm(
  ...args: Parameters<typeof findOwnedTerm>
): Promise<{ term: AcademicTerm } | { response: NextResponse }> {
  try {
    return { term: await findOwnedTerm(...args) };
  } catch (error) {
    return { response: contentErrorResponse(error) };
  }
}

export const CLOSED_TERM_STUDENT_ERROR = "La gestión de este laboratorio ya fue cerrada.";

/**
 * Para las rutas del estudiante que modifican una entrega de laboratorio:
 * devuelve una respuesta 403 si la gestión del laboratorio está cerrada.
 */
export async function closedLaboratoryTermResponse(laboratoryId: string): Promise<NextResponse | null> {
  const lab = await prisma.laboratory.findUnique({
    where: { id: laboratoryId },
    select: { term: { select: { status: true } } },
  });
  if (lab && lab.term.status !== "OPEN") {
    return NextResponse.json({ error: CLOSED_TERM_STUDENT_ERROR }, { status: 403 });
  }
  return null;
}

/** `?termId=` de los listados del panel; vacío = todas las gestiones. */
export function termIdFromQuery(searchParams: URLSearchParams): string | undefined {
  return searchParams.get("termId") || undefined;
}
