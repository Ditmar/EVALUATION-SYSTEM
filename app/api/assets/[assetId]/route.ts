import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getReadUrl, isR2Configured } from "@/lib/storage/r2";

export const dynamic = "force-dynamic";

/**
 * Public resolver for `asset:<id>` images used in slides: redirects to the
 * CDN (R2_PUBLIC_URL) or to a short-lived signed URL. Public on purpose —
 * published presentations are viewed without a session — and the id is an
 * opaque cuid, the same exposure model as the CDN URL itself.
 */
export async function GET(_request: NextRequest, { params }: { params: { assetId: string } }) {
  if (!isR2Configured()) {
    return NextResponse.json({ error: "El almacenamiento de imágenes no está configurado." }, { status: 503 });
  }

  const asset = await prisma.mediaAsset.findUnique({ where: { id: params.assetId }, select: { storageKey: true } });
  if (!asset) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });

  const response = NextResponse.redirect(await getReadUrl(asset.storageKey, 3600), 302);
  // Shorter than the signed URL's lifetime; replacing the image changes the key, so staleness is bounded.
  response.headers.set("Cache-Control", "private, max-age=60");
  return response;
}
