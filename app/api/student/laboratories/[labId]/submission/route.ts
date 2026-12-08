import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStudentSession } from "@/lib/auth/require-student";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import { toStudentLaboratory } from "@/lib/laboratory/strip-answer-key";
import { finalizeSubmission } from "@/lib/laboratory/submission";
import { getLatestGithubAttemptsBySubmission } from "@/lib/laboratory/github-attempts";
import type { AnswersMap } from "@/lib/laboratory/types";
import { countRunsByQuestion } from "@/lib/code-runner/run-service";
import { CLOSED_TERM_STUDENT_ERROR, closedLaboratoryTermResponse } from "@/lib/terms-server";

async function requireEnrolledPublishedLab(labId: string, studentId: string) {
  const laboratory = await prisma.laboratory.findFirst({
    where: { id: labId, status: "PUBLISHED" },
    include: { term: { select: { status: true } } },
  });
  if (!laboratory) return { error: "Laboratorio no encontrado." as const };
  if (laboratory.term.status !== "OPEN") return { error: CLOSED_TERM_STUDENT_ERROR };

  const enrolled = await prisma.enrollment.findUnique({
    where: {
      studentId_subjectId_termId: { studentId, subjectId: laboratory.subjectId, termId: laboratory.termId },
    },
  });
  if (!enrolled) return { error: "No estás matriculado en la materia de este laboratorio." as const };

  return { laboratory };
}

/**
 * GET creates the submission on first call (snapshotting the Laboratory's
 * current `markdownSource`+`version` so later teacher edits can't retroactively
 * change what this student is graded against) and returns the current state
 * on every subsequent call — this doubles as both "start" and "resume".
 */
export async function GET(request: NextRequest, { params }: { params: { labId: string } }) {
  const auth = await requireStudentSession(request);
  if ("response" in auth) return auth.response;

  const result = await requireEnrolledPublishedLab(params.labId, auth.session.studentId);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 404 });
  const { laboratory } = result;

  let submission = await prisma.laboratorySubmission.findUnique({
    where: { laboratoryId_studentId: { laboratoryId: laboratory.id, studentId: auth.session.studentId } },
  });

  if (!submission) {
    submission = await prisma.laboratorySubmission.create({
      data: {
        laboratoryId: laboratory.id,
        studentId: auth.session.studentId,
        laboratoryVersion: laboratory.version,
        markdownSnapshot: laboratory.markdownSource,
      },
    });
  }

  const parsed = parseLaboratory(submission.markdownSnapshot);
  if (!parsed.ok) {
    return NextResponse.json({ error: "No se pudo interpretar el laboratorio." }, { status: 500 });
  }

  // Hydrates "you already submitted PR #4, commit a81f27..." on page load
  // without a second round-trip — only populated for github-pr questions.
  const latestAttempts = await getLatestGithubAttemptsBySubmission(submission.id);
  const githubAttempts = Object.fromEntries(latestAttempts.entries());
  const ideRunCounts = parsed.laboratory.questions.some((q) => q.type === "ide")
    ? await countRunsByQuestion({ submissionId: submission.id })
    : {};

  return NextResponse.json({
    laboratory: toStudentLaboratory(parsed.laboratory),
    submissionId: submission.id,
    status: submission.status,
    answers: submission.answers,
    totalScore: submission.totalScore,
    githubAttempts,
    ideRunCounts,
  });
}

/** Marks the submission SUBMITTED and computes whatever the engine can score automatically. */
export async function POST(request: NextRequest, { params }: { params: { labId: string } }) {
  const auth = await requireStudentSession(request);
  if ("response" in auth) return auth.response;

  const submission = await prisma.laboratorySubmission.findFirst({
    where: { laboratoryId: params.labId, studentId: auth.session.studentId },
  });
  if (!submission) {
    return NextResponse.json({ error: "No has iniciado este laboratorio." }, { status: 404 });
  }
  if (submission.status !== "IN_PROGRESS") {
    return NextResponse.json({ submission });
  }
  const closed = await closedLaboratoryTermResponse(params.labId);
  if (closed) return closed;

  const parsed = parseLaboratory(submission.markdownSnapshot);
  if (!parsed.ok) {
    return NextResponse.json({ error: "No se pudo interpretar el laboratorio." }, { status: 500 });
  }

  const answers = submission.answers as AnswersMap | null;
  const { grading, totalScore, status } = finalizeSubmission(parsed.laboratory, answers);

  const updated = await prisma.laboratorySubmission.update({
    where: { id: submission.id },
    data: {
      status,
      grading: grading as unknown as Prisma.InputJsonValue,
      totalScore,
      submittedAt: new Date(),
    },
  });

  return NextResponse.json({ submission: updated });
}
