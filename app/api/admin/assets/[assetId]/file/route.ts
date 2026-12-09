import { NextRequest, NextResponse } from "next/server";
import { getObject, isR2Configured } from "@/lib/storage/r2";
import { findOwnAsset, requireTeacher } from "@/lib/media/server";

/**
 * Streams the image bytes from the app's own origin. The image editor draws
 * the picture on a <canvas> and exports it; a cross-origin CDN image without
 * CORS headers would "taint" the canvas and block the export.
 */
export async function GET(request: NextRequest, { params }: { params: { assetId: string } }) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;
  if (!isR2Configured()) {
    return NextResponse.json({ error: "El almacenamiento de imágenes (R2) no está configurado." }, { status: 503 });
  }

  const asset = await findOwnAsset(params.assetId, auth.session.userId);
  if (!asset) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });

  const object = await getObject(asset.storageKey).catch((error) => {
    console.error("[media] Error leyendo de R2:", error);
    return undefined;
  });
  if (object === undefined) return NextResponse.json({ error: "No se pudo leer la imagen." }, { status: 502 });
  if (object === null) return NextResponse.json({ error: "El archivo ya no existe en el almacenamiento." }, { status: 404 });

  return new NextResponse(Buffer.from(object.bytes), {
    headers: { "Content-Type": asset.mimeType, "Cache-Control": "private, no-store" },
  });
}
