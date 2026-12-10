"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parsePresentation } from "@/lib/slides/parse-presentation";
import { INTERACTIVE_EXAMPLE, SEMINAR_EXAMPLE } from "@/lib/slides/examples";
import { slideSize } from "@/lib/slides/theme";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { TextArea } from "@/components/ui/TextArea";
import { useToast } from "@/components/ui/ToastProvider";
import { SlideCanvas } from "./SlideCanvas";
import { SlideFrame } from "./SlideFrame";

interface PresentationSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  tags: string[];
  slideCount: number;
  status: "DRAFT" | "PUBLISHED";
  updatedAt: string;
  markdownSource: string;
}

function FirstSlide({ markdown }: { markdown: string }) {
  const deck = useMemo(() => parsePresentation(markdown).deck, [markdown]);
  const first = deck.slides[0];
  const { width, height } = slideSize(deck.frontmatter.aspect);
  if (!first) return <div className="aspect-video bg-slate-100" />;
  return (
    <SlideFrame width={width} height={height}>
      <SlideCanvas slide={first} frontmatter={deck.frontmatter} total={deck.slides.length} thumbnail />
    </SlideFrame>
  );
}

export function PresentationList() {
  const router = useRouter();
  const { showToast } = useToast();
  const [items, setItems] = useState<PresentationSummary[] | null>(null);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/admin/presentations")
      .then((r) => r.json())
      .then((d) => setItems(d.presentations ?? []))
      .catch(() => setItems([]));
  }, []);

  async function create(markdownSource?: string) {
    setCreating(true);
    try {
      const res = await fetch("/api/admin/presentations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(markdownSource ? { markdownSource } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo crear la presentación.");
      router.push(`/admin/slides/${data.presentation.id}`);
    } catch (e) {
      showToast((e as Error).message, "error");
      setCreating(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter((p) => !q || p.title.toLowerCase().includes(q) || p.tags.some((t) => t.toLowerCase().includes(q)));
  }, [items, query]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Diapositivas</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href="/admin/slides/guide" className="btn-secondary">
            Guía
          </Link>
          <Button variant="secondary" type="button" onClick={() => setImportOpen(true)} disabled={creating}>
            Importar Markdown
          </Button>
          <Button variant="secondary" type="button" onClick={() => create(SEMINAR_EXAMPLE)} disabled={creating}>
            Crear desde ejemplo
          </Button>
          <Button
            variant="secondary"
            type="button"
            onClick={() => create(INTERACTIVE_EXAMPLE)}
            disabled={creating}
            title="Clase con encuesta, preguntas con puntos, nube de palabras, retos de código y ranking"
          >
            Ejemplo interactivo
          </Button>
          <Button type="button" onClick={() => create()} disabled={creating}>
            {creating ? "Creando..." : "+ Nueva presentación"}
          </Button>
        </div>
      </div>

      {items && items.length > 0 && (
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por título o etiqueta..." className="mb-5 max-w-sm" />
      )}

      {items === null ? (
        <div className="flex items-center gap-2 text-slate-500">
          <Spinner /> Cargando presentaciones...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-300 p-10 text-center">
          <p className="text-slate-600">Aún no tienes presentaciones.</p>
          <p className="mt-1 text-sm text-slate-500">Crea una nueva, empieza desde el ejemplo o importa un archivo Markdown.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <Link key={p.id} href={`/admin/slides/${p.id}`} className="card-interactive block overflow-hidden">
              <div className="border-b border-slate-100">
                <FirstSlide markdown={p.markdownSource} />
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-medium leading-snug text-slate-900">{p.title}</h3>
                  <Badge tone={p.status === "PUBLISHED" ? "green" : "gray"} className="shrink-0">
                    {p.status === "PUBLISHED" ? "Publicada" : "Borrador"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {p.slideCount} diapositiva{p.slideCount === 1 ? "" : "s"} · editada {new Date(p.updatedAt).toLocaleDateString("es")}
                </p>
                {p.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.tags.map((t) => (
                      <Badge key={t} tone="blue">
                        {t}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}

      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" onClick={() => setImportOpen(false)}>
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-popover" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-1 text-lg font-semibold text-slate-900">Importar Markdown</h2>
            <p className="mb-3 text-sm text-slate-500">Pega el contenido o elige un archivo .md (frontmatter + diapositivas separadas por ---).</p>
            <input
              ref={fileRef}
              type="file"
              accept=".md,.markdown,text/markdown,text/plain"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setImportText(await f.text());
                e.target.value = "";
              }}
            />
            <TextArea value={importText} onChange={(e) => setImportText(e.target.value)} rows={14} className="font-mono text-xs" placeholder={"---\ntitle: Mi clase\n---\n\n# Primera diapositiva"} />
            <div className="mt-4 flex justify-between gap-3">
              <Button variant="secondary" type="button" onClick={() => fileRef.current?.click()}>
                Elegir archivo…
              </Button>
              <div className="flex gap-3">
                <Button variant="secondary" type="button" onClick={() => setImportOpen(false)}>
                  Cancelar
                </Button>
                <Button type="button" disabled={!importText.trim() || creating} onClick={() => create(importText)}>
                  Importar
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
