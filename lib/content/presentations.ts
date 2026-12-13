import { Prisma, type Presentation, type PresentationStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { derivePresentationFields, uniqueSlug } from "@/lib/slides/server";
import { ContentError, assertNotModified } from "./errors";

/** Crea un borrador; `warnings` son los errores de Markdown que impedirían publicarlo. */
export async function createPresentation(userId: string, markdownSource: string) {
  const { fields, errors } = derivePresentationFields(markdownSource);
  const presentation = await prisma.presentation.create({
    data: { ...fields, slug: await uniqueSlug(fields.title), markdownSource, authorId: userId },
  });
  return { presentation, warnings: errors };
}

/**
 * Saves content, slug and/or status. A draft may be saved with Markdown
 * errors (so work is never lost), but a presentation can only be — or stay —
 * published while it parses cleanly: the public link must never break.
 */
export async function updatePresentation(
  existing: Presentation,
  data: { markdownSource?: string; slug?: string; status?: PresentationStatus; baseUpdatedAt?: string }
) {
  if (data.markdownSource !== undefined) {
    assertNotModified(
      existing.updatedAt,
      data.baseUpdatedAt,
      "La presentación se modificó en otra pestaña o sesión. Recarga para ver la última versión antes de guardar."
    );
  }

  const markdownSource = data.markdownSource ?? existing.markdownSource;
  const nextStatus = data.status ?? existing.status;
  const { fields, errors } = derivePresentationFields(markdownSource);

  if (nextStatus === "PUBLISHED" && errors.length > 0) {
    throw new ContentError(
      existing.status === "PUBLISHED" && !data.status
        ? "La presentación está publicada y el Markdown tiene errores: corrígelos o despublícala antes de guardar."
        : "No se puede publicar una presentación con errores.",
      400,
      errors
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
    return { presentation, warnings: errors };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ContentError(`Ya existe una presentación con el slug "${data.slug}".`, 409);
    }
    throw error;
  }
}
