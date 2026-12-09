"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSlideTexts } from "@/lib/slides/edit-ops";
import { GUIDE_DECK } from "@/lib/slides/examples";
import { parsePresentation } from "@/lib/slides/parse-presentation";
import { slideSize } from "@/lib/slides/theme";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { SlideCanvas } from "./SlideCanvas";
import { SlideFrame } from "./SlideFrame";

const SHORTCUTS: Array<[string, string]> = [
  ["→ / Espacio / clic", "Siguiente"],
  ["← / clic a la izquierda", "Anterior"],
  ["F", "Pantalla completa"],
  ["O", "Vista general"],
  ["N", "Notas (solo docente)"],
  ["P", "Vista de presentador (otra ventana, sincronizada)"],
];

/** Every guide slide next to the exact Markdown that produced it. */
export function SlideGuide() {
  const router = useRouter();
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);
  const { deck } = useMemo(() => parsePresentation(GUIDE_DECK), []);
  const { frontmatterText, slides: texts } = useMemo(() => getSlideTexts(GUIDE_DECK), []);
  const { width, height } = slideSize(deck.frontmatter.aspect);

  async function copyAsPresentation() {
    setCreating(true);
    const res = await fetch("/api/admin/presentations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markdownSource: GUIDE_DECK }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCreating(false);
      return showToast(data.error ?? "No se pudo crear la copia.", "error");
    }
    router.push(`/admin/slides/${data.presentation.id}`);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <Link href="/admin/slides" className="text-sm text-slate-500 hover:text-slate-800">
            ← Presentaciones
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Guía de diapositivas</h1>
          <p className="text-sm text-slate-500">A la izquierda, el Markdown; a la derecha, cómo se ve. La especificación completa está en lib/slides/slides-spec.md.</p>
        </div>
        <Button type="button" className="ml-auto" onClick={copyAsPresentation} disabled={creating}>
          {creating ? "Creando..." : "Abrir la guía como presentación editable"}
        </Button>
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-2 font-semibold text-slate-900">Frontmatter (inicio del archivo)</h2>
          <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs leading-relaxed text-slate-100">{frontmatterText}</pre>
          <p className="mt-2 text-xs text-slate-500">
            Claves: title (obligatoria), subtitle, author, date, header, footer, theme (light|dark), accent, aspect (16:9|16:10|4:3), numbering, tags.
          </p>
        </div>
        <div className="card p-5 text-sm text-slate-700">
          <h2 className="mb-2 font-semibold text-slate-900">Al presentar</h2>
          <ul className="space-y-1">
            {SHORTCUTS.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-4">
                <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 font-mono text-xs">{k}</kbd>
                <span>{v}</span>
              </li>
            ))}
          </ul>
          <h2 className="mb-2 mt-4 font-semibold text-slate-900">Componentes</h2>
          <p className="text-xs leading-relaxed text-slate-600">
            {"{{slide}} {{columns}}…{{col}}…{{/columns}} {{cards}} {{stats}} {{panel}} {{callout}} {{image}} {{spacer}} {{notes}}"} · ###### ETIQUETA {"{color}"} · - [x] / - [ ] · ```mermaid · $LaTeX$
          </p>
        </div>
      </section>

      {deck.slides.map((slide, i) => (
        <section key={i} className="grid items-start gap-4 lg:grid-cols-2">
          <pre className="max-h-[420px] overflow-auto rounded-xl bg-slate-900 p-4 text-xs leading-relaxed text-slate-100">{texts[i]}</pre>
          <SlideFrame width={width} height={height} className="rounded-xl shadow-card ring-1 ring-slate-200">
            <SlideCanvas slide={slide} frontmatter={deck.frontmatter} total={deck.slides.length} />
          </SlideFrame>
        </section>
      ))}
    </div>
  );
}
