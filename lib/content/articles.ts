import { Prisma, type Article, type ArticleStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseArticle } from "@/lib/blog/parse-article";
import { ContentError } from "./errors";

function articleColumns(markdownSource: string) {
  const parsed = parseArticle(markdownSource);
  if (!parsed.ok) throw new ContentError("El Markdown del artículo no es válido.", 400, parsed.errors);
  const { frontmatter, readingTimeMinutes } = parsed.article;
  return { title: frontmatter.title, excerpt: frontmatter.excerpt, tags: frontmatter.tags, markdownSource, readingTimeMinutes };
}

function rethrowSlugConflict(error: unknown, slug: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ContentError(`Ya existe un artículo con el slug "${slug}".`, 409);
  }
  throw error;
}

export async function createArticle(userId: string, markdownSource: string, slug: string): Promise<Article> {
  const columns = articleColumns(markdownSource);
  try {
    return await prisma.article.create({ data: { ...columns, slug, authorId: userId } });
  } catch (error) {
    rethrowSlugConflict(error, slug);
  }
}

export async function updateArticle(articleId: string, markdownSource: string, slug: string): Promise<Article> {
  const columns = articleColumns(markdownSource);
  try {
    return await prisma.article.update({ where: { id: articleId }, data: { ...columns, slug } });
  } catch (error) {
    rethrowSlugConflict(error, slug);
  }
}

export async function setArticleStatus(existing: Article, status: ArticleStatus): Promise<Article> {
  return prisma.article.update({
    where: { id: existing.id },
    data: {
      status,
      // Only stamped the first time it goes live — a republish after
      // unpublishing/archiving keeps its original `publishedAt`.
      publishedAt: status === "PUBLISHED" && !existing.publishedAt ? new Date() : existing.publishedAt,
    },
  });
}
