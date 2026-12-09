import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";
import { MAX_PRESENTATION_CHARS, SLUG_PATTERN, derivePresentationFields, findOwnPresentation } from "@/lib/slides/server";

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

/**
 * Saves content, slug and/or status. A draft may be saved with Markdown
 * errors (so work is never lost), but a presentation can only be — or stay —
 * published while it parses cleanly: the public link must never break.
 */
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const parsed = PatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
  }
  const data = parsed.data;

  const existing = await findOwnPresentation(params.presentationId, auth.session.userId);
  if (!existing) return NextResponse.json({ error: "Presentación no encontrada." }, { status: 404 });

  if (data.baseUpdatedAt && data.markdownSource !== undefined && new Date(data.baseUpdatedAt).getTime() !== existing.updatedAt.getTime()) {
    return NextResponse.json(
      { error: "La presentación se modificó en otra pestaña o sesión. Recarga para ver la última versión antes de guardar." },
      { status: 409 }
    );
  }

  const markdownSource = data.markdownSource ?? existing.markdownSource;
  const nextStatus = data.status ?? existing.status;
  const { fields, errors } = derivePresentationFields(markdownSource);

  if (nextStatus === "PUBLISHED" && errors.length > 0) {
    return NextResponse.json(
      {
        error:
          existing.status === "PUBLISHED" && !data.status
            ? "La presentación está publicada y el Markdown tiene errores: corrígelos o despublícala antes de guardar."
            : "No se puede publicar una presentación con errores.",
        issues: errors,
      },
      { status: 400 }
    );
  }

  try {
    const presentation = await prisma.presentation.update({
      where: { id: existing.id },
      data: {
        ...(data.markdownSource !== undefined ? { markdownSource, ...fields } : {}),
        ...(data.slug !== undefined ? { slug: data.slug } : {}),
        ...(data.status !== undefined
          ? { status: data.status, publishedAt: data.status === "PUBLISHED" ? existing.publishedAt ?? new Date() : existing.publishedAt }
          : {}),
      },
    });
    return NextResponse.json({ presentation, warnings: errors });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: `Ya existe una presentación con el slug "${data.slug}".` }, { status: 409 });
    }
    throw error;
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
