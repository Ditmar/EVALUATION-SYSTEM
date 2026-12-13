import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { contentErrorResponse } from "@/lib/content/errors";
import { setArticleStatus, updateArticle } from "@/lib/content/articles";

async function findOwnArticle(articleId: string, userId: string) {
  return prisma.article.findFirst({ where: { id: articleId, authorId: userId } });
}

export async function GET(request: NextRequest, { params }: { params: { articleId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;

  const article = await findOwnArticle(params.articleId, auth.session.userId);
  if (!article) {
    return NextResponse.json({ error: "Artículo no encontrado." }, { status: 404 });
  }

  return NextResponse.json({ article });
}

const UpdateSchema = z.union([
  z.object({
    markdownSource: z.string().min(1),
    slug: z
      .string()
      .min(1)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  }),
  z.object({ status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]) }),
]);

export async function PATCH(request: NextRequest, { params }: { params: { articleId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;
  if (auth.session.role === "ASSISTANT") {
    return NextResponse.json({ error: "No tienes permiso para editar artículos." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsedBody = UpdateSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const existing = await findOwnArticle(params.articleId, auth.session.userId);
  if (!existing) {
    return NextResponse.json({ error: "Artículo no encontrado." }, { status: 404 });
  }

  try {
    const article =
      "status" in parsedBody.data
        ? await setArticleStatus(existing, parsedBody.data.status)
        : await updateArticle(existing.id, parsedBody.data.markdownSource, parsedBody.data.slug);
    return NextResponse.json({ article });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { articleId: string } }) {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth.response;
  if (auth.session.role === "ASSISTANT") {
    return NextResponse.json({ error: "No tienes permiso para eliminar artículos." }, { status: 403 });
  }

  const existing = await findOwnArticle(params.articleId, auth.session.userId);
  if (!existing) {
    return NextResponse.json({ error: "Artículo no encontrado." }, { status: 404 });
  }

  await prisma.article.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
