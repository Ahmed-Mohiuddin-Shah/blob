import { blobberPublicHref } from "@/lib/blobbers";
import {
  COLLECTION_ITEM,
  subjectsInUserCollections,
} from "@/lib/collections";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { LIBRARY_PAGE_SIZE, isPublicLibraryBrowseable } from "@/lib/library";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { PROCESSING_STATUS, VISIBILITY } from "@/lib/stickers";
import { parseRatioBucket } from "@/lib/ratio-bucket";

type Viewer = {
  id: bigint;
  role: string;
  accountStatus: string;
} | null;

function publicWhere() {
  return {
    visibility: VISIBILITY.public,
    moderationStatus: MODERATION_STATUS.approved,
    processingStatus: PROCESSING_STATUS.ready,
  };
}

export async function listBrowsePosters(opts: {
  q?: string;
  ratio?: string;
  category?: string;
  cursor?: string | null;
  mine?: boolean;
  status?: string | null;
  user: Viewer;
}) {
  const q = (opts.q ?? "").trim();
  const ratio = parseRatioBucket(opts.ratio ?? "") ?? undefined;
  const where: Record<string, unknown> = opts.mine
    ? { uploadedById: opts.user!.id }
    : publicWhere();
  if (opts.mine && opts.status) where.moderationStatus = opts.status;
  if (ratio) where.ratioBucket = ratio;
  if (opts.category) {
    const cat = await prisma.category.findUnique({
      where: { slug: opts.category },
    });
    if (cat) where.categoryId = cat.id;
  }
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
  }
  const rows = await prisma.poster.findMany({
    where,
    take: LIBRARY_PAGE_SIZE + 1,
    ...(opts.cursor ? { cursor: { id: BigInt(opts.cursor) }, skip: 1 } : {}),
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    include: {
      blobber: { select: { id: true, displayName: true, slug: true } },
    },
  });
  const hasMore = rows.length > LIBRARY_PAGE_SIZE;
  const page = hasMore ? rows.slice(0, LIBRARY_PAGE_SIZE) : rows;
  const ids = page.map((p) => p.id);
  const fav = opts.user
    ? await prisma.favorite.findMany({
        where: {
          userId: opts.user.id,
          subjectType: FAVORITE_SUBJECT.poster,
          subjectId: { in: ids },
        },
        select: { subjectId: true },
      })
    : [];
  const inColl = opts.user
    ? await subjectsInUserCollections(opts.user.id, COLLECTION_ITEM.poster, ids)
    : new Set<string>();
  const favSet = new Set(fav.map((f) => f.subjectId.toString()));
  return {
    items: page.map((p) => ({
      id: p.id.toString(),
      title: p.title,
      slug: p.slug,
      href: `/posters/${p.slug}`,
      thumbUrl: `/api/posters/${p.id}/media/thumbnail`,
      ratioBucket: p.ratioBucket,
      width: p.width,
      height: p.height,
      author: p.blobber?.displayName ?? "",
      blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
      sourceUrl: p.sourceUrl,
      favourited: favSet.has(p.id.toString()),
      inCollection: inColl.has(p.id.toString()),
      likesCount: Number(p.likesCount),
    })),
    nextCursor: hasMore ? page[page.length - 1]!.id.toString() : null,
  };
}

export async function listBrowseClipsAndPosts(opts: {
  q?: string;
  kind?: string;
  cursor?: string | null;
  mine?: boolean;
  status?: string | null;
  user: Viewer;
}) {
  const q = (opts.q ?? "").trim();
  const kind = opts.kind === "videos" || opts.kind === "posts" ? opts.kind : "all";
  const clipWhere: Record<string, unknown> = opts.mine
    ? { uploadedById: opts.user!.id }
    : publicWhere();
  const postWhere: Record<string, unknown> = { ...clipWhere };
  if (opts.mine && opts.status) {
    clipWhere.moderationStatus = opts.status;
    postWhere.moderationStatus = opts.status;
  }
  if (q) {
    const or = [
      { title: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
    clipWhere.OR = or;
    postWhere.OR = or;
  }

  // Offset cursor needs every newer row from each side, not just the first page.
  const start = opts.cursor ? Number(opts.cursor) || 0 : 0;
  const take = start + LIBRARY_PAGE_SIZE + 1;
  const [clips, posts] = await Promise.all([
    kind === "posts"
      ? Promise.resolve([])
      : prisma.clip.findMany({
          where: clipWhere,
          take,
          orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
          include: {
            blobber: { select: { id: true, displayName: true, slug: true } },
          },
        }),
    kind === "videos"
      ? Promise.resolve([])
      : prisma.post.findMany({
          where: postWhere,
          take,
          orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
          include: {
            blobber: { select: { id: true, displayName: true, slug: true } },
            slides: { orderBy: { sortOrder: "asc" }, take: 1 },
          },
        }),
  ]);

  type Row = {
    sort: number;
    item: Record<string, unknown>;
  };
  const merged: Row[] = [
    ...clips.map((c) => ({
      sort: (c.publishedAt ?? c.createdAt).getTime(),
      item: {
        id: c.id.toString(),
        kind: "clip",
        title: c.title,
        slug: c.slug,
        href: `/clips/${c.slug}`,
        thumbUrl: `/api/clips/${c.id}/media/thumbnail`,
        hasAudio: c.hasAudio,
        author: c.blobber?.displayName ?? "",
        blobberHref: c.blobber ? blobberPublicHref(c.blobber) : null,
        likesCount: Number(c.likesCount),
      },
    })),
    ...posts.map((p) => ({
      sort: (p.publishedAt ?? p.createdAt).getTime(),
      item: {
        id: p.id.toString(),
        kind: "post",
        title: p.title,
        slug: p.slug,
        href: `/posts/${p.slug}`,
        thumbUrl: p.slides[0]
          ? `/api/posts/${p.id}/slides/${p.slides[0].id}/media/thumbnail`
          : null,
        author: p.blobber?.displayName ?? "",
        blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
        likesCount: Number(p.likesCount),
      },
    })),
  ].sort((a, b) => b.sort - a.sort);

  // ponytail: mixed clip/post browse pages in memory; UNION cursor if libraries grow large
  const slice = merged.slice(start, start + LIBRARY_PAGE_SIZE);
  const next =
    start + LIBRARY_PAGE_SIZE < merged.length
      ? String(start + LIBRARY_PAGE_SIZE)
      : null;

  const clipIds = slice
    .filter((r) => r.item.kind === "clip")
    .map((r) => BigInt(String(r.item.id)));
  const postIds = slice
    .filter((r) => r.item.kind === "post")
    .map((r) => BigInt(String(r.item.id)));
  let favClips = new Set<string>();
  let favPosts = new Set<string>();
  if (opts.user) {
    const favs = await prisma.favorite.findMany({
      where: {
        userId: opts.user.id,
        OR: [
          { subjectType: FAVORITE_SUBJECT.clip, subjectId: { in: clipIds } },
          { subjectType: FAVORITE_SUBJECT.post, subjectId: { in: postIds } },
        ],
      },
      select: { subjectType: true, subjectId: true },
    });
    favClips = new Set(
      favs
        .filter((f) => f.subjectType === FAVORITE_SUBJECT.clip)
        .map((f) => f.subjectId.toString()),
    );
    favPosts = new Set(
      favs
        .filter((f) => f.subjectType === FAVORITE_SUBJECT.post)
        .map((f) => f.subjectId.toString()),
    );
  }

  return {
    items: slice.map((r) => ({
      ...r.item,
      favourited:
        r.item.kind === "clip"
          ? favClips.has(String(r.item.id))
          : favPosts.has(String(r.item.id)),
    })),
    nextCursor: next,
  };
}

export { isPublicLibraryBrowseable };
