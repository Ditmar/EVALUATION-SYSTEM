import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { convertLatexDelimiters } from "@/lib/laboratory/convert-latex-delimiters";
import type { MdNode } from "./types";

/** Loose shape of the mdast nodes produced by remark-parse + remark-gfm + remark-math. */
interface MdastLikeNode {
  type: string;
  children?: MdastLikeNode[];
  value?: string;
  depth?: number;
  ordered?: boolean | null;
  start?: number | null;
  checked?: boolean | null;
  align?: Array<string | null>;
  url?: string;
  alt?: string | null;
  title?: string | null;
  lang?: string | null;
  meta?: string | null;
  position?: { start: { line: number } };
}

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

/** Fence meta such as ```java title="Main.java" height=320 — quoted or bare values. */
const META_PAIR = /([a-zA-Z][\w-]*)\s*=\s*(?:"([^"]*)"|(\S+))/g;

export function parseFenceMeta(meta: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!meta) return out;
  for (const m of meta.matchAll(META_PAIR)) out[m[1]] = m[2] ?? m[3] ?? "";
  return out;
}

export interface MdConvertIssue {
  message: string;
  /** 1-based line relative to the parsed text. */
  line?: number;
}

function describeUnsupported(type: string): string {
  switch (type) {
    case "html":
      return "HTML embebido no está soportado en diapositivas; usa los componentes {{...}}.";
    case "footnoteReference":
    case "footnoteDefinition":
      return "Las notas al pie no están soportadas en diapositivas.";
    case "definition":
    case "linkReference":
    case "imageReference":
      return "Los enlaces/imágenes por referencia ([texto][ref]) no están soportados; usa la forma [texto](url).";
    default:
      return `Elemento Markdown no soportado en una diapositiva: "${type}".`;
  }
}

function convertNode(node: MdastLikeNode, issues: MdConvertIssue[]): MdNode | null {
  switch (node.type) {
    case "heading": {
      const d = node.depth;
      const depth = d === 1 || d === 2 || d === 3 || d === 4 || d === 5 || d === 6 ? d : 1;
      return { type: "heading", depth, children: convertMdChildren(node.children, issues) };
    }
    case "paragraph":
      return { type: "paragraph", children: convertMdChildren(node.children, issues) };
    case "strong":
      return { type: "strong", children: convertMdChildren(node.children, issues) };
    case "emphasis":
      return { type: "emphasis", children: convertMdChildren(node.children, issues) };
    case "delete":
      return { type: "delete", children: convertMdChildren(node.children, issues) };
    case "inlineCode":
      return { type: "inlineCode", value: node.value ?? "" };
    case "code": {
      const meta = parseFenceMeta(node.meta);
      const height = meta.height !== undefined ? Number(meta.height) : NaN;
      return {
        type: "code",
        lang: node.lang ?? null,
        value: node.value ?? "",
        title: meta.title?.trim() || null,
        height: Number.isFinite(height) && height >= 60 && height <= 700 ? Math.round(height) : null,
      };
    }
    case "list":
      return {
        type: "list",
        ordered: Boolean(node.ordered),
        start: typeof node.start === "number" ? node.start : null,
        children: convertMdChildren(node.children, issues),
      };
    case "listItem":
      return { type: "listItem", checked: typeof node.checked === "boolean" ? node.checked : null, children: convertMdChildren(node.children, issues) };
    case "table":
      return {
        type: "table",
        align: (node.align ?? []).map((a) => (a === "left" || a === "right" || a === "center" ? a : null)),
        children: convertMdChildren(node.children, issues),
      };
    case "tableRow":
      return { type: "tableRow", children: convertMdChildren(node.children, issues) };
    case "tableCell":
      return { type: "tableCell", children: convertMdChildren(node.children, issues) };
    case "image":
      return { type: "image", url: node.url ?? "", alt: node.alt ?? null, title: node.title ?? null };
    case "thematicBreak":
      return { type: "thematicBreak" };
    case "blockquote":
      return { type: "blockquote", children: convertMdChildren(node.children, issues) };
    case "link":
      return { type: "link", url: node.url ?? "", children: convertMdChildren(node.children, issues) };
    case "break":
      return { type: "break" };
    case "math":
      return { type: "math", value: node.value ?? "" };
    case "inlineMath":
      return { type: "inlineMath", value: node.value ?? "" };
    default:
      issues.push({ message: describeUnsupported(node.type), line: node.position?.start.line });
      return null;
  }
}

function convertMdChildren(children: MdastLikeNode[] | undefined, issues: MdConvertIssue[]): MdNode[] {
  if (!children) return [];
  const out: MdNode[] = [];
  for (const child of children) {
    if (child.type === "text") {
      out.push({ type: "text", value: child.value ?? "" });
      continue;
    }
    const converted = convertNode(child, issues);
    if (converted) out.push(converted);
  }
  return out;
}

/** Parses a Markdown fragment (no frontmatter, no directives) into whitelisted block nodes. */
export function parseMarkdownBlocks(text: string, issues: MdConvertIssue[]): MdNode[] {
  if (!text.trim()) return [];
  const tree = processor.parse(convertLatexDelimiters(text)) as unknown as { children: MdastLikeNode[] };
  return convertMdChildren(tree.children, issues);
}

/** Concatenated visible text of an inline tree — for labels, alt text and stat values. */
export function plainText(nodes: MdNode[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text" || node.type === "inlineCode" || node.type === "inlineMath") out += node.value;
    else if ("children" in node) out += plainText(node.children);
  }
  return out;
}
