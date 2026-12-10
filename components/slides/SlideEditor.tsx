"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { assetMarkdown } from "@/lib/media/asset-url";
import { baseName, formatBytes, isTooLarge, uploadAsset, type MediaAssetDto } from "@/lib/media/client";
import { deleteSlide, duplicateSlide, insertSlide, minimalChange, moveSlide, setFrontmatter, setSlideAttributes, slideIndexAtLine } from "@/lib/slides/edit-ops";
import { formatParseError, parsePresentation } from "@/lib/slides/parse-presentation";
import { BLOCK_TEMPLATES, resolveCursor } from "@/lib/slides/templates";
import { slideSize } from "@/lib/slides/theme";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { MediaPickerModal } from "@/components/media/MediaPickerModal";
import { DeckSettingsModal, type DeckSettingsValue } from "./DeckSettingsModal";
import { SlideCanvas } from "./SlideCanvas";
import { SlideFrame } from "./SlideFrame";
import { SlidePropertiesPanel } from "./SlidePropertiesPanel";
import { Inline } from "./SlideBlocks";
import { slideEditorExtensions, type SlideEditorHooks } from "./editor-extensions";

export interface SlideEditorInitial {
  id: string;
  slug: string;
  status: "DRAFT" | "PUBLISHED";
  markdownSource: string;
  updatedAt: string;
}

type SaveState = "saved" | "dirty" | "saving" | "error";
type PickerPurpose = { kind: "insert"; pos: number } | { kind: "attr"; field: "background" | "image" } | null;

const AUTOSAVE_MS = 2500;

export function SlideEditor({ initial }: { initial: SlideEditorInitial }) {
  const router = useRouter();
  const { showToast } = useToast();
  const cmRef = useRef<ReactCodeMirrorRef>(null);

  const [source, setSource] = useState(initial.markdownSource);
  const [slug, setSlug] = useState(initial.slug);
  const [status, setStatus] = useState(initial.status);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [cursorLine, setCursorLine] = useState(1);
  const [overflow, setOverflow] = useState(false);
  const [picker, setPicker] = useState<PickerPurpose>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newSlideOpen, setNewSlideOpen] = useState(false);
  const [showProps, setShowProps] = useState(true);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const savedRef = useRef({ source: initial.markdownSource, updatedAt: initial.updatedAt });
  const sourceRef = useRef(source);
  sourceRef.current = source;

  // Parsing runs on a deferred copy so typing never waits for the preview.
  const deferredSource = useDeferredValue(source);
  const { deck, errors } = useMemo(() => parsePresentation(deferredSource), [deferredSource]);
  const total = deck.slides.length;
  const currentIndex = total ? Math.min(slideIndexAtLine(deck.slides, cursorLine), total - 1) : -1;
  const current = currentIndex >= 0 ? deck.slides[currentIndex] : null;
  const { width, height } = slideSize(deck.frontmatter.aspect);

  // ---- Editor document helpers ---------------------------------------------

  const view = () => cmRef.current?.view ?? null;

  /** Applies a whole new source as a minimal edit, so undo and the cursor keep working. */
  const applySource = useCallback((next: string) => {
    const v = view();
    if (!v) {
      setSource(next);
      return;
    }
    const change = minimalChange(v.state.doc.toString(), next);
    if (change) v.dispatch({ changes: change, userEvent: "input" });
  }, []);

  const goToLine = useCallback((lineNumber: number, focus = true) => {
    const v = view();
    if (!v) return;
    const line = v.state.doc.line(Math.max(1, Math.min(lineNumber, v.state.doc.lines)));
    v.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
    if (focus) v.focus();
    setCursorLine(line.number);
  }, []);

  const goToSlide = useCallback(
    (index: number) => {
      const s = deck.slides[index];
      if (!s) return;
      goToLine(s.directiveLines ? s.directiveLines.to + 1 : s.startLine);
    },
    [deck.slides, goToLine]
  );

  const insertAt = useCallback((pos: number, text: string) => {
    const v = view();
    if (!v) return;
    const line = v.state.doc.lineAt(pos);
    const needsBreak = line.text.trim().length > 0;
    const insert = needsBreak ? `\n${text}\n` : text;
    const at = needsBreak ? line.to : pos;
    v.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true });
    v.focus();
  }, []);

  // ---- Saving ----------------------------------------------------------------

  const save = useCallback(async (): Promise<boolean> => {
    const toSave = sourceRef.current;
    if (toSave === savedRef.current.source) {
      setSaveState("saved");
      return true;
    }
    setSaveState("saving");
    try {
      const res = await fetch(`/api/admin/presentations/${initial.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdownSource: toSave, baseUpdatedAt: savedRef.current.updatedAt }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveState("error");
        setSaveError(data.error ?? "No se pudo guardar.");
        return false;
      }
      savedRef.current = { source: toSave, updatedAt: data.presentation.updatedAt };
      setSaveError(null);
      setSaveState(sourceRef.current === toSave ? "saved" : "dirty");
      return true;
    } catch {
      setSaveState("error");
      setSaveError("Sin conexión: los cambios siguen en esta pestaña.");
      return false;
    }
  }, [initial.id]);

  // Autosave after a pause in typing.
  useEffect(() => {
    if (source === savedRef.current.source) return;
    setSaveState((s) => (s === "saving" ? s : "dirty"));
    const t = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [source, save]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (sourceRef.current !== savedRef.current.source) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  async function patchMeta(body: Record<string, unknown>, success: string): Promise<boolean> {
    if (!(await save())) {
      showToast("Primero hay que guardar los cambios del contenido.", "error");
      return false;
    }
    const res = await fetch(`/api/admin/presentations/${initial.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast([data.error ?? "No se pudo actualizar.", ...(data.issues ?? []).slice(0, 2)].join(" "), "error");
      return false;
    }
    savedRef.current.updatedAt = data.presentation.updatedAt;
    setStatus(data.presentation.status);
    setSlug(data.presentation.slug);
    showToast(success, "success");
    router.refresh();
    return true;
  }

  async function openPresentation(path: "present" | "presenter" | "print") {
    // Open synchronously (popup blockers), then point it at the saved version.
    const win = window.open("about:blank", path === "presenter" ? "slides-presenter" : "_blank");
    await save();
    const hash = currentIndex >= 0 ? `#${currentIndex + 1}` : "";
    const url =
      path === "present"
        ? `/admin/slides/${initial.id}/present${hash}`
        : path === "presenter"
          ? `/admin/slides/${initial.id}/present?view=presenter${hash}`
          : `/admin/slides/${initial.id}/print`;
    if (win) win.location.href = url;
  }

  async function duplicatePresentation() {
    await save();
    const res = await fetch(`/api/admin/presentations/${initial.id}/duplicate`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return showToast(data.error ?? "No se pudo duplicar.", "error");
    router.push(`/admin/slides/${data.presentation.id}`);
  }

  async function deletePresentation() {
    if (!window.confirm("¿Eliminar esta presentación? Las imágenes de la biblioteca no se borran.")) return;
    const res = await fetch(`/api/admin/presentations/${initial.id}`, { method: "DELETE" });
    if (!res.ok) return showToast("No se pudo eliminar.", "error");
    savedRef.current.source = sourceRef.current; // skip the unsaved-changes prompt
    router.push("/admin/slides");
    router.refresh();
  }

  // ---- Images ----------------------------------------------------------------

  const uploadImages = useCallback(
    async (files: File[], pos: number) => {
      for (const file of files) {
        if (isTooLarge(file)) {
          showToast(`"${file.name}" pesa ${formatBytes(file.size)} (máx. 10 MB). Redúcela en Imágenes → Editar.`, "error");
          continue;
        }
        const token = `![Subiendo ${baseName(file.name).replace(/[[\]]/g, "")}… ${Math.random().toString(36).slice(2, 7)}]()`;
        insertAt(pos, token);
        try {
          const asset = await uploadAsset(file, { name: baseName(file.name) });
          const v = view();
          const doc = v?.state.doc.toString() ?? "";
          const at = doc.indexOf(token);
          if (v && at >= 0) v.dispatch({ changes: { from: at, to: at + token.length, insert: assetMarkdown(asset.id, asset.alt || asset.name) } });
        } catch (e) {
          const v = view();
          const at = v?.state.doc.toString().indexOf(token) ?? -1;
          if (v && at >= 0) v.dispatch({ changes: { from: at, to: at + token.length, insert: "" } });
          showToast((e as Error).message, "error");
        }
      }
    },
    [insertAt, showToast]
  );

  function onPicked(asset: MediaAssetDto) {
    const purpose = picker;
    setPicker(null);
    if (!purpose) return;
    if (purpose.kind === "insert") {
      insertAt(purpose.pos, assetMarkdown(asset.id, asset.alt || asset.name));
    } else if (current) {
      applySource(setSlideAttributes(sourceRef.current, current, { ...current.attrs, [purpose.field]: `asset:${asset.id}` }));
    }
  }

  // ---- CodeMirror wiring -----------------------------------------------------

  const hooksRef = useRef<SlideEditorHooks>({ save: () => {}, requestImage: () => {}, uploadImages: () => {} });
  hooksRef.current = {
    save: () => void save().then((ok) => ok && showToast("Guardado.", "success")),
    requestImage: (pos) => setPicker({ kind: "insert", pos }),
    uploadImages: (files, pos) => void uploadImages(files, pos),
  };
  const extensions = useMemo(() => slideEditorExtensions(hooksRef), []);

  // ---- Slide operations ------------------------------------------------------

  function addSlide(templateId: string) {
    setNewSlideOpen(false);
    const template = BLOCK_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;
    const { text } = resolveCursor(template.text.replace(/^---\n\n/, ""));
    const { source: next, index } = insertSlide(sourceRef.current, currentIndex, text);
    applySource(next);
    // Jump to the new slide once it's parsed.
    setTimeout(() => {
      const s = parsePresentation(next).deck.slides[index];
      if (s) goToLine(s.directiveLines ? s.directiveLines.to + 1 : s.startLine);
    }, 0);
  }

  function runSlideOp(kind: "duplicate" | "delete" | "up" | "down", index: number) {
    const src = sourceRef.current;
    let next = src;
    let target = index;
    if (kind === "duplicate") {
      next = duplicateSlide(src, index);
      target = index + 1;
    } else if (kind === "delete") {
      if (total <= 1) return showToast("La presentación necesita al menos una diapositiva.", "warning");
      next = deleteSlide(src, index);
      target = Math.max(0, index - 1);
    } else {
      target = kind === "up" ? index - 1 : index + 1;
      if (target < 0 || target >= total) return;
      next = moveSlide(src, index, target);
    }
    applySource(next);
    setTimeout(() => {
      const s = parsePresentation(next).deck.slides[target];
      if (s) goToLine(s.startLine, false);
    }, 0);
  }

  function applySettings(value: DeckSettingsValue) {
    setSettingsOpen(false);
    applySource(setFrontmatter(sourceRef.current, value.frontmatter));
    if (value.slug && value.slug !== slug) void patchMeta({ slug: value.slug }, "Slug actualizado.");
  }

  const saveLabel: Record<SaveState, string> = { saved: "Guardado", dirty: "Cambios sin guardar", saving: "Guardando…", error: "Error al guardar" };

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/admin/slides" className="text-sm text-slate-500 hover:text-slate-800">
          ← Presentaciones
        </Link>
        <h1 className="ml-2 max-w-[32ch] truncate text-lg font-semibold text-slate-900" title={deck.frontmatter.title}>
          {deck.frontmatter.title}
        </h1>
        <Badge tone={status === "PUBLISHED" ? "green" : "gray"}>{status === "PUBLISHED" ? "Publicada" : "Borrador"}</Badge>
        <span
          className={`text-xs ${saveState === "error" ? "text-red-600" : saveState === "saved" ? "text-emerald-600" : "text-slate-500"}`}
          title={saveError ?? undefined}
        >
          {saveLabel[saveState]}
          {saveState === "error" && saveError ? `: ${saveError}` : ""}
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="secondary" type="button" className="px-3 py-1.5" onClick={() => setSettingsOpen(true)}>
            Ajustes
          </Button>
          <Button variant="secondary" type="button" className="px-3 py-1.5" onClick={() => setPicker({ kind: "insert", pos: view()?.state.selection.main.head ?? 0 })}>
            Insertar imagen
          </Button>
          <Button variant="secondary" type="button" className="px-3 py-1.5" onClick={() => openPresentation("print")}>
            PDF
          </Button>
          <Button variant="secondary" type="button" className="px-3 py-1.5" onClick={() => openPresentation("presenter")}>
            Presentador
          </Button>
          {status === "PUBLISHED" ? (
            <>
              <a href={`/slides/${slug}`} target="_blank" rel="noreferrer" className="btn-secondary px-3 py-1.5">
                Ver enlace público
              </a>
              <Button variant="secondary" type="button" className="px-3 py-1.5" onClick={() => patchMeta({ status: "DRAFT" }, "Presentación despublicada.")}>
                Despublicar
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              type="button"
              className="px-3 py-1.5"
              disabled={errors.length > 0}
              title={errors.length ? "Corrige los errores para publicar" : "Cualquiera con el enlace podrá verla"}
              onClick={() => patchMeta({ status: "PUBLISHED" }, "Publicada: cualquiera con el enlace puede verla.")}
            >
              Publicar
            </Button>
          )}
          <Button
            variant="secondary"
            type="button"
            className="px-3 py-1.5"
            title="Sesión con encuestas, preguntas y retos de código: los estudiantes participan con su cuenta"
            onClick={async () => {
              await save();
              router.push(`/admin/slides/${initial.id}/live`);
            }}
          >
            <span className="mr-1 text-rose-500">●</span>En vivo
          </Button>
          <Button type="button" className="px-3 py-1.5" onClick={() => openPresentation("present")}>
            ▶ Presentar
          </Button>
          <details className="relative">
            <summary className="btn-secondary cursor-pointer list-none px-2.5 py-1.5">⋯</summary>
            <div className="absolute right-0 z-20 mt-1 w-48 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-popover">
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-slate-50" onClick={duplicatePresentation}>
                Duplicar presentación
              </button>
              <Link href="/admin/media" target="_blank" className="block px-3 py-2 hover:bg-slate-50">
                Abrir biblioteca de imágenes
              </Link>
              <button type="button" className="block w-full px-3 py-2 text-left text-red-600 hover:bg-red-50" onClick={deletePresentation}>
                Eliminar presentación
              </button>
            </div>
          </details>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Markdown editor */}
        <div className="flex min-h-[420px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-xs text-slate-500">
            <span>
              Escribe <kbd className="rounded border border-slate-300 bg-slate-50 px-1 font-mono">/</kbd> al inicio de una línea para insertar bloques ·{" "}
              <kbd className="rounded border border-slate-300 bg-slate-50 px-1 font-mono">---</kbd> separa diapositivas · pega o arrastra imágenes
            </span>
            <a href="/admin/slides/guide" target="_blank" className="shrink-0 text-brand-600 hover:underline">
              Guía
            </a>
          </div>
          <div className="min-h-0 flex-1">
            <CodeMirror
              ref={cmRef}
              value={source}
              height="100%"
              style={{ height: "100%" }}
              extensions={extensions}
              basicSetup={{ lineNumbers: true, foldGutter: false, autocompletion: false, highlightActiveLine: true }}
              onChange={(value) => setSource(value)}
              onUpdate={(update) => {
                if (update.selectionSet || update.docChanged) {
                  setCursorLine(update.state.doc.lineAt(update.state.selection.main.head).number);
                }
              }}
            />
          </div>
          {errors.length > 0 && (
            <div className="max-h-36 overflow-y-auto border-t border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <p className="mb-1 font-semibold">
                {errors.length} {errors.length === 1 ? "problema" : "problemas"} (se puede guardar como borrador, no publicar)
              </p>
              <ul className="space-y-0.5">
                {errors.slice(0, 30).map((e, i) => (
                  <li key={i}>
                    <button type="button" className="text-left hover:underline" onClick={() => e.line && goToLine(e.line)}>
                      {formatParseError(e)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Preview + properties + thumbnails */}
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-card">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>
                Diapositiva {currentIndex + 1} de {total}
              </span>
              <div className="flex items-center gap-2">
                {overflow && <Badge tone="yellow">El contenido no cabe: divide la diapositiva o reduce el texto</Badge>}
                {current && current.errors.length > 0 && <Badge tone="red">{current.errors.length} error(es)</Badge>}
              </div>
            </div>
            {current ? (
              <SlideFrame width={width} height={height} className="rounded-lg ring-1 ring-slate-200">
                <SlideCanvas slide={current} frontmatter={deck.frontmatter} total={total} onOverflow={setOverflow} />
              </SlideFrame>
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-lg border-2 border-dashed border-slate-200 text-sm text-slate-400">
                Escribe contenido debajo del frontmatter para crear la primera diapositiva.
              </div>
            )}
          </div>

          {current && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-card">
              <button
                type="button"
                className="flex w-full items-center justify-between px-4 py-2.5 text-sm font-medium text-slate-700"
                onClick={() => setShowProps((v) => !v)}
              >
                Propiedades de la diapositiva
                <span className="text-slate-400">{showProps ? "▾" : "▸"}</span>
              </button>
              {showProps && (
                <div className="border-t border-slate-100 px-4 pb-4 pt-3">
                  <SlidePropertiesPanel
                    slide={current}
                    onChange={(attrs) => applySource(setSlideAttributes(sourceRef.current, current, attrs))}
                    onPickImage={(field) => setPicker({ kind: "attr", field })}
                  />
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-card">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-slate-700">Diapositivas</p>
              <div className="relative">
                <Button type="button" variant="secondary" className="px-3 py-1 text-xs" onClick={() => setNewSlideOpen((v) => !v)}>
                  + Nueva diapositiva
                </Button>
                {newSlideOpen && (
                  <div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-slate-200 bg-white py-1 shadow-popover">
                    {BLOCK_TEMPLATES.filter((t) => t.slide).map((t) => (
                      <button key={t.id} type="button" className="block w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => addSlide(t.id)}>
                        <span className="block text-sm font-medium text-slate-800">{t.label}</span>
                        <span className="block text-xs text-slate-500">{t.description}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {deck.slides.map((s, i) => (
                <div
                  key={`${i}-${s.startLine}`}
                  draggable
                  onDragStart={() => setDragFrom(i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragFrom !== null && dragFrom !== i) {
                      const next = moveSlide(sourceRef.current, dragFrom, i);
                      applySource(next);
                    }
                    setDragFrom(null);
                  }}
                  onDragEnd={() => setDragFrom(null)}
                  className={`group relative cursor-pointer overflow-hidden rounded-lg ring-2 transition ${
                    i === currentIndex ? "ring-brand-500" : "ring-slate-200 hover:ring-slate-300"
                  } ${dragFrom === i ? "opacity-40" : ""}`}
                  onClick={() => goToSlide(i)}
                >
                  <SlideFrame width={width} height={height}>
                    <SlideCanvas slide={s} frontmatter={deck.frontmatter} total={total} thumbnail />
                  </SlideFrame>
                  <div className="flex items-center gap-1 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-600">
                    <span className="font-semibold">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{s.title ? <Inline nodes={s.title} /> : "—"}</span>
                    {s.errors.length > 0 && <span className="text-red-600">●</span>}
                  </div>
                  <div className="absolute right-1 top-1 hidden gap-0.5 group-hover:flex" onClick={(e) => e.stopPropagation()}>
                    <ThumbAction label="Subir" onClick={() => runSlideOp("up", i)}>↑</ThumbAction>
                    <ThumbAction label="Bajar" onClick={() => runSlideOp("down", i)}>↓</ThumbAction>
                    <ThumbAction label="Duplicar" onClick={() => runSlideOp("duplicate", i)}>⧉</ThumbAction>
                    <ThumbAction label="Eliminar" onClick={() => runSlideOp("delete", i)}>✕</ThumbAction>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <MediaPickerModal
        open={picker !== null}
        title={picker?.kind === "attr" ? (picker.field === "background" ? "Imagen de fondo" : "Imagen lateral") : "Insertar imagen"}
        onClose={() => setPicker(null)}
        onPick={onPicked}
      />
      <DeckSettingsModal open={settingsOpen} frontmatter={deck.frontmatter} slug={slug} onClose={() => setSettingsOpen(false)} onSave={applySettings} />
    </div>
  );
}

function ThumbAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="rounded bg-slate-900/80 px-1.5 py-0.5 text-[11px] text-white hover:bg-slate-900">
      {children}
    </button>
  );
}
