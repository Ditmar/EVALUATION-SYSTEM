import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { tagKey } from "@/lib/tags";

/** Etiquetas que el docente ya usó en exámenes o laboratorios (para sugerirlas al etiquetar). */
export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const where = { createdById: auth.session.userId };
  const [exams, labs] = await Promise.all([
    prisma.exam.findMany({ where, select: { tags: true } }),
    prisma.laboratory.findMany({ where, select: { tags: true } }),
  ]);

  const counts = new Map<string, { tag: string; count: number }>();
  for (const { tags } of [...exams, ...labs]) {
    for (const tag of tags) {
      const entry = counts.get(tagKey(tag));
      if (entry) entry.count++;
      else counts.set(tagKey(tag), { tag, count: 1 });
    }
  }

  return NextResponse.json({
    tags: [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "es")).map((e) => e.tag),
  });
}
