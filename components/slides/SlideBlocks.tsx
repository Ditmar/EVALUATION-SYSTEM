"use client";

import type { CSSProperties, ReactNode } from "react";
import { CodeEditor } from "@/components/CodeEditor";
import { MathBlock, MathInline } from "@/components/laboratory/MathNode";
import { MermaidDiagram } from "@/components/blog/MermaidDiagram";
import { resolveImageUrl, safeHref } from "@/lib/media/asset-url";
import { ACCENT_CYCLE } from "@/lib/slides/parse-presentation";
import { ACCENT_HEX, mermaidInit } from "@/lib/slides/theme";
import type { MdNode, SlideBlock, SlideTheme } from "@/lib/slides/types";
import { ActivityBlock, LeaderboardBlock } from "./live/ActivityBlock";

/**
 * Renders parsed slide blocks as real React elements — no
 * `dangerouslySetInnerHTML` except the two existing, reviewed exceptions
 * (KaTeX in MathNode and Mermaid's SVG), same policy as ArticleContent.
 */

// Stable objects: MermaidDiagram re-renders whenever its code string changes.
const MERMAID_LIGHT = mermaidInit("light");
const MERMAID_DARK = mermaidInit("dark");

export interface BlockCtx {
  /** Theme of the closest surface (a dark panel inside a light slide is "dark"). */
  theme: SlideTheme;
  /** Thumbnails skip heavy widgets (CodeMirror) and render plain previews. */
  thumbnail: boolean;
}

/** Blocks that stretch to fill the remaining height of their column (diagrams, images, cards). */
export function isGrower(block: SlideBlock): boolean {
  switch (block.type) {
    case "code":
      return block.lang === "mermaid" && block.height === null;
    case "figure":
      return block.height === null;
    case "paragraph":
      return block.children.length === 1 && block.children[0].type === "image";
    case "cards":
    case "activity":
    case "leaderboard":
      return true;
    case "columns":
      return block.valign !== "top" || block.columns.some((c) => c.some(isGrower));
    case "panel":
    case "callout":
      return block.children.some(isGrower);
    default:
      return false;
  }
}

export function SlideBlocks({ blocks, ctx, className = "", style }: { blocks: SlideBlock[]; ctx: BlockCtx; className?: string; style?: CSSProperties }) {
  return (
    <div className={`flex min-h-0 flex-col gap-[0.6em] ${className}`} style={style}>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} ctx={ctx} />
      ))}
    </div>
  );
}

function growClass(block: SlideBlock): string {
  return isGrower(block) ? "min-h-0 flex-1" : "shrink-0";
}

function BlockView({ block, ctx }: { block: SlideBlock; ctx: BlockCtx }): ReactNode {
  switch (block.type) {
    case "eyebrow":
      return (
        <p className="shrink-0 text-[0.62em] font-bold uppercase tracking-[0.08em]" style={{ color: ACCENT_HEX[block.color] }}>
          <Inline nodes={block.children} />
        </p>
      );

    case "columns":
      return (
        <div
          className={`grid gap-[48px] ${growClass(block)}`}
          style={{
            gridTemplateColumns: block.widths.map((w) => `minmax(0, ${w}fr)`).join(" "),
            alignItems: block.valign === "center" ? "center" : block.valign === "bottom" ? "end" : "stretch",
          }}
        >
          {block.columns.map((col, i) => (
            <SlideBlocks key={i} blocks={col} ctx={ctx} className={block.valign === "top" ? "h-full" : ""} />
          ))}
        </div>
      );

    case "cards":
      return (
        <div className="grid min-h-0 flex-1 gap-[32px]" style={{ gridTemplateColumns: `repeat(${block.cols}, minmax(0, 1fr))` }}>
          {block.cards.map((card, i) => (
            <div
              key={i}
              className="flex min-h-0 flex-col gap-[0.55em] overflow-hidden rounded-[14px] border px-[30px] pb-[28px] pt-[34px] text-[22px]"
              style={{ background: "var(--s-surface)", borderColor: "var(--s-border)", borderTop: `8px solid ${ACCENT_HEX[card.color]}` }}
            >
              {block.numbered && (
                <p className="slide-display text-[44px] leading-none" style={{ color: ACCENT_HEX[card.color] }}>
                  {String(i + 1).padStart(2, "0")}
                </p>
              )}
              <p className="mt-[0.4em] text-[1.4em] font-bold leading-tight">
                <Inline nodes={card.title} />
              </p>
              <div style={{ color: "var(--s-muted)" }}>
                <SlideBlocks blocks={card.body} ctx={ctx} />
              </div>
            </div>
          ))}
        </div>
      );

    case "stats": {
      const n = Math.max(block.items.length, 1);
      return (
        <div className="relative flex shrink-0 justify-between">
          {block.line && n > 1 && (
            <div
              className="absolute top-[35px] h-[6px] rounded-full"
              style={{ left: `${50 / n}%`, right: `${50 / n}%`, background: "var(--s-subtle)" }}
            />
          )}
          {block.items.map((item, i) => (
            <div key={i} className="relative flex min-w-0 flex-1 flex-col items-center gap-[16px] text-center">
              <div
                className="flex h-[76px] w-[76px] items-center justify-center rounded-full font-bold text-white"
                style={{ background: ACCENT_HEX[item.color], fontSize: item.value.length > 4 ? 18 : 22 }}
              >
                {item.value}
              </div>
              <p className="px-1 text-[0.82em] font-bold leading-tight">
                <Inline nodes={item.label} />
              </p>
            </div>
          ))}
        </div>
      );
    }

    case "panel": {
      const tone = block.tone;
      const innerTheme: SlideTheme = tone === "dark" ? "dark" : tone === "light" ? "light" : ctx.theme;
      const style: CSSProperties & Record<string, string> = {};
      let cls = "rounded-[16px] px-[36px] py-[30px]";
      if (tone === "dark") style.background = "#0c1a2e";
      else if (tone === "light") Object.assign(style, { background: "#ffffff", border: "1px solid #dfe6ef" });
      else if (tone === "accent") Object.assign(style, { background: `${ACCENT_HEX[block.color]}22`, border: `1px solid ${ACCENT_HEX[block.color]}66` });
      else if (tone === "muted") style.background = "var(--s-subtle)";
      else cls = "";
      if (tone === "none" || tone === "accent") style["--s-strong"] = ACCENT_HEX[block.color];
      const themeClass = tone === "dark" ? "slide-dark" : tone === "light" ? "slide-light" : "";
      return (
        <div className={`${themeClass} ${cls} ${growClass(block)} flex flex-col ${block.align === "center" ? "items-center text-center" : ""}`} style={style}>
          <SlideBlocks blocks={block.children} ctx={{ ...ctx, theme: innerTheme }} className={`w-full ${block.children.some(isGrower) ? "flex-1" : ""}`} />
        </div>
      );
    }

    case "callout":
      return (
        <div
          className={`rounded-[10px] px-[22px] py-[14px] text-[0.84em] ${growClass(block)}`}
          style={{ background: `var(--s-${block.tone}-bg)`, color: block.tone === "neutral" ? "var(--s-fg)" : `var(--s-${block.tone}-fg)` }}
        >
          <SlideBlocks blocks={block.children} ctx={ctx} className="gap-[0.3em]" />
        </div>
      );

    case "figure":
      return <Figure src={block.src} alt={block.alt} caption={block.caption} fit={block.fit} width={block.width} height={block.height} />;

    case "spacer":
      return <div className="shrink-0" style={{ height: block.size }} aria-hidden />;

    case "activity":
      return <ActivityBlock activity={block.activity} ctx={ctx} />;

    case "leaderboard":
      return <LeaderboardBlock top={block.top} />;

    default:
      return <MdBlock node={block} ctx={ctx} />;
  }
}

function Figure({ src, alt, caption, fit, width, height }: { src: string; alt: string; caption: string | null; fit: "contain" | "cover"; width: string | null; height: string | null }) {
  return (
    <figure className={`flex flex-col items-center gap-[10px] ${height ? "shrink-0" : "min-h-0 flex-1"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolveImageUrl(src)}
        alt={alt}
        className="min-h-0 rounded-[10px]"
        style={{
          objectFit: fit,
          width: width ?? (fit === "cover" ? "100%" : undefined),
          height: height ?? "100%",
          maxWidth: "100%",
          flex: height ? undefined : "1 1 0%",
        }}
        draggable={false}
      />
      {caption && <figcaption className="shrink-0 text-[0.6em]" style={{ color: "var(--s-muted)" }}>{caption}</figcaption>}
    </figure>
  );
}

const HEADING_SIZE: Record<number, string> = {
  1: "text-[1.75em] slide-display leading-[1.1]",
  2: "text-[1.45em] slide-display leading-[1.12]",
  3: "text-[1.2em] font-bold leading-[1.2]",
  4: "text-[1.05em] font-bold leading-[1.25]",
  5: "text-[0.8em] font-bold uppercase tracking-[0.06em]",
  6: "text-[0.62em] font-bold uppercase tracking-[0.08em]",
};

function MdBlock({ node, ctx }: { node: MdNode; ctx: BlockCtx }): ReactNode {
  switch (node.type) {
    case "heading": {
      const Tag = `h${node.depth}` as keyof JSX.IntrinsicElements;
      return (
        <Tag className={`shrink-0 ${HEADING_SIZE[node.depth]}`}>
          <Inline nodes={node.children} />
        </Tag>
      );
    }
    case "paragraph": {
      const only = node.children.length === 1 ? node.children[0] : null;
      if (only?.type === "image") {
        return <Figure src={only.url} alt={only.alt ?? ""} caption={only.title} fit="contain" width={null} height={null} />;
      }
      return (
        <p className="slide-prose shrink-0">
          <Inline nodes={node.children} />
        </p>
      );
    }
    case "code":
      return <CodeBlock node={node} ctx={ctx} />;
    case "list":
      return <List node={node} ctx={ctx} />;
    case "table":
      return <Table node={node} />;
    case "blockquote":
      return (
        <blockquote className="slide-prose shrink-0 border-l-[6px] pl-[24px] text-[1.05em] italic" style={{ borderColor: "var(--s-accent)" }}>
          {node.children.map((c, i) => (
            <MdBlock key={i} node={c} ctx={ctx} />
          ))}
        </blockquote>
      );
    case "thematicBreak":
      return <hr className="my-[0.3em] shrink-0 border-t-2" style={{ borderColor: "var(--s-border)" }} />;
    case "math":
      return (
        <div className="shrink-0">
          <MathBlock value={node.value} />
        </div>
      );
    default:
      return (
        <p className="slide-prose shrink-0">
          <Inline nodes={[node]} />
        </p>
      );
  }
}

function CodeBlock({ node, ctx }: { node: Extract<MdNode, { type: "code" }>; ctx: BlockCtx }) {
  if (node.lang === "mermaid") {
    return (
      <MermaidDiagram
        code={node.value}
        init={ctx.theme === "dark" ? MERMAID_DARK : MERMAID_LIGHT}
        className={`slide-mermaid w-full ${node.height ? "shrink-0" : "min-h-[120px] flex-1"}`}
        key={ctx.theme}
      />
    );
  }

  const style: CSSProperties = { background: "var(--s-surface)", borderColor: "var(--s-border)" };
  if (node.height) style.height = node.height;

  return (
    <div className="slide-code flex min-h-0 shrink flex-col overflow-hidden rounded-[12px] border" style={style}>
      {(node.title || node.lang) && (
        <div className="flex shrink-0 items-center gap-[10px] border-b px-[18px] py-[8px] text-[15px]" style={{ borderColor: "var(--s-border)", color: "var(--s-muted)" }}>
          <span className="flex gap-[6px]" aria-hidden>
            <span className="h-[10px] w-[10px] rounded-full bg-[#f87171]" />
            <span className="h-[10px] w-[10px] rounded-full bg-[#fbbf24]" />
            <span className="h-[10px] w-[10px] rounded-full bg-[#34d399]" />
          </span>
          <span className="font-mono">{node.title ?? node.lang}</span>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-hidden">
        {ctx.thumbnail ? (
          <pre className="whitespace-pre px-[18px] py-[12px] font-mono text-[20px] leading-[1.45]">{node.value}</pre>
        ) : (
          <CodeEditor value={node.value} language={node.lang ?? "text"} readOnly height={node.height ? "100%" : "auto"} theme={ctx.theme} />
        )}
      </div>
    </div>
  );
}

function List({ node, ctx }: { node: Extract<MdNode, { type: "list" }>; ctx: BlockCtx }) {
  const Tag = node.ordered ? "ol" : "ul";
  return (
    <Tag className="slide-prose flex shrink-0 flex-col gap-[0.42em]">
      {node.children.map((item, i) => {
        if (item.type !== "listItem") return null;
        let marker: ReactNode;
        if (item.checked !== null) {
          const color = item.checked ? ACCENT_HEX[ACCENT_CYCLE[Math.floor(i / 2) % ACCENT_CYCLE.length]] : ACCENT_HEX.red;
          marker = (
            <span className="mt-[0.15em] flex h-[1.05em] w-[1.05em] shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ background: color }}>
              <span className="text-[0.6em] leading-none">{item.checked ? "✓" : "✕"}</span>
            </span>
          );
        } else if (node.ordered) {
          marker = (
            <span className="min-w-[1.3em] shrink-0 font-bold" style={{ color: "var(--s-accent)" }}>
              {(node.start ?? 1) + i}.
            </span>
          );
        } else {
          marker = <span className="mt-[0.5em] h-[0.3em] w-[0.3em] shrink-0 rounded-full" style={{ background: "var(--s-accent)" }} />;
        }
        return (
          <li key={i} className={`flex ${item.checked !== null ? "items-start gap-[0.6em]" : "gap-[0.55em]"}`}>
            {marker}
            <div className="min-w-0 flex-1">
              {item.children.map((child, j) =>
                child.type === "paragraph" ? (
                  <p key={j}>
                    <Inline nodes={child.children} />
                  </p>
                ) : (
                  <div key={j} className="mt-[0.3em] text-[0.88em]">
                    <MdBlock node={child} ctx={ctx} />
                  </div>
                )
              )}
            </div>
          </li>
        );
      })}
    </Tag>
  );
}

function Table({ node }: { node: Extract<MdNode, { type: "table" }> }) {
  const [header, ...rows] = node.children;
  const cell = (row: MdNode, isHeader: boolean, key: number | string) =>
    row.type === "tableRow" ? (
      <tr key={key}>
        {row.children.map((c, i) => {
          const Cell = isHeader ? "th" : "td";
          return (
            <Cell
              key={i}
              className={`border px-[0.7em] py-[0.38em] text-left align-top ${isHeader ? "font-bold" : ""}`}
              style={{ borderColor: "var(--s-border)", background: isHeader ? "var(--s-subtle)" : undefined, textAlign: node.align[i] ?? undefined }}
            >
              {c.type === "tableCell" && <Inline nodes={c.children} />}
            </Cell>
          );
        })}
      </tr>
    ) : null;

  return (
    <div className="slide-prose shrink-0 overflow-hidden rounded-[10px] text-[0.8em]">
      <table className="w-full border-collapse" style={{ background: "var(--s-surface)" }}>
        {header && <thead>{cell(header, true, "h")}</thead>}
        <tbody>{rows.map((r, i) => cell(r, false, i))}</tbody>
      </table>
    </div>
  );
}

/** Inline content. Soft line breaks inside a paragraph render as real line breaks — slides are written line by line. */
export function Inline({ nodes }: { nodes: MdNode[] }): ReactNode {
  return nodes.map((node, i) => {
    switch (node.type) {
      case "text": {
        const parts = node.value.split("\n");
        return parts.map((part, j) => (
          <span key={`${i}-${j}`}>
            {j > 0 && <br />}
            {part}
          </span>
        ));
      }
      case "strong":
        return (
          <strong key={i}>
            <Inline nodes={node.children} />
          </strong>
        );
      case "emphasis":
        return (
          <em key={i}>
            <Inline nodes={node.children} />
          </em>
        );
      case "delete":
        return (
          <del key={i}>
            <Inline nodes={node.children} />
          </del>
        );
      case "inlineCode":
        return (
          <code key={i} className="rounded-[6px] px-[0.3em] py-[0.05em] font-mono text-[0.82em]" style={{ background: "var(--s-subtle)" }}>
            {node.value}
          </code>
        );
      case "link":
        return (
          <a key={i} href={safeHref(node.url)} target="_blank" rel="noreferrer">
            <Inline nodes={node.children} />
          </a>
        );
      case "image":
        // eslint-disable-next-line @next/next/no-img-element
        return <img key={i} src={resolveImageUrl(node.url)} alt={node.alt ?? ""} className="inline-block h-[1.2em] align-middle" />;
      case "break":
        return <br key={i} />;
      case "inlineMath":
        return <MathInline key={i} value={node.value} />;
      default:
        return null;
    }
  });
}
