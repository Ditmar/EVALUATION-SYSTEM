import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { LaboratoryStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAdminSession, requireLaboratoryAccess } from "@/lib/auth/require-admin";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import { contentErrorResponse } from "@/lib/content/errors";
import { setLaboratoryStatus, updateLaboratoryMarkdown } from "@/lib/content/laboratories";
import { termLabel } from "@/lib/terms";
import { TagsSchema } from "@/lib/tags";

/** Read access: the owning TEACHER, or an ASSISTANT granted this laboratory's subject — see `requireLaboratoryAccess`. */
export async function GET(request: NextRequest, { params }: { params: { labId: string } }) {
  const auth = await requireLaboratoryAccess(request, params.labId);
  if ("response" in auth) return auth.response;
  const { laboratory: lab } = auth;

  const [subject, term, clonedFrom] = await Promise.all([
    prisma.subject.findUnique({ where: { id: lab.subjectId }, select: { id: true, name: true } }),
    prisma.academicTerm.findUniqueOrThrow({ where: { id: lab.termId } }),
    lab.clonedFromId
      ? prisma.laboratory.findUnique({ where: { id: lab.clonedFromId }, select: { id: true, title: true, term: true } })
      : null,
  ]);
  const laboratory = {
    ...lab,
    subject,
    term: { id: term.id, label: termLabel(term), status: term.status },
    clonedFrom: clonedFrom ? { id: clonedFrom.id, title: clonedFrom.title, termLabel: termLabel(clonedFrom.term) } : null,
  };

  const parsed = parseLaboratory(laboratory.markdownSource);
  if (!parsed.ok) {
    // Shouldn't happen (validated at creation/update), but the row could have
    // been edited out-of-band — surface it instead of crashing the page.
    return NextResponse.json({ laboratory, parseErrors: parsed.errors });
  }

  return NextResponse.json({ laboratory, definition: parsed.laboratory, warnings: parsed.warnings });
}

const UpdateSchema = z.union([
  z.object({ markdownSource: z.string().min(1) }),
  z.object({ status: z.enum(["draft", "published", "archived"]) }),
  z.object({ tags: TagsSchema }),
]);

export async function PATCH(request: NextRequest, { params }: { params: { labId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const body = await request.json().catch(() => null);
  const parsedBody = UpdateSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const existing = await prisma.laboratory.findFirst({
    where: { id: params.labId, createdById: auth.session.userId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Laboratorio no encontrado." }, { status: 404 });
  }

  // Las etiquetas son solo para organizar el panel: no cambian la versión.
  if ("tags" in parsedBody.data) {
    const laboratory = await prisma.laboratory.update({
      where: { id: existing.id },
      data: { tags: parsedBody.data.tags },
    });
    return NextResponse.json({ laboratory });
  }

  try {
    if ("status" in parsedBody.data) {
      const laboratory = await setLaboratoryStatus(existing.id, parsedBody.data.status.toUpperCase() as LaboratoryStatus);
      return NextResponse.json({ laboratory });
    }

    const { laboratory, warnings } = await updateLaboratoryMarkdown(existing, parsedBody.data.markdownSource);
    return NextResponse.json({ laboratory, warnings });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { labId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const existing = await prisma.laboratory.findFirst({
    where: { id: params.labId, createdById: auth.session.userId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Laboratorio no encontrado." }, { status: 404 });
  }

  await prisma.laboratory.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
