"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { assetMarkdown } from "@/lib/media/asset-url";
import { ACCEPTED_IMAGE_TYPES, baseName, formatBytes, isTooLarge, replaceAssetFile, uploadAsset, type MediaAssetDto } from "@/lib/media/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/ToastProvider";
import { ImageEditor, type ImageEditorSource } from "./ImageEditor";

export interface MediaLibraryProps {
  /** "pick": clicking an image selects it (editor picker). "manage": opens its details. */
  mode: "manage" | "pick";
  onPick?: (asset: MediaAssetDto) => void;
}

/**
 * The teacher's image library (stored in R2, served by the CDN): upload by
 * button, drag & drop or paste; rename, alt text, replace, edit (crop,
 * rotate, adjust, resize), copy the Markdown reference, delete.
 */
export function MediaLibrary({ mode, onPick }: MediaLibraryProps) {
  const { showToast } = useToast();
  const [assets, setAssets] = useState<MediaAssetDto[] | null>(null);
  const [configured, setConfigured] = useState(true);
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ImageEditorSource | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/assets");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error ?? "No se pudo cargar la biblioteca.", "error");
      setAssets([]);
      return;
    }
    setConfigured(data.configured !== false);
    setAssets(data.assets ?? []);
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const upsert = useCallback((asset: MediaAssetDto) => {
    setAssets((prev) => {
      const list = prev ?? [];
      const exists = list.some((a) => a.id === asset.id);
      return exists ? list.map((a) => (a.id === asset.id ? { ...asset, usedIn: a.usedIn } : a)) : [asset, ...list];
    });
  }, []);

  const uploadFiles = useCallback(
    async (files: File[]) => {
      const images = files.filter((f) => f.type.startsWith("image/"));
      if (images.length === 0) return;
      for (const file of images) {
        if (isTooLarge(file)) {
          showToast(`"${file.name}" pesa ${formatBytes(file.size)}. Redúcela en el editor antes de subirla.`, "warning");
          setEditing({ kind: "file", file, name: baseName(file.name) });
          continue;
        }
        setUploading((n) => n + 1);
        try {
          const asset = await uploadAsset(file, { name: baseName(file.name) });
          upsert(asset);
          if (mode === "pick" && images.length === 1) onPick?.(asset);
          else showToast(`"${asset.name}" subida a la biblioteca.`, "success");
        } catch (e) {
          showToast((e as Error).message, "error");
        } finally {
          setUploading((n) => n - 1);
        }
      }
    },
    [mode, onPick, showToast, upsert]
  );

  // Paste an image anywhere on the page (manage mode) or while the picker is open.
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        void uploadFiles(files);
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [uploadFiles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (assets ?? []).filter((a) => !q || a.name.toLowerCase().includes(q) || a.alt.toLowerCase().includes(q));
  }, [assets, query]);

  const selected = assets?.find((a) => a.id === selectedId) ?? null;

  return (
    <div
      className={`relative ${dragOver ? "rounded-xl ring-2 ring-brand-400 ring-offset-4" : ""}`}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void uploadFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {!configured && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          El almacenamiento de imágenes (Cloudflare R2) no está configurado: define R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY y R2_BUCKET
          (y R2_PUBLIC_URL para servir por CDN).
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre o texto alternativo..." className="max-w-sm" />
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES}
          multiple
          className="hidden"
          onChange={(e) => {
            void uploadFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <Button type="button" onClick={() => fileInput.current?.click()} disabled={!configured}>
          {uploading > 0 ? `Subiendo (${uploading})...` : "Subir imágenes"}
        </Button>
        <span className="text-xs text-slate-500">También puedes arrastrar archivos aquí o pegar (Ctrl+V) una captura. JPG, PNG, GIF o WEBP, hasta 10 MB.</span>
      </div>

      {assets === null ? (
        <div className="flex items-center gap-2 text-slate-500">
          <Spinner /> Cargando imágenes...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          {assets.length === 0 ? "Tu biblioteca está vacía. Sube, arrastra o pega una imagen para empezar." : "Ninguna imagen coincide con la búsqueda."}
        </div>
      ) : (
        <div className={`grid gap-4 ${mode === "pick" ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"}`}>
          {filtered.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => (mode === "pick" ? onPick?.(asset) : setSelectedId(asset.id))}
              className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card-hover"
            >
              <div className="aspect-[4/3] bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:16px_16px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset.directUrl ?? asset.url} alt={asset.alt} loading="lazy" className="h-full w-full object-contain" />
              </div>
              <div className="p-2.5">
                <p className="truncate text-sm font-medium text-slate-900">{asset.name}</p>
                <p className="text-xs text-slate-500">
                  {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ""}
                  {formatBytes(asset.sizeBytes)}
                  {asset.usedIn.length > 0 && ` · en ${asset.usedIn.length} presentación${asset.usedIn.length > 1 ? "es" : ""}`}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && mode === "manage" && (
        <AssetDetails
          asset={selected}
          onClose={() => setSelectedId(null)}
          onChanged={upsert}
          onDeleted={(id) => {
            setAssets((prev) => (prev ?? []).filter((a) => a.id !== id));
            setSelectedId(null);
          }}
          onEdit={() => setEditing({ kind: "asset", asset: selected })}
        />
      )}

      {editing && (
        <ImageEditor
          source={editing}
          onClose={() => setEditing(null)}
          onSaved={(asset) => {
            upsert(asset);
            setEditing(null);
            showToast("Imagen guardada.", "success");
            if (mode === "pick" && editing.kind === "file") onPick?.(asset);
          }}
        />
      )}
    </div>
  );
}

function AssetDetails({
  asset,
  onClose,
  onChanged,
  onDeleted,
  onEdit,
}: {
  asset: MediaAssetDto;
  onClose: () => void;
  onChanged: (a: MediaAssetDto) => void;
  onDeleted: (id: string) => void;
  onEdit: () => void;
}) {
  const { showToast } = useToast();
  const [name, setName] = useState(asset.name);
  const [alt, setAlt] = useState(asset.alt);
  const [busy, setBusy] = useState<string | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  // Our own resolver URL + version: busts the browser cache after a replace
  // (a query param must never be appended to a signed URL — it breaks the signature).
  const preview = `${asset.url}?v=${encodeURIComponent(asset.updatedAt)}`;

  useEffect(() => {
    setName(asset.name);
    setAlt(asset.alt);
  }, [asset.id, asset.name, asset.alt]);

  async function saveDetails() {
    setBusy("details");
    try {
      const res = await fetch(`/api/admin/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, alt }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar.");
      onChanged(data.asset);
      showToast("Detalles guardados.", "success");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function replace(file: File) {
    if (isTooLarge(file)) {
      showToast(`La imagen pesa ${formatBytes(file.size)}; el máximo es 10 MB.`, "error");
      return;
    }
    setBusy("replace");
    try {
      onChanged(await replaceAssetFile(asset.id, file));
      showToast("Archivo reemplazado: todas las diapositivas que la usan muestran la nueva versión.", "success");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    const warning = asset.usedIn.length
      ? `Esta imagen se usa en: ${asset.usedIn.map((p) => p.title).join(", ")}. Esas diapositivas mostrarán una imagen rota. ¿Eliminarla igualmente?`
      : `¿Eliminar "${asset.name}"? Esta acción no se puede deshacer.`;
    if (!window.confirm(warning)) return;
    setBusy("delete");
    try {
      const res = await fetch(`/api/admin/assets/${asset.id}${asset.usedIn.length ? "?force=1" : ""}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo eliminar.");
      onDeleted(asset.id);
      showToast("Imagen eliminada.", "success");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function copy(text: string, label: string) {
    await navigator.clipboard.writeText(text);
    showToast(`${label} copiado.`, "success");
  }

  const markdown = assetMarkdown(asset.id, alt || name);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50" onClick={onClose}>
      <div className="flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white shadow-popover" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="truncate font-semibold text-slate-900">{asset.name}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100" aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:16px_16px] p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={asset.alt} className="mx-auto max-h-72 object-contain" />
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs text-slate-500">
            {asset.width && asset.height ? `${asset.width}×${asset.height}px · ` : ""}
            {formatBytes(asset.sizeBytes)} · {asset.mimeType.replace("image/", "").toUpperCase()} · actualizada {new Date(asset.updatedAt).toLocaleString("es")}
          </p>

          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={onEdit} disabled={busy !== null}>
              Editar imagen
            </Button>
            <input
              ref={replaceInput}
              type="file"
              accept={ACCEPTED_IMAGE_TYPES}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void replace(f);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="secondary" onClick={() => replaceInput.current?.click()} disabled={busy !== null}>
              {busy === "replace" ? "Reemplazando..." : "Reemplazar archivo"}
            </Button>
            <a href={asset.url} target="_blank" rel="noreferrer" className="btn-secondary">
              Abrir
            </a>
          </div>

          <div>
            <label className="label" htmlFor="asset-name">
              Nombre
            </label>
            <Input id="asset-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </div>
          <div>
            <label className="label" htmlFor="asset-alt">
              Texto alternativo (accesibilidad)
            </label>
            <Input id="asset-alt" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} placeholder="Describe qué muestra la imagen" />
          </div>
          <Button type="button" variant="secondary" onClick={saveDetails} disabled={busy !== null || !name.trim() || (name === asset.name && alt === asset.alt)}>
            {busy === "details" ? "Guardando..." : "Guardar detalles"}
          </Button>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Usar en diapositivas</p>
            <code className="block break-all rounded bg-white px-2 py-1.5 font-mono text-xs text-slate-700">{markdown}</code>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <button type="button" className="text-brand-600 hover:underline" onClick={() => copy(markdown, "Markdown")}>
                Copiar Markdown
              </button>
              <button type="button" className="text-brand-600 hover:underline" onClick={() => copy(`asset:${asset.id}`, "Referencia")}>
                Copiar asset:{asset.id.slice(0, 8)}…
              </button>
              <button type="button" className="text-brand-600 hover:underline" onClick={() => copy(`{{image src="asset:${asset.id}" alt="${(alt || name).replace(/"/g, "'")}"}}`, "Directiva")}>
                Copiar {"{{image}}"}
              </button>
            </div>
          </div>

          {asset.usedIn.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Se usa en</p>
              <ul className="space-y-1 text-sm">
                {asset.usedIn.map((p) => (
                  <li key={p.id}>
                    <Link href={`/admin/slides/${p.id}`} className="text-brand-600 hover:underline">
                      {p.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="border-t border-slate-200 pt-4">
            <Button type="button" variant="danger" onClick={remove} disabled={busy !== null}>
              {busy === "delete" ? "Eliminando..." : "Eliminar imagen"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
