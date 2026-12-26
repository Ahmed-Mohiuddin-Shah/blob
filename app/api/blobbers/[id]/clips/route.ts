import { NextResponse } from "next/server";
import { blobberPublicHref } from "@/lib/blobbers";
import { LIBRARY_PAGE_SIZE } from "@/lib/library";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { PROCESSING_STATUS, VISIBILITY } from "@/lib/stickers";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  let blobberId: bigint;
  try {
    blobberId = BigInt(id);
  } catch {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  const blobber = await prisma.blobber.findUnique({
    where: { id: blobberId },
    select: { id: true, slug: true },
  });
  if (!blobber) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const cursor = new URL(request.url).searchParams.get("cursor");

  const [clips, posts] = await Promise.all([
    prisma.clip.findMany({
      where: {
        blobberId,
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      take: LIBRARY_PAGE_SIZE + 1,
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    }),
    prisma.post.findMany({
      where: {
        blobberId,
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      take: LIBRARY_PAGE_SIZE + 1,
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      include: { slides: { orderBy: { sortOrder: "asc" }, take: 1 } },
    }),
  ]);

  const merged = [
    ...clips.map((c) => ({
      sort: (c.publishedAt ?? c.createdAt).getTime(),
      item: {
        id: c.id.toString(),
        kind: "clip",
        title: c.title,
        href: `/clips/${c.slug}`,
        thumbUrl: `/api/clips/${c.id}/media/thumbnail`,
        author: "",
        blobberHref: blobberPublicHref(blobber),
        hasAudio: c.hasAudio,
      },
    })),
    ...posts.map((p) => ({
      sort: (p.publishedAt ?? p.createdAt).getTime(),
      item: {
        id: p.id.toString(),
        kind: "post",
        title: p.title,
        href: `/posts/${p.slug}`,
        thumbUrl: p.slides[0]
          ? `/api/posts/${p.id}/slides/${p.slides[0].id}/media/thumbnail`
          : null,
        author: "",
        blobberHref: blobberPublicHref(blobber),
      },
    })),
  ].sort((a, b) => b.sort - a.sort);

  // shortcut: in-memory merge; UNION cursor if blobber libraries grow large
  const start = cursor ? Number(cursor) || 0 : 0;
  const slice = merged.slice(start, start + LIBRARY_PAGE_SIZE);
  const next =
    start + LIBRARY_PAGE_SIZE < merged.length
      ? String(start + LIBRARY_PAGE_SIZE)
      : null;
  return NextResponse.json({
    items: slice.map((r) => r.item),
    nextCursor: next,
  });
}
