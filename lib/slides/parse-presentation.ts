import matter from "gray-matter";
import { normalizeTags } from "@/lib/tags";
import { tokenizeChunk, type ChunkToken, type ContainerDirective, type DirectiveIssue, type SelfDirective } from "./directives";
import { parseMarkdownBlocks, plainText, type MdConvertIssue } from "./mdast";
import { normalizeIdeConfig } from "@/lib/code-runner/ide-config";
import { normalizeIdeLanguage } from "@/lib/code-runner/languages";
import { slideChunks, splitSource, type SourceChunk } from "./source";
import {
  ACCENT_COLORS,
  CALLOUT_TONES,
  PANEL_TONES,
  SLIDE_ASPECTS,
  SLIDE_LAYOUTS,
  SLIDE_THEMES,
  type AccentColor,
  type ActivityDef,
  type CalloutTone,
  type ChallengeTest,
  type CardItem,
  type MdNode,
  type PanelTone,
  type PresentationFrontmatter,
  type PresentationParseError,
  type PresentationParseResult,
  type Slide,
  type SlideAspect,
  type SlideBlock,
  type SlideLayout,
  type SlideTheme,
  type StatItem,
  type VerticalAlign,
} from "./types";

/** Default color rotation for cards, stats and eyebrow labels when the author doesn't pick colors. */
export const ACCENT_CYCLE: AccentColor[] = ["blue", "purple", "green", "orange", "cyan", "pink"];

const DEFAULT_FRONTMATTER: PresentationFrontmatter = {
  title: "Sin título",
  subtitle: null,
  author: null,
  date: null,
  header: null,
  footer: null,
  theme: "light",
  accent: "cyan",
  aspect: "16:9",
  numbering: true,
  tags: [],
};

// ---------------------------------------------------------------------------
// Frontmatter
// ---------------------------------------------------------------------------

function optionalString(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

function oneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

/**
 * YAML 1.1 (js-yaml, used by gray-matter) reads an unquoted `16:9` as the
 * base-60 integer 969 — map those back so `aspect: 16:9` works quoted or not.
 */
function aspectFromYaml(value: unknown): string {
  if (typeof value === "number") {
    for (const key of Object.keys(SLIDE_ASPECTS)) {
      const [a, b] = key.split(":").map(Number);
      if (a * 60 + b === value) return key;
    }
  }
  return String(value).trim();
}

function parseFrontmatter(yaml: string | null, errors: PresentationParseError[]): PresentationFrontmatter {
  if (yaml === null) {
    errors.push({ message: 'La presentación debe empezar con un frontmatter (--- title: ... ---).', line: 1 });
    return { ...DEFAULT_FRONTMATTER };
  }

  let data: Record<string, unknown> = {};
  try {
    data = matter(`---\n${yaml}\n---\n`).data as Record<string, unknown>;
  } catch (error) {
    errors.push({ message: `Frontmatter YAML inválido: ${(error as Error).message.split("\n")[0]}`, line: 1 });
    return { ...DEFAULT_FRONTMATTER };
  }

  const fm: PresentationFrontmatter = { ...DEFAULT_FRONTMATTER };

  const title = optionalString(data.title);
  if (!title) errors.push({ message: 'El frontmatter debe definir "title".', line: 1 });
  else fm.title = title;

  fm.subtitle = optionalString(data.subtitle);
  fm.author = optionalString(data.author);
  fm.date = optionalString(data.date);
  fm.header = optionalString(data.header);
  fm.footer = optionalString(data.footer);

  if (data.theme !== undefined) {
    const theme = String(data.theme).trim();
    if (oneOf(SLIDE_THEMES, theme)) fm.theme = theme;
    else errors.push({ message: `"theme" inválido: "${theme}". Usa: ${SLIDE_THEMES.join(", ")}.`, line: 1 });
  }

  if (data.accent !== undefined) {
    const accent = String(data.accent).trim();
    if (oneOf(ACCENT_COLORS, accent)) fm.accent = accent;
    else errors.push({ message: `"accent" inválido: "${accent}". Usa: ${ACCENT_COLORS.join(", ")}.`, line: 1 });
  }

  if (data.aspect !== undefined) {
    const aspect = aspectFromYaml(data.aspect);
    if (aspect in SLIDE_ASPECTS) fm.aspect = aspect as SlideAspect;
    else errors.push({ message: `"aspect" inválido: "${aspect}". Usa: ${Object.keys(SLIDE_ASPECTS).join(", ")}.`, line: 1 });
  }

  if (data.numbering !== undefined) fm.numbering = data.numbering !== false && String(data.numbering) !== "false";

  if (data.tags !== undefined) {
    if (Array.isArray(data.tags) && data.tags.every((t) => typeof t === "string")) {
      fm.tags = normalizeTags(data.tags as string[]);
    } else {
      errors.push({ message: '"tags" debe ser una lista de strings, ej. tags: [arquitectura, apis].', line: 1 });
    }
  }

  return fm;
}

// ---------------------------------------------------------------------------
// Directive tree
// ---------------------------------------------------------------------------

type TreeNode =
  | { kind: "text"; text: string; startLine: number }
  | { kind: "self"; name: SelfDirective; attrs: Record<string, string>; line: number; endLine: number }
  | { kind: "container"; name: ContainerDirective; attrs: Record<string, string>; line: number; children: TreeNode[] };

function buildTree(tokens: ChunkToken[], issues: DirectiveIssue[]): TreeNode[] {
  const root: TreeNode[] = [];
  const stack: Array<Extract<TreeNode, { kind: "container" }>> = [];
  const target = () => (stack.length ? stack[stack.length - 1].children : root);

  for (const token of tokens) {
    if (token.kind === "text") {
      target().push({ kind: "text", text: token.lines.join("\n"), startLine: token.startLine });
    } else if (token.kind === "self") {
      target().push({ kind: "self", name: token.name, attrs: token.attrs, line: token.line, endLine: token.endLine });
    } else if (token.kind === "open") {
      const node: Extract<TreeNode, { kind: "container" }> = { kind: "container", name: token.name, attrs: token.attrs, line: token.line, children: [] };
      target().push(node);
      stack.push(node);
    } else {
      const top = stack[stack.length - 1];
      if (!top) {
        issues.push({ message: `"{{/${token.name}}}" no tiene un "{{${token.name}}}" que cerrar.`, line: token.line });
      } else if (top.name !== token.name) {
        issues.push({ message: `Se esperaba "{{/${top.name}}}" (abierto en la línea ${top.line}) pero se encontró "{{/${token.name}}}".`, line: token.line });
      } else {
        stack.pop();
      }
    }
  }

  for (const open of stack) {
    issues.push({ message: `"{{${open.name}}}" no se cerró: falta "{{/${open.name}}}".`, line: open.line });
  }
  return root;
}

// ---------------------------------------------------------------------------
// Attribute helpers
// ---------------------------------------------------------------------------

interface SlideCtx {
  slideNumber: number;
  accent: AccentColor;
  eyebrowCount: number;
  issues: DirectiveIssue[];
  /** Interactive activities found so far on this slide (max one). */
  activityCount: number;
}

const ALLOWED_ATTRS: Record<string, string[]> = {
  slide: ["layout", "theme", "kicker", "accent", "background", "image", "side", "valign", "number"],
  col: [],
  image: ["src", "alt", "caption", "fit", "width", "height"],
  spacer: ["size"],
  columns: ["widths", "valign"],
  cards: ["numbered", "cols", "colors"],
  stats: ["line", "colors"],
  panel: ["tone", "color", "align"],
  callout: ["tone"],
  notes: [],
  poll: ["id", "time", "points", "multiple"],
  quiz: ["id", "time", "points"],
  open: ["id", "time", "points", "display", "max-length"],
  challenge: ["id", "time", "points", "language", "entry", "height"],
  test: ["input", "output", "hidden"],
  leaderboard: ["top"],
};

function checkAttrs(name: string, attrs: Record<string, string>, line: number, ctx: SlideCtx) {
  const allowed = ALLOWED_ATTRS[name] ?? [];
  for (const key of Object.keys(attrs)) {
    if (!allowed.includes(key)) {
      ctx.issues.push({
        message: `Atributo desconocido "${key}" en {{${name}}}.${allowed.length ? ` Permitidos: ${allowed.join(", ")}.` : " No admite atributos."}`,
        line,
      });
    }
  }
}

function enumAttr<T extends string>(value: string | undefined, list: readonly T[], fallback: T, label: string, line: number, ctx: SlideCtx): T {
  if (value === undefined || value === "") return fallback;
  if (oneOf(list, value)) return value;
  ctx.issues.push({ message: `${label} inválido: "${value}". Usa: ${list.join(", ")}.`, line });
  return fallback;
}

function colorList(value: string | undefined, line: number, ctx: SlideCtx): AccentColor[] | null {
  if (!value) return null;
  const colors: AccentColor[] = [];
  for (const raw of value.split("|").map((s) => s.trim()).filter(Boolean)) {
    if (oneOf(ACCENT_COLORS, raw)) colors.push(raw);
    else ctx.issues.push({ message: `Color inválido "${raw}". Usa: ${ACCENT_COLORS.join(", ")}.`, line });
  }
  return colors.length ? colors : null;
}

const SAFE_URL = /^(asset:[a-z0-9_-]+|https?:\/\/\S+|\/(?!\/)\S*)$/i;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Images: `asset:<id>` (library), absolute http(s) URLs, or site-relative paths. */
export function isSafeImageUrl(url: string): boolean {
  return SAFE_URL.test(url.trim());
}

function urlAttr(value: string | undefined, label: string, line: number, ctx: SlideCtx, allowColor = false): string | null {
  if (!value?.trim()) return null;
  const v = value.trim();
  if (isSafeImageUrl(v) || (allowColor && HEX_COLOR.test(v))) return v;
  ctx.issues.push({
    message: `${label} inválido: "${v}". Usa asset:<id>, una URL http(s)${allowColor ? " o un color #hex" : ""}.`,
    line,
  });
  return null;
}

const CSS_SIZE = /^\d{1,4}(px|%)?$/;

function sizeAttr(value: string | undefined, label: string, line: number, ctx: SlideCtx): string | null {
  if (!value?.trim()) return null;
  const v = value.trim();
  if (CSS_SIZE.test(v)) return /^\d+$/.test(v) ? `${v}px` : v;
  ctx.issues.push({ message: `${label} inválido: "${v}". Usa un número en px o un porcentaje, ej. 480 o 60%.`, line });
  return null;
}

// ---------------------------------------------------------------------------
// Tree → blocks
// ---------------------------------------------------------------------------

function mdBlocks(text: string, startLine: number, ctx: SlideCtx): MdNode[] {
  const mdIssues: MdConvertIssue[] = [];
  const nodes = parseMarkdownBlocks(text, mdIssues);
  for (const issue of mdIssues) {
    ctx.issues.push({ message: issue.message, line: issue.line !== undefined ? startLine + issue.line - 1 : startLine });
  }
  return nodes;
}

const EYEBROW_COLOR = /\s*\{([a-z]+)\}\s*$/;

/** `###### TEXTO {purple}` → small uppercase colored label. Colors rotate per slide unless given. */
function toEyebrow(node: Extract<MdNode, { type: "heading" }>, ctx: SlideCtx): SlideBlock {
  const children = [...node.children];
  let color: AccentColor | null = null;
  const last = children[children.length - 1];
  if (last?.type === "text") {
    const m = EYEBROW_COLOR.exec(last.value);
    if (m && oneOf(ACCENT_COLORS, m[1])) {
      color = m[1];
      children[children.length - 1] = { type: "text", value: last.value.slice(0, m.index) };
    }
  }
  if (!color) color = ACCENT_CYCLE[ctx.eyebrowCount % ACCENT_CYCLE.length];
  ctx.eyebrowCount++;
  return { type: "eyebrow", color, children };
}

function convertTree(nodes: TreeNode[], ctx: SlideCtx, parent: ContainerDirective | null): SlideBlock[] {
  const out: SlideBlock[] = [];

  for (const node of nodes) {
    if (node.kind === "text") {
      for (const md of mdBlocks(node.text, node.startLine, ctx)) {
        out.push(md.type === "heading" && md.depth === 6 ? toEyebrow(md, ctx) : md);
      }
      continue;
    }

    if (node.kind === "self") {
      checkAttrs(node.name, node.attrs, node.line, ctx);
      switch (node.name) {
        case "slide":
          ctx.issues.push({ message: "{{slide}} va al inicio de la diapositiva, fuera de cualquier componente.", line: node.line });
          break;
        case "col":
          if (parent !== "columns") ctx.issues.push({ message: "{{col}} solo puede usarse dentro de {{columns}}.", line: node.line });
          break;
        case "image": {
          const src = urlAttr(node.attrs.src, 'src de {{image}}', node.line, ctx);
          if (!node.attrs.src) ctx.issues.push({ message: '{{image}} requiere src="asset:<id>" o una URL.', line: node.line });
          if (src) {
            out.push({
              type: "figure",
              src,
              alt: node.attrs.alt ?? "",
              caption: node.attrs.caption?.trim() || null,
              fit: enumAttr(node.attrs.fit, ["contain", "cover"] as const, "contain", "fit", node.line, ctx),
              width: sizeAttr(node.attrs.width, "width", node.line, ctx),
              height: sizeAttr(node.attrs.height, "height", node.line, ctx),
            });
          }
          break;
        }
        case "spacer": {
          const size = Number(node.attrs.size ?? "32");
          out.push({ type: "spacer", size: Number.isFinite(size) ? Math.max(0, Math.min(400, size)) : 32 });
          break;
        }
        case "test":
          ctx.issues.push({ message: "{{test}} solo puede usarse dentro de {{challenge}}.", line: node.line });
          break;
        case "leaderboard": {
          const top = intAttr(node.attrs.top, 10, 1, 30, "top de {{leaderboard}}", node.line, ctx);
          out.push({ type: "leaderboard", top });
          break;
        }
      }
      continue;
    }

    checkAttrs(node.name, node.attrs, node.line, ctx);
    switch (node.name) {
      case "notes":
        ctx.issues.push({ message: "{{notes}} va en el nivel superior de la diapositiva, no dentro de otro componente.", line: node.line });
        break;
      case "columns":
        out.push(convertColumns(node, ctx));
        break;
      case "cards":
        out.push(convertCards(node, ctx));
        break;
      case "stats":
        out.push(convertStats(node, ctx));
        break;
      case "panel":
        out.push({
          type: "panel",
          tone: enumAttr<PanelTone>(node.attrs.tone, PANEL_TONES, "dark", "tone de {{panel}}", node.line, ctx),
          color: enumAttr<AccentColor>(node.attrs.color, ACCENT_COLORS, ctx.accent, "color de {{panel}}", node.line, ctx),
          align: enumAttr(node.attrs.align, ["left", "center"] as const, "left", "align de {{panel}}", node.line, ctx),
          children: convertTree(node.children, ctx, "panel"),
        });
        break;
      case "callout":
        out.push({
          type: "callout",
          tone: enumAttr<CalloutTone>(node.attrs.tone, CALLOUT_TONES, "info", "tone de {{callout}}", node.line, ctx),
          children: convertTree(node.children, ctx, "callout"),
        });
        break;
      case "poll":
      case "quiz":
      case "open":
      case "challenge": {
        if (parent && ACTIVITY_DIRECTIVES.includes(parent)) {
          ctx.issues.push({ message: `{{${node.name}}} no puede ir dentro de otra actividad.`, line: node.line });
          break;
        }
        ctx.activityCount++;
        if (ctx.activityCount > 1) {
          ctx.issues.push({ message: "Solo puede haber una actividad interactiva ({{poll}}, {{quiz}}, {{open}} o {{challenge}}) por diapositiva.", line: node.line });
          break;
        }
        const activity = convertActivity(node, ctx);
        if (activity) out.push({ type: "activity", activity });
        break;
      }
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Interactive activities
// ---------------------------------------------------------------------------

const ACTIVITY_DIRECTIVES: readonly string[] = ["poll", "quiz", "open", "challenge"];
const ACTIVITY_KEY = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
export const MAX_ACTIVITY_OPTIONS = 8;
export const MAX_CHALLENGE_TESTS = 10;

function intAttr(value: string | undefined, fallback: number, min: number, max: number, label: string, line: number, ctx: SlideCtx): number {
  if (value === undefined || value.trim() === "") return fallback;
  const n = Number(value.trim());
  if (Number.isInteger(n) && n >= min && n <= max) return n;
  ctx.issues.push({ message: `${label} inválido: "${value}". Debe ser un entero entre ${min} y ${max}.`, line });
  return fallback;
}

/** `\n`, `\t` and `\\` escapes in `{{test}}` attributes — a directive value is a single line. */
export function unescapeTestValue(value: string): string {
  return value.replace(/\\(n|t|\\)/g, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : "\\"));
}

/** The last list among the blocks: its items are the options; everything else is the question. */
function splitOptions(blocks: SlideBlock[]): { prompt: SlideBlock[]; items: Extract<MdNode, { type: "listItem" }>[] } {
  let at = -1;
  blocks.forEach((b, i) => {
    if (b.type === "list") at = i;
  });
  if (at === -1) return { prompt: blocks, items: [] };
  const list = blocks[at] as Extract<MdNode, { type: "list" }>;
  const items = list.children.filter((c): c is Extract<MdNode, { type: "listItem" }> => c.type === "listItem");
  return { prompt: blocks.filter((_, i) => i !== at), items };
}

function optionInline(item: Extract<MdNode, { type: "listItem" }>): MdNode[] {
  const para = item.children.find((c) => c.type === "paragraph");
  return para && para.type === "paragraph" ? para.children : [];
}

function convertActivity(node: Extract<TreeNode, { kind: "container" }>, ctx: SlideCtx): ActivityDef | null {
  const name = node.name as ActivityDef["kind"];
  const line = node.line;
  let key = `slide-${ctx.slideNumber}`;
  if (node.attrs.id !== undefined) {
    if (ACTIVITY_KEY.test(node.attrs.id)) key = node.attrs.id;
    else ctx.issues.push({ message: `id="${node.attrs.id}" inválido: usa letras, números, "-" o "_" (máx. 48).`, line });
  }
  const time = node.attrs.time !== undefined ? intAttr(node.attrs.time, 30, 5, 3600, `time de {{${name}}}`, line, ctx) : null;
  const defaultPoints = name === "quiz" || name === "challenge" ? 100 : 10;
  const points = intAttr(node.attrs.points, defaultPoints, 0, 10000, `points de {{${name}}}`, line, ctx);

  if (name === "challenge") return convertChallenge(node, ctx, { key, time, points });

  const blocks = convertTree(node.children, ctx, name);

  if (name === "open") {
    return {
      kind: "open",
      key,
      time,
      points,
      prompt: blocks,
      display: enumAttr(node.attrs.display, ["cloud", "list"] as const, "cloud", "display de {{open}}", line, ctx),
      maxLength: intAttr(node.attrs["max-length"], 40, 1, 280, "max-length de {{open}}", line, ctx),
    };
  }

  const { prompt, items } = splitOptions(blocks);
  if (items.length < 2) {
    ctx.issues.push({ message: `{{${name}}} necesita una lista con al menos 2 opciones (- Opción).`, line });
  } else if (items.length > MAX_ACTIVITY_OPTIONS) {
    ctx.issues.push({ message: `{{${name}}} admite como máximo ${MAX_ACTIVITY_OPTIONS} opciones.`, line });
  }
  const options = items.slice(0, MAX_ACTIVITY_OPTIONS).map(optionInline);

  if (name === "poll") {
    return { kind: "poll", key, time, points, prompt, options, multiple: node.attrs.multiple === "true" };
  }

  const correct = items.slice(0, MAX_ACTIVITY_OPTIONS).flatMap((item, i) => (item.checked === true ? [i] : []));
  if (items.length >= 2 && correct.length === 0) {
    ctx.issues.push({ message: "{{quiz}} necesita al menos una respuesta correcta marcada con - [x].", line });
  }
  return { kind: "quiz", key, time, points, prompt, options, correct, multiple: correct.length > 1 };
}

function convertChallenge(
  node: Extract<TreeNode, { kind: "container" }>,
  ctx: SlideCtx,
  base: { key: string; time: number | null; points: number }
): ActivityDef | null {
  const line = node.line;
  const language = normalizeIdeLanguage(node.attrs.language);
  if (!language) {
    ctx.issues.push({ message: `{{challenge}} requiere language="python", "java" o "typescript".`, line });
    return null;
  }

  const tests: ChallengeTest[] = [];
  const rest: TreeNode[] = [];
  for (const child of node.children) {
    if (child.kind === "self" && child.name === "test") {
      checkAttrs("test", child.attrs, child.line, ctx);
      if (child.attrs.output === undefined) {
        ctx.issues.push({ message: '{{test}} requiere output="..." (la salida esperada; usa \\n para saltos de línea).', line: child.line });
        continue;
      }
      tests.push({
        input: unescapeTestValue(child.attrs.input ?? ""),
        output: unescapeTestValue(child.attrs.output),
        hidden: child.attrs.hidden === "true",
      });
    } else {
      rest.push(child);
    }
  }
  if (tests.length === 0) ctx.issues.push({ message: '{{challenge}} necesita al menos un {{test input="..." output="..."}}.', line });
  if (tests.length > MAX_CHALLENGE_TESTS) ctx.issues.push({ message: `{{challenge}} admite como máximo ${MAX_CHALLENGE_TESTS} pruebas.`, line });

  // Code fences in the challenge's language are the starter files; any other block is the statement.
  const blocks = convertTree(rest, ctx, "challenge");
  const files: { name: string; content: string }[] = [];
  const prompt: SlideBlock[] = [];
  for (const block of blocks) {
    if (block.type === "code" && block.lang && normalizeIdeLanguage(block.lang) === language) {
      files.push({ name: block.title ?? "", content: block.value });
    } else {
      prompt.push(block);
    }
  }

  const entry = node.attrs.entry?.trim() || files[0]?.name || defaultEntryFor(language);
  if (files.slice(1).some((f) => !f.name)) {
    ctx.issues.push({ message: '{{challenge}} con varios archivos: cada bloque de código (salvo el primero) necesita title="Archivo.ext".', line });
  }
  const starter = files.map((f, i) => ({ name: f.name || (i === 0 ? entry : ""), content: f.content })).filter((f) => f.name);
  const height = intAttr(node.attrs.height, 300, 160, 1200, "height de {{challenge}}", line, ctx);
  const result = normalizeIdeConfig(base.key, {
    language,
    mode: starter.length > 1 ? "multi" : "single",
    entry,
    files: starter,
    allowNewFiles: false,
    stdinEditable: true,
    run: true,
    height,
  });
  if (!result.ok) {
    for (const e of result.errors) ctx.issues.push({ message: e, line });
    return null;
  }

  return { kind: "challenge", ...base, prompt, ide: result.config, tests: tests.slice(0, MAX_CHALLENGE_TESTS), testCount: Math.min(tests.length, MAX_CHALLENGE_TESTS) };
}

function defaultEntryFor(language: "python" | "java" | "typescript"): string {
  return language === "python" ? "main.py" : language === "java" ? "Main.java" : "main.ts";
}

function convertColumns(node: Extract<TreeNode, { kind: "container" }>, ctx: SlideCtx): SlideBlock {
  const groups: TreeNode[][] = [[]];
  for (const child of node.children) {
    if (child.kind === "self" && child.name === "col") {
      checkAttrs("col", child.attrs, child.line, ctx);
      groups.push([]);
    } else {
      groups[groups.length - 1].push(child);
    }
  }
  // Content before the first {{col}} is only a column when it isn't blank.
  if (groups.length > 1 && groups[0].every((n) => n.kind === "text" && !n.text.trim())) groups.shift();

  const columns = groups.map((g) => convertTree(g, ctx, "columns"));
  if (columns.length < 2) {
    ctx.issues.push({ message: "{{columns}} necesita al menos dos columnas separadas por {{col}}.", line: node.line });
  }

  let widths = columns.map(() => 1);
  if (node.attrs.widths) {
    const parsed = node.attrs.widths.split(/[|:]/).map((w) => Number(w.trim()));
    if (parsed.length === columns.length && parsed.every((w) => Number.isFinite(w) && w > 0)) widths = parsed;
    else ctx.issues.push({ message: `widths="${node.attrs.widths}" debe tener ${columns.length} números positivos, ej. widths="2|1".`, line: node.line });
  }

  return {
    type: "columns",
    widths,
    valign: enumAttr<VerticalAlign>(node.attrs.valign, ["top", "center", "bottom"] as const, "top", "valign", node.line, ctx),
    columns,
  };
}

function convertCards(node: Extract<TreeNode, { kind: "container" }>, ctx: SlideCtx): SlideBlock {
  const blocks = convertTree(node.children, ctx, "cards");
  const depths = blocks.filter((b): b is Extract<MdNode, { type: "heading" }> => b.type === "heading").map((b) => b.depth);
  const colors = colorList(node.attrs.colors, node.line, ctx) ?? ACCENT_CYCLE;

  const cards: CardItem[] = [];
  if (depths.length === 0) {
    ctx.issues.push({ message: "{{cards}} necesita un encabezado (### Título) por tarjeta.", line: node.line });
  } else {
    const depth = Math.min(...depths);
    for (const block of blocks) {
      if (block.type === "heading" && block.depth === depth) {
        cards.push({ color: colors[cards.length % colors.length], title: block.children, body: [] });
      } else if (cards.length === 0) {
        ctx.issues.push({ message: "En {{cards}} cada tarjeta debe empezar con un encabezado; hay contenido antes del primero.", line: node.line });
      } else {
        cards[cards.length - 1].body.push(block);
      }
    }
  }

  const colsAttr = node.attrs.cols ? Number(node.attrs.cols) : NaN;
  const cols = Number.isInteger(colsAttr) && colsAttr >= 1 && colsAttr <= 6 ? colsAttr : Math.min(Math.max(cards.length, 1), 4);
  return { type: "cards", numbered: node.attrs.numbered === "true", cols, cards };
}

function convertStats(node: Extract<TreeNode, { kind: "container" }>, ctx: SlideCtx): SlideBlock {
  const blocks = convertTree(node.children, ctx, "stats");
  const colors = colorList(node.attrs.colors, node.line, ctx) ?? ACCENT_CYCLE;
  const list = blocks.find((b): b is Extract<MdNode, { type: "list" }> => b.type === "list");
  const items: StatItem[] = [];

  if (!list || blocks.some((b) => b.type !== "list")) {
    ctx.issues.push({ message: "{{stats}} debe contener solo una lista: - **20%** Teoría", line: node.line });
  }

  for (const item of list?.children ?? []) {
    if (item.type !== "listItem") continue;
    const para = item.children.find((c) => c.type === "paragraph");
    const inline = para && para.type === "paragraph" ? para.children : [];
    let value = "";
    let label: MdNode[] = inline;

    if (inline[0]?.type === "strong") {
      value = plainText(inline[0].children).trim();
      label = inline.slice(1);
      if (label[0]?.type === "text") label = [{ type: "text", value: label[0].value.replace(/^\s*[:—–-]?\s*/, "") }, ...label.slice(1)];
    } else {
      const text = plainText(inline).trim();
      const m = /^(\S+)\s+(.+)$/.exec(text);
      if (m) {
        value = m[1];
        label = [{ type: "text", value: m[2] }];
      } else {
        value = text;
        label = [];
      }
    }

    items.push({ color: colors[items.length % colors.length], value, label });
  }

  return { type: "stats", line: node.attrs.line !== "false", items };
}

// ---------------------------------------------------------------------------
// Slides
// ---------------------------------------------------------------------------

function parseSlide(chunk: SourceChunk, index: number, fm: PresentationFrontmatter, errors: PresentationParseError[]): Slide {
  const slideNumber = index + 1;
  const issues: DirectiveIssue[] = [];
  const tokens = tokenizeChunk(chunk, issues);
  const tree = buildTree(tokens, issues);

  // {{slide}} and {{notes}} live at the top level only.
  let slideDirective: Extract<TreeNode, { kind: "self" }> | null = null;
  const notesNodes: Array<Extract<TreeNode, { kind: "container" }>> = [];
  const content: TreeNode[] = [];
  for (const node of tree) {
    if (node.kind === "self" && node.name === "slide") {
      if (slideDirective) issues.push({ message: "Solo puede haber un {{slide}} por diapositiva.", line: node.line });
      else slideDirective = node;
    } else if (node.kind === "container" && node.name === "notes") {
      notesNodes.push(node);
    } else {
      content.push(node);
    }
  }

  const attrs = slideDirective?.attrs ?? {};
  const dLine = slideDirective?.line ?? chunk.startLine;
  const ctx: SlideCtx = { slideNumber, accent: fm.accent, eyebrowCount: 0, issues, activityCount: 0 };
  if (slideDirective) checkAttrs("slide", attrs, dLine, ctx);

  const layout = enumAttr<SlideLayout>(attrs.layout, SLIDE_LAYOUTS, "default", "layout", dLine, ctx);
  const theme = enumAttr<SlideTheme>(attrs.theme, SLIDE_THEMES, fm.theme, "theme", dLine, ctx);
  const accent = enumAttr<AccentColor>(attrs.accent, ACCENT_COLORS, fm.accent, "accent", dLine, ctx);
  ctx.accent = accent;
  const centeredByDefault = layout === "title" || layout === "section" || layout === "center" || layout === "image";
  const valign = enumAttr<VerticalAlign>(attrs.valign, ["top", "center", "bottom"] as const, centeredByDefault ? "center" : "top", "valign", dLine, ctx);
  const background = urlAttr(attrs.background, "background", dLine, ctx, true);
  const image = urlAttr(attrs.image, "image", dLine, ctx);
  if (layout === "split" && !image) issues.push({ message: 'layout="split" requiere image="asset:<id>" (o una URL).', line: dLine });
  if (layout === "image" && !background) issues.push({ message: 'layout="image" requiere background="asset:<id>" (o una URL).', line: dLine });

  const body = convertTree(content, ctx, null);

  const notes: MdNode[] = [];
  for (const n of notesNodes) {
    for (const child of n.children) {
      if (child.kind === "text") notes.push(...mdBlocks(child.text, child.startLine, ctx));
      else issues.push({ message: "{{notes}} solo admite Markdown, no otros componentes.", line: child.line });
    }
  }

  // A leading # / ## heading becomes the slide title (except in the chrome-less "blank" layout).
  let title: MdNode[] | null = null;
  const first = body[0];
  if (layout !== "blank" && first?.type === "heading" && (first.depth === 1 || first.depth === 2)) {
    title = first.children;
    body.shift();
  }

  const lastNonBlank = chunk.lines.reduce((acc, l, i) => (l.trim() ? i : acc), 0);
  const slide: Slide = {
    index,
    startLine: chunk.startLine,
    endLine: chunk.startLine + lastNonBlank,
    directiveLines: slideDirective ? { from: slideDirective.line, to: slideDirective.endLine } : null,
    attrs,
    layout,
    theme,
    accent,
    kicker: attrs.kicker?.trim() || null,
    background,
    image,
    imageSide: attrs.side === "left" ? "left" : "right",
    valign,
    numbered: attrs.number !== "false",
    title,
    body,
    notes,
    errors: issues.map((i) => `Línea ${i.line}: ${i.message}`),
  };

  for (const issue of issues) errors.push({ message: issue.message, slide: slideNumber, line: issue.line });
  return slide;
}

/**
 * Parses a Slides Markdown Specification v0.1 document. Pure — no DB, DOM or
 * React — and the only place that reads raw presentation Markdown. Runs in
 * the browser too (live preview), so it never throws: problems come back in
 * `errors` and a best-effort deck is always returned.
 */
export function parsePresentation(source: string): PresentationParseResult {
  const errors: PresentationParseError[] = [];
  const split = splitSource(source);
  if (split.unterminatedFrontmatter) {
    errors.push({ message: 'El frontmatter no está cerrado: falta la línea "---" final.', line: 1 });
  }
  const frontmatter = parseFrontmatter(split.yaml, errors);

  const chunks = slideChunks(split);
  if (chunks.length === 0 && !split.unterminatedFrontmatter) {
    errors.push({ message: "La presentación no tiene diapositivas. Escribe contenido debajo del frontmatter y separa cada diapositiva con ---." });
  }

  const slides = chunks.map((chunk, i) => parseSlide(chunk, i, frontmatter, errors));

  const seen = new Map<string, number>();
  slides.forEach((slide, i) => {
    const activity = findActivity(slide.body);
    if (!activity) return;
    const first = seen.get(activity.key);
    if (first !== undefined) {
      errors.push({ message: `El id "${activity.key}" ya se usa en la diapositiva ${first + 1}: cada actividad necesita un id único.`, slide: i + 1, line: slide.startLine });
    } else {
      seen.set(activity.key, i);
    }
  });

  return { deck: { frontmatter, slides }, errors };
}

/** The interactive activity of a slide, wherever it sits (top level, columns, panel...). */
export function findActivity(blocks: SlideBlock[]): ActivityDef | null {
  for (const block of blocks) {
    if (block.type === "activity") return block.activity;
    const nested =
      block.type === "columns"
        ? block.columns.flat()
        : block.type === "panel" || block.type === "callout"
          ? block.children
          : block.type === "cards"
            ? block.cards.flatMap((c) => c.body)
            : null;
    if (nested) {
      const found = findActivity(nested);
      if (found) return found;
    }
  }
  return null;
}

/** Every `asset:<id>` referenced anywhere in a source — used to report where a library image is used. */
export function collectAssetIds(source: string): string[] {
  return Array.from(new Set(Array.from(source.matchAll(/asset:([a-z0-9_-]+)/gi), (m) => m[1])));
}

export function formatParseError(error: PresentationParseError): string {
  const where = [error.slide ? `Diapositiva ${error.slide}` : null, error.line ? `línea ${error.line}` : null].filter(Boolean).join(", ");
  return where ? `${where}: ${error.message}` : error.message;
}
