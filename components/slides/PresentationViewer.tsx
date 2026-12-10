"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { parsePresentation } from "@/lib/slides/parse-presentation";
import { slideSize } from "@/lib/slides/theme";
import type { PresentationDeck } from "@/lib/slides/types";
import { SlideCanvas } from "./SlideCanvas";
import { SlideFrame } from "./SlideFrame";
import { Inline, SlideBlocks } from "./SlideBlocks";

export function useDeck(markdown: string): PresentationDeck {
  return useMemo(() => parsePresentation(markdown).deck, [markdown]);
}

function indexFromHash(total: number): number {
  if (typeof window === "undefined") return 0;
  const n = Number(window.location.hash.replace("#", ""));
  return Number.isInteger(n) && n >= 1 ? Math.min(n, Math.max(total, 1)) - 1 : 0;
}

/**
 * Keeps several windows of the same presentation on the same slide (the
 * projector window and the presenter console) through a BroadcastChannel.
 */
export function useSlideSync(channelName: string | null, total: number) {
  const [index, setIndexState] = useState(0);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    setIndexState(indexFromHash(total));
  }, [total]);

  useEffect(() => {
    if (!channelName || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(`slides:${channelName}`);
    channelRef.current = channel;
    channel.onmessage = (e) => {
      if (e.data?.type === "goto" && Number.isInteger(e.data.index)) setIndexState(e.data.index);
      if (e.data?.type === "hello") channel.postMessage({ type: "goto", index: indexRef.current });
    };
    channel.postMessage({ type: "hello" });
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [channelName]);

  const setIndex = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(total - 1, next));
      setIndexState(clamped);
      channelRef.current?.postMessage({ type: "goto", index: clamped });
      if (typeof window !== "undefined") window.history.replaceState(null, "", `#${clamped + 1}`);
    },
    [total]
  );

  return [index, setIndex] as const;
}

export function useSlideKeys(handlers: { next: () => void; prev: () => void; first: () => void; last: () => void; extra?: (e: KeyboardEvent) => boolean }) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const h = ref.current;
      if (h.extra?.(e)) return;
      switch (e.key) {
        case "ArrowRight":
        case "ArrowDown":
        case "PageDown":
        case " ":
        case "Enter":
          e.preventDefault();
          h.next();
          break;
        case "ArrowLeft":
        case "ArrowUp":
        case "PageUp":
        case "Backspace":
          e.preventDefault();
          h.prev();
          break;
        case "Home":
          h.first();
          break;
        case "End":
          h.last();
          break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

export interface PresentationViewerProps {
  markdown: string;
  /** BroadcastChannel id shared with the presenter console. */
  syncId?: string;
  /** Notes (N) are only offered to the author, never on the public link. */
  allowNotes?: boolean;
  exitHref?: string;
  presenterHref?: string;
  printHref?: string;
  /**
   * Live sessions: the server owns the current slide. `controlled.index`
   * replaces the BroadcastChannel sync and navigation goes to `onNavigate`.
   */
  controlled?: { index: number; onNavigate: (index: number) => void };
  /** Extra keyboard shortcuts; return true when handled. */
  onKey?: (e: KeyboardEvent) => boolean;
  /** Rendered above the slide (live controls, join screen). */
  overlay?: ReactNode;
}

export function PresentationViewer({ markdown, syncId, allowNotes = false, exitHref, presenterHref, printHref, controlled, onKey, overlay }: PresentationViewerProps) {
  const deck = useDeck(markdown);
  const total = deck.slides.length;
  const [syncIndex, setSyncIndex] = useSlideSync(controlled ? null : syncId ?? null, total);
  const index = controlled ? Math.max(0, Math.min(total - 1, controlled.index)) : syncIndex;
  const onNavigate = controlled?.onNavigate;
  const setIndex = useCallback(
    (next: number) => {
      if (onNavigate) onNavigate(Math.max(0, Math.min(total - 1, next)));
      else setSyncIndex(next);
    },
    [onNavigate, setSyncIndex, total]
  );
  const [overview, setOverview] = useState(false);
  const [notes, setNotes] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const touchStart = useRef<number | null>(null);
  const { width, height } = slideSize(deck.frontmatter.aspect);

  const next = useCallback(() => setIndex(index + 1), [index, setIndex]);
  const prev = useCallback(() => setIndex(index - 1), [index, setIndex]);

  useSlideKeys({
    next,
    prev,
    first: () => setIndex(0),
    last: () => setIndex(total - 1),
    extra: (e) => {
      if (onKey?.(e)) return true;
      const key = e.key.toLowerCase();
      if (key === "f") toggleFullscreen();
      else if (key === "o" || key === "g") setOverview((v) => !v);
      else if (key === "n" && allowNotes) setNotes((v) => !v);
      else if (key === "escape" && overview) setOverview(false);
      else if (key === "p" && presenterHref) window.open(presenterHref, "slides-presenter");
      else return false;
      return true;
    },
  });

  const poke = useCallback(() => {
    setControlsVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControlsVisible(false), 2500);
  }, []);
  useEffect(() => {
    poke();
    return () => clearTimeout(hideTimer.current);
  }, [poke]);

  useEffect(() => {
    document.title = `${deck.frontmatter.title} · ${index + 1}/${total}`;
  }, [deck.frontmatter.title, index, total]);

  const slide = deck.slides[index];

  if (total === 0) {
    return <div className="flex h-screen items-center justify-center bg-black text-slate-400">Esta presentación no tiene diapositivas.</div>;
  }

  return (
    <div
      className={`fixed inset-0 select-none bg-black ${controlsVisible ? "" : "cursor-none"}`}
      onMouseMove={poke}
      onTouchStart={(e) => (touchStart.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchStart.current === null) return;
        const dx = e.changedTouches[0].clientX - touchStart.current;
        if (Math.abs(dx) > 50) (dx < 0 ? next : prev)();
        touchStart.current = null;
      }}
    >
      <div className="absolute left-0 right-0 top-0 z-10 h-[3px] bg-white/10">
        <div className="h-full bg-cyan-400 transition-all" style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>

      <div
        className="absolute inset-0"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a, button, [data-live-control]")) return;
          const x = e.clientX / window.innerWidth;
          (x < 0.3 ? prev : next)();
        }}
      >
        {slide && (
          <SlideFrame width={width} height={height} fit="contain" className="h-full w-full">
            <SlideCanvas key={index} slide={slide} frontmatter={deck.frontmatter} total={total} />
          </SlideFrame>
        )}
      </div>

      {overlay}

      {notes && slide && (
        <div className="absolute inset-x-0 bottom-0 z-20 max-h-[40vh] overflow-y-auto border-t border-white/10 bg-slate-950/95 px-8 py-5 text-lg text-slate-200">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Notas · diapositiva {index + 1}</p>
          {slide.notes.length ? (
            <div className="slide-dark space-y-2 [&_p]:text-lg">
              <SlideBlocks blocks={slide.notes} ctx={{ theme: "dark", thumbnail: true }} />
            </div>
          ) : (
            <p className="text-slate-500">Sin notas.</p>
          )}
        </div>
      )}

      <div
        className={`absolute bottom-4 right-4 z-30 flex items-center gap-1 rounded-xl bg-slate-900/90 p-1.5 text-sm text-slate-200 shadow-lg transition-opacity ${
          controlsVisible || overview ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <ControlButton onClick={prev} label="Anterior (←)">‹</ControlButton>
        <span className="min-w-[64px] text-center tabular-nums">
          {index + 1} / {total}
        </span>
        <ControlButton onClick={next} label="Siguiente (→)">›</ControlButton>
        <span className="mx-1 h-5 w-px bg-white/15" />
        <ControlButton onClick={() => setOverview((v) => !v)} label="Vista general (O)">▦</ControlButton>
        {allowNotes && <ControlButton onClick={() => setNotes((v) => !v)} label="Notas (N)">✎</ControlButton>}
        {presenterHref && <ControlButton onClick={() => window.open(presenterHref, "slides-presenter")} label="Vista de presentador (P)">⧉</ControlButton>}
        {printHref && <ControlButton onClick={() => window.open(printHref, "_blank")} label="Exportar PDF">⤓</ControlButton>}
        <ControlButton onClick={toggleFullscreen} label="Pantalla completa (F)">⛶</ControlButton>
        {exitHref && (
          <a href={exitHref} className="rounded-lg px-2.5 py-1.5 hover:bg-white/10" title="Salir">
            ✕
          </a>
        )}
      </div>

      {overview && (
        <div className="absolute inset-0 z-40 overflow-y-auto bg-slate-950/95 p-8" onClick={() => setOverview(false)}>
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
            {deck.slides.map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex(i);
                  setOverview(false);
                }}
                className={`overflow-hidden rounded-lg text-left ring-2 transition ${i === index ? "ring-cyan-400" : "ring-transparent hover:ring-white/40"}`}
              >
                <SlideFrame width={width} height={height}>
                  <SlideCanvas slide={s} frontmatter={deck.frontmatter} total={total} thumbnail />
                </SlideFrame>
                <p className="truncate bg-slate-900 px-2 py-1 text-xs text-slate-400">
                  {i + 1}. {s.title ? <Inline nodes={s.title} /> : "Sin título"}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ControlButton({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={label}
      aria-label={label}
      className="rounded-lg px-2.5 py-1.5 text-base leading-none hover:bg-white/10"
    >
      {children}
    </button>
  );
}
