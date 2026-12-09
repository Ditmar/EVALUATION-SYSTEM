import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";
import { starterPresentation } from "@/lib/slides/templates";
import { MAX_PRESENTATION_CHARS, derivePresentationFields, uniqueSlug } from "@/lib/slides/server";

export async function GET(request: NextRequest) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const presentations = await prisma.presentation.findMany({
    where: { authorId: auth.session.userId },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({
    presentations: presentations.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      description: p.description,
      tags: p.tags,
      slideCount: p.slideCount,
      status: p.status,
      updatedAt: p.updatedAt,
      // The list shows a live thumbnail of the first slide.
      markdownSource: p.markdownSource,
    })),
  });
}

const CreateSchema = z.object({
  title: z.string().trim().max(200).optional(),
  markdownSource: z.string().max(MAX_PRESENTATION_CHARS).optional(),
});

/** Creates a presentation from pasted Markdown, or from the starter deck. Drafts may contain errors. */
export async function POST(request: NextRequest) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const parsed = CreateSchema.safeParse((await request.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });

  const markdownSource = parsed.data.markdownSource?.trim() ? parsed.data.markdownSource : starterPresentation(parsed.data.title || "Nueva presentación");
  const { fields } = derivePresentationFields(markdownSource);

  const presentation = await prisma.presentation.create({
    data: {
      ...fields,
      slug: await uniqueSlug(fields.title),
      markdownSource,
      authorId: auth.session.userId,
    },
  });

  return NextResponse.json({ presentation }, { status: 201 });
}
