import { NextResponse } from "next/server";
import {
  FAVORITE_SUBJECT,
  FAVORITE_UI_TYPES,
  bumpLikesCount,
  parseFavoriteUiType,
  readLikesCount,
} from "@/lib/favorites";
import { PRINT_STATUS } from "@/lib/prints";
import { sessionUser } from "@/lib/session-user";
import { prisma } from "@/lib/prisma";
import { blobberPublicHref } from "@/lib/blobbers";
import {
  CARD_MEDIA_KINDS,
  MEDIA_ASSET_STATUS,
  stickerPreviewUrl,
  stickerTypeFromKinds,
  videoHasAudio,
} from "@/lib/stickers";

const PAGE = 24;

/** List own favourites (auth). `q` filters by subject title. */
export async function GET(request: Request) {
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const cursor = url.searchParams.get("cursor");

  const where: {
    userId: bigint;
    subjectType: { in: string[] };
    OR?: object[];
  } = {
    userId: user.id,
    subjectType: { in: [...FAVORITE_UI_TYPES] },
  };

  if (q) {
    const titleQ = { title: { contains: q, mode: "insensitive" as const } };
    const [
      matchingStickers,
      matchingPosters,
      matchingClips,
      matchingPosts,
      matchingCollections,
      matchingSheets,
      matchingPacks,
    ] = await Promise.all([
      prisma.sticker.findMany({ where: titleQ, select: { id: true }, take: 200 }),
      prisma.poster.findMany({ where: titleQ, select: { id: true }, take: 200 }),
      prisma.clip.findMany({ where: titleQ, select: { id: true }, take: 200 }),
      prisma.post.findMany({ where: titleQ, select: { id: true }, take: 200 }),
      prisma.collection.findMany({
        where: { name: { contains: q, mode: "insensitive" } },
        select: { id: true },
        take: 200,
      }),
      prisma.stickerSheet.findMany({
        where: { name: { contains: q, mode: "insensitive" } },
        select: { id: true },
        take: 200,
      }),
      prisma.stickerPack.findMany({
        where: { name: { contains: q, mode: "insensitive" } },
        select: { id: true },
        take: 200,
      }),
    ]);
    where.OR = [
      {
        subjectType: FAVORITE_SUBJECT.sticker,
        subjectId: { in: matchingStickers.map((s) => s.id) },
      },
      {
        subjectType: FAVORITE_SUBJECT.poster,
        subjectId: { in: matchingPosters.map((s) => s.id) },
      },
      {
        subjectType: FAVORITE_SUBJECT.clip,
        subjectId: { in: matchingClips.map((s) => s.id) },
      },
      {
        subjectType: FAVORITE_SUBJECT.post,
        subjectId: { in: matchingPosts.map((s) => s.id) },
      },
      {
        subjectType: FAVORITE_SUBJECT.collection,
        subjectId: { in: matchingCollections.map((c) => c.id) },
      },
      {
        subjectType: FAVORITE_SUBJECT.stickerSheet,
        subjectId: { in: matchingSheets.map((s) => s.id) },
      },
      {
        subjectType: FAVORITE_SUBJECT.stickerPack,
        subjectId: { in: matchingPacks.map((p) => p.id) },
      },
    ];
  }

  const rows = await prisma.favorite.findMany({
    where,
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: BigInt(cursor) }, skip: 1 } : {}),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  const hasMore = rows.length > PAGE;
  const page = hasMore ? rows.slice(0, PAGE) : rows;

  const stickerIds = page
    .filter((f) => f.subjectType === FAVORITE_SUBJECT.sticker)
    .map((f) => f.subjectId);
  const collectionIds = page
    .filter((f) => f.subjectType === FAVORITE_SUBJECT.collection)
    .map((f) => f.subjectId);
  const sheetIds = page
    .filter((f) => f.subjectType === FAVORITE_SUBJECT.stickerSheet)
    .map((f) => f.subjectId);
  const packIds = page
    .filter((f) => f.subjectType === FAVORITE_SUBJECT.stickerPack)
    .map((f) => f.subjectId);
  const posterIds = page
    .filter((f) => f.subjectType === FAVORITE_SUBJECT.poster)
    .map((f) => f.subjectId);
  const clipIds = page
    .filter((f) => f.subjectType === FAVORITE_SUBJECT.clip)
    .map((f) => f.subjectId);
  const postIds = page
    .filter((f) => f.subjectType === FAVORITE_SUBJECT.post)
    .map((f) => f.subjectId);

  const [stickers, collections, sheets, packs, posters, clips, posts] = await Promise.all([
    stickerIds.length
      ? prisma.sticker.findMany({
          where: { id: { in: stickerIds } },
          include: {
            createdBy: { select: { username: true, displayName: true } },
            blobber: { select: { id: true, displayName: true, slug: true } },
            media: {
              where: {
                kind: { in: [...CARD_MEDIA_KINDS] },
                status: MEDIA_ASSET_STATUS.ready,
              },
              select: { kind: true, hasAudio: true, mimeType: true },
            },
          },
        })
      : Promise.resolve([]),
    collectionIds.length
      ? prisma.collection.findMany({
          where: { id: { in: collectionIds } },
          include: {
            user: { select: { username: true, displayName: true } },
            _count: { select: { items: true } },
          },
        })
      : Promise.resolve([]),
    sheetIds.length
      ? prisma.stickerSheet.findMany({
          where: { id: { in: sheetIds } },
          include: {
            createdBy: { select: { username: true, displayName: true } },
            stickers: { select: { stickerId: true } },
          },
        })
      : Promise.resolve([]),
    packIds.length
      ? prisma.stickerPack.findMany({
          where: { id: { in: packIds } },
          include: {
            createdBy: { select: { username: true, displayName: true } },
            sheets: { select: { sheetId: true } },
          },
        })
      : Promise.resolve([]),
    posterIds.length
      ? prisma.poster.findMany({
          where: { id: { in: posterIds } },
          include: {
            blobber: { select: { id: true, displayName: true, slug: true } },
          },
        })
      : Promise.resolve([]),
    clipIds.length
      ? prisma.clip.findMany({
          where: { id: { in: clipIds } },
          include: {
            blobber: { select: { id: true, displayName: true, slug: true } },
          },
        })
      : Promise.resolve([]),
    postIds.length
      ? prisma.post.findMany({
          where: { id: { in: postIds } },
          include: {
            blobber: { select: { id: true, displayName: true, slug: true } },
            slides: { orderBy: { sortOrder: "asc" }, take: 1 },
          },
        })
      : Promise.resolve([]),
  ]);

  const stickerMap = new Map(stickers.map((s) => [s.id.toString(), s]));
  const collectionMap = new Map(collections.map((c) => [c.id.toString(), c]));
  const sheetMap = new Map(sheets.map((s) => [s.id.toString(), s]));
  const packMap = new Map(packs.map((p) => [p.id.toString(), p]));
  const posterMap = new Map(posters.map((s) => [s.id.toString(), s]));
  const clipMap = new Map(clips.map((s) => [s.id.toString(), s]));
  const postMap = new Map(posts.map((s) => [s.id.toString(), s]));

  const items = page
    .map((f) => {
      if (f.subjectType === FAVORITE_SUBJECT.sticker) {
        const s = stickerMap.get(f.subjectId.toString());
        if (!s) return null;
        return {
          id: f.id.toString(),
          subjectType: FAVORITE_SUBJECT.sticker,
          subjectId: f.subjectId.toString(),
          title: s.title,
          href: `/stickers/${s.slug}`,
          thumbUrl: stickerPreviewUrl(s.id, s.media),
          type: stickerTypeFromKinds(s.media.map((m) => m.kind)),
          hasAudio: videoHasAudio(s.media),
          author: s.blobber?.displayName ?? "",
          blobberHref: s.blobber ? blobberPublicHref(s.blobber) : null,
          createdAt: f.createdAt.toISOString(),
        };
      }
      if (f.subjectType === FAVORITE_SUBJECT.poster) {
        const p = posterMap.get(f.subjectId.toString());
        if (!p) return null;
        return {
          id: f.id.toString(),
          subjectType: FAVORITE_SUBJECT.poster,
          subjectId: f.subjectId.toString(),
          title: p.title,
          href: `/posters/${p.slug}`,
          thumbUrl: `/api/posters/${p.id}/media/thumbnail`,
          type: "POSTER",
          author: p.blobber?.displayName ?? "",
          blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
          createdAt: f.createdAt.toISOString(),
        };
      }
      if (f.subjectType === FAVORITE_SUBJECT.clip) {
        const c = clipMap.get(f.subjectId.toString());
        if (!c) return null;
        return {
          id: f.id.toString(),
          subjectType: FAVORITE_SUBJECT.clip,
          subjectId: f.subjectId.toString(),
          title: c.title,
          href: `/clips/${c.slug}`,
          thumbUrl: `/api/clips/${c.id}/media/thumbnail`,
          type: "CLIP",
          hasAudio: c.hasAudio,
          author: c.blobber?.displayName ?? "",
          blobberHref: c.blobber ? blobberPublicHref(c.blobber) : null,
          createdAt: f.createdAt.toISOString(),
        };
      }
      if (f.subjectType === FAVORITE_SUBJECT.post) {
        const p = postMap.get(f.subjectId.toString());
        if (!p) return null;
        const cover = p.slides[0];
        return {
          id: f.id.toString(),
          subjectType: FAVORITE_SUBJECT.post,
          subjectId: f.subjectId.toString(),
          title: p.title,
          href: `/posts/${p.slug}`,
          thumbUrl: cover
            ? `/api/posts/${p.id}/slides/${cover.id}/media/thumbnail`
            : null,
          type: "POST",
          author: p.blobber?.displayName ?? "",
          blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
          createdAt: f.createdAt.toISOString(),
        };
      }
      if (f.subjectType === FAVORITE_SUBJECT.collection) {
        const c = collectionMap.get(f.subjectId.toString());
        if (!c) return null;
        return {
          id: f.id.toString(),
          subjectType: FAVORITE_SUBJECT.collection,
          subjectId: f.subjectId.toString(),
          title: c.name,
          href: `/collections/${c.slug}`,
          thumbUrl: null as string | null,
          type: "COLLECTION",
          author: c.user.displayName || c.user.username,
          stickerCount: c._count.items,
          createdAt: f.createdAt.toISOString(),
        };
      }
      if (f.subjectType === FAVORITE_SUBJECT.stickerSheet) {
        const s = sheetMap.get(f.subjectId.toString());
        if (!s) return null;
        return {
          id: f.id.toString(),
          subjectType: FAVORITE_SUBJECT.stickerSheet,
          subjectId: f.subjectId.toString(),
          title: s.name,
          href: `/prints/sheets/${s.slug}`,
          thumbUrl:
            s.status === PRINT_STATUS.ready
              ? `/api/sheets/${s.id}/media/png`
              : null,
          type: "SHEET",
          author: s.createdBy.displayName || s.createdBy.username,
          stickerCount: s.stickers.length,
          createdAt: f.createdAt.toISOString(),
        };
      }
      const p = packMap.get(f.subjectId.toString());
      if (!p) return null;
      return {
        id: f.id.toString(),
        subjectType: FAVORITE_SUBJECT.stickerPack,
        subjectId: f.subjectId.toString(),
        title: p.name,
        href: `/prints/packs/${p.slug}`,
        thumbUrl:
          p.status === PRINT_STATUS.ready
            ? `/api/packs/${p.id}/media/png`
            : null,
        type: "PACK",
        author: p.createdBy.displayName || p.createdBy.username,
        stickerCount: p.sheets.length,
        createdAt: f.createdAt.toISOString(),
      };
    })
    .filter(Boolean);

  return NextResponse.json({
    items,
    nextCursor: hasMore ? page[page.length - 1]!.id.toString() : null,
  });
}

/** Upsert favourite (auth). Body: { subjectType, subjectId }. */
export async function PUT(request: Request) {
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    subjectType?: string;
    subjectId?: string;
  } | null;

  const subjectType = parseFavoriteUiType(body?.subjectType);
  if (!subjectType) {
    return NextResponse.json(
      {
        error:
          "subjectType must be sticker, poster, clip, post, collection, sticker_sheet, or sticker_pack",
      },
      { status: 400 },
    );
  }

  let subjectId: bigint;
  try {
    subjectId = BigInt(body?.subjectId ?? "");
  } catch {
    return NextResponse.json({ error: "subjectId required" }, { status: 400 });
  }

  if (subjectType === FAVORITE_SUBJECT.sticker) {
    const s = await prisma.sticker.findUnique({ where: { id: subjectId } });
    if (!s) {
      return NextResponse.json({ error: "Sticker not found" }, { status: 404 });
    }
  } else if (subjectType === FAVORITE_SUBJECT.poster) {
    const s = await prisma.poster.findUnique({ where: { id: subjectId } });
    if (!s) {
      return NextResponse.json({ error: "Poster not found" }, { status: 404 });
    }
  } else if (subjectType === FAVORITE_SUBJECT.clip) {
    const s = await prisma.clip.findUnique({ where: { id: subjectId } });
    if (!s) {
      return NextResponse.json({ error: "Clip not found" }, { status: 404 });
    }
  } else if (subjectType === FAVORITE_SUBJECT.post) {
    const s = await prisma.post.findUnique({ where: { id: subjectId } });
    if (!s) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
  } else if (subjectType === FAVORITE_SUBJECT.collection) {
    const c = await prisma.collection.findUnique({ where: { id: subjectId } });
    if (!c) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }
  } else if (subjectType === FAVORITE_SUBJECT.stickerSheet) {
    const s = await prisma.stickerSheet.findUnique({ where: { id: subjectId } });
    if (!s) {
      return NextResponse.json({ error: "Sheet not found" }, { status: 404 });
    }
  } else {
    const p = await prisma.stickerPack.findUnique({ where: { id: subjectId } });
    if (!p) {
      return NextResponse.json({ error: "Pack not found" }, { status: 404 });
    }
  }

  const existing = await prisma.favorite.findUnique({
    where: {
      userId_subjectType_subjectId: {
        userId: user.id,
        subjectType,
        subjectId,
      },
    },
  });

  let likesCount: string | undefined;
  if (!existing) {
    likesCount = (
      await prisma.$transaction(async (tx) => {
        await tx.favorite.create({
          data: { userId: user.id, subjectType, subjectId },
        });
        return bumpLikesCount(subjectType, subjectId, 1, tx);
      })
    ).toString();
  } else {
    const current = await readLikesCount(subjectType, subjectId);
    likesCount = current?.toString();
  }

  return NextResponse.json({
    ok: true,
    favourited: true,
    ...(likesCount !== undefined ? { likesCount } : {}),
  });
}

/** Remove favourite (auth). Body: { subjectType, subjectId }. */
export async function DELETE(request: Request) {
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    subjectType?: string;
    subjectId?: string;
  } | null;

  const subjectType = parseFavoriteUiType(body?.subjectType);
  if (!subjectType) {
    return NextResponse.json(
      {
        error:
          "subjectType must be sticker, poster, clip, post, collection, sticker_sheet, or sticker_pack",
      },
      { status: 400 },
    );
  }

  let subjectId: bigint;
  try {
    subjectId = BigInt(body?.subjectId ?? "");
  } catch {
    return NextResponse.json({ error: "subjectId required" }, { status: 400 });
  }

  let likesCount: string | undefined;
  likesCount = (
    await prisma.$transaction(async (tx) => {
      const result = await tx.favorite.deleteMany({
        where: { userId: user.id, subjectType, subjectId },
      });
      if (result.count > 0) {
        return bumpLikesCount(subjectType, subjectId, -1, tx);
      }
      return null;
    })
  )?.toString();
  if (likesCount === undefined) {
    const current = await readLikesCount(subjectType, subjectId);
    likesCount = current?.toString();
  }

  return NextResponse.json({
    ok: true,
    favourited: false,
    ...(likesCount !== undefined ? { likesCount } : {}),
  });
}
