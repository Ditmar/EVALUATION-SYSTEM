import { readFile } from "node:fs/promises";
import path from "node:path";

export const CONTENT_TYPES = ["exam", "laboratory", "presentation", "article"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

// Las mismas especificaciones que documentan cada formato, más un ejemplo
// completo: la IA aprende el formato vigente y no hay una copia que mantener.
// La imagen de Docker debe incluir lib/ y examples/.
const GUIDE_FILES: Record<ContentType, { spec: string; example?: string }> = {
  exam: { spec: "lib/validation/exam-spec.md", example: "examples/exam-sample.json" },
  laboratory: { spec: "lib/laboratory/laboratory-spec.md", example: "examples/laboratory-ide-sample.md" },
  presentation: { spec: "lib/slides/slides-spec.md", example: "examples/slides-seminario-sample.md" },
  article: { spec: "lib/blog/article-spec.md" }, // ya incluye un ejemplo completo
};

const read = (file: string) => readFile(path.join(process.cwd(), file), "utf8");

/** La especificación y, si hay, un ejemplo: cada parte va en un bloque aparte. */
export async function readGuide(type: ContentType): Promise<string[]> {
  const { spec, example } = GUIDE_FILES[type];
  const parts = [await read(spec)];
  if (example) parts.push(`Ejemplo completo:\n\n${await read(example)}`);
  return parts;
}
