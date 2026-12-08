import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { MAX_TERM_YEAR, MIN_TERM_YEAR, compareTermsDesc, termLabel } from "@/lib/terms";
import { ReuseError, cloneExam, cloneLaboratory } from "@/lib/reuse";

/**
 * TEACHER: sus gestiones con conteos. ASSISTANT: las gestiones que tienen
 * laboratorios de materias que se le asignaron (solo para el selector).
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const where: Prisma.AcademicTermWhereInput =
    auth.session.role === "ASSISTANT"
      ? {
          laboratories: {
            some: { subject: { assistantAccess: { some: { assistantId: auth.session.userId } } } },
          },
        }
      : { createdById: auth.session.userId };

  const terms = await prisma.academicTerm.findMany({
    where,
    include: { _count: { select: { enrollments: true, exams: true, laboratories: true } } },
  });

  return NextResponse.json({
    terms: terms.sort(compareTermsDesc).map((t) => ({
      id: t.id,
      year: t.year,
      period: t.period,
      label: termLabel(t),
      status: t.status,
      closedAt: t.closedAt,
      createdAt: t.createdAt,
      enrollmentCount: t._count.enrollments,
      examCount: t._count.exams,
      laboratoryCount: t._count.laboratories,
    })),
  });
}

const CreateTermSchema = z.object({
  year: z.number().int().min(MIN_TERM_YEAR).max(MAX_TERM_YEAR),
  period: z.number().int().min(1).max(4),
  // Exámenes y laboratorios (de cualquier gestión del docente) a copiar en la nueva.
  examIds: z.array(z.string().min(1)).max(200).default([]),
  laboratoryIds: z.array(z.string().min(1)).max(200).default([]),
});

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;
  if (auth.session.role !== "TEACHER") {
    return NextResponse.json({ error: "No tienes permiso para crear gestiones." }, { status: 403 });
  }

  const parsed = CreateTermSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos.", issues: parsed.error.issues }, { status: 400 });
  }
  const { year, period, examIds, laboratoryIds } = parsed.data;

  let term;
  try {
    term = await prisma.academicTerm.create({
      data: { year, period, createdById: auth.session.userId },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: `La gestión ${termLabel({ year, period })} ya existe.` }, { status: 409 });
    }
    throw error;
  }

  // La gestión queda creada aunque falle alguna copia: se informa cuál y el
  // docente puede reintentarla desde el examen/laboratorio original.
  const errors: string[] = [];
  let examCount = 0;
  let laboratoryCount = 0;
  const target = { ownerId: auth.session.userId, term };

  for (const id of [...new Set(examIds)]) {
    try {
      await cloneExam(id, target);
      examCount++;
    } catch (error) {
      if (!(error instanceof ReuseError)) throw error;
      errors.push(error.message);
    }
  }
  for (const id of [...new Set(laboratoryIds)]) {
    try {
      await cloneLaboratory(id, target);
      laboratoryCount++;
    } catch (error) {
      if (!(error instanceof ReuseError)) throw error;
      errors.push(error.message);
    }
  }

  return NextResponse.json(
    { term: { ...term, label: termLabel(term) }, reused: { exams: examCount, laboratories: laboratoryCount }, errors },
    { status: 201 }
  );
}
