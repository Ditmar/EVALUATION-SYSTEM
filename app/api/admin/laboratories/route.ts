import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import { contentErrorResponse } from "@/lib/content/errors";
import { createLaboratory } from "@/lib/content/laboratories";
import { requireOwnedTerm, termIdFromQuery } from "@/lib/terms-server";
import { termLabel } from "@/lib/terms";

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  // TEACHER: everything they own (unchanged). ASSISTANT: only laboratories
  // in a subject they've been granted — never their own `createdById` (an
  // assistant never owns a laboratory).
  const termId = termIdFromQuery(request.nextUrl.searchParams);
  const ownership: Prisma.LaboratoryWhereInput =
    auth.session.role === "ASSISTANT"
      ? {
          subjectId: {
            in: (
              await prisma.subjectAssistantAccess.findMany({
                where: { assistantId: auth.session.userId },
                select: { subjectId: true },
              })
            ).map((g) => g.subjectId),
          },
        }
      : { createdById: auth.session.userId };

  const laboratories = await prisma.laboratory.findMany({
    where: { ...ownership, ...(termId ? { termId } : {}) },
    orderBy: { createdAt: "desc" },
    include: {
      subject: { select: { id: true, name: true } },
      term: { select: { id: true, year: true, period: true, status: true } },
      _count: { select: { submissions: true } },
    },
  });

  return NextResponse.json({
    laboratories: laboratories.map((lab) => {
      // Re-parsed on every list read rather than cached, since the source of
      // truth is `markdownSource` — cheap for the handful of labs a teacher owns.
      const parsed = parseLaboratory(lab.markdownSource);
      const questions = parsed.ok ? parsed.laboratory.questions : [];

      return {
        id: lab.id,
        title: lab.title,
        status: lab.status,
        version: lab.version,
        totalPoints: lab.totalPoints,
        durationMinutes: lab.durationMinutes,
        subject: { id: lab.subject.id, name: lab.subject.name },
        term: { id: lab.term.id, label: termLabel(lab.term), status: lab.term.status },
        clonedFromId: lab.clonedFromId,
        tags: lab.tags,
        questionCount: questions.length,
        automaticCount: questions.filter((q) => q.evaluator === "automatic").length,
        manualCount: questions.filter((q) => q.evaluator === "manual").length,
        aiCount: questions.filter((q) => q.evaluator === "ai").length,
        submissionCount: lab._count.submissions,
        createdAt: lab.createdAt,
      };
    }),
  });
}

const CreateLaboratorySchema = z.object({
  markdownSource: z.string().min(1, "El contenido Markdown es requerido."),
  subjectId: z.string().min(1, "Selecciona una materia."),
  termId: z.string().min(1, "Selecciona una gestión."),
});

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;
  if (auth.session.role === "ASSISTANT") {
    return NextResponse.json({ error: "No tienes permiso para crear laboratorios." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsedBody = CreateLaboratorySchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "Datos inválidos.", issues: parsedBody.error.issues }, { status: 400 });
  }

  const owned = await requireOwnedTerm(auth.session.userId, parsedBody.data.termId, { requireOpen: true });
  if ("response" in owned) return owned.response;

  try {
    const created = await createLaboratory(auth.session.userId, {
      markdownSource: parsedBody.data.markdownSource,
      subjectId: parsedBody.data.subjectId,
      term: owned.term,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
