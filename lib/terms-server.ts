import { NextResponse } from "next/server";
import type { AcademicTerm } from "@prisma/client";
import { prisma } from "@/lib/db";
import { termLabel } from "@/lib/terms";

/**
 * Busca una gestión del docente. Con `requireOpen`, rechaza las cerradas: en
 * una gestión cerrada no se crean exámenes, laboratorios ni inscripciones.
 */
export async function requireOwnedTerm(
  userId: string,
  termId: unknown,
  { requireOpen = false }: { requireOpen?: boolean } = {}
): Promise<{ term: AcademicTerm } | { response: NextResponse }> {
  if (typeof termId !== "string" || termId.length === 0) {
    return { response: NextResponse.json({ error: "Selecciona una gestión." }, { status: 400 }) };
  }
  const term = await prisma.academicTerm.findFirst({ where: { id: termId, createdById: userId } });
  if (!term) {
    return { response: NextResponse.json({ error: "Gestión no encontrada." }, { status: 404 }) };
  }
  if (requireOpen && term.status !== "OPEN") {
    return {
      response: NextResponse.json(
        { error: `La gestión ${termLabel(term)} está cerrada. Reábrela para hacer cambios en ella.` },
        { status: 409 }
      ),
    };
  }
  return { term };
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
