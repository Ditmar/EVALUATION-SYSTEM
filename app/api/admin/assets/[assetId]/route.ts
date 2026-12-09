import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { IMAGE_FORMAT_INFO } from "@/lib/laboratory/image-upload";
import { checkRateLimitByKey } from "@/lib/rate-limit-guard";
import { isR2Configured, putObject } from "@/lib/storage/r2";
import {
  assetStorageKey,
  assetUsage,
  deleteObjectQuietly,
  findOwnAsset,
  intParam,
  readImageBody,
  requireTeacher,
  serializeAsset,
} from "@/lib/media/server";

type Params = { params: { assetId: string } };

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const asset = await findOwnAsset(params.assetId, auth.session.userId);
  if (!asset) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });

  const usage = await assetUsage(auth.session.userId);
  return NextResponse.json({ asset: await serializeAsset(asset, usage.get(asset.id) ?? []) });
}

const PatchSchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido.").max(120).optional(),
  alt: z.string().trim().max(300).optional(),
});

/** Renames the image or changes its alt text. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const parsed = PatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
  }

  const asset = await findOwnAsset(params.assetId, auth.session.userId);
  if (!asset) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });

  const updated = await prisma.mediaAsset.update({ where: { id: asset.id }, data: parsed.data });
  return NextResponse.json({ asset: await serializeAsset(updated) });
}

/**
 * Replaces the image's bytes (after editing it, or with a new file) while
 * keeping its id — every slide that uses `asset:<id>` shows the new version.
 * The new bytes go to a fresh key so the CDN never serves the stale copy.
 */
export async function PUT(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const limited = checkRateLimitByKey(`user:${auth.session.userId}`, "media-upload");
  if (limited) return limited;
  if (!isR2Configured()) {
    return NextResponse.json({ error: "El almacenamiento de imágenes (R2) no está configurado." }, { status: 503 });
  }

  const asset = await findOwnAsset(params.assetId, auth.session.userId);
  if (!asset) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });

  const body = await readImageBody(request);
  if ("response" in body) return body.response;

  const key = assetStorageKey(auth.session.userId, body.format);
  try {
    await putObject(key, body.bytes, IMAGE_FORMAT_INFO[body.format].mime);
  } catch (error) {
    console.error("[media] Error subiendo a R2:", error);
    return NextResponse.json({ error: "No se pudo guardar la imagen. Inténtalo de nuevo." }, { status: 502 });
  }

  const updated = await prisma.mediaAsset.update({
    where: { id: asset.id },
    data: {
      storageKey: key,
      mimeType: IMAGE_FORMAT_INFO[body.format].mime,
      sizeBytes: body.bytes.length,
      width: intParam(request, "w"),
      height: intParam(request, "h"),
    },
  });
  await deleteObjectQuietly(asset.storageKey);

  return NextResponse.json({ asset: await serializeAsset(updated) });
}

/**
 * Deletes the image. Refused (409) while a presentation still references it
 * unless `?force=1` — the slides would show a broken image otherwise.
 */
export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const asset = await findOwnAsset(params.assetId, auth.session.userId);
  if (!asset) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });

  const usedIn = (await assetUsage(auth.session.userId)).get(asset.id) ?? [];
  if (usedIn.length > 0 && request.nextUrl.searchParams.get("force") !== "1") {
    return NextResponse.json(
      { error: `La imagen se usa en: ${usedIn.map((p) => p.title).join(", ")}.`, usedIn },
      { status: 409 }
    );
  }

  await prisma.mediaAsset.delete({ where: { id: asset.id } });
  if (isR2Configured()) await deleteObjectQuietly(asset.storageKey);
  return NextResponse.json({ ok: true });
}
