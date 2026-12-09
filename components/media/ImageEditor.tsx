"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { assetFileUrl } from "@/lib/media/asset-url";
import { formatBytes, isTooLarge, replaceAssetFile, uploadAsset, type MediaAssetDto } from "@/lib/media/client";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";

type Rotation = 0 | 90 | 180 | 270;
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };

const ASPECTS: Array<{ label: string; value: number | null }> = [
  { label: "Libre", value: null },
  { label: "16:9", value: 16 / 9 },
  { label: "4:3", value: 4 / 3 },
  { label: "1:1", value: 1 },
  { label: "3:4", value: 3 / 4 },
];

const FORMATS = [
  { label: "WEBP (recomendado)", mime: "image/webp" },
  { label: "PNG (sin pérdida)", mime: "image/png" },
  { label: "JPG", mime: "image/jpeg" },
] as const;

export type ImageEditorSource = { kind: "asset"; asset: MediaAssetDto } | { kind: "file"; file: File; name: string };

/** Draws the image rotated/flipped/filtered onto a new canvas at full resolution. */
function renderOriented(img: ImageBitmap, rotation: Rotation, flipH: boolean, flipV: boolean, filter: string): HTMLCanvasElement {
  const swap = rotation === 90 || rotation === 270;
  const canvas = document.createElement("canvas");
  canvas.width = swap ? img.height : img.width;
  canvas.height = swap ? img.width : img.height;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = filter;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  return canvas;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/**
 * Canvas-based image editor: crop (drag on the image, optional aspect
 * presets), rotate, flip, brightness/contrast/saturation, resize and format.
 * Saving either replaces the library image in place (same `asset:<id>`, so
 * every slide updates) or stores the result as a new image.
 */
export function ImageEditor({ source, onClose, onSaved }: { source: ImageEditorSource; onClose: () => void; onSaved: (asset: MediaAssetDto) => void }) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [crop, setCrop] = useState<Rect>(FULL);
  const [aspect, setAspect] = useState<number | null>(null);
  const [maxWidth, setMaxWidth] = useState<number>(1920);
  const [format, setFormat] = useState<string>("image/webp");
  const [quality, setQuality] = useState(0.88);
  const [saving, setSaving] = useState<"replace" | "copy" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<{ w: number; h: number; bytes: number } | null>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const blob = source.kind === "file" ? source.file : await fetch(assetFileUrl(source.asset.id)).then(async (r) => {
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "No se pudo cargar la imagen.");
          return r.blob();
        });
        const bmp = await createImageBitmap(blob);
        if (cancelled) return bmp.close();
        setBitmap(bmp);
        setMaxWidth(Math.min(bmp.width, 1920));
      } catch (e) {
        if (!cancelled) setLoadError((e as Error).message || "No se pudo cargar la imagen.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source]);

  const filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
  const oriented = useMemo(() => (bitmap ? renderOriented(bitmap, rotation, flipH, flipV, filter) : null), [bitmap, rotation, flipH, flipV, filter]);

  // Preview canvas: the oriented image scaled to fit the box.
  useEffect(() => {
    const canvas = previewRef.current;
    const box = boxRef.current;
    if (!canvas || !box || !oriented) return;
    const scale = Math.min(box.clientWidth / oriented.width, box.clientHeight / oriented.height, 1);
    canvas.width = Math.max(1, Math.round(oriented.width * scale));
    canvas.height = Math.max(1, Math.round(oriented.height * scale));
    canvas.getContext("2d")!.drawImage(oriented, 0, 0, canvas.width, canvas.height);
  }, [oriented]);

  // Reset the crop when the orientation changes (its coordinates refer to the oriented image).
  useEffect(() => setCrop(FULL), [rotation, flipH, flipV]);

  const applyAspect = useCallback(
    (rect: Rect, value: number | null): Rect => {
      if (!value || !oriented) return rect;
      // Normalized height for this aspect: (w·W)/(h·H) = value.
      let w = rect.w;
      let h = (w * oriented.width) / (value * oriented.height);
      if (h > 1) {
        h = 1;
        w = (h * value * oriented.height) / oriented.width;
      }
      return { x: clamp(rect.x, 0, 1 - w), y: clamp(rect.y, 0, 1 - h), w, h };
    },
    [oriented]
  );

  const exportBlob = useCallback(async (): Promise<Blob | null> => {
    if (!oriented) return null;
    const sx = Math.round(crop.x * oriented.width);
    const sy = Math.round(crop.y * oriented.height);
    const sw = Math.max(1, Math.round(crop.w * oriented.width));
    const sh = Math.max(1, Math.round(crop.h * oriented.height));
    const scale = Math.min(1, maxWidth / sw);
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(sw * scale));
    out.height = Math.max(1, Math.round(sh * scale));
    const ctx = out.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(oriented, sx, sy, sw, sh, 0, 0, out.width, out.height);
    return new Promise((resolve) => out.toBlob((b) => resolve(b), format, format === "image/png" ? undefined : quality));
  }, [oriented, crop, maxWidth, format, quality]);

  // Live output size estimate (debounced).
  useEffect(() => {
    if (!oriented) return;
    const t = setTimeout(async () => {
      const blob = await exportBlob();
      if (!blob) return;
      const sw = crop.w * oriented.width;
      const scale = Math.min(1, maxWidth / sw);
      setEstimate({ w: Math.round(sw * scale), h: Math.round(crop.h * oriented.height * scale), bytes: blob.size });
    }, 350);
    return () => clearTimeout(t);
  }, [exportBlob, oriented, crop, maxWidth]);

  async function save(mode: "replace" | "copy") {
    setError(null);
    setSaving(mode);
    try {
      const blob = await exportBlob();
      if (!blob) throw new Error("No se pudo generar la imagen.");
      if (isTooLarge(blob)) throw new Error(`El resultado pesa ${formatBytes(blob.size)}: reduce el ancho o la calidad.`);
      const asset =
        mode === "replace" && source.kind === "asset"
          ? await replaceAssetFile(source.asset.id, blob)
          : await uploadAsset(blob, {
              name: source.kind === "asset" ? `${source.asset.name} (editada)` : source.name,
              alt: source.kind === "asset" ? source.asset.alt : "",
            });
      onSaved(asset);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  }

  // --- Crop interaction (normalized coordinates over the preview canvas) ---
  const drag = useRef<{ mode: "move" | "new" | "nw" | "ne" | "sw" | "se"; startX: number; startY: number; rect: Rect } | null>(null);

  function pointerPos(e: React.PointerEvent) {
    const r = previewRef.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
  }

  function onPointerDown(e: React.PointerEvent, mode: "move" | "new" | "nw" | "ne" | "sw" | "se") {
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = pointerPos(e);
    drag.current = { mode, startX: p.x, startY: p.y, rect: crop };
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = pointerPos(e);
    const dx = p.x - d.startX;
    const dy = p.y - d.startY;
    let r: Rect;
    if (d.mode === "move") {
      r = { ...d.rect, x: clamp(d.rect.x + dx, 0, 1 - d.rect.w), y: clamp(d.rect.y + dy, 0, 1 - d.rect.h) };
      setCrop(r);
      return;
    }
    if (d.mode === "new") {
      r = { x: Math.min(d.startX, p.x), y: Math.min(d.startY, p.y), w: Math.abs(dx), h: Math.abs(dy) };
    } else {
      const left = d.mode === "nw" || d.mode === "sw" ? d.rect.x + dx : d.rect.x;
      const right = d.mode === "ne" || d.mode === "se" ? d.rect.x + d.rect.w + dx : d.rect.x + d.rect.w;
      const top = d.mode === "nw" || d.mode === "ne" ? d.rect.y + dy : d.rect.y;
      const bottom = d.mode === "sw" || d.mode === "se" ? d.rect.y + d.rect.h + dy : d.rect.y + d.rect.h;
      r = { x: Math.min(left, right), y: Math.min(top, bottom), w: Math.abs(right - left), h: Math.abs(bottom - top) };
    }
    r = { x: clamp(r.x, 0, 1), y: clamp(r.y, 0, 1), w: clamp(r.w, 0.02, 1), h: clamp(r.h, 0.02, 1) };
    r.w = Math.min(r.w, 1 - r.x);
    r.h = Math.min(r.h, 1 - r.y);
    setCrop(applyAspect(r, aspect));
  }

  function onPointerUp() {
    drag.current = null;
  }

  const pct = (v: number) => `${v * 100}%`;
  const cropped = crop.w < 0.999 || crop.h < 0.999;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-950/95 text-slate-200">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-3">
        <h2 className="font-semibold text-white">Editar imagen</h2>
        <span className="truncate text-sm text-slate-400">{source.kind === "asset" ? source.asset.name : source.name}</span>
        <div className="ml-auto flex items-center gap-2">
          {error && <span className="max-w-md truncate text-sm text-red-400" title={error}>{error}</span>}
          <button type="button" className="rounded-lg px-3 py-2 text-sm hover:bg-white/10" onClick={onClose} disabled={saving !== null}>
            Cancelar
          </button>
          {source.kind === "asset" && (
            <Button variant="secondary" onClick={() => save("copy")} disabled={!oriented || saving !== null}>
              {saving === "copy" ? "Guardando..." : "Guardar como nueva"}
            </Button>
          )}
          <Button onClick={() => save(source.kind === "asset" ? "replace" : "copy")} disabled={!oriented || saving !== null}>
            {saving === "replace" || (source.kind === "file" && saving) ? "Guardando..." : source.kind === "asset" ? "Guardar (reemplazar)" : "Subir a la biblioteca"}
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_300px]">
        <div ref={boxRef} className="relative flex min-h-[300px] items-center justify-center overflow-hidden p-6">
          {loadError ? (
            <p className="text-red-400">{loadError}</p>
          ) : !oriented ? (
            <Spinner />
          ) : (
            <div className="relative" onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
              <canvas ref={previewRef} className="block max-h-full max-w-full touch-none" onPointerDown={(e) => onPointerDown(e, "new")} />
              {/* Darken outside the crop area */}
              <div
                className="pointer-events-none absolute"
                style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h), boxShadow: "0 0 0 9999px rgba(2,6,23,0.6)" }}
              />
              <div
                className="absolute cursor-move touch-none border-2 border-cyan-400"
                style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }}
                onPointerDown={(e) => onPointerDown(e, "move")}
              >
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                  {Array.from({ length: 9 }).map((_, i) => (
                    <div key={i} className="border border-white/15" />
                  ))}
                </div>
                {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                  <div
                    key={corner}
                    onPointerDown={(e) => onPointerDown(e, corner)}
                    className="absolute h-4 w-4 touch-none rounded-sm border-2 border-white bg-cyan-500"
                    style={{
                      left: corner.endsWith("w") ? -8 : undefined,
                      right: corner.endsWith("e") ? -8 : undefined,
                      top: corner.startsWith("n") ? -8 : undefined,
                      bottom: corner.startsWith("s") ? -8 : undefined,
                      cursor: corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize",
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-5 overflow-y-auto border-l border-white/10 p-5 text-sm">
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recorte</p>
            <div className="flex flex-wrap gap-1.5">
              {ASPECTS.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => {
                    setAspect(a.value);
                    setCrop((c) => (a.value ? applyAspect({ ...c, w: Math.min(c.w, 1) }, a.value) : c));
                  }}
                  className={`rounded-md px-2.5 py-1 ${aspect === a.value ? "bg-cyan-500 text-slate-950" : "bg-white/10 hover:bg-white/20"}`}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">Arrastra sobre la imagen para recortar; mueve o ajusta con las esquinas.</p>
            {cropped && (
              <button type="button" className="mt-2 text-xs text-cyan-300 hover:underline" onClick={() => setCrop(FULL)}>
                Quitar recorte
              </button>
            )}
          </section>

          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Orientación</p>
            <div className="flex flex-wrap gap-1.5">
              <ToolButton onClick={() => setRotation((r) => ((r + 270) % 360) as Rotation)}>↺ 90°</ToolButton>
              <ToolButton onClick={() => setRotation((r) => ((r + 90) % 360) as Rotation)}>↻ 90°</ToolButton>
              <ToolButton active={flipH} onClick={() => setFlipH((v) => !v)}>⇋ Horizontal</ToolButton>
              <ToolButton active={flipV} onClick={() => setFlipV((v) => !v)}>⇵ Vertical</ToolButton>
            </div>
          </section>

          <section className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ajustes</p>
            <Slider label="Brillo" value={brightness} min={30} max={170} onChange={setBrightness} />
            <Slider label="Contraste" value={contrast} min={30} max={170} onChange={setContrast} />
            <Slider label="Saturación" value={saturation} min={0} max={200} onChange={setSaturation} />
            {(brightness !== 100 || contrast !== 100 || saturation !== 100) && (
              <button
                type="button"
                className="text-xs text-cyan-300 hover:underline"
                onClick={() => {
                  setBrightness(100);
                  setContrast(100);
                  setSaturation(100);
                }}
              >
                Restablecer ajustes
              </button>
            )}
          </section>

          <section className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Salida</p>
            <label className="block">
              <span className="mb-1 block text-slate-400">Ancho máximo: {maxWidth}px</span>
              <input
                type="range"
                min={200}
                max={Math.max(200, oriented ? Math.round(crop.w * oriented.width) : 3840)}
                step={10}
                value={maxWidth}
                onChange={(e) => setMaxWidth(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-slate-400">Formato</span>
              <select value={format} onChange={(e) => setFormat(e.target.value)} className="w-full rounded-md border border-white/15 bg-slate-900 px-2 py-1.5">
                {FORMATS.map((f) => (
                  <option key={f.mime} value={f.mime}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            {format !== "image/png" && <Slider label="Calidad" value={Math.round(quality * 100)} min={40} max={100} onChange={(v) => setQuality(v / 100)} />}
            {estimate && (
              <p className="rounded-md bg-white/5 px-3 py-2 text-slate-300">
                Resultado: {estimate.w}×{estimate.h}px · ~{formatBytes(estimate.bytes)}
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function ToolButton({ onClick, active, children }: { onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`rounded-md px-2.5 py-1 ${active ? "bg-cyan-500 text-slate-950" : "bg-white/10 hover:bg-white/20"}`}>
      {children}
    </button>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-slate-400">
        {label}
        <span className="tabular-nums">{value}%</span>
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-cyan-400" />
    </label>
  );
}
