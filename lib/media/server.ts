import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { MediaAsset } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAdminSession, type AdminAuthSession } from "@/lib/auth/require-admin";
import { IMAGE_FORMAT_INFO, detectImageFormat, formatFileSize } from "@/lib/laboratory/image-upload";
import type { ImageFormat } from "@/lib/laboratory/types";
import { deleteObject, getReadUrl } from "@/lib/storage/r2";
import { collectAssetIds } from "@/lib/slides/parse-presentation";
import { ASSET_MAX_BYTES, ASSET_MAX_SIZE_MB, assetUrl } from "./asset-url";

/**
 * Presentations and their image library are a TEACHER-only surface, like
 * articles: an ASSISTANT never authors teaching material.
 */
export async function requireTeacher(request: NextRequest): Promise<{ session: AdminAuthSession } | { response: NextResponse }> {
  const auth = await requireAdminSession(request);
  if ("response" in auth) return auth;
  if (auth.session.role === "ASSISTANT") {
    return { response: NextResponse.json({ error: "No tienes permiso para esta sección." }, { status: 403 }) };
  }
  return auth;
}

export async function findOwnAsset(assetId: string, userId: string): Promise<MediaAsset | null> {
  return prisma.mediaAsset.findFirst({ where: { id: assetId, ownerId: userId } });
}

/** Random, unguessable key: with a public CDN in front of the bucket, the key is the only protection. */
export function assetStorageKey(userId: string, format: ImageFormat): string {
  return `media/${userId}/${Date.now()}-${randomUUID()}.${IMAGE_FORMAT_INFO[format].extensions[0]}`;
}

/**
 * Reads and validates an uploaded image body (raw bytes). The format comes
 * from the file's magic bytes only — never the declared Content-Type or name.
 * SVG is refused, same policy as laboratory image questions.
 */
export async function readImageBody(request: NextRequest): Promise<{ bytes: Uint8Array; format: ImageFormat } | { response: NextResponse }> {
  const tooLarge = (size: number) =>
    NextResponse.json(
      { error: `La imagen pesa ${formatFileSize(size)} y el máximo es ${ASSET_MAX_SIZE_MB} MB. Redúcela con el editor o comprímela.` },
      { status: 413 }
    );

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > ASSET_MAX_BYTES) return { response: tooLarge(declared) };

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0) return { response: NextResponse.json({ error: "El archivo está vacío." }, { status: 400 }) };
  if (bytes.length > ASSET_MAX_BYTES) return { response: tooLarge(bytes.length) };

  const format = detectImageFormat(bytes);
  if (!format) {
    return { response: NextResponse.json({ error: "Formato no permitido. Solo JPG, PNG, GIF o WEBP." }, { status: 415 }) };
  }
  return { bytes, format };
}

/** Optional integer query param (image dimensions reported by the browser — metadata only). */
export function intParam(request: NextRequest, name: string): number | null {
  const raw = request.nextUrl.searchParams.get(name);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 100_000 ? n : null;
}

export async function deleteObjectQuietly(key: string) {
  try {
    await deleteObject(key);
  } catch (error) {
    console.error("[media] No se pudo borrar el objeto de R2:", error);
  }
}

/** Presentations (titles) of this teacher that reference each asset, keyed by asset id. */
export async function assetUsage(userId: string): Promise<Map<string, Array<{ id: string; title: string }>>> {
  const presentations = await prisma.presentation.findMany({
    where: { authorId: userId },
    select: { id: true, title: true, markdownSource: true },
  });
  const usage = new Map<string, Array<{ id: string; title: string }>>();
  for (const p of presentations) {
    for (const assetId of collectAssetIds(p.markdownSource)) {
      const list = usage.get(assetId) ?? [];
      list.push({ id: p.id, title: p.title });
      usage.set(assetId, list);
    }
  }
  return usage;
}

export async function serializeAsset(asset: MediaAsset, usedIn: Array<{ id: string; title: string }> = []) {
  return {
    id: asset.id,
    name: asset.name,
    alt: asset.alt,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    width: asset.width,
    height: asset.height,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt,
    url: assetUrl(asset.id),
    // Direct CDN/signed URL; lets the browser skip the redirect for thumbnails.
    directUrl: await getReadUrl(asset.storageKey, 3600).catch(() => null),
    usedIn,
  };
}
