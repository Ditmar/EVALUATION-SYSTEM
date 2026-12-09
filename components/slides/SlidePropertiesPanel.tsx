"use client";

import { useEffect, useState } from "react";
import { ACCENT_HEX, ACCENT_LABEL } from "@/lib/slides/theme";
import { ACCENT_COLORS, type Slide, type SlideLayout } from "@/lib/slides/types";

const LAYOUT_OPTIONS: Array<{ value: SlideLayout; label: string }> = [
  { value: "default", label: "Contenido" },
  { value: "title", label: "Portada" },
  { value: "section", label: "Separador de sección" },
  { value: "center", label: "Centrada (frase)" },
  { value: "split", label: "Imagen + texto" },
  { value: "image", label: "Imagen de fondo" },
  { value: "blank", label: "Libre (sin encabezado)" },
];

/**
 * Notion-style properties for the slide under the cursor. Every change
 * rewrites that slide's `{{slide ...}}` line in the Markdown — the form is a
 * view over the text, never a second source of truth.
 */
export function SlidePropertiesPanel({
  slide,
  onChange,
  onPickImage,
}: {
  slide: Slide;
  onChange: (attrs: Record<string, string>) => void;
  onPickImage: (field: "background" | "image") => void;
}) {
  const attrs = slide.attrs;
  const set = (key: string, value: string) => onChange({ ...attrs, [key]: value });

  return (
    <div className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
      <Field label="Diseño">
        <select className="input py-1.5" value={attrs.layout ?? "default"} onChange={(e) => set("layout", e.target.value === "default" ? "" : e.target.value)}>
          {LAYOUT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Tema">
        <div className="flex gap-1">
          {[
            ["", "Heredado"],
            ["light", "Claro"],
            ["dark", "Oscuro"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => set("theme", value)}
              className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium ${
                (attrs.theme ?? "") === value ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Etiqueta superior (kicker)">
        <CommitInput value={attrs.kicker ?? ""} placeholder="EJ. EVALUACIÓN PROPUESTA" onCommit={(v) => set("kicker", v)} />
      </Field>

      <Field label="Alineación vertical">
        <select className="input py-1.5" value={attrs.valign ?? ""} onChange={(e) => set("valign", e.target.value)}>
          <option value="">Automática</option>
          <option value="top">Arriba</option>
          <option value="center">Centro</option>
          <option value="bottom">Abajo</option>
        </select>
      </Field>

      <Field label="Color de acento" className="sm:col-span-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => set("accent", "")}
            className={`rounded-md border px-2 py-1 text-xs ${!attrs.accent ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-600"}`}
          >
            Heredado
          </button>
          {ACCENT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              title={ACCENT_LABEL[c]}
              aria-label={ACCENT_LABEL[c]}
              onClick={() => set("accent", c)}
              className={`h-6 w-6 rounded-full ring-offset-2 ${attrs.accent === c ? "ring-2 ring-slate-900" : ""}`}
              style={{ background: ACCENT_HEX[c] }}
            />
          ))}
        </div>
      </Field>

      <Field label="Fondo (imagen o color #hex)" className="sm:col-span-2">
        <div className="flex gap-2">
          <CommitInput value={attrs.background ?? ""} placeholder="asset:… o #0b1120" onCommit={(v) => set("background", v)} />
          <button type="button" className="btn-secondary shrink-0 px-3 py-1.5" onClick={() => onPickImage("background")}>
            Imagen…
          </button>
        </div>
      </Field>

      {(slide.layout === "split" || attrs.image) && (
        <Field label="Imagen lateral" className="sm:col-span-2">
          <div className="flex gap-2">
            <CommitInput value={attrs.image ?? ""} placeholder="asset:…" onCommit={(v) => set("image", v)} />
            <button type="button" className="btn-secondary shrink-0 px-3 py-1.5" onClick={() => onPickImage("image")}>
              Imagen…
            </button>
            <select className="input w-28 shrink-0 py-1.5" value={attrs.side ?? "right"} onChange={(e) => set("side", e.target.value === "right" ? "" : e.target.value)}>
              <option value="right">Derecha</option>
              <option value="left">Izquierda</option>
            </select>
          </div>
        </Field>
      )}

      <label className="flex items-center gap-2 text-slate-700 sm:col-span-2">
        <input type="checkbox" checked={attrs.number !== "false"} onChange={(e) => set("number", e.target.checked ? "" : "false")} />
        Mostrar número de diapositiva
      </label>
    </div>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <p className="mb-1 text-xs font-medium text-slate-500">{label}</p>
      {children}
    </div>
  );
}

/** Text input that only writes back to the Markdown on blur / Enter (not on every keystroke). */
function CommitInput({ value, placeholder, onCommit }: { value: string; placeholder?: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft !== value && onCommit(draft.replace(/"/g, "'"));
  return (
    <input
      className="input py-1.5"
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
}
