import { NextResponse } from "next/server";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";
import {
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
  PROCESSING_STATUS,
  VISIBILITY,
} from "@/lib/stickers";

const PAGE = 40;

/**
 * Chat-keyboard tray: compact stickers with ready chat (128) derivative URLs.
 * Favourites-first when signed in; else public browse.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const cursor = url.searchParams.get("cursor");
  const user = await sessionUser();

  const publicWhere = {
    visibility: VISIBILITY.public,
    moderationStatus: MODERATION_STATUS.approved,
    processingStatus: PROCESSING_STATUS.ready,
    media: {
      some: {
        kind: MEDIA_KIND.chat,
        status: MEDIA_ASSET_STATUS.ready,
      },
    },
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" as const } },
            {
              tags: {
                some: {
                  tag: { name: { contains: q, mode: "insensitive" as const } },
                },
              },
            },
          ],
        }
      : {}),
  };

  type Row = {
    id: bigint;
    title: string;
    slug: string;
    media: { mimeType: string | null }[];
  };

  let favRows: Row[] = [];
  if (user && !cursor) {
    const favs = await prisma.favorite.findMany({
      where: {
        userId: user.id,
        subjectType: FAVORITE_SUBJECT.sticker,
      },
      orderBy: { createdAt: "desc" },
      take: PAGE,
      select: { subjectId: true },
    });
    const ids = favs.map((f) => f.subjectId);
    if (ids.length) {
      favRows = await prisma.sticker.findMany({
        where: {
          id: { in: ids },
          ...publicWhere,
        },
        select: {
          id: true,
          title: true,
          slug: true,
          media: {
            where: {
              kind: MEDIA_KIND.chat,
              status: MEDIA_ASSET_STATUS.ready,
            },
            select: { mimeType: true },
            take: 1,
          },
        },
      });
      const order = new Map(ids.map((id, i) => [id.toString(), i]));
      favRows.sort(
        (a, b) =>
          (order.get(a.id.toString()) ?? 0) -
          (order.get(b.id.toString()) ?? 0),
      );
    }
  }

  const favIdSet = new Set(favRows.map((r) => r.id.toString()));

  const browse = await prisma.sticker.findMany({
    where: publicWhere,
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: BigInt(cursor) }, skip: 1 } : {}),
    orderBy: [
      { popularityScore: "desc" },
      { createdAt: "desc" },
      { id: "desc" },
    ],
    select: {
      id: true,
      title: true,
      slug: true,
      media: {
        where: {
          kind: MEDIA_KIND.chat,
          status: MEDIA_ASSET_STATUS.ready,
        },
        select: { mimeType: true },
        take: 1,
      },
    },
  });

  const hasMore = browse.length > PAGE;
  const browsePage = hasMore ? browse.slice(0, PAGE) : browse;
  const nextCursor = hasMore
    ? String(browsePage[browsePage.length - 1]!.id)
    : null;

  const merged: Row[] = [];
  if (!cursor) {
    for (const r of favRows) merged.push(r);
  }
  for (const r of browsePage) {
    if (!favIdSet.has(r.id.toString()) || cursor) merged.push(r);
  }

  const favouritedIds = user
    ? new Set(
        (
          await prisma.favorite.findMany({
            where: {
              userId: user.id,
              subjectType: FAVORITE_SUBJECT.sticker,
              subjectId: { in: merged.map((r) => r.id) },
            },
            select: { subjectId: true },
          })
        ).map((f) => f.subjectId.toString()),
      )
    : new Set<string>();

  return NextResponse.json({
    items: merged.map((r) => ({
      id: String(r.id),
      title: r.title,
      slug: r.slug,
      mimeType: r.media[0]?.mimeType ?? "image/png",
      chatUrl: `/api/stickers/${r.id}/media/${MEDIA_KIND.chat}`,
      favourited: favouritedIds.has(r.id.toString()),
    })),
    nextCursor,
  });
}
