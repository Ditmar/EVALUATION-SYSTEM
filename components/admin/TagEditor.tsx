"use client";

import { useEffect, useId, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { TagBadge } from "@/components/admin/TagBadge";
import { MAX_TAGS, MAX_TAG_LENGTH, normalizeTag, normalizeTags, tagKey } from "@/lib/tags";

/**
 * Etiquetas de un examen o laboratorio. Cada cambio se guarda al momento con
 * PATCH `{ tags }` en `endpoint`. Sugiere las etiquetas que el docente ya usó.
 */
export function TagEditor({
  endpoint,
  initialTags,
  editable = true,
}: {
  endpoint: string;
  initialTags: string[];
  editable?: boolean;
}) {
  const { showToast } = useToast();
  const listId = useId();
  const [tags, setTags] = useState(initialTags);
  const [draft, setDraft] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editable) return;
    fetch("/api/admin/tags")
      .then((res) => res.json())
      .then((data) => setSuggestions(data.tags ?? []))
      .catch(() => {});
  }, [editable]);

  async function save(next: string[]) {
    const previous = tags;
    setTags(next);
    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTags(previous);
        showToast(data.error ?? "No se pudieron guardar las etiquetas.", "error");
      }
    } finally {
      setSaving(false);
    }
  }

  function add(raw: string) {
    const tag = normalizeTag(raw);
    setDraft("");
    if (!tag || tags.some((t) => tagKey(t) === tagKey(tag))) return;
    if (tags.length >= MAX_TAGS) {
      showToast(`Máximo ${MAX_TAGS} etiquetas.`, "error");
      return;
    }
    // Si ya existe con otra forma ("practica" vs "Práctica"), se usa la existente.
    const existing = suggestions.find((s) => tagKey(s) === tagKey(tag));
    save(normalizeTags([...tags, existing ?? tag]));
  }

  const available = suggestions.filter((s) => !tags.some((t) => tagKey(t) === tagKey(s)));

  if (!editable) {
    if (tags.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <TagBadge key={t} tag={t} />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <TagBadge key={t} tag={t}>
          <button
            type="button"
            onClick={() => save(tags.filter((x) => x !== t))}
            disabled={saving}
            className="-mr-0.5 rounded-full px-0.5 opacity-60 hover:opacity-100"
            aria-label={`Quitar etiqueta ${t}`}
          >
            ×
          </button>
        </TagBadge>
      ))}
      {tags.length < MAX_TAGS && (
        <>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                add(draft);
              } else if (e.key === "Backspace" && draft === "" && tags.length > 0) {
                save(tags.slice(0, -1));
              }
            }}
            onBlur={() => draft.trim() && add(draft)}
            list={listId}
            maxLength={MAX_TAG_LENGTH}
            disabled={saving}
            placeholder={tags.length === 0 ? "+ Agregar etiqueta (ej. Práctica)" : "+ etiqueta"}
            className="min-w-[10rem] rounded-full border border-dashed border-slate-300 bg-transparent px-2.5 py-0.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-brand-400 focus:outline-none"
          />
          <datalist id={listId}>
            {available.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </>
      )}
    </div>
  );
}
