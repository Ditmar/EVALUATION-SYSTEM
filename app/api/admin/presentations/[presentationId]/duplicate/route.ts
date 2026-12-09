import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";
import { findOwnPresentation, uniqueSlug } from "@/lib/slides/server";

/** Copies a presentation as a new draft ("(copia)" slug suffix). Images are shared, not copied. */
export async function POST(request: NextRequest, { params }: { params: { presentationId: string } }) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const source = await findOwnPresentation(params.presentationId, auth.session.userId);
  if (!source) return NextResponse.json({ error: "Presentación no encontrada." }, { status: 404 });

  const presentation = await prisma.presentation.create({
    data: {
      slug: await uniqueSlug(`${source.title} copia`),
      title: source.title,
      description: source.description,
      tags: source.tags,
      markdownSource: source.markdownSource,
      slideCount: source.slideCount,
      authorId: auth.session.userId,
    },
  });
  return NextResponse.json({ presentation }, { status: 201 });
}
