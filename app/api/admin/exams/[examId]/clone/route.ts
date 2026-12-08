import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { requireOwnedTerm } from "@/lib/terms-server";
import { ReuseError, cloneExam } from "@/lib/reuse";

const CloneSchema = z.object({
  termId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
  examDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "examDate debe tener formato YYYY-MM-DD")
    .optional(),
});

/** Copia el examen (con sus preguntas, sin intentos) a una gestión abierta, sin publicar. */
export async function POST(request: NextRequest, { params }: { params: { examId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const parsed = CloneSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos.", issues: parsed.error.issues }, { status: 400 });
  }

  const owned = await requireOwnedTerm(auth.session.userId, parsed.data.termId, { requireOpen: true });
  if ("response" in owned) return owned.response;

  try {
    const exam = await cloneExam(
      params.examId,
      { ownerId: auth.session.userId, term: owned.term, subjectId: parsed.data.subjectId },
      { examDate: parsed.data.examDate ? new Date(`${parsed.data.examDate}T00:00:00.000Z`) : undefined }
    );
    return NextResponse.json({ exam: { id: exam.id } }, { status: 201 });
  } catch (error) {
    if (error instanceof ReuseError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
