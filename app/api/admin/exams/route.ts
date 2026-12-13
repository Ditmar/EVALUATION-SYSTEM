import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { contentErrorResponse } from "@/lib/content/errors";
import { createExam, parseExamImport } from "@/lib/content/exams";
import { requireOwnedTerm, termIdFromQuery } from "@/lib/terms-server";
import { termLabel } from "@/lib/terms";

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const termId = termIdFromQuery(request.nextUrl.searchParams);
  const exams = await prisma.exam.findMany({
    where: { createdById: auth.session.userId, ...(termId ? { termId } : {}) },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { questions: true, attempts: true } },
      attempts: {
        where: { status: { not: "IN_PROGRESS" } },
        select: { answers: { select: { autoScore: true, manualScore: true } } },
      },
      subjectRef: { select: { id: true, name: true } },
      term: { select: { id: true, year: true, period: true, status: true } },
    },
  });

  return NextResponse.json({
    exams: exams.map((exam) => ({
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      academicTerm: exam.academicTerm,
      examDate: exam.examDate,
      isPublished: exam.isPublished,
      publicToken: exam.publicToken,
      questionCount: exam._count.questions,
      attemptCount: exam._count.attempts,
      createdAt: exam.createdAt,
      finishedAttemptCount: exam.attempts.length,
      pendingReview: exam.attempts.some((a) =>
        a.answers.some((ans) => ans.autoScore === null && ans.manualScore === null)
      ),
      accessMode: exam.accessMode,
      materia: exam.subjectRef ? { id: exam.subjectRef.id, name: exam.subjectRef.name } : null,
      term: { id: exam.term.id, label: termLabel(exam.term), status: exam.term.status },
      clonedFromId: exam.clonedFromId,
      tags: exam.tags,
    })),
  });
}

const ExamAccessSchema = z.object({
  subjectId: z.string().min(1, "Selecciona una materia"),
  accessMode: z.enum(["OPEN", "REGISTERED"]).default("OPEN"),
  termId: z.string().min(1, "Selecciona una gestión"),
});

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const body = await request.json().catch(() => null);
  if (body === null) {
    return NextResponse.json({ error: "El cuerpo debe ser un JSON válido." }, { status: 400 });
  }

  try {
    const examInput = parseExamImport(body);

    const access = ExamAccessSchema.safeParse(body);
    if (!access.success) {
      return NextResponse.json(
        { error: "Selecciona una materia y un modo de acceso válidos.", issues: access.error.issues },
        { status: 400 }
      );
    }

    const owned = await requireOwnedTerm(auth.session.userId, access.data.termId, { requireOpen: true });
    if ("response" in owned) return owned.response;

    const exam = await createExam(auth.session.userId, examInput, {
      subjectId: access.data.subjectId,
      term: owned.term,
      accessMode: access.data.accessMode,
    });
    return NextResponse.json({ exam }, { status: 201 });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
