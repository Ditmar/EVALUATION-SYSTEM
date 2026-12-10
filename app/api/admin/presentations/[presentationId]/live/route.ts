import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";
import { findOwnPresentation } from "@/lib/slides/server";
import { formatParseError, parsePresentation } from "@/lib/slides/parse-presentation";
import { generateJoinCode } from "@/lib/live/sessions";

type Params = { params: { presentationId: string } };

/** Live sessions of a presentation, newest first, with attendance counts. */
export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;
  const presentation = await findOwnPresentation(params.presentationId, auth.session.userId);
  if (!presentation) return NextResponse.json({ error: "Presentación no encontrada." }, { status: 404 });

  const sessions = await prisma.liveSession.findMany({
    where: { presentationId: presentation.id, hostId: auth.session.userId },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      code: true,
      status: true,
      startedAt: true,
      endedAt: true,
      subject: { select: { name: true } },
      _count: { select: { participants: true, activities: true } },
    },
  });
  return NextResponse.json({ sessions });
}

const CreateSchema = z.object({
  subjectId: z.string().min(1).nullable().optional(),
  termId: z.string().min(1).nullable().optional(),
});

/**
 * Starts a live session from the saved version of the presentation. The
 * Markdown is copied into the session, so editing the deck during class
 * doesn't change activities already running. Optionally tied to a subject
 * (and term): only its enrolled students can join, and the report lists
 * absentees.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;
  const presentation = await findOwnPresentation(params.presentationId, auth.session.userId);
  if (!presentation) return NextResponse.json({ error: "Presentación no encontrada." }, { status: 404 });

  const parsed = CreateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  const { subjectId, termId } = parsed.data;

  const { errors } = parsePresentation(presentation.markdownSource);
  if (errors.length > 0) {
    return NextResponse.json({ error: `Corrige los errores de la presentación antes de iniciar en vivo. ${formatParseError(errors[0])}` }, { status: 422 });
  }

  if (subjectId) {
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, createdById: auth.session.userId }, select: { id: true } });
    if (!subject) return NextResponse.json({ error: "Materia no encontrada." }, { status: 404 });
  }
  if (termId) {
    const term = await prisma.academicTerm.findFirst({ where: { id: termId, createdById: auth.session.userId }, select: { id: true } });
    if (!term) return NextResponse.json({ error: "Gestión no encontrada." }, { status: 404 });
  }

  const session = await prisma.liveSession.create({
    data: {
      code: await generateJoinCode(),
      presentationId: presentation.id,
      hostId: auth.session.userId,
      subjectId: subjectId ?? null,
      termId: subjectId ? termId ?? null : null,
      title: presentation.title,
      markdownSnapshot: presentation.markdownSource,
    },
    select: { id: true, code: true },
  });
  return NextResponse.json({ session }, { status: 201 });
}
