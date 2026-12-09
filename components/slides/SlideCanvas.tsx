"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { resolveImageUrl } from "@/lib/media/asset-url";
import { ACCENT_HEX, slideSize } from "@/lib/slides/theme";
import type { PresentationFrontmatter, Slide } from "@/lib/slides/types";
import { Inline, SlideBlocks, type BlockCtx } from "./SlideBlocks";

export interface SlideCanvasProps {
  slide: Slide;
  frontmatter: PresentationFrontmatter;
  total: number;
  thumbnail?: boolean;
  /** Called with true when the slide's content doesn't fit the canvas (editor warning). */
  onOverflow?: (overflowing: boolean) => void;
}

const isColor = (v: string) => v.startsWith("#");

/**
 * One slide at its native size (e.g. 1280×720). Never scales itself — wrap it
 * in `SlideFrame` to fit a container.
 */
export function SlideCanvas({ slide, frontmatter, total, thumbnail = false, onOverflow }: SlideCanvasProps) {
  const { width, height } = slideSize(frontmatter.aspect);
  const accent = ACCENT_HEX[slide.accent];
  const ctx: BlockCtx = { theme: slide.theme, thumbnail };
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !onOverflow) return;
    const check = () => onOverflow(body.scrollHeight > body.clientHeight + 4 || body.scrollWidth > body.clientWidth + 4);
    const ro = new ResizeObserver(check);
    ro.observe(body);
    Array.from(body.querySelectorAll(":scope > *, :scope > * > *")).forEach((el) => ro.observe(el));
    check();
    return () => ro.disconnect();
  }, [slide, onOverflow]);

  // Image-backed layouts always render on a dark surface for readable text.
  const theme = slide.layout === "image" ? "dark" : slide.theme;
  const style: CSSProperties & Record<string, string | number> = { width, height, "--s-accent": accent };

  const background = slide.background;
  const bgLayer: ReactNode =
    background && !isColor(background) ? (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={resolveImageUrl(background)} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
        <div
          className="absolute inset-0"
          style={{
            background:
              slide.layout === "image"
                ? "linear-gradient(to top, rgba(4,10,22,0.92) 0%, rgba(4,10,22,0.55) 45%, rgba(4,10,22,0.15) 100%)"
                : "var(--s-bg)",
            opacity: slide.layout === "image" ? 1 : 0.86,
          }}
        />
      </>
    ) : null;
  if (background && isColor(background)) style.background = background;

  const kicker = [frontmatter.header, slide.kicker].filter(Boolean).join("  /  ");
  const showNumber = frontmatter.numbering && slide.numbered && slide.layout !== "title";
  const valign = slide.valign === "center" ? "center" : slide.valign === "bottom" ? "flex-end" : "flex-start";

  const header = (
    <div className="shrink-0">
      <div className="h-[5px] w-[56px] rounded-full" style={{ background: accent }} />
      {kicker && (
        <p className="mt-[16px] text-[15px] font-semibold uppercase tracking-[0.04em]" style={{ color: "var(--s-muted)" }}>
          {kicker}
        </p>
      )}
    </div>
  );

  const footer = (frontmatter.footer || showNumber) && slide.layout !== "blank" && (
    <div className="pointer-events-none absolute bottom-[26px] left-[64px] right-[48px] flex items-end justify-between text-[15px] font-semibold" style={{ color: "var(--s-muted)" }}>
      <span>{slide.layout === "title" ? "" : frontmatter.footer}</span>
      {showNumber && <span>{slide.index + 1}</span>}
    </div>
  );

  let content: ReactNode;
  switch (slide.layout) {
    case "title":
      content = (
        <div className="absolute inset-0 flex flex-col px-[96px] py-[80px]" style={{ justifyContent: valign }}>
          <div className="mb-[36px] h-[8px] w-[96px] rounded-full" style={{ background: accent }} />
          {slide.title && (
            <h1 className="slide-display text-[76px] leading-[1.04]">
              <Inline nodes={slide.title} />
            </h1>
          )}
          {slide.body.length > 0 ? (
            <SlideBlocks blocks={slide.body} ctx={ctx} className="mt-[28px] text-[30px]" style={{ color: "var(--s-muted)" }} />
          ) : (
            frontmatter.subtitle && (
              <p className="mt-[28px] text-[30px]" style={{ color: "var(--s-muted)" }}>
                {frontmatter.subtitle}
              </p>
            )
          )}
          {(frontmatter.author || frontmatter.date) && (
            <p className="mt-[56px] text-[20px] font-semibold" style={{ color: "var(--s-muted)" }}>
              {[frontmatter.author, frontmatter.date].filter(Boolean).join("  ·  ")}
            </p>
          )}
          <div ref={bodyRef} className="hidden" />
        </div>
      );
      break;

    case "section":
      content = (
        <div className="absolute inset-0 flex flex-col px-[96px] py-[80px]" style={{ justifyContent: valign }}>
          {slide.kicker && (
            <p className="mb-[20px] text-[24px] font-bold uppercase tracking-[0.08em]" style={{ color: accent }}>
              {slide.kicker}
            </p>
          )}
          {slide.title && (
            <h1 className="slide-display text-[68px] leading-[1.06]">
              <Inline nodes={slide.title} />
            </h1>
          )}
          <div className="mt-[28px] h-[6px] w-[120px] rounded-full" style={{ background: accent }} />
          <SlideBlocks blocks={slide.body} ctx={ctx} className="mt-[32px]" style={{ color: "var(--s-muted)" }} />
          <div ref={bodyRef} className="hidden" />
        </div>
      );
      break;

    case "split": {
      const imageSide = slide.imageSide;
      content = (
        <div className={`absolute inset-0 flex ${imageSide === "left" ? "flex-row-reverse" : "flex-row"}`}>
          <div className="flex min-w-0 flex-1 flex-col px-[64px] pb-[64px] pt-[40px]">
            {header}
            {slide.title && (
              <h1 className="slide-display mt-[14px] shrink-0 text-[46px] leading-[1.1]">
                <Inline nodes={slide.title} />
              </h1>
            )}
            <div ref={bodyRef} className="mt-[32px] flex min-h-0 flex-1 flex-col overflow-hidden" style={{ justifyContent: valign }}>
              <SlideBlocks blocks={slide.body} ctx={ctx} className="flex-1" style={{ justifyContent: valign }} />
            </div>
          </div>
          <div className="relative h-full w-[46%] shrink-0">
            {slide.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resolveImageUrl(slide.image)} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
            )}
          </div>
        </div>
      );
      break;
    }

    case "blank":
      content = (
        <div ref={bodyRef} className="absolute inset-0 flex flex-col overflow-hidden p-[48px]">
          <SlideBlocks blocks={slide.body} ctx={ctx} className="flex-1" style={{ justifyContent: valign }} />
        </div>
      );
      break;

    default: {
      const centered = slide.layout === "center";
      const isImage = slide.layout === "image";
      content = (
        <div className="absolute inset-0 flex flex-col px-[64px] pb-[64px] pt-[40px]">
          {!isImage && header}
          <div
            ref={bodyRef}
            className={`flex min-h-0 flex-1 flex-col overflow-hidden ${centered ? "items-center text-center" : ""}`}
            style={{ justifyContent: centered || isImage ? valign === "flex-start" ? "center" : valign : "flex-start" }}
          >
            {slide.title && (
              <h1
                className={`slide-display shrink-0 leading-[1.1] ${centered ? "max-w-[92%] text-[56px]" : isImage ? "text-[60px]" : "mt-[14px] text-[44px]"}`}
              >
                <Inline nodes={slide.title} />
              </h1>
            )}
            <SlideBlocks
              blocks={slide.body}
              ctx={ctx}
              className={`${slide.title ? "mt-[36px]" : ""} w-full ${centered || isImage ? "" : "flex-1"} ${centered ? "items-center" : ""}`}
              style={{ justifyContent: centered || isImage ? undefined : valign }}
            />
          </div>
        </div>
      );
    }
  }

  return (
    <div className={`slide-canvas slide-${theme} relative overflow-hidden`} style={style}>
      {bgLayer}
      {content}
      {footer}
    </div>
  );
}
