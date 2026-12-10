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
  ["J", "En vivo: QR y código para unirse"],
  ["S", "En vivo: iniciar / cerrar la actividad"],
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
          <h2 className="mb-2 mt-4 font-semibold text-slate-900">Interactivas (en vivo)</h2>
          <p className="text-xs leading-relaxed text-slate-600">
            {'{{quiz}} {{poll}} {{open}} {{challenge}}…{{test input="…" output="…"}}…{{/challenge}} {{leaderboard}}'} · atributos id, time, points
          </p>
        </div>
      </section>

      <section className="card space-y-3 p-5 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">Clases en vivo: cómo funcionan</h2>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Agrega actividades con el menú <b>/</b> (grupo «Interactivas») o copiando las diapositivas de abajo. Hay una por diapositiva; el <code>id</code> debe ser
            único.
          </li>
          <li>
            En el editor pulsa <b>● En vivo</b> → <b>Iniciar sesión en vivo</b>. Puedes limitarla a los inscritos de una materia: el reporte listará también a los
            ausentes.
          </li>
          <li>
            Se abre la proyección y quedas en la vista de presentador. En la proyección, <kbd className="rounded border px-1">J</kbd> muestra el QR y el código de 6
            dígitos; los estudiantes entran a <b>/live</b> con su cuenta (sin cuenta no pueden participar). Al unirse queda registrada su asistencia.
          </li>
          <li>
            En cada diapositiva interactiva, <kbd className="rounded border px-1">S</kbd> o <b>▶ Iniciar</b> abre la actividad con su cronómetro. Al acabar el tiempo
            (o con <b>■ Cerrar</b>) se muestran los resultados y el ranking de <b>puntos obtenidos</b>; cada estudiante ve sus puntos y su puesto.
          </li>
          <li>
            Puntos: <b>quiz</b> 50–100% según la rapidez si acierta (una sola respuesta); <b>poll</b> y <b>open</b> dan puntos por participar; <b>challenge</b> es
            proporcional a las pruebas aprobadas (cuenta el mejor envío). <code>{"{{leaderboard}}"}</code> muestra el acumulado.
          </li>
          <li>
            Al final, <b>Terminar sesión</b>. En <b>Asistencia y resultados</b> están la asistencia y los puntos por actividad, exportables a CSV.
          </li>
        </ol>
        <p className="text-xs text-slate-500">
          Las respuestas correctas y las pruebas ocultas nunca se envían al navegador de los estudiantes. Para una clase completa de ejemplo usa «Ejemplo
          interactivo» en la lista de presentaciones.
        </p>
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
