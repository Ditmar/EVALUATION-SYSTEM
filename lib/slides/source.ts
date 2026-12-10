/**
 * Line-level view of a presentation source: frontmatter block + slide chunks
 * separated by `---` lines. Shared by the parser (to know where each slide
 * starts) and by the editor's structural operations (reorder, duplicate,
 * delete, rewrite a `{{slide}}` directive) so both agree on boundaries.
 *
 * Fence-aware: a `---` or `{{...}}` line inside a ``` / ~~~ code block is
 * content, never a separator or directive.
 */

export interface SourceChunk {
  lines: string[];
  /** 1-based line (in the full source) of `lines[0]`. */
  startLine: number;
}

export interface SplitSource {
  /** Everything before the body, including both `---` fences and the trailing newline; "" if there is no frontmatter. */
  frontmatterText: string;
  /** YAML between the fences (without them); null when the document has no frontmatter. */
  yaml: string | null;
  /** True when a frontmatter block was opened but never closed. */
  unterminatedFrontmatter: boolean;
  chunks: SourceChunk[];
}

export function normalizeNewlines(source: string): string {
  return source.replace(/\r\n?/g, "\n");
}

const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})/;

/** Tracks whether a line sits inside a fenced code block; call `feed` for every line in order. */
export class FenceTracker {
  private fence: string | null = null;

  /** Returns true when `line` is code (an opening/closing fence line counts as code too). */
  feed(line: string): boolean {
    const m = FENCE_OPEN.exec(line);
    if (this.fence) {
      if (m && m[1][0] === this.fence[0] && m[1].length >= this.fence.length && line.trim() === m[1]) {
        this.fence = null;
      }
      return true;
    }
    if (m) {
      this.fence = m[1];
      return true;
    }
    return false;
  }
}

export function isSeparatorLine(line: string): boolean {
  return line.trim() === "---";
}

export function splitSource(rawSource: string): SplitSource {
  const source = normalizeNewlines(rawSource);
  const lines = source.split("\n");

  let bodyStart = 0;
  let yaml: string | null = null;
  let frontmatterText = "";
  let unterminatedFrontmatter = false;

  if (lines[0]?.trim() === "---") {
    const close = lines.findIndex((l, i) => i > 0 && (l.trim() === "---" || l.trim() === "..."));
    if (close === -1) {
      unterminatedFrontmatter = true;
      yaml = lines.slice(1).join("\n");
      bodyStart = lines.length;
    } else {
      yaml = lines.slice(1, close).join("\n");
      bodyStart = close + 1;
    }
    frontmatterText = lines.slice(0, bodyStart).join("\n") + (bodyStart < lines.length ? "\n" : "");
  }

  const chunks: SourceChunk[] = [];
  let current: SourceChunk = { lines: [], startLine: bodyStart + 1 };
  const fences = new FenceTracker();

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i];
    const inCode = fences.feed(line);
    if (!inCode && isSeparatorLine(line)) {
      chunks.push(current);
      current = { lines: [], startLine: i + 2 };
      continue;
    }
    current.lines.push(line);
  }
  chunks.push(current);

  return { frontmatterText, yaml, unterminatedFrontmatter, chunks };
}

/**
 * Removes every `{{notes}} … {{/notes}}` block. Used before sending a
 * published presentation to anonymous viewers: speaker notes are for the
 * author only, and the whole Markdown reaches the browser.
 */
export function stripSpeakerNotes(rawSource: string): string {
  const lines = normalizeNewlines(rawSource).split("\n");
  const out: string[] = [];
  const fences = new FenceTracker();
  let inNotes = false;
  for (const line of lines) {
    const inCode = fences.feed(line);
    const trimmed = line.trim();
    if (!inCode && !inNotes && /^\{\{\s*notes\s*\}\}$/.test(trimmed)) {
      inNotes = true;
      continue;
    }
    if (inNotes) {
      if (!inCode && /^\{\{\s*\/\s*notes\s*\}\}$/.test(trimmed)) inNotes = false;
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

/**
 * Removes what students must never see from a presentation's Markdown before
 * it reaches an anonymous browser: the correct options of every `{{quiz}}`
 * (`- [x]` becomes `- [ ]`) and every `{{test ...}}` of a `{{challenge}}`
 * (inputs and expected outputs). Speaker notes are removed separately by
 * `stripSpeakerNotes`.
 */
export function stripInteractiveSecrets(rawSource: string): string {
  const lines = normalizeNewlines(rawSource).split("\n");
  const out: string[] = [];
  const fences = new FenceTracker();
  let inQuiz = false;
  let inTest = false;
  for (const line of lines) {
    if (inTest) {
      if (line.includes("}}")) inTest = false;
      continue;
    }
    const inCode = fences.feed(line);
    const trimmed = line.trim();
    if (!inCode) {
      if (/^\{\{\s*test\b/.test(trimmed)) {
        if (!trimmed.includes("}}")) inTest = true;
        continue;
      }
      if (/^\{\{\s*quiz\b/.test(trimmed)) inQuiz = true;
      else if (/^\{\{\s*\/\s*quiz\s*\}\}$/.test(trimmed)) inQuiz = false;
      else if (inQuiz) {
        out.push(line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[[xX]\]/, "$1[ ]"));
        continue;
      }
    }
    out.push(line);
  }
  return out.join("\n");
}

export function isBlankChunk(chunk: SourceChunk): boolean {
  return chunk.lines.every((l) => !l.trim());
}

/** The chunks that become slides — blank ones (e.g. a trailing `---`) are skipped. */
export function slideChunks(split: SplitSource): SourceChunk[] {
  return split.chunks.filter((c) => !isBlankChunk(c));
}
