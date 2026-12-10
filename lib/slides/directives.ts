import { FenceTracker, type SourceChunk } from "./source";

/**
 * `{{...}}` directives — same attribute syntax as the laboratory's
 * `{{answer ...}}` placeholder (`key="value"`, may span several lines), plus
 * bare flags (`{{cards numbered}}` ≡ `numbered="true"`) and closing tags
 * (`{{/cards}}`). A directive must start a line; anything else on the line
 * after `}}` is an error.
 */

/** Directives that wrap content and need a matching `{{/name}}`. */
export const CONTAINER_DIRECTIVES = ["columns", "cards", "stats", "panel", "callout", "notes", "poll", "quiz", "open", "challenge"] as const;
/** Directives that stand alone. */
export const SELF_DIRECTIVES = ["slide", "col", "image", "spacer", "test", "leaderboard"] as const;

export type ContainerDirective = (typeof CONTAINER_DIRECTIVES)[number];
export type SelfDirective = (typeof SELF_DIRECTIVES)[number];

export type ChunkToken =
  | { kind: "text"; lines: string[]; startLine: number }
  | { kind: "open"; name: ContainerDirective; attrs: Record<string, string>; line: number; endLine: number }
  | { kind: "self"; name: SelfDirective; attrs: Record<string, string>; line: number; endLine: number }
  | { kind: "close"; name: string; line: number };

export interface DirectiveIssue {
  message: string;
  line: number;
}

const ATTRIBUTE_PAIR = /([a-zA-Z][\w-]*)\s*=\s*"([^"]*)"/g;
const BARE_FLAG = /^[a-zA-Z][\w-]*$/;

export function parseDirectiveAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of raw.matchAll(ATTRIBUTE_PAIR)) attrs[m[1]] = m[2];
  const rest = raw.replace(ATTRIBUTE_PAIR, " ").trim();
  if (rest) {
    for (const word of rest.split(/\s+/)) {
      if (BARE_FLAG.test(word) && !(word in attrs)) attrs[word] = "true";
    }
  }
  return attrs;
}

function isKnown<T extends string>(list: readonly T[], name: string): name is T {
  return (list as readonly string[]).includes(name);
}

/**
 * Splits a slide chunk into Markdown text runs and directive tokens. Lines
 * inside fenced code blocks are always text.
 */
export function tokenizeChunk(chunk: SourceChunk, issues: DirectiveIssue[]): ChunkToken[] {
  const tokens: ChunkToken[] = [];
  const fences = new FenceTracker();
  let text: { lines: string[]; startLine: number } | null = null;

  const flushText = () => {
    if (text && text.lines.length > 0) tokens.push({ kind: "text", lines: text.lines, startLine: text.startLine });
    text = null;
  };

  for (let i = 0; i < chunk.lines.length; i++) {
    const line = chunk.lines[i];
    const lineNo = chunk.startLine + i;
    const inCode = fences.feed(line);

    if (inCode || !line.trimStart().startsWith("{{")) {
      if (!text) text = { lines: [], startLine: lineNo };
      text.lines.push(line);
      continue;
    }

    flushText();

    // Gather the directive, possibly across several lines, up to the first "}}".
    let raw = line.trimStart().slice(2);
    let endIndex = i;
    while (!raw.includes("}}") && endIndex + 1 < chunk.lines.length) {
      endIndex++;
      raw += "\n" + chunk.lines[endIndex];
    }
    const closeAt = raw.indexOf("}}");
    if (closeAt === -1) {
      issues.push({ message: "Directiva {{...}} sin cerrar: falta \"}}\".", line: lineNo });
      i = endIndex;
      continue;
    }
    const inner = raw.slice(0, closeAt).trim();
    const trailing = raw.slice(closeAt + 2).trim();
    const endLine = chunk.startLine + endIndex;
    i = endIndex;

    if (trailing) {
      issues.push({ message: `Texto después de "}}" en la directiva: "${trailing.slice(0, 40)}". Cada directiva va en su propia línea.`, line: endLine });
    }

    if (inner.startsWith("/")) {
      tokens.push({ kind: "close", name: inner.slice(1).trim(), line: lineNo });
      continue;
    }

    const nameMatch = /^([a-zA-Z][\w-]*)/.exec(inner);
    const name = nameMatch?.[1] ?? "";
    const attrs = parseDirectiveAttributes(inner.slice(name.length));

    if (isKnown(CONTAINER_DIRECTIVES, name)) {
      tokens.push({ kind: "open", name, attrs, line: lineNo, endLine });
    } else if (isKnown(SELF_DIRECTIVES, name)) {
      tokens.push({ kind: "self", name, attrs, line: lineNo, endLine });
    } else {
      issues.push({
        message: `Directiva desconocida "{{${name}}}". Disponibles: ${[...SELF_DIRECTIVES, ...CONTAINER_DIRECTIVES].join(", ")}.`,
        line: lineNo,
      });
    }
  }

  flushText();
  return tokens;
}

/** Canonical attribute order when the editor rewrites a `{{slide}}` directive. */
const SLIDE_ATTR_ORDER = ["layout", "theme", "kicker", "accent", "background", "image", "side", "valign", "number"];

export function serializeDirective(name: string, attrs: Record<string, string>): string {
  const keys = Object.keys(attrs).filter((k) => attrs[k] !== undefined && attrs[k] !== "");
  keys.sort((a, b) => {
    const ia = SLIDE_ATTR_ORDER.indexOf(a);
    const ib = SLIDE_ATTR_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  const parts = keys.map((k) => `${k}="${attrs[k].replace(/"/g, "'").replace(/\n/g, " ")}"`);
  return `{{${name}${parts.length ? " " + parts.join(" ") : ""}}}`;
}
