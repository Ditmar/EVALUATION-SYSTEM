import { Prisma, type AcademicTerm, type Laboratory, type LaboratoryStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import { resolveLaboratoryRepositorySnapshots, syncLaboratoryRepositories } from "@/lib/laboratory/repository-sync";
import type { LaboratoryDefinition } from "@/lib/laboratory/types";
import { termLabel } from "@/lib/terms";
import { ContentError } from "./errors";

function parseOrThrow(markdownSource: string) {
  const parsed = parseLaboratory(markdownSource);
  if (!parsed.ok) throw new ContentError("El Markdown del laboratorio no es válido.", 400, parsed.errors);
  return parsed;
}

const sumPoints = (lab: LaboratoryDefinition) => lab.questions.reduce((sum, q) => sum + q.points, 0);

export function laboratorySummary(lab: LaboratoryDefinition) {
  const count = (evaluator: string) => lab.questions.filter((q) => q.evaluator === evaluator).length;
  return {
    questionCount: lab.questions.length,
    totalPoints: sumPoints(lab),
    automaticCount: count("automatic"),
    manualCount: count("manual"),
    aiCount: count("ai"),
  };
}

async function freezeRepositories(laboratoryId: string, done: string) {
  try {
    await resolveLaboratoryRepositorySnapshots(laboratoryId);
  } catch (error) {
    throw new ContentError(`El laboratorio se ${done}, pero no se pudo congelar el repositorio base: ${(error as Error).message}`, 502);
  }
}

/**
 * Crea un laboratorio en una gestión abierta del docente (ya comprobada por
 * quien llama). `asDraft` ignora el `status` del frontmatter.
 */
export async function createLaboratory(
  userId: string,
  input: { markdownSource: string; subjectId: string; term: AcademicTerm; asDraft?: boolean; tags?: string[] }
) {
  const parsed = parseOrThrow(input.markdownSource);
  const { metadata, repositories } = parsed.laboratory;

  const subject = await prisma.subject.findFirst({ where: { id: input.subjectId, createdById: userId } });
  if (!subject) throw new ContentError("Materia no encontrada.", 404);

  let laboratory: Laboratory;
  try {
    laboratory = await prisma.laboratory.create({
      data: {
        slug: metadata.id,
        title: metadata.title,
        markdownSource: input.markdownSource,
        version: metadata.version,
        totalPoints: sumPoints(parsed.laboratory),
        durationMinutes: metadata.duration,
        status: input.asDraft ? "DRAFT" : (metadata.status.toUpperCase() as LaboratoryStatus),
        tags: input.tags ?? [],
        subjectId: subject.id,
        termId: input.term.id,
        createdById: userId,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ContentError(
        `Ya existe un laboratorio con id "${metadata.id}" en la gestión ${termLabel(input.term)}. Cambia el "id" del frontmatter.`,
        409
      );
    }
    throw error;
  }

  await syncLaboratoryRepositories(laboratory.id, repositories);
  if (laboratory.status === "PUBLISHED") await freezeRepositories(laboratory.id, "guardó");

  return { laboratory, summary: laboratorySummary(parsed.laboratory), warnings: parsed.warnings };
}

/** Guarda una nueva versión del Markdown. El `id` del frontmatter no puede cambiar. */
export async function updateLaboratoryMarkdown(existing: Laboratory, markdownSource: string) {
  const parsed = parseOrThrow(markdownSource);
  const { metadata, repositories } = parsed.laboratory;

  if (metadata.id !== existing.slug) {
    throw new ContentError(
      `El "id" del frontmatter no puede cambiar ("${existing.slug}" → "${metadata.id}"). Crea un nuevo laboratorio si necesitas otro id.`,
      400
    );
  }

  const laboratory = await prisma.laboratory.update({
    where: { id: existing.id },
    data: {
      markdownSource,
      title: metadata.title,
      version: existing.version + 1,
      totalPoints: sumPoints(parsed.laboratory),
      durationMinutes: metadata.duration,
    },
  });

  // Keeps LaboratoryRepository rows in sync with the markdown's current
  // {{repository}} blocks — nulls a resource's frozen `commitSha` if its
  // url/branch just changed, even on an already-published lab, forcing an
  // explicit republish before new GitHub submissions can be accepted against it.
  await syncLaboratoryRepositories(laboratory.id, repositories);

  return { laboratory, summary: laboratorySummary(parsed.laboratory), warnings: parsed.warnings };
}

export async function setLaboratoryStatus(laboratoryId: string, status: LaboratoryStatus) {
  const laboratory = await prisma.laboratory.update({ where: { id: laboratoryId }, data: { status } });
  // Every (re-)publish is a fresh reproducibility checkpoint — the base
  // repository's HEAD is re-resolved even if `{{repository}}` itself
  // didn't change, so grading stays stable even if the branch moves later.
  if (status === "PUBLISHED") await freezeRepositories(laboratory.id, "publicó");
  return laboratory;
}
