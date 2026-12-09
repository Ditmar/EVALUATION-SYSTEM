"use client";

import { useEffect } from "react";
import Link from "next/link";
import type { MediaAssetDto } from "@/lib/media/client";
import { MediaLibrary } from "./MediaLibrary";

/** Large modal around the library in "pick" mode: click an image (or upload one) to choose it. */
export function MediaPickerModal({ open, title = "Elegir imagen", onClose, onPick }: { open: boolean; title?: string; onClose: () => void; onPick: (asset: MediaAssetDto) => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-popover" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">
              Haz clic en una imagen para usarla. Para recortarla o editarla, ve a{" "}
              <Link href="/admin/media" target="_blank" className="text-brand-600 hover:underline">
                Imágenes
              </Link>
              .
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto p-6">
          <MediaLibrary mode="pick" onPick={onPick} />
        </div>
      </div>
    </div>
  );
}
