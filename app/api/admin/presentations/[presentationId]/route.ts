import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";
import { MAX_PRESENTATION_CHARS, SLUG_PATTERN, findOwnPresentation } from "@/lib/slides/server";
import { contentErrorResponse } from "@/lib/content/errors";
import { updatePresentation } from "@/lib/content/presentations";

type Params = { params: { presentationId: string } };

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const presentation = await findOwnPresentation(params.presentationId, auth.session.userId);
  if (!presentation) return NextResponse.json({ error: "Presentación no encontrada." }, { status: 404 });
  return NextResponse.json({ presentation });
}

const PatchSchema = z
  .object({
    markdownSource: z.string().min(1, "El contenido es requerido.").max(MAX_PRESENTATION_CHARS, "La presentación es demasiado grande.").optional(),
    slug: z.string().trim().min(1).max(80).regex(SLUG_PATTERN, "El slug solo puede tener minúsculas, números y guiones.").optional(),
    status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
    /** Optimistic concurrency: the `updatedAt` the editor loaded. A mismatch means another tab saved meanwhile. */
    baseUpdatedAt: z.string().optional(),
  })
  .refine((d) => d.markdownSource !== undefined || d.slug !== undefined || d.status !== undefined, "Nada que actualizar.");

/** Saves content, slug and/or status — rules in `updatePresentation`. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const parsed = PatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
  }

  const existing = await findOwnPresentation(params.presentationId, auth.session.userId);
  if (!existing) return NextResponse.json({ error: "Presentación no encontrada." }, { status: 404 });

  try {
    return NextResponse.json(await updatePresentation(existing, parsed.data));
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const existing = await findOwnPresentation(params.presentationId, auth.session.userId);
  if (!existing) return NextResponse.json({ error: "Presentación no encontrada." }, { status: 404 });

  // Library images are shared across presentations and are not deleted here.
  await prisma.presentation.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
