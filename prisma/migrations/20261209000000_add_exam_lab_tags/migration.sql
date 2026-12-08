-- Etiquetas libres para clasificar exámenes y laboratorios.

-- AlterTable
ALTER TABLE "exams" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "laboratories" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
