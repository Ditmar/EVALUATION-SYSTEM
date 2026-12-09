"use client";

import { useEffect, useState } from "react";
import { ACCENT_HEX, ACCENT_LABEL } from "@/lib/slides/theme";
import { ACCENT_COLORS, SLIDE_ASPECTS, type PresentationFrontmatter } from "@/lib/slides/types";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export interface DeckSettingsValue {
  frontmatter: Record<string, unknown>;
  slug: string;
}

/** Edits the frontmatter (title, theme, header...) through a form; the result is written back as YAML. */
export function DeckSettingsModal({
  open,
  frontmatter,
  slug,
  onClose,
  onSave,
}: {
  open: boolean;
  frontmatter: PresentationFrontmatter;
  slug: string;
  onClose: () => void;
  onSave: (value: DeckSettingsValue) => void;
}) {
  const [fm, setFm] = useState(frontmatter);
  const [tags, setTags] = useState(frontmatter.tags.join(", "));
  const [slugDraft, setSlugDraft] = useState(slug);

  useEffect(() => {
    if (!open) return;
    setFm(frontmatter);
    setTags(frontmatter.tags.join(", "));
    setSlugDraft(slug);
  }, [open, frontmatter, slug]);

  if (!open) return null;

  const text = (key: keyof PresentationFrontmatter, label: string, placeholder?: string) => (
    <div>
      <label className="label">{label}</label>
      <Input value={(fm[key] as string | null) ?? ""} placeholder={placeholder} onChange={(e) => setFm({ ...fm, [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-popover" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Ajustes de la presentación</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100" aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{text("title", "Título")}</div>
          <div className="sm:col-span-2">{text("subtitle", "Subtítulo")}</div>
          {text("author", "Autor")}
          {text("date", "Fecha", "2026-03-10")}
          {text("header", "Encabezado de cada diapositiva", "SEMINARIO DE SISTEMAS")}
          {text("footer", "Pie de página")}

          <div>
            <label className="label">Tema por defecto</label>
            <select className="input" value={fm.theme} onChange={(e) => setFm({ ...fm, theme: e.target.value as "light" | "dark" })}>
              <option value="light">Claro</option>
              <option value="dark">Oscuro</option>
            </select>
          </div>
          <div>
            <label className="label">Proporción</label>
            <select className="input" value={fm.aspect} onChange={(e) => setFm({ ...fm, aspect: e.target.value as PresentationFrontmatter["aspect"] })}>
              {Object.keys(SLIDE_ASPECTS).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="label">Color de acento</label>
            <div className="flex flex-wrap gap-2">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFm({ ...fm, accent: c })}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${fm.accent === c ? "border-slate-900" : "border-slate-200"}`}
                >
                  <span className="h-3.5 w-3.5 rounded-full" style={{ background: ACCENT_HEX[c] }} />
                  {ACCENT_LABEL[c]}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="label">Etiquetas (separadas por coma)</label>
            <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="arquitectura, apis" />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
            <input type="checkbox" checked={fm.numbering} onChange={(e) => setFm({ ...fm, numbering: e.target.checked })} />
            Numerar diapositivas
          </label>

          <div className="sm:col-span-2">
            <label className="label">Slug (enlace público: /slides/{slugDraft || "…"})</label>
            <Input value={slugDraft} onChange={(e) => setSlugDraft(e.target.value.toLowerCase())} />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={!fm.title.trim()}
            onClick={() =>
              onSave({
                slug: slugDraft.trim(),
                frontmatter: {
                  title: fm.title.trim(),
                  subtitle: fm.subtitle?.trim() || null,
                  author: fm.author?.trim() || null,
                  date: fm.date?.trim() || null,
                  header: fm.header?.trim() || null,
                  footer: fm.footer?.trim() || null,
                  theme: fm.theme,
                  accent: fm.accent,
                  aspect: fm.aspect,
                  numbering: fm.numbering ? null : false,
                  tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
                },
              })
            }
          >
            Aplicar
          </Button>
        </div>
      </div>
    </div>
  );
}
