-- Gestiones académicas: las inscripciones, exámenes y laboratorios pasan a
-- pertenecer a una gestión (1/2026, 2/2026...). Los datos existentes se
-- asignan a la gestión 2/2026 de su docente, que queda ABIERTA.

-- CreateEnum
CREATE TYPE "AcademicTermStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateTable
CREATE TABLE "academic_terms" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "period" INTEGER NOT NULL,
    "status" "AcademicTermStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academic_terms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "academic_terms_createdById_idx" ON "academic_terms"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "academic_terms_createdById_year_period_key" ON "academic_terms"("createdById", "year", "period");

-- AddForeignKey
ALTER TABLE "academic_terms" ADD CONSTRAINT "academic_terms_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: una gestión 2/2026 por cada docente que ya tiene materias,
-- exámenes o laboratorios.
INSERT INTO "academic_terms" ("id", "year", "period", "status", "createdById", "createdAt", "updatedAt")
SELECT 'term' || md5(owners."createdById" || clock_timestamp()::text || random()::text),
       2026, 2, 'OPEN', owners."createdById", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
    SELECT "createdById" FROM "subjects"
    UNION
    SELECT "createdById" FROM "exams"
    UNION
    SELECT "createdById" FROM "laboratories"
) AS owners;

-- AlterTable: columnas nullable primero, se rellenan y luego pasan a NOT NULL.
ALTER TABLE "enrollments" ADD COLUMN "termId" TEXT;
ALTER TABLE "exams" ADD COLUMN "clonedFromId" TEXT, ADD COLUMN "termId" TEXT;
ALTER TABLE "laboratories" ADD COLUMN "clonedFromId" TEXT, ADD COLUMN "termId" TEXT;

UPDATE "enrollments" e
SET "termId" = t."id"
FROM "subjects" s, "academic_terms" t
WHERE e."subjectId" = s."id" AND t."createdById" = s."createdById";

UPDATE "exams" x
SET "termId" = t."id"
FROM "academic_terms" t
WHERE t."createdById" = x."createdById";

UPDATE "laboratories" l
SET "termId" = t."id"
FROM "academic_terms" t
WHERE t."createdById" = l."createdById";

ALTER TABLE "enrollments" ALTER COLUMN "termId" SET NOT NULL;
ALTER TABLE "exams" ALTER COLUMN "termId" SET NOT NULL;
ALTER TABLE "laboratories" ALTER COLUMN "termId" SET NOT NULL;

-- DropIndex
DROP INDEX "enrollments_studentId_subjectId_key";

-- DropIndex
DROP INDEX "laboratories_createdById_slug_key";

-- CreateIndex
CREATE INDEX "enrollments_termId_idx" ON "enrollments"("termId");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_studentId_subjectId_termId_key" ON "enrollments"("studentId", "subjectId", "termId");

-- CreateIndex
CREATE INDEX "exams_termId_idx" ON "exams"("termId");

-- CreateIndex
CREATE INDEX "laboratories_termId_idx" ON "laboratories"("termId");

-- CreateIndex
CREATE UNIQUE INDEX "laboratories_createdById_termId_slug_key" ON "laboratories"("createdById", "termId", "slug");

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_clonedFromId_fkey" FOREIGN KEY ("clonedFromId") REFERENCES "exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratories" ADD CONSTRAINT "laboratories_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratories" ADD CONSTRAINT "laboratories_clonedFromId_fkey" FOREIGN KEY ("clonedFromId") REFERENCES "laboratories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
