import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/require-admin";
import type { Prisma } from "@prisma/client";
import { ExamImportSchema, ideConfigInputOf } from "@/lib/validation/exam-schema";
import { normalizeIdeConfig } from "@/lib/code-runner/ide-config";
import type { IdeConfig } from "@/lib/code-runner/types";
import { generatePublicToken } from "@/lib/tokens";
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

  const parsed = ExamImportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "El JSON del examen no es válido.", issues: parsed.error.issues }, { status: 400 });
  }

  const access = ExamAccessSchema.safeParse(body);
  if (!access.success) {
    return NextResponse.json(
      { error: "Selecciona una materia y un modo de acceso válidos.", issues: access.error.issues },
      { status: 400 }
    );
  }

  const subject = await prisma.subject.findFirst({
    where: { id: access.data.subjectId, createdById: auth.session.userId },
  });
  if (!subject) {
    return NextResponse.json({ error: "Materia no encontrada." }, { status: 404 });
  }

  const owned = await requireOwnedTerm(auth.session.userId, access.data.termId, { requireOpen: true });
  if ("response" in owned) return owned.response;

  const { metadata, settings, questions } = parsed.data;

  // Already validated by the schema's superRefine; normalized again here to get the stored shape.
  const ideConfigs = new Map<string, IdeConfig>();
  for (const q of questions) {
    if (q.type !== "ide") continue;
    const result = normalizeIdeConfig(q.id, ideConfigInputOf(q));
    if (!result.ok) return NextResponse.json({ error: result.errors.join(" ") }, { status: 400 });
    ideConfigs.set(q.id, result.config);
  }

  const exam = await prisma.exam.create({
    data: {
      title: metadata.title,
      career: metadata.career,
      // La gestión elegida en el panel manda sobre el texto libre del JSON.
      academicTerm: termLabel(owned.term),
      subject: metadata.subject,
      subjectId: subject.id,
      termId: owned.term.id,
      accessMode: access.data.accessMode,
      examDate: new Date(`${metadata.examDate}T00:00:00.000Z`),
      durationMinutes: metadata.durationMinutes,
      instructions: metadata.instructions,
      evaluationType: metadata.evaluationType,
      maxPenalties: settings.maxPenalties,
      onMaxPenalties: settings.onMaxPenalties.toUpperCase() as "AUTO_SUBMIT" | "WARN_ONLY" | "LOCK_EXAM",
      trackFocusEvents: settings.trackFocusEvents,
      monitorExternalIps: settings.monitorExternalIps,
      differentIpPolicy: settings.differentIpPolicy.toUpperCase() as "OFF" | "WARN_ONLY" | "BLOCK",
      allowAiCodeEvaluation: settings.allowAiCodeEvaluation,
      requireScreenCapture: settings.requireScreenCapture,
      screenCaptureIntervalMinutes: settings.screenCaptureIntervalMinutes,
      publicToken: generatePublicToken(),
      createdById: auth.session.userId,
      questions: {
        create: questions.map((q, index) => ({
          externalId: q.id,
          type: q.type === "ide" ? ("CODE_IDE" as const) : (q.type.toUpperCase() as "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "CODE"),
          statement: q.statement,
          points: q.points,
          order: index,
          options: "options" in q ? q.options : undefined,
          correctAnswer: "correctAnswer" in q ? q.correctAnswer : undefined,
          correctAnswers: "correctAnswers" in q ? q.correctAnswers : undefined,
          language: q.type === "ide" ? ideConfigs.get(q.id)!.language : "language" in q ? q.language : undefined,
          ideConfig: q.type === "ide" ? (ideConfigs.get(q.id) as unknown as Prisma.InputJsonValue) : undefined,
          expectedSolution: "expectedSolution" in q ? q.expectedSolution : undefined,
          rubric: "rubric" in q ? q.rubric : undefined,
          enableAiEvaluation: "enableAiEvaluation" in q ? q.enableAiEvaluation : false,
        })),
      },
    },
    include: { questions: true },
  });

  return NextResponse.json({ exam }, { status: 201 });
}
