import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { IMAGE_FORMAT_INFO } from "@/lib/laboratory/image-upload";
import { checkRateLimitByKey } from "@/lib/rate-limit-guard";
import { isR2Configured, putObject } from "@/lib/storage/r2";
import { assetStorageKey, assetUsage, intParam, readImageBody, requireTeacher, serializeAsset } from "@/lib/media/server";

/** The teacher's image library, newest first, with the presentations that use each image. */
export async function GET(request: NextRequest) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const [assets, usage] = await Promise.all([
    prisma.mediaAsset.findMany({ where: { ownerId: auth.session.userId }, orderBy: { createdAt: "desc" } }),
    assetUsage(auth.session.userId),
  ]);

  return NextResponse.json({
    configured: isR2Configured(),
    assets: await Promise.all(assets.map((a) => serializeAsset(a, usage.get(a.id) ?? []))),
  });
}

/**
 * Uploads a new image: raw bytes in the body, `?name=&alt=&w=&h=` in the
 * query. Stored in R2 under a random key and registered as a MediaAsset.
 */
export async function POST(request: NextRequest) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const limited = checkRateLimitByKey(`user:${auth.session.userId}`, "media-upload");
  if (limited) return limited;
  if (!isR2Configured()) {
    return NextResponse.json({ error: "El almacenamiento de imágenes (R2) no está configurado." }, { status: 503 });
  }

  const body = await readImageBody(request);
  if ("response" in body) return body.response;

  const params = request.nextUrl.searchParams;
  const name = (params.get("name") ?? "").trim().slice(0, 120) || `imagen-${new Date().toISOString().slice(0, 10)}`;
  const alt = (params.get("alt") ?? "").trim().slice(0, 300);

  const key = assetStorageKey(auth.session.userId, body.format);
  try {
    await putObject(key, body.bytes, IMAGE_FORMAT_INFO[body.format].mime);
  } catch (error) {
    console.error("[media] Error subiendo a R2:", error);
    return NextResponse.json({ error: "No se pudo guardar la imagen. Inténtalo de nuevo." }, { status: 502 });
  }

  const asset = await prisma.mediaAsset.create({
    data: {
      ownerId: auth.session.userId,
      name,
      alt,
      storageKey: key,
      mimeType: IMAGE_FORMAT_INFO[body.format].mime,
      sizeBytes: body.bytes.length,
      width: intParam(request, "w"),
      height: intParam(request, "h"),
    },
  });

  return NextResponse.json({ asset: await serializeAsset(asset) }, { status: 201 });
}
