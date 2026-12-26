import { NextResponse } from "next/server";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import { POSTER_MEDIA, isPublicLibraryBrowseable } from "@/lib/library";
import { serveGlassBytes, viewerFlags } from "@/lib/library-http";
import { canAccessLibraryItem } from "@/lib/library";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; kind: string }> },
) {
  const { id, kind } = await context.params;
  if (!Object.values(POSTER_MEDIA).includes(kind as never)) {
    return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  }
  const poster = await findByIdOrSlug(id, (where) =>
    prisma.poster.findUnique({
      where,
      include: {
        blobber: { select: { userId: true } },
      },
    }),
  );
  if (!poster) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { user, isAdmin } = await viewerFlags();
  if (
    !canAccessLibraryItem(
      { ...poster, blobberUserId: poster.blobber?.userId ?? null },
      { viewerId: user?.id ?? null, isAdmin },
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const download = new URL(request.url).searchParams.get("download") === "1";
  if (kind === POSTER_MEDIA.original || download) {
    const asset = await prisma.asset.findUnique({
      where: { id: poster.originalAssetId },
    });
    if (!asset) return NextResponse.json({ error: "No media" }, { status: 404 });
    if (download) {
      await prisma.poster.update({
        where: { id: poster.id },
        data: { downloadsCount: { increment: 1 } },
      });
    }
    return serveGlassBytes({
      objectId: asset.glassObjectId,
      prismId: asset.glassPrismId,
      mimeType: asset.mimeType,
      isPublic: isPublicLibraryBrowseable(poster),
      downloadName: download
        ? `${poster.slug}.${asset.fileExtension}`
        : undefined,
    });
  }

  const objectId =
    kind === POSTER_MEDIA.display
      ? poster.displayGlassObjectId ?? poster.thumbnailGlassObjectId
      : poster.thumbnailGlassObjectId;
  const prismId =
    kind === POSTER_MEDIA.display
      ? poster.displayGlassPrismId ?? poster.thumbnailGlassPrismId
      : poster.thumbnailGlassPrismId;
  const mime =
    kind === POSTER_MEDIA.display
      ? poster.displayMimeType ?? poster.thumbnailMimeType
      : poster.thumbnailMimeType;
  if (!objectId || !prismId) {
    return NextResponse.json({ error: "No media" }, { status: 404 });
  }
  return serveGlassBytes({
    objectId,
    prismId,
    mimeType: mime ?? "image/webp",
    isPublic: isPublicLibraryBrowseable(poster),
  });
}
