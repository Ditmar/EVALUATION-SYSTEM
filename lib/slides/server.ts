import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { slugify } from "@/lib/blog/slugify";
import { formatParseError, parsePresentation } from "./parse-presentation";

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_PRESENTATION_CHARS = 500_000;

/** Columns copied out of the Markdown on every save, so lists never need to re-parse. */
export function derivePresentationFields(markdownSource: string) {
  const { deck, errors } = parsePresentation(markdownSource);
  return {
    fields: {
      title: deck.frontmatter.title.slice(0, 200),
      description: deck.frontmatter.subtitle?.slice(0, 500) ?? null,
      tags: deck.frontmatter.tags,
      slideCount: deck.slides.length,
    },
    errors: errors.map(formatParseError),
  };
}

/** `base`, or `base-xxxx` if taken — for new presentations and duplicates. */
export async function uniqueSlug(title: string): Promise<string> {
  const base = (slugify(title) || "presentacion").slice(0, 60).replace(/-+$/, "");
  if (!(await prisma.presentation.findUnique({ where: { slug: base }, select: { id: true } }))) return base;
  for (let i = 0; i < 5; i++) {
    const candidate = `${base}-${randomBytes(2).toString("hex")}`;
    if (!(await prisma.presentation.findUnique({ where: { slug: candidate }, select: { id: true } }))) return candidate;
  }
  return `${base}-${randomBytes(6).toString("hex")}`;
}

export async function findOwnPresentation(id: string, userId: string) {
  return prisma.presentation.findFirst({ where: { id, authorId: userId } });
}
