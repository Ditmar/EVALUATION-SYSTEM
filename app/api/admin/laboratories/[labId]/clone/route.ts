import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { requireOwnedTerm } from "@/lib/terms-server";
import { ReuseError, cloneLaboratory } from "@/lib/reuse";

const CloneSchema = z.object({
  termId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
});

/** Copia el laboratorio (sin entregas) a una gestión abierta, como borrador. */
export async function POST(request: NextRequest, { params }: { params: { labId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;
  if (auth.session.role !== "TEACHER") {
    return NextResponse.json({ error: "No tienes permiso para reutilizar laboratorios." }, { status: 403 });
  }

  const parsed = CloneSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos.", issues: parsed.error.issues }, { status: 400 });
  }

  const owned = await requireOwnedTerm(auth.session.userId, parsed.data.termId, { requireOpen: true });
  if ("response" in owned) return owned.response;

  try {
    const laboratory = await cloneLaboratory(params.labId, {
      ownerId: auth.session.userId,
      term: owned.term,
      subjectId: parsed.data.subjectId,
    });
    return NextResponse.json({ laboratory: { id: laboratory.id } }, { status: 201 });
  } catch (error) {
    if (error instanceof ReuseError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
