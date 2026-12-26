import { NextResponse } from "next/server";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import { CLIP_MEDIA, canAccessLibraryItem, isPublicLibraryBrowseable } from "@/lib/library";
import { serveGlassBytes, viewerFlags } from "@/lib/library-http";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; kind: string }> },
) {
  const { id, kind } = await context.params;
  if (!Object.values(CLIP_MEDIA).includes(kind as never)) {
    return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  }
  const clip = await findByIdOrSlug(id, (where) =>
    prisma.clip.findUnique({
      where,
      include: { blobber: { select: { userId: true } } },
    }),
  );
  if (!clip) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { user, isAdmin } = await viewerFlags();
  if (
    !canAccessLibraryItem(
      { ...clip, blobberUserId: clip.blobber?.userId ?? null },
      { viewerId: user?.id ?? null, isAdmin },
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const download = new URL(request.url).searchParams.get("download") === "1";
  if (kind === CLIP_MEDIA.original) {
    const asset = await prisma.asset.findUnique({
      where: { id: clip.originalAssetId },
    });
    if (!asset) return NextResponse.json({ error: "No media" }, { status: 404 });
    return serveGlassBytes({
      objectId: asset.glassObjectId,
      prismId: asset.glassPrismId,
      mimeType: asset.mimeType,
      isPublic: isPublicLibraryBrowseable(clip),
    });
  }
  if (kind === CLIP_MEDIA.thumbnail) {
    if (!clip.thumbnailGlassObjectId || !clip.thumbnailGlassPrismId) {
      return NextResponse.json({ error: "No media" }, { status: 404 });
    }
    return serveGlassBytes({
      objectId: clip.thumbnailGlassObjectId,
      prismId: clip.thumbnailGlassPrismId,
      mimeType: clip.thumbnailMimeType ?? "image/jpeg",
      isPublic: isPublicLibraryBrowseable(clip),
    });
  }
  if (!clip.playbackGlassObjectId || !clip.playbackGlassPrismId) {
    return NextResponse.json({ error: "No media" }, { status: 404 });
  }
  if (download) {
    await prisma.clip.update({
      where: { id: clip.id },
      data: { downloadsCount: { increment: 1 } },
    });
  }
  return serveGlassBytes({
    objectId: clip.playbackGlassObjectId,
    prismId: clip.playbackGlassPrismId,
    mimeType: clip.playbackMimeType ?? "video/mp4",
    isPublic: isPublicLibraryBrowseable(clip),
    downloadName: download ? `${clip.slug}.mp4` : undefined,
  });
}
