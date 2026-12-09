/**
 * Client-safe helpers for library images (`MediaAsset`). Slides reference an
 * image as `asset:<id>`, never by its storage URL: `/api/assets/<id>` resolves
 * it to the CDN (or a short-lived signed URL) at view time, so replacing the
 * file — or moving buckets — never breaks a presentation.
 */

export const ASSET_SCHEME = "asset:";

/** Hard ceiling for a library upload. */
export const ASSET_MAX_SIZE_MB = 10;
export const ASSET_MAX_BYTES = ASSET_MAX_SIZE_MB * 1024 * 1024;

export function assetUrl(id: string): string {
  return `/api/assets/${encodeURIComponent(id)}`;
}

/** Same-origin copy of the bytes, for the canvas-based image editor (a CDN image would taint the canvas). */
export function assetFileUrl(id: string): string {
  return `/api/admin/assets/${encodeURIComponent(id)}/file`;
}

export function assetMarkdown(id: string, alt: string): string {
  return `![${alt.replace(/[[\]]/g, "")}](${ASSET_SCHEME}${id})`;
}

/** Turns `asset:<id>` into a fetchable URL; anything else is returned unchanged. */
export function resolveImageUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith(ASSET_SCHEME)) return assetUrl(trimmed.slice(ASSET_SCHEME.length));
  return trimmed;
}

/** Only http(s), site-relative and `asset:` URLs are ever placed in an `href`/`src`. */
export function safeHref(url: string): string | undefined {
  const trimmed = url.trim();
  if (/^(https?:|mailto:)/i.test(trimmed) || trimmed.startsWith("/") || trimmed.startsWith("#")) return trimmed;
  if (trimmed.startsWith(ASSET_SCHEME)) return resolveImageUrl(trimmed);
  return undefined;
}
