import { NextResponse } from "next/server";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import {
  POST_SLIDE_MEDIA,
  canAccessLibraryItem,
  isPublicLibraryBrowseable,
} from "@/lib/library";
import { serveGlassBytes, viewerFlags } from "@/lib/library-http";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  context: {
    params: Promise<{ id: string; slideId: string; kind: string }>;
  },
) {
  const { id, slideId, kind } = await context.params;
  if (!Object.values(POST_SLIDE_MEDIA).includes(kind as never)) {
    return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  }
  const post = await findByIdOrSlug(id, (where) =>
    prisma.post.findUnique({
      where,
      include: { blobber: { select: { userId: true } } },
    }),
  );
  if (!post) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { user, isAdmin } = await viewerFlags();
  if (
    !canAccessLibraryItem(
      { ...post, blobberUserId: post.blobber?.userId ?? null },
      { viewerId: user?.id ?? null, isAdmin },
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  let sid: bigint;
  try {
    sid = BigInt(slideId);
  } catch {
    return NextResponse.json({ error: "Invalid slide" }, { status: 400 });
  }
  const slide = await prisma.postSlide.findFirst({
    where: { id: sid, postId: post.id },
  });
  if (!slide) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const download = new URL(request.url).searchParams.get("download") === "1";
  if (kind === POST_SLIDE_MEDIA.original || download) {
    const asset = await prisma.asset.findUnique({
      where: { id: slide.originalAssetId },
    });
    if (!asset) return NextResponse.json({ error: "No media" }, { status: 404 });
    return serveGlassBytes({
      objectId: asset.glassObjectId,
      prismId: asset.glassPrismId,
      mimeType: asset.mimeType,
      isPublic: isPublicLibraryBrowseable(post),
      downloadName: download
        ? `${post.slug}-${slide.sortOrder + 1}.${asset.fileExtension}`
        : undefined,
    });
  }
  if (!slide.thumbnailGlassObjectId || !slide.thumbnailGlassPrismId) {
    return NextResponse.json({ error: "No media" }, { status: 404 });
  }
  return serveGlassBytes({
    objectId: slide.thumbnailGlassObjectId,
    prismId: slide.thumbnailGlassPrismId,
    mimeType: slide.thumbnailMimeType ?? "image/webp",
    isPublic: isPublicLibraryBrowseable(post),
  });
}
