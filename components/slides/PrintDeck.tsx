"use client";

import { slideSize } from "@/lib/slides/theme";
import { SlideCanvas } from "./SlideCanvas";
import { useDeck } from "./PresentationViewer";

/**
 * Every slide at its native size, one per printed page. "Guardar como PDF"
 * in the browser's print dialog produces a PDF that matches the projector.
 */
export function PrintDeck({ markdown, backHref }: { markdown: string; backHref?: string }) {
  const deck = useDeck(markdown);
  const { width, height } = slideSize(deck.frontmatter.aspect);

  return (
    <div className="min-h-screen bg-slate-200 print:bg-white">
      <style>{`@page { size: ${width}px ${height}px; margin: 0; } @media print { html, body { width: ${width}px; } }`}</style>
      <div className="slide-print-hide sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-300 bg-white px-6 py-3 text-sm shadow-sm">
        <strong className="text-slate-900">{deck.frontmatter.title}</strong>
        <span className="text-slate-500">{deck.slides.length} diapositivas</span>
        <span className="text-slate-500">
          En el diálogo elige <b>Guardar como PDF</b>, márgenes <b>Ninguno</b> y activa <b>Gráficos de fondo</b>.
        </span>
        <div className="ml-auto flex gap-2">
          {backHref && (
            <a href={backHref} className="btn-secondary">
              Volver
            </a>
          )}
          <button type="button" className="btn-primary" onClick={() => window.print()}>
            Imprimir / Guardar PDF
          </button>
        </div>
      </div>
      <div className="flex flex-col items-center gap-6 py-6 print:block print:gap-0 print:py-0">
        {deck.slides.map((slide) => (
          <div key={slide.index} className="slide-print-page shadow-lg print:shadow-none" style={{ width, height, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
            <SlideCanvas slide={slide} frontmatter={deck.frontmatter} total={deck.slides.length} />
          </div>
        ))}
      </div>
    </div>
  );
}
