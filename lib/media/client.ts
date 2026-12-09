"use client";

import { ASSET_MAX_BYTES } from "./asset-url";

export interface MediaAssetDto {
  id: string;
  name: string;
  alt: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  updatedAt: string;
  url: string;
  directUrl: string | null;
  usedIn: Array<{ id: string; title: string }>;
}

export const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/gif,image/webp";

async function dimensions(blob: Blob): Promise<{ w: number; h: number } | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const out = { w: bitmap.width, h: bitmap.height };
    bitmap.close();
    return out;
  } catch {
    return null;
  }
}

async function send(url: string, method: "POST" | "PUT", blob: Blob, query: Record<string, string>): Promise<MediaAssetDto> {
  const dims = await dimensions(blob);
  const params = new URLSearchParams(query);
  if (dims) {
    params.set("w", String(dims.w));
    params.set("h", String(dims.h));
  }
  const res = await fetch(`${url}?${params}`, { method, body: blob, headers: { "Content-Type": blob.type || "application/octet-stream" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "No se pudo subir la imagen.");
  return data.asset as MediaAssetDto;
}

/** File name without extension, as a default asset name. */
export function baseName(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]+$/i, "").slice(0, 120) || "imagen";
}

export function isTooLarge(blob: Blob): boolean {
  return blob.size > ASSET_MAX_BYTES;
}

export function uploadAsset(blob: Blob, meta: { name: string; alt?: string }): Promise<MediaAssetDto> {
  return send("/api/admin/assets", "POST", blob, { name: meta.name, alt: meta.alt ?? "" });
}

export function replaceAssetFile(id: string, blob: Blob): Promise<MediaAssetDto> {
  return send(`/api/admin/assets/${encodeURIComponent(id)}`, "PUT", blob, {});
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
