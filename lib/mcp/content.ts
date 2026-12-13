import { prisma } from "@/lib/db";
import { parseArticle } from "@/lib/blog/parse-article";
import { slugify } from "@/lib/blog/slugify";
import { createArticle, setArticleStatus, updateArticle } from "@/lib/content/articles";
import { ContentError, assertNotModified, issueLines } from "@/lib/content/errors";
import { createExam, examPublicationData, examToImport, parseExamImport, replaceExam } from "@/lib/content/exams";
import { createLaboratory, laboratorySummary, setLaboratoryStatus, updateLaboratoryMarkdown } from "@/lib/content/laboratories";
import { createPresentation, updatePresentation } from "@/lib/content/presentations";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import { cloneExam, cloneLaboratory } from "@/lib/reuse";
import { MAX_PRESENTATION_CHARS, SLUG_PATTERN, derivePresentationFields } from "@/lib/slides/server";
import { TagsSchema } from "@/lib/tags";
import { compareTermsDesc, pickDefaultTerm, termLabel } from "@/lib/terms";
import { findOwnedTerm } from "@/lib/terms-server";
import { appUrl } from "./config";
import type { ContentType } from "./guides";
import type { McpPrincipal } from "./tokens";

// Lo que hacen las herramientas del conector. Toda consulta filtra por el
// docente dueño del token, y nada de aquí lee estudiantes, entregas ni notas
// (la revisión de entregas está en review.ts, con su propio permiso).

export type MarkdownType = Exclude<ContentType, "exam">;

const NOT_FOUND: Record<ContentType, string> = {
  exam: "Examen no encontrado.",
  laboratory: "Laboratorio no encontrado.",
  presentation: "Presentación no encontrada.",
  article: "Artículo no encontrado.",
};

const PANEL_PATH: Record<ContentType, string> = {
  exam: "/admin/exams/",
  laboratory: "/admin/laboratories/",
  presentation: "/admin/slides/",
  article: "/admin/articles/",
};

const panelUrl = (type: ContentType, id: string) => `${appUrl()}${PANEL_PATH[type]}${id}`;

async function findOwn<T>(type: ContentType, query: Promise<T | null>): Promise<T> {
  const found = await query;
  if (!found) throw new ContentError(NOT_FOUND[type], 404);
  return found;
}

const ownExam = (userId: string, id: string) =>
  findOwn("exam", prisma.exam.findFirst({ where: { id, createdById: userId }, include: { questions: true, term: true, subjectRef: true } }));
const ownLaboratory = (userId: string, id: string) =>
  findOwn("laboratory", prisma.laboratory.findFirst({ where: { id, createdById: userId }, include: { subject: true, term: true } }));
const ownPresentation = (userId: string, id: string) =>
  findOwn("presentation", prisma.presentation.findFirst({ where: { id, authorId: userId } }));
const ownArticle = (userId: string, id: string) =>
  findOwn("article", prisma.article.findFirst({ where: { id, authorId: userId } }));

/** La gestión indicada o la abierta más reciente; siempre abierta. */
async function resolveTerm(userId: string, termId: string | undefined) {
  if (termId) return findOwnedTerm(userId, termId, { requireOpen: true });
  const term = pickDefaultTerm(await prisma.academicTerm.findMany({ where: { createdById: userId, status: "OPEN" } }));
  if (!term) throw new ContentError("No hay ninguna gestión abierta. El docente debe abrir una en el panel, en Gestiones.", 409);
  return term;
}

function parseTags(tags: string[] | undefined): string[] | undefined {
  if (tags === undefined) return undefined;
  const parsed = TagsSchema.safeParse(tags);
  if (!parsed.success) throw new ContentError(parsed.error.issues[0].message, 400);
  return parsed.data;
}

function parseArticleOrThrow(markdown: string) {
  const parsed = parseArticle(markdown);
  if (!parsed.ok) throw new ContentError("El Markdown del artículo no es válido.", 400, parsed.errors);
  return parsed.article;
}

// --- Lectura ----------------------------------------------------------------

export async function teachingContext({ userId }: McpPrincipal) {
  const [subjects, terms, exams, laboratories] = await Promise.all([
    prisma.subject.findMany({ where: { createdById: userId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.academicTerm.findMany({ where: { createdById: userId } }),
    prisma.exam.findMany({ where: { createdById: userId }, select: { tags: true } }),
    prisma.laboratory.findMany({ where: { createdById: userId }, select: { tags: true } }),
  ]);
  const defaultTerm = pickDefaultTerm(terms.filter((t) => t.status === "OPEN"));
  return {
    subjects,
    terms: terms
      .sort(compareTermsDesc)
      .map((t) => ({ id: t.id, label: termLabel(t), status: t.status, is_default: t.id === defaultTerm?.id })),
    tags: [...new Set([...exams, ...laboratories].flatMap((row) => row.tags))].sort((a, b) => a.localeCompare(b, "es")),
    ...(subjects.length === 0 ? { note: "El docente todavía no creó materias: debe hacerlo en el panel, en Materias." } : {}),
  };
}

const LIST_LIMIT = 50;

export async function listContent(
  { userId }: McpPrincipal,
  type: ContentType,
  filter: { query?: string; subject_id?: string; term_id?: string }
) {
  const title = filter.query ? { title: { contains: filter.query, mode: "insensitive" as const } } : {};
  const placement = {
    ...(filter.subject_id ? { subjectId: filter.subject_id } : {}),
    ...(filter.term_id ? { termId: filter.term_id } : {}),
  };
  // Una fila de más, para saber si la lista quedó cortada.
  const page = { orderBy: { updatedAt: "desc" as const }, take: LIST_LIMIT + 1 };

  let items: Array<{ id: string } & Record<string, unknown>>;
  switch (type) {
    case "exam":
      items = (
        await prisma.exam.findMany({
          where: { createdById: userId, ...title, ...placement },
          ...page,
          include: { subjectRef: true, term: true, _count: { select: { questions: true } } },
        })
      ).map((e) => ({
        id: e.id,
        title: e.title,
        published: e.isPublished,
        subject: e.subjectRef?.name ?? e.subject,
        term: termLabel(e.term),
        questions: e._count.questions,
        tags: e.tags,
        updated_at: e.updatedAt,
      }));
      break;
    case "laboratory":
      items = (
        await prisma.laboratory.findMany({
          where: { createdById: userId, ...title, ...placement },
          ...page,
          include: { subject: true, term: true },
        })
      ).map((l) => ({
        id: l.id,
        title: l.title,
        status: l.status,
        subject: l.subject.name,
        term: termLabel(l.term),
        total_points: l.totalPoints,
        tags: l.tags,
        updated_at: l.updatedAt,
      }));
      break;
    case "presentation":
      items = (await prisma.presentation.findMany({ where: { authorId: userId, ...title }, ...page })).map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        slides: p.slideCount,
        tags: p.tags,
        updated_at: p.updatedAt,
      }));
      break;
    case "article":
      items = (await prisma.article.findMany({ where: { authorId: userId, ...title }, ...page })).map((a) => ({
        id: a.id,
        title: a.title,
        status: a.status,
        slug: a.slug,
        tags: a.tags,
        updated_at: a.updatedAt,
      }));
      break;
  }

  return {
    items: items.slice(0, LIST_LIMIT),
    ...(items.length > LIST_LIMIT ? { note: `Solo se muestran los ${LIST_LIMIT} más recientes; afina la búsqueda con query.` } : {}),
  };
}

/** Un laboratorio, presentación o artículo del docente, con lo que cada tipo tiene de propio en `details`. */
async function ownMarkdown(userId: string, type: MarkdownType, id: string) {
  switch (type) {
    case "laboratory": {
      const { subject, term, ...row } = await ownLaboratory(userId, id);
      return { ...row, details: { subject: subject.name, term: termLabel(term), tags: row.tags } };
    }
    case "presentation":
      return { ...(await ownPresentation(userId, id)), details: {} };
    case "article": {
      const row = await ownArticle(userId, id);
      return { ...row, details: { slug: row.slug } };
    }
  }
}

/** Los datos de un contenido y, aparte, su fuente: el JSON del examen o el Markdown. */
export async function getContent({ userId }: McpPrincipal, type: ContentType, id: string) {
  if (type === "exam") {
    const exam = await ownExam(userId, id);
    return {
      info: {
        id,
        published: exam.isPublished,
        access_mode: exam.accessMode,
        subject: exam.subjectRef?.name ?? exam.subject,
        term: termLabel(exam.term),
        tags: exam.tags,
        updated_at: exam.updatedAt,
        url: panelUrl(type, id),
      },
      source: JSON.stringify(examToImport(exam), null, 2),
    };
  }
  const row = await ownMarkdown(userId, type, id);
  return {
    info: { id, title: row.title, status: row.status, ...row.details, updated_at: row.updatedAt, url: panelUrl(type, id) },
    source: row.markdownSource,
  };
}

/** Comprueba un contenido sin guardarlo. */
export function validateContent(type: ContentType, input: { exam?: unknown; markdown?: string }) {
  if (type === "exam") {
    if (input.exam === undefined) throw new ContentError('Para validar un examen envía el campo "exam".', 400);
    const exam = parseExamImport(input.exam);
    return { valid: true, questions: exam.questions.length, total_points: exam.questions.reduce((sum, q) => sum + q.points, 0) };
  }

  if (!input.markdown) throw new ContentError('Envía el contenido en el campo "markdown".', 400);
  switch (type) {
    case "laboratory": {
      const parsed = parseLaboratory(input.markdown);
      if (!parsed.ok) throw new ContentError("El Markdown del laboratorio no es válido.", 400, parsed.errors);
      return { valid: true, ...laboratorySummary(parsed.laboratory), warnings: issueLines(parsed.warnings) };
    }
    case "presentation": {
      const { fields, errors } = derivePresentationFields(input.markdown);
      if (errors.length > 0) throw new ContentError("La presentación tiene errores.", 400, errors);
      return { valid: true, slides: fields.slideCount };
    }
    case "article":
      return { valid: true, reading_time_minutes: parseArticleOrThrow(input.markdown).readingTimeMinutes };
  }
}

export async function listImages({ userId }: McpPrincipal, query: string | undefined) {
  const contains = { contains: query, mode: "insensitive" as const };
  const assets = await prisma.mediaAsset.findMany({
    where: { ownerId: userId, ...(query ? { OR: [{ name: contains }, { alt: contains }] } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return { images: assets.map((a) => ({ reference: `asset:${a.id}`, name: a.name, alt: a.alt, width: a.width, height: a.height })) };
}

// --- Escritura ----------------------------------------------------------------

const saved = (type: ContentType, row: { id: string; updatedAt: Date }) => ({
  id: row.id,
  updated_at: row.updatedAt,
  url: panelUrl(type, row.id),
});

export async function createExamDraft(
  { userId }: McpPrincipal,
  input: { exam: unknown; subject_id: string; term_id?: string; access_mode: "OPEN" | "REGISTERED"; tags?: string[] }
) {
  const exam = parseExamImport(input.exam);
  const tags = parseTags(input.tags);
  const term = await resolveTerm(userId, input.term_id);
  const row = await createExam(userId, exam, { subjectId: input.subject_id, term, accessMode: input.access_mode, tags });
  return { ...saved("exam", row), published: false, term: termLabel(term), questions: row.questions.length };
}

export async function updateExamDraft({ userId }: McpPrincipal, input: { id: string; exam: unknown; expected_updated_at: string }) {
  return saved("exam", await replaceExam(userId, input.id, parseExamImport(input.exam), input.expected_updated_at));
}

export async function createLaboratoryDraft(
  { userId }: McpPrincipal,
  input: { markdown: string; subject_id: string; term_id?: string; tags?: string[] }
) {
  const tags = parseTags(input.tags);
  const term = await resolveTerm(userId, input.term_id);
  const { laboratory, summary, warnings } = await createLaboratory(userId, {
    markdownSource: input.markdown,
    subjectId: input.subject_id,
    term,
    tags,
    asDraft: true,
  });
  return { ...saved("laboratory", laboratory), status: laboratory.status, term: termLabel(term), ...summary, warnings: issueLines(warnings) };
}

function assertPresentationSize(markdown: string) {
  if (markdown.length > MAX_PRESENTATION_CHARS) throw new ContentError("La presentación es demasiado grande.", 400);
}

export async function createPresentationDraft({ userId }: McpPrincipal, input: { markdown: string }) {
  assertPresentationSize(input.markdown);
  const { presentation, warnings } = await createPresentation(userId, input.markdown);
  return {
    ...saved("presentation", presentation),
    status: presentation.status,
    slides: presentation.slideCount,
    errors_to_fix: warnings,
  };
}

export async function createArticleDraft({ userId }: McpPrincipal, input: { markdown: string; slug?: string }) {
  const slug = input.slug ?? slugify(parseArticleOrThrow(input.markdown).frontmatter.title);
  if (!SLUG_PATTERN.test(slug)) throw new ContentError("Indica un slug: solo minúsculas, números y guiones.", 400);
  const article = await createArticle(userId, input.markdown, slug);
  return { ...saved("article", article), status: article.status, slug: article.slug };
}

/**
 * Guarda el Markdown que `transform` calcula a partir del actual: entero, o
 * con ediciones puntuales.
 */
export async function updateMarkdown(
  principal: McpPrincipal,
  type: MarkdownType,
  id: string,
  transform: (current: string) => string,
  expectedUpdatedAt?: string
) {
  const current = await ownMarkdown(principal.userId, type, id);
  // Lo publicado ya lo ven los estudiantes: tocarlo exige el permiso de publicar, no solo el de escribir.
  if (current.status === "PUBLISHED" && !principal.scopes.includes("content:publish")) {
    throw new ContentError(
      "Este contenido está publicado y la conexión solo permite modificar borradores. El docente puede despublicarlo en el panel, o volver a conectar la IA con el permiso de publicar.",
      403
    );
  }
  assertNotModified(current.updatedAt, expectedUpdatedAt, "El contenido cambió desde que lo leíste. Vuelve a leerlo con get_content antes de guardar.");
  const markdown = transform(current.markdownSource);

  switch (type) {
    case "laboratory": {
      const existing = await ownLaboratory(principal.userId, id);
      const { laboratory, summary, warnings } = await updateLaboratoryMarkdown(existing, markdown);
      return { ...saved(type, laboratory), status: laboratory.status, ...summary, warnings: issueLines(warnings) };
    }
    case "presentation": {
      assertPresentationSize(markdown);
      const existing = await ownPresentation(principal.userId, id);
      const { presentation, warnings } = await updatePresentation(existing, { markdownSource: markdown });
      return { ...saved(type, presentation), status: presentation.status, slides: presentation.slideCount, errors_to_fix: warnings };
    }
    case "article": {
      const { slug } = await ownArticle(principal.userId, id);
      const article = await updateArticle(id, markdown, slug);
      return { ...saved(type, article), status: article.status };
    }
  }
}

/** Copia un examen o laboratorio a una gestión abierta, como borrador. */
export async function reuseContent(
  { userId }: McpPrincipal,
  input: { type: "exam" | "laboratory"; id: string; term_id?: string; subject_id?: string }
) {
  const term = await resolveTerm(userId, input.term_id);
  const target = { ownerId: userId, term, subjectId: input.subject_id };
  const row = input.type === "exam" ? await cloneExam(input.id, target) : await cloneLaboratory(input.id, target);
  return { ...saved(input.type, row), published: false, term: termLabel(term) };
}

// --- Publicación --------------------------------------------------------------

export async function setPublished({ userId }: McpPrincipal, type: ContentType, id: string, published: boolean) {
  const origin = appUrl();
  switch (type) {
    case "exam": {
      const existing = await ownExam(userId, id);
      const exam = await prisma.exam.update({ where: { id }, data: examPublicationData(existing, published) });
      return { ...saved(type, exam), published, ...(published ? { student_url: `${origin}/exam/${exam.publicToken}` } : {}) };
    }
    case "laboratory": {
      await ownLaboratory(userId, id);
      return { ...saved(type, await setLaboratoryStatus(id, published ? "PUBLISHED" : "DRAFT")), published };
    }
    case "presentation": {
      const existing = await ownPresentation(userId, id);
      const { presentation } = await updatePresentation(existing, { status: published ? "PUBLISHED" : "DRAFT" });
      return { ...saved(type, presentation), published, ...(published ? { public_url: `${origin}/slides/${presentation.slug}` } : {}) };
    }
    case "article": {
      const article = await setArticleStatus(await ownArticle(userId, id), published ? "PUBLISHED" : "DRAFT");
      return { ...saved(type, article), published, ...(published ? { public_url: `${origin}/home/${article.slug}` } : {}) };
    }
  }
}
