import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStudentSession } from "@/lib/auth/require-student";

export async function GET(request: NextRequest) {
  const auth = await requireStudentSession(request);
  if ("response" in auth) return auth.response;

  // Solo las inscripciones de gestiones abiertas, y de cada una solo los
  // laboratorios de esa misma materia y gestión.
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId: auth.session.studentId, term: { status: "OPEN" } },
    select: { subjectId: true, termId: true },
  });
  if (enrollments.length === 0) return NextResponse.json({ laboratories: [] });

  const laboratories = await prisma.laboratory.findMany({
    where: {
      status: "PUBLISHED",
      OR: enrollments.map((e) => ({ subjectId: e.subjectId, termId: e.termId })),
    },
    orderBy: { createdAt: "desc" },
    include: {
      subject: { select: { id: true, name: true } },
      submissions: {
        where: { studentId: auth.session.studentId },
        select: { id: true, status: true, totalScore: true },
      },
    },
  });

  return NextResponse.json({
    laboratories: laboratories.map((lab) => ({
      id: lab.id,
      title: lab.title,
      subject: { id: lab.subject.id, name: lab.subject.name },
      totalPoints: lab.totalPoints,
      durationMinutes: lab.durationMinutes,
      submission: lab.submissions[0] ?? null,
    })),
  });
}
