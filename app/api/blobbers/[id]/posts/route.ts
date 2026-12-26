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
    select: { id: true, slug: true, showPosts: true },
  });
  if (!blobber) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!blobber.showPosts) {
    return NextResponse.json({ items: [], nextCursor: null });
  }
  const cursor = new URL(request.url).searchParams.get("cursor");
  const rows = await prisma.post.findMany({
    where: {
      blobberId,
      visibility: VISIBILITY.public,
      moderationStatus: MODERATION_STATUS.approved,
      processingStatus: PROCESSING_STATUS.ready,
    },
    take: LIBRARY_PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: BigInt(cursor) }, skip: 1 } : {}),
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    include: { slides: { orderBy: { sortOrder: "asc" }, take: 1 } },
  });
  const hasMore = rows.length > LIBRARY_PAGE_SIZE;
  const page = hasMore ? rows.slice(0, LIBRARY_PAGE_SIZE) : rows;
  return NextResponse.json({
    items: page.map((p) => ({
      id: p.id.toString(),
      kind: "post",
      title: p.title,
      href: `/posts/${p.slug}`,
      thumbUrl: p.slides[0]
        ? `/api/posts/${p.id}/slides/${p.slides[0].id}/media/thumbnail`
        : null,
      author: "",
      blobberHref: blobberPublicHref(blobber),
    })),
    nextCursor: hasMore ? page[page.length - 1]!.id.toString() : null,
  });
}
