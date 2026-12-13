import { Prisma, type AcademicTerm, type Exam, type Question } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizeIdeConfig, asIdeConfig } from "@/lib/code-runner/ide-config";
import type { IdeConfig } from "@/lib/code-runner/types";
import { ExamImportSchema, ideConfigInputOf, type ExamImportInput } from "@/lib/validation/exam-schema";
import { generatePublicToken } from "@/lib/tokens";
import { termLabel } from "@/lib/terms";
import { ContentError, assertNotModified } from "./errors";

/** Valida el JSON de importación (README, "Contrato JSON del examen"). */
export function parseExamImport(body: unknown): ExamImportInput {
  const parsed = ExamImportSchema.safeParse(body);
  if (!parsed.success) throw new ContentError("El JSON del examen no es válido.", 400, parsed.error.issues);
  return parsed.data;
}

function examColumns({ metadata, settings }: ExamImportInput, term: AcademicTerm) {
  return {
    title: metadata.title,
    career: metadata.career,
    // La gestión elegida en el panel manda sobre el texto libre del JSON.
    academicTerm: termLabel(term),
    subject: metadata.subject,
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
  };
}

function questionRows({ questions }: ExamImportInput) {
  return questions.map((q, index) => {
    // Already validated by the schema's superRefine; normalized again here to get the stored shape.
    let ideConfig: IdeConfig | undefined;
    if (q.type === "ide") {
      const result = normalizeIdeConfig(q.id, ideConfigInputOf(q));
      if (!result.ok) throw new ContentError(result.errors.join(" "), 400);
      ideConfig = result.config;
    }
    return {
      externalId: q.id,
      type: q.type === "ide" ? ("CODE_IDE" as const) : (q.type.toUpperCase() as "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "CODE"),
      statement: q.statement,
      points: q.points,
      order: index,
      options: "options" in q ? q.options : undefined,
      correctAnswer: "correctAnswer" in q ? q.correctAnswer : undefined,
      correctAnswers: "correctAnswers" in q ? q.correctAnswers : undefined,
      language: ideConfig ? ideConfig.language : "language" in q ? q.language : undefined,
      ideConfig: ideConfig as unknown as Prisma.InputJsonValue | undefined,
      expectedSolution: "expectedSolution" in q ? q.expectedSolution : undefined,
      rubric: "rubric" in q ? q.rubric : undefined,
      enableAiEvaluation: "enableAiEvaluation" in q ? q.enableAiEvaluation : false,
    };
  });
}

/** Crea el examen sin publicar, en una materia y una gestión abierta del docente (ya comprobada por quien llama). */
export async function createExam(
  userId: string,
  exam: ExamImportInput,
  target: { subjectId: string; term: AcademicTerm; accessMode: "OPEN" | "REGISTERED"; tags?: string[] }
) {
  const subject = await prisma.subject.findFirst({ where: { id: target.subjectId, createdById: userId } });
  if (!subject) throw new ContentError("Materia no encontrada.", 404);

  return prisma.exam.create({
    data: {
      ...examColumns(exam, target.term),
      subjectId: subject.id,
      termId: target.term.id,
      accessMode: target.accessMode,
      tags: target.tags ?? [],
      publicToken: generatePublicToken(),
      createdById: userId,
      questions: { create: questionRows(exam) },
    },
    include: { questions: true },
  });
}

/**
 * Reemplaza todo el contenido de un examen. Solo mientras no esté publicado ni
 * tenga intentos: cambiar preguntas después invalidaría respuestas y notas.
 */
export async function replaceExam(userId: string, examId: string, exam: ExamImportInput, expectedUpdatedAt: string) {
  const existing = await prisma.exam.findFirst({
    where: { id: examId, createdById: userId },
    include: { term: true, _count: { select: { attempts: true } } },
  });
  if (!existing) throw new ContentError("Examen no encontrado.", 404);
  if (existing.isPublished) throw new ContentError("El examen está publicado: despublícalo antes de cambiar sus preguntas.", 409);
  if (existing._count.attempts > 0) {
    throw new ContentError("El examen ya tiene intentos de estudiantes y no se puede modificar. Crea uno nuevo.", 409);
  }
  const modified = "El examen cambió desde que lo leíste. Vuelve a leerlo antes de guardar.";
  assertNotModified(existing.updatedAt, expectedUpdatedAt, modified);

  const questions = questionRows(exam);
  return prisma.$transaction(async (tx) => {
    // Las mismas condiciones dentro del UPDATE: si lo publican en este instante, no se toca nada.
    const { count } = await tx.exam.updateMany({
      where: { id: examId, isPublished: false, updatedAt: existing.updatedAt, attempts: { none: {} } },
      data: examColumns(exam, existing.term),
    });
    if (count === 0) throw new ContentError(modified, 409);
    await tx.question.deleteMany({ where: { examId } });
    await tx.question.createMany({ data: questions.map((q) => ({ ...q, examId })) });
    return tx.exam.findUniqueOrThrow({ where: { id: examId } });
  });
}

/** Columnas que cambian al publicar o despublicar. */
export function examPublicationData(existing: Pick<Exam, "publishedAt">, isPublished: boolean) {
  return {
    isPublished,
    publishedAt: isPublished ? existing.publishedAt ?? new Date() : existing.publishedAt,
    closedAt: !isPublished ? new Date() : null,
  };
}

/** Inverso de la importación: el examen guardado como el JSON que lo volvería a crear. */
export function examToImport(exam: Exam & { questions: Question[] }) {
  return {
    metadata: {
      title: exam.title,
      career: exam.career,
      academicTerm: exam.academicTerm,
      subject: exam.subject,
      examDate: exam.examDate.toISOString().slice(0, 10),
      durationMinutes: exam.durationMinutes,
      instructions: exam.instructions,
      evaluationType: exam.evaluationType,
    },
    settings: {
      maxPenalties: exam.maxPenalties,
      onMaxPenalties: exam.onMaxPenalties.toLowerCase(),
      trackFocusEvents: exam.trackFocusEvents,
      monitorExternalIps: exam.monitorExternalIps,
      differentIpPolicy: exam.differentIpPolicy.toLowerCase(),
      allowAiCodeEvaluation: exam.allowAiCodeEvaluation,
      requireScreenCapture: exam.requireScreenCapture,
      screenCaptureIntervalMinutes: exam.screenCaptureIntervalMinutes,
    },
    questions: [...exam.questions].sort((a, b) => a.order - b.order).map(questionToImport),
  };
}

function questionToImport(q: Question) {
  const base = { id: q.externalId, statement: q.statement, points: q.points };
  const review = {
    ...(q.expectedSolution !== null ? { expectedSolution: q.expectedSolution } : {}),
    ...(q.rubric !== null ? { rubric: q.rubric } : {}),
    enableAiEvaluation: q.enableAiEvaluation,
  };
  switch (q.type) {
    case "SINGLE_CHOICE":
      return { ...base, type: "single_choice", options: q.options, correctAnswer: q.correctAnswer };
    case "MULTIPLE_CHOICE":
      return { ...base, type: "multiple_choice", options: q.options, correctAnswers: q.correctAnswers };
    case "CODE":
      return { ...base, type: "code", language: q.language, ...review };
    case "CODE_IDE": {
      const config = asIdeConfig(q.ideConfig);
      if (!config) return { ...base, type: "ide", language: q.language, ...review };
      const { starterFiles, runEnabled, ...rest } = config;
      return { ...base, type: "ide", ...rest, files: starterFiles, run: runEnabled, ...review };
    }
  }
}
