import { z } from "zod";

// Etiquetas libres de exámenes y laboratorios ("Práctica", "Cultura general",
// "Sin valor académico"...). Sin Prisma: lo usan rutas y componentes cliente.

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/** Quita espacios sobrantes; "" si no queda nada. */
export function normalizeTag(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_TAG_LENGTH).trim();
}

/** Comparación sin mayúsculas ni tildes: "práctica" y "Practica" son la misma etiqueta. */
export function tagKey(tag: string): string {
  return tag.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Normaliza, descarta vacías y duplicadas (se queda con la primera forma escrita). */
export function normalizeTags(raw: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of raw) {
    const tag = normalizeTag(value);
    if (!tag || seen.has(tagKey(tag))) continue;
    seen.add(tagKey(tag));
    result.push(tag);
  }
  return result;
}

export const TagsSchema = z
  .array(z.string())
  .transform(normalizeTags)
  .refine((tags) => tags.length <= MAX_TAGS, `Máximo ${MAX_TAGS} etiquetas.`);
