import matter from "gray-matter";
import { serializeDirective } from "./directives";
import { normalizeNewlines, slideChunks, splitSource } from "./source";
import type { Slide } from "./types";

/**
 * Structural edits the visual editor makes on the Markdown source. The
 * source stays the single source of truth: every operation returns new
 * Markdown text, which the editor then re-parses.
 */

function trimBlankEdges(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  return lines.slice(start, end);
}

/** Splits a source into its frontmatter text and one trimmed text per slide. */
export function getSlideTexts(source: string): { frontmatterText: string; slides: string[] } {
  const split = splitSource(source);
  return {
    frontmatterText: split.frontmatterText,
    slides: slideChunks(split).map((c) => trimBlankEdges(c.lines).join("\n")),
  };
}

/** Rebuilds a normalized source: frontmatter, blank line, slides separated by `\n\n---\n\n`. */
export function joinSlideTexts(frontmatterText: string, slides: string[]): string {
  const front = frontmatterText ? (frontmatterText.endsWith("\n") ? frontmatterText : frontmatterText + "\n") + "\n" : "";
  return front + slides.join("\n\n---\n\n") + "\n";
}

export function moveSlide(source: string, from: number, to: number): string {
  const { frontmatterText, slides } = getSlideTexts(source);
  if (from < 0 || from >= slides.length || to < 0 || to >= slides.length || from === to) return source;
  const [moved] = slides.splice(from, 1);
  slides.splice(to, 0, moved);
  return joinSlideTexts(frontmatterText, slides);
}

export function duplicateSlide(source: string, index: number): string {
  const { frontmatterText, slides } = getSlideTexts(source);
  if (index < 0 || index >= slides.length) return source;
  slides.splice(index + 1, 0, slides[index]);
  return joinSlideTexts(frontmatterText, slides);
}

export function deleteSlide(source: string, index: number): string {
  const { frontmatterText, slides } = getSlideTexts(source);
  if (index < 0 || index >= slides.length) return source;
  slides.splice(index, 1);
  return joinSlideTexts(frontmatterText, slides);
}

/** Inserts `text` as a new slide after `index` (-1 = at the start). Returns the new source and the new slide's index. */
export function insertSlide(source: string, index: number, text: string): { source: string; index: number } {
  const { frontmatterText, slides } = getSlideTexts(source);
  const at = Math.max(0, Math.min(slides.length, index + 1));
  slides.splice(at, 0, trimBlankEdges(normalizeNewlines(text).split("\n")).join("\n"));
  return { source: joinSlideTexts(frontmatterText, slides), index: at };
}

/**
 * Rewrites (or adds, or removes when `attrs` is empty) the `{{slide ...}}`
 * directive of one slide, touching only those lines so the rest of the
 * document — and the cursor position in other slides — stays as it was.
 */
export function setSlideAttributes(source: string, slide: Pick<Slide, "startLine" | "endLine" | "directiveLines">, attrs: Record<string, string>): string {
  const lines = normalizeNewlines(source).split("\n");
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v.trim() !== "") clean[k] = v.trim();
  const directive = Object.keys(clean).length ? serializeDirective("slide", clean) : null;

  if (slide.directiveLines) {
    const from = slide.directiveLines.from - 1;
    const count = slide.directiveLines.to - slide.directiveLines.from + 1;
    if (directive) lines.splice(from, count, directive);
    else lines.splice(from, count);
    return lines.join("\n");
  }

  if (!directive) return source;
  // Insert before the first non-blank line of the slide.
  let at = slide.startLine - 1;
  while (at < lines.length && at < slide.endLine - 1 && !lines[at].trim()) at++;
  lines.splice(at, 0, directive);
  return lines.join("\n");
}

/** Index of the slide that contains 1-based `line`, or the closest previous one. */
export function slideIndexAtLine(slides: Pick<Slide, "startLine">[], line: number): number {
  let found = 0;
  for (let i = 0; i < slides.length; i++) {
    if (slides[i].startLine <= line) found = i;
    else break;
  }
  return found;
}

/**
 * Replaces the frontmatter with `data` merged over the current keys (unknown
 * keys are kept; `null`/"" removes a key). YAML comments are not preserved.
 */
const NL = String.fromCharCode(10);

export function setFrontmatter(source: string, data: Record<string, unknown>): string {
  const split = splitSource(source);
  let current: Record<string, unknown> = {};
  if (split.yaml !== null) {
    try {
      current = matter(["---", split.yaml, "---", ""].join(NL)).data as Record<string, unknown>;
    } catch {
      current = {};
    }
  }
  const merged: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(data)) {
    if (v === null || v === undefined || v === "") delete merged[k];
    else merged[k] = v;
  }
  const yamlBlock = matter.stringify("", merged).trimEnd() + NL;
  const body = normalizeNewlines(source).slice(split.frontmatterText.length);
  return yamlBlock + (body.startsWith(NL) ? body : NL + body);
}

/** Smallest single replacement turning `prev` into `next` — keeps the editor's cursor and undo history meaningful. */
export function minimalChange(prev: string, next: string): { from: number; to: number; insert: string } | null {
  if (prev === next) return null;
  let start = 0;
  const max = Math.min(prev.length, next.length);
  while (start < max && prev.charCodeAt(start) === next.charCodeAt(start)) start++;
  let endPrev = prev.length;
  let endNext = next.length;
  while (endPrev > start && endNext > start && prev.charCodeAt(endPrev - 1) === next.charCodeAt(endNext - 1)) {
    endPrev--;
    endNext--;
  }
  return { from: start, to: endPrev, insert: next.slice(start, endNext) };
}
