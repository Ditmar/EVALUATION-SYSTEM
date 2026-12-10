"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { slideSize } from "@/lib/slides/theme";
import { SlideCanvas } from "./SlideCanvas";
import { SlideFrame } from "./SlideFrame";
import { SlideBlocks } from "./SlideBlocks";
import { useDeck, useSlideKeys, useSlideSync } from "./PresentationViewer";

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h > 0 ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/**
 * Presenter console for the teacher's own screen: current and next slide,
 * speaker notes and a timer. It drives the projector window (opened from
 * here) through the same BroadcastChannel, in both directions.
 */
export function PresenterConsole({
  markdown,
  syncId,
  projectorHref,
  controlled,
  livePanel,
}: {
  markdown: string;
  syncId: string;
  projectorHref: string;
  /** Live sessions: the server owns the current slide (see PresentationViewer). */
  controlled?: { index: number; onNavigate: (index: number) => void };
  /** Live controls and results, shown above the notes. */
  livePanel?: ReactNode;
}) {
  const deck = useDeck(markdown);
  const total = deck.slides.length;
  const [syncIndex, setSyncIndex] = useSlideSync(controlled ? null : syncId, total);
  const index = controlled ? Math.max(0, Math.min(total - 1, controlled.index)) : syncIndex;
  const onNavigate = controlled?.onNavigate;
  const setIndex = useCallback(
    (next: number) => {
      if (onNavigate) onNavigate(Math.max(0, Math.min(total - 1, next)));
      else setSyncIndex(next);
    },
    [onNavigate, setSyncIndex, total]
  );
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const { width, height } = slideSize(deck.frontmatter.aspect);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useSlideKeys({ next: () => setIndex(index + 1), prev: () => setIndex(index - 1), first: () => setIndex(0), last: () => setIndex(total - 1) });

  const current = deck.slides[index];
  const upcoming = deck.slides[index + 1];

  return (
    <div className="flex h-screen flex-col gap-4 bg-slate-950 p-5 text-slate-200">
      <div className="flex items-center gap-4">
        <h1 className="truncate text-lg font-semibold">{deck.frontmatter.title}</h1>
        <span className="text-sm tabular-nums text-slate-400">
          {index + 1} / {total}
        </span>
        <div className="ml-auto flex items-center gap-3">
          <span className="font-mono text-2xl tabular-nums text-cyan-300">{formatElapsed(now - startedAt)}</span>
          <button type="button" className="rounded-lg border border-white/15 px-3 py-1.5 text-sm hover:bg-white/10" onClick={() => setStartedAt(Date.now())}>
            Reiniciar
          </button>
          <span className="text-sm tabular-nums text-slate-500">{new Date(now).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}</span>
          <button
            type="button"
            className="rounded-lg bg-cyan-500 px-3 py-1.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
            onClick={() => window.open(`${projectorHref}#${index + 1}`, "slides-projector")}
          >
            Abrir proyección
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[3fr_2fr] gap-5">
        <div className="flex min-h-0 flex-col gap-3">
          {current && (
            <SlideFrame width={width} height={height} fit="contain" className="min-h-0 flex-1 rounded-lg">
              <SlideCanvas slide={current} frontmatter={deck.frontmatter} total={total} />
            </SlideFrame>
          )}
          <div className="flex justify-center gap-3">
            <button type="button" className="rounded-lg border border-white/15 px-6 py-2 hover:bg-white/10" onClick={() => setIndex(index - 1)}>
              ← Anterior
            </button>
            <button type="button" className="rounded-lg bg-white/10 px-6 py-2 hover:bg-white/20" onClick={() => setIndex(index + 1)}>
              Siguiente →
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-4">
          {livePanel}
          <div className={livePanel ? "hidden 2xl:block" : undefined}>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Siguiente</p>
            {upcoming ? (
              <SlideFrame width={width} height={height} className="rounded-lg opacity-90">
                <SlideCanvas slide={upcoming} frontmatter={deck.frontmatter} total={total} thumbnail />
              </SlideFrame>
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-white/15 text-sm text-slate-500">Fin de la presentación</div>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-white/10 bg-slate-900 p-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Notas</p>
            {current?.notes.length ? (
              <div className="slide-dark text-[20px] leading-relaxed">
                <SlideBlocks blocks={current.notes} ctx={{ theme: "dark", thumbnail: true }} />
              </div>
            ) : (
              <p className="text-slate-500">Esta diapositiva no tiene notas. Agrégalas con {"{{notes}} … {{/notes}}"}.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
