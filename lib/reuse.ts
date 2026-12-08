import { Prisma, type AcademicTerm } from "@prisma/client";
import { prisma } from "@/lib/db";
import { termLabel } from "@/lib/terms";
import { generatePublicToken } from "@/lib/tokens";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import { syncLaboratoryRepositories } from "@/lib/laboratory/repository-sync";

// Reutilizar = copiar a otra gestión. La copia es independiente del original
// (sus intentos/entregas son propios) y nace sin publicar, para que el docente
// revise fechas y la publique cuando corresponda.

export class ReuseError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

interface CloneTarget {
  ownerId: string;
  term: AcademicTerm;
  /** Materia de la copia; por defecto la misma del original. */
  subjectId?: string;
}

async function resolveSubjectId(ownerId: string, subjectId: string | undefined, fallback: string | null) {
  const id = subjectId ?? fallback;
  if (!id) return null;
  const subject = await prisma.subject.findFirst({ where: { id, createdById: ownerId }, select: { id: true } });
  if (!subject) throw new ReuseError("Materia no encontrada.", 404);
  return subject.id;
}

export async function cloneExam(examId: string, target: CloneTarget, options: { examDate?: Date } = {}) {
  const source = await prisma.exam.findFirst({
    where: { id: examId, createdById: target.ownerId },
    include: { questions: { orderBy: { order: "asc" } } },
  });
  if (!source) throw new ReuseError("Examen no encontrado.", 404);

  const subjectId = await resolveSubjectId(target.ownerId, target.subjectId, source.subjectId);

  return prisma.exam.create({
    data: {
      title: source.title,
      career: source.career,
      academicTerm: termLabel(target.term),
      subject: source.subject,
      examDate: options.examDate ?? source.examDate,
      durationMinutes: source.durationMinutes,
      instructions: source.instructions,
      evaluationType: source.evaluationType,
      maxPenalties: source.maxPenalties,
      onMaxPenalties: source.onMaxPenalties,
      trackFocusEvents: source.trackFocusEvents,
      monitorExternalIps: source.monitorExternalIps,
      differentIpPolicy: source.differentIpPolicy,
      allowAiCodeEvaluation: source.allowAiCodeEvaluation,
      requireScreenCapture: source.requireScreenCapture,
      screenCaptureIntervalMinutes: source.screenCaptureIntervalMinutes,
      accessMode: source.accessMode,
      tags: source.tags,
      publicToken: generatePublicToken(),
      isPublished: false,
      subjectId,
      termId: target.term.id,
      clonedFromId: source.id,
      createdById: target.ownerId,
      questions: {
        create: source.questions.map((q) => ({
          externalId: q.externalId,
          type: q.type,
          statement: q.statement,
          points: q.points,
          order: q.order,
          options: q.options ?? Prisma.JsonNull,
          correctAnswer: q.correctAnswer,
          correctAnswers: q.correctAnswers ?? Prisma.JsonNull,
          language: q.language,
          expectedSolution: q.expectedSolution,
          rubric: q.rubric,
          enableAiEvaluation: q.enableAiEvaluation,
          ideConfig: q.ideConfig ?? Prisma.JsonNull,
        })),
      },
    },
  });
}

export async function cloneLaboratory(labId: string, target: CloneTarget) {
  const source = await prisma.laboratory.findFirst({ where: { id: labId, createdById: target.ownerId } });
  if (!source) throw new ReuseError("Laboratorio no encontrado.", 404);

  const subjectId = (await resolveSubjectId(target.ownerId, target.subjectId, source.subjectId))!;

  const parsed = parseLaboratory(source.markdownSource);
  if (!parsed.ok) throw new ReuseError(`El Markdown de "${source.title}" no es válido; corrígelo antes de reutilizarlo.`, 400);

  let laboratory;
  try {
    laboratory = await prisma.laboratory.create({
      data: {
        slug: source.slug,
        title: source.title,
        markdownSource: source.markdownSource,
        version: source.version,
        totalPoints: source.totalPoints,
        durationMinutes: source.durationMinutes,
        status: "DRAFT",
        tags: source.tags,
        subjectId,
        termId: target.term.id,
        clonedFromId: source.id,
        createdById: target.ownerId,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ReuseError(
        `La gestión ${termLabel(target.term)} ya tiene un laboratorio con id "${source.slug}".`,
        409
      );
    }
    throw error;
  }

  // El commit base del repositorio se congela recién al publicar la copia.
  await syncLaboratoryRepositories(laboratory.id, parsed.laboratory.repositories);
  return laboratory;
}
