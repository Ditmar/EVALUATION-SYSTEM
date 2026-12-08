import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { requireOwnedTerm } from "@/lib/terms-server";
import { termLabel } from "@/lib/terms";

const PatchSchema = z.object({ status: z.enum(["OPEN", "CLOSED"]) });

/**
 * Cerrar / reabrir una gestión. Cerrarla no modifica sus exámenes ni
 * laboratorios (no se despublican ni archivan): el acceso del estudiante se
 * corta revisando el estado de la gestión, así reabrirla deja todo como estaba.
 */
export async function PATCH(request: NextRequest, { params }: { params: { termId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const parsed = PatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const owned = await requireOwnedTerm(auth.session.userId, params.termId);
  if ("response" in owned) return owned.response;

  const term = await prisma.academicTerm.update({
    where: { id: owned.term.id },
    data: {
      status: parsed.data.status,
      closedAt: parsed.data.status === "CLOSED" ? new Date() : null,
    },
  });

  return NextResponse.json({ term: { ...term, label: termLabel(term) } });
}

/** Solo se puede eliminar una gestión vacía (sin inscritos, exámenes ni laboratorios). */
export async function DELETE(request: NextRequest, { params }: { params: { termId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const owned = await requireOwnedTerm(auth.session.userId, params.termId);
  if ("response" in owned) return owned.response;

  const counts = await prisma.academicTerm.findUnique({
    where: { id: owned.term.id },
    select: { _count: { select: { enrollments: true, exams: true, laboratories: true } } },
  });
  const { enrollments, exams, laboratories } = counts!._count;
  if (enrollments + exams + laboratories > 0) {
    return NextResponse.json(
      {
        error: `No se puede eliminar: tiene ${enrollments} inscripción(es), ${exams} examen(es) y ${laboratories} laboratorio(s). Ciérrala en su lugar.`,
      },
      { status: 409 }
    );
  }

  await prisma.academicTerm.delete({ where: { id: owned.term.id } });
  return NextResponse.json({ ok: true });
}
