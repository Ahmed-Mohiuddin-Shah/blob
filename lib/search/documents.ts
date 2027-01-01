import { blobberMediaUrl } from "@/lib/blobber-media-url";
import { COLLECTION_ITEM } from "@/lib/collections";
import { MODERATION_STATUS } from "@/lib/moderation";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";
import {
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
  PROCESSING_STATUS,
  VISIBILITY,
  stickerPreviewUrl,
} from "@/lib/stickers";
import { parseVisualTags } from "@/lib/search/meta-draft";

function publicBase(): string {
  return (process.env.AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
}

export type StickerSearchDoc = {
  id: string;
  slug: string;
  title: string;
  description: string;
  keywords: string;
  alternateNames: string;
  tags: string[];
  category: string;
  categorySlug: string;
  blobber: string;
  blobberId: string;
  aiCaption: string;
  aiScenario: string;
  aiVisualTags: string[];
  previewUrl: string;
  clipPreviewUrl: string;
  mediaKind: string;
  hasAudio: boolean;
  likesCount: number;
  collectionMembershipCount: number;
  printMembershipCount: number;
  popularityScore: number;
  publishedAt: number | null;
  createdAt: number;
};

/** Live AI text only. Drafts stay out of search until an admin approves them. */
function aiFields(row: {
  aiCaption: string | null;
  aiScenario: string | null;
  aiVisualTags: string | null;
}) {
  return {
    aiCaption: row.aiCaption ?? "",
    aiScenario: row.aiScenario ?? "",
    aiVisualTags: parseVisualTags(row.aiVisualTags),
  };
}

export async function buildStickerSearchDoc(
  stickerId: bigint,
): Promise<StickerSearchDoc | null> {
  const s = await prisma.sticker.findUnique({
    where: { id: stickerId },
    include: {
      tags: { include: { tag: true } },
      category: true,
      blobber: true,
      media: true,
    },
  });
  if (!s || !libraryPublic(s)) return null;

  const kinds = s.media
    .filter((m) => m.status === MEDIA_ASSET_STATUS.ready)
    .map((m) => m.kind);
  // Still-safe URL for federated `<img>` (never VIDEO-matrix mp4).
  const previewUrl = `${publicBase()}${stickerPreviewUrl(
    s.id,
    s.media.map((m) => ({
      kind: m.kind,
      status: m.status,
      mimeType: m.mimeType,
    })),
  )}`;
  return {
    id: s.id.toString(),
    slug: s.slug,
    title: s.title,
    description: s.description ?? "",
    keywords: s.keywords ?? "",
    alternateNames: s.alternateNames ?? "",
    tags: s.tags.map((t) => t.tag.name),
    category: s.category?.name ?? "",
    categorySlug: s.category?.slug ?? "",
    blobber: s.blobber?.displayName ?? "",
    blobberId: s.blobberId?.toString() ?? "",
    ...aiFields(s),
    previewUrl,
    // CLIP: storyboard for gif/video when present (same grid as vision enrich).
    clipPreviewUrl: kinds.includes(MEDIA_KIND.storyboard)
      ? `${publicBase()}/api/stickers/${s.id}/media/${MEDIA_KIND.storyboard}`
      : previewUrl,
    mediaKind: kinds.includes(MEDIA_KIND.video)
      ? "video"
      : kinds.includes(MEDIA_KIND.gif)
        ? "gif"
        : "image",
    hasAudio: s.media.some((m) => m.hasAudio),
    likesCount: Number(s.likesCount),
    collectionMembershipCount: Number(s.collectionMembershipCount),
    printMembershipCount: Number(s.printMembershipCount),
    popularityScore: Number(s.popularityScore),
    publishedAt: s.publishedAt ? s.publishedAt.getTime() : null,
    createdAt: s.createdAt.getTime(),
  };
}

const PUBLIC_READY = {
  moderationStatus: MODERATION_STATUS.approved,
  visibility: VISIBILITY.public,
  processingStatus: PROCESSING_STATUS.ready,
};

type MemberText = {
  title: string;
  aiCaption: string | null;
  aiScenario: string | null;
  aiVisualTags: string | null;
};
const MEMBER_SELECT = {
  id: true,
  title: true,
  aiCaption: true,
  aiScenario: true,
  aiVisualTags: true,
} as const;

const MAX_MEMBERS = 60;
const MAX_MEMBER_TEXT = 6000;

/** Titles first, so a long caption can't push later members' names out. */
export function memberText(members: MemberText[]): string {
  return [
    ...members.map((m) => m.title),
    ...members.map((m) => m.aiCaption),
    ...members.map((m) => parseVisualTags(m.aiVisualTags).join(" ")),
    ...members.map((m) => m.aiScenario),
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, MAX_MEMBER_TEXT);
}

type Member = MemberText & { previewUrl: string };
type MemberRef = { subjectType: string; subjectId: bigint };

const memberKey = (m: MemberRef) => `${m.subjectType}:${m.subjectId}`;

/** Publicly visible members of every type a collection can hold, in order. */
export async function loadPublicMembers<T extends MemberRef>(
  refs: T[],
): Promise<{ ref: T; member: Member }[]> {
  const ids = (type: string) => ({
    in: refs.filter((r) => r.subjectType === type).map((r) => r.subjectId),
  });
  const named = { id: true, name: true } as const;
  const [stickers, posters, clips, posts, slides, sheets, packs] =
    await Promise.all([
      prisma.sticker.findMany({
        where: { id: ids(COLLECTION_ITEM.sticker), ...PUBLIC_READY },
        select: MEMBER_SELECT,
      }),
      prisma.poster.findMany({
        where: { id: ids(COLLECTION_ITEM.poster), ...PUBLIC_READY },
        select: MEMBER_SELECT,
      }),
      prisma.clip.findMany({
        where: { id: ids(COLLECTION_ITEM.clip), ...PUBLIC_READY },
        select: MEMBER_SELECT,
      }),
      prisma.post.findMany({
        where: { id: ids(COLLECTION_ITEM.post), ...PUBLIC_READY },
        select: {
          ...MEMBER_SELECT,
          slides: { orderBy: { sortOrder: "asc" }, take: 1, select: { id: true } },
        },
      }),
      prisma.postSlide.findMany({
        where: { id: ids(COLLECTION_ITEM.postSlide), post: PUBLIC_READY },
        select: { id: true, post: { select: MEMBER_SELECT } },
      }),
      prisma.stickerSheet.findMany({
        where: { id: ids(COLLECTION_ITEM.stickerSheet), status: PRINT_STATUS.ready },
        select: named,
      }),
      prisma.stickerPack.findMany({
        where: { id: ids(COLLECTION_ITEM.stickerPack), status: PRINT_STATUS.ready },
        select: named,
      }),
    ]);

  const byKey = new Map<string, Member>();
  const add = (
    subjectType: string,
    subjectId: bigint,
    text: MemberText,
    previewUrl: string,
  ) => byKey.set(memberKey({ subjectType, subjectId }), { ...text, previewUrl });
  const plain = (title: string): MemberText => ({
    title,
    aiCaption: null,
    aiScenario: null,
    aiVisualTags: null,
  });
  const slideUrl = (postId: bigint, slideId: bigint) =>
    `/api/posts/${postId}/slides/${slideId}/media/thumbnail`;

  for (const s of stickers) {
    add(COLLECTION_ITEM.sticker, s.id, s, `/api/stickers/${s.id}/media/thumbnail`);
  }
  for (const p of posters) {
    add(COLLECTION_ITEM.poster, p.id, p, `/api/posters/${p.id}/media/thumbnail`);
  }
  for (const c of clips) {
    add(COLLECTION_ITEM.clip, c.id, c, `/api/clips/${c.id}/media/thumbnail`);
  }
  for (const p of posts) {
    const cover = p.slides[0];
    add(COLLECTION_ITEM.post, p.id, p, cover ? slideUrl(p.id, cover.id) : "");
  }
  for (const s of slides) {
    add(COLLECTION_ITEM.postSlide, s.id, s.post, slideUrl(s.post.id, s.id));
  }
  for (const s of sheets) {
    add(COLLECTION_ITEM.stickerSheet, s.id, plain(s.name), `/api/sheets/${s.id}/media/png`);
  }
  for (const p of packs) {
    add(COLLECTION_ITEM.stickerPack, p.id, plain(p.name), `/api/packs/${p.id}/media/png`);
  }

  return refs.flatMap((ref) => {
    const member = byKey.get(memberKey(ref));
    return member ? [{ ref, member }] : [];
  });
}

export async function buildCollectionSearchDoc(collectionId: bigint) {
  const c = await prisma.collection.findUnique({
    where: { id: collectionId },
    include: { items: { orderBy: { sortOrder: "asc" }, take: MAX_MEMBERS } },
  });
  if (!c) return null;
  const members = (await loadPublicMembers(c.items)).map((x) => x.member);
  return {
    id: c.id.toString(),
    slug: c.slug,
    name: c.name,
    description: c.description ?? "",
    memberText: memberText(members),
    previewUrl: members.find((m) => m.previewUrl)?.previewUrl ?? "",
    likesCount: Number(c.likesCount),
    updatedAt: c.updatedAt.getTime(),
  };
}

/** Meili primary keys allow [a-zA-Z0-9_-] only — no colons. */
export function printSearchDocId(kind: "sheet" | "pack", id: bigint | string) {
  return `${kind}-${id}`;
}

export async function buildPrintSearchDoc(
  kind: "sheet" | "pack",
  id: bigint,
) {
  if (kind === "sheet") {
    const sheet = await prisma.stickerSheet.findUnique({
      where: { id },
      include: {
        stickers: {
          where: { sticker: PUBLIC_READY },
          take: MAX_MEMBERS,
          include: { sticker: { select: MEMBER_SELECT } },
        },
      },
    });
    if (!sheet || sheet.status !== PRINT_STATUS.ready) return null;
    return {
      id: printSearchDocId("sheet", sheet.id),
      kind: "sheet" as const,
      slug: sheet.slug,
      name: sheet.name,
      description: sheet.description ?? "",
      memberText: memberText(sheet.stickers.map((x) => x.sticker)),
      previewUrl: `/api/sheets/${sheet.id}/media/png`,
      likesCount: Number(sheet.likesCount),
      updatedAt: sheet.updatedAt.getTime(),
    };
  }
  const pack = await prisma.stickerPack.findUnique({
    where: { id },
    include: {
      sheets: {
        include: {
          sheet: {
            include: {
              stickers: {
                where: { sticker: PUBLIC_READY },
                take: MAX_MEMBERS,
                include: { sticker: { select: MEMBER_SELECT } },
              },
            },
          },
        },
      },
    },
  });
  if (!pack || pack.status !== PRINT_STATUS.ready) return null;
  return {
    id: printSearchDocId("pack", pack.id),
    kind: "pack" as const,
    slug: pack.slug,
    name: pack.name,
    description: pack.description ?? "",
    memberText: memberText(
      pack.sheets.flatMap((ps) => ps.sheet.stickers.map((x) => x.sticker)),
    ),
    previewUrl: `/api/packs/${pack.id}/media/png`,
    likesCount: Number(pack.likesCount),
    updatedAt: pack.updatedAt.getTime(),
  };
}

function libraryPublic(row: {
  moderationStatus: string;
  visibility: string;
  processingStatus: string;
}): boolean {
  return (
    row.moderationStatus === MODERATION_STATUS.approved &&
    row.visibility === VISIBILITY.public &&
    row.processingStatus === PROCESSING_STATUS.ready
  );
}

export function clipSearchDocId(kind: "clip" | "post", id: bigint | string) {
  return `${kind}-${id}`;
}

export async function buildPosterSearchDoc(posterId: bigint) {
  const p = await prisma.poster.findUnique({
    where: { id: posterId },
    include: {
      tags: { include: { tag: true } },
      category: true,
      blobber: true,
    },
  });
  if (!p || !libraryPublic(p)) return null;
  return {
    id: p.id.toString(),
    slug: p.slug,
    title: p.title,
    description: p.description ?? "",
    tags: p.tags.map((t) => t.tag.name),
    category: p.category?.name ?? "",
    categorySlug: p.category?.slug ?? "",
    blobber: p.blobber?.displayName ?? "",
    blobberId: p.blobberId?.toString() ?? "",
    ...aiFields(p),
    mediaKind: "image",
    hasAudio: false,
    ratioBucket: p.ratioBucket,
    previewUrl: `/api/posters/${p.id}/media/thumbnail`,
    clipPreviewUrl: `${publicBase()}/api/posters/${p.id}/media/thumbnail`,
    likesCount: Number(p.likesCount),
    publishedAt: p.publishedAt ? p.publishedAt.getTime() : null,
    createdAt: p.createdAt.getTime(),
  };
}

export async function buildClipSearchDoc(clipId: bigint) {
  const c = await prisma.clip.findUnique({
    where: { id: clipId },
    include: {
      tags: { include: { tag: true } },
      category: true,
      blobber: true,
    },
  });
  if (!c || !libraryPublic(c)) return null;
  return {
    id: clipSearchDocId("clip", c.id),
    kind: "clip" as const,
    slug: c.slug,
    title: c.title,
    description: c.description ?? "",
    tags: c.tags.map((t) => t.tag.name),
    category: c.category?.name ?? "",
    categorySlug: c.category?.slug ?? "",
    blobber: c.blobber?.displayName ?? "",
    blobberId: c.blobberId?.toString() ?? "",
    ...aiFields(c),
    aiTranscript: c.aiTranscript ?? "",
    mediaKind: "video",
    previewUrl: `/api/clips/${c.id}/media/thumbnail`,
    clipPreviewUrl: `${publicBase()}/api/clips/${c.id}/media/thumbnail`,
    hasAudio: c.hasAudio,
    likesCount: Number(c.likesCount),
    publishedAt: c.publishedAt ? c.publishedAt.getTime() : null,
    createdAt: c.createdAt.getTime(),
  };
}

export async function buildPostSearchDoc(postId: bigint) {
  const p = await prisma.post.findUnique({
    where: { id: postId },
    include: {
      tags: { include: { tag: true } },
      category: true,
      blobber: true,
      slides: { orderBy: { sortOrder: "asc" }, take: 1 },
    },
  });
  if (!p || !libraryPublic(p)) return null;
  const cover = p.slides[0];
  return {
    id: clipSearchDocId("post", p.id),
    kind: "post" as const,
    slug: p.slug,
    title: p.title,
    description: p.description ?? "",
    tags: p.tags.map((t) => t.tag.name),
    category: p.category?.name ?? "",
    categorySlug: p.category?.slug ?? "",
    blobber: p.blobber?.displayName ?? "",
    blobberId: p.blobberId?.toString() ?? "",
    ...aiFields(p),
    mediaKind: "image",
    previewUrl: cover
      ? `/api/posts/${p.id}/slides/${cover.id}/media/thumbnail`
      : "",
    clipPreviewUrl: cover
      ? `${publicBase()}/api/posts/${p.id}/slides/${cover.id}/media/thumbnail`
      : "",
    hasAudio: false,
    likesCount: Number(p.likesCount),
    publishedAt: p.publishedAt ? p.publishedAt.getTime() : null,
    createdAt: p.createdAt.getTime(),
  };
}

export async function buildBlobberSearchDoc(blobberId: bigint) {
  const b = await prisma.blobber.findUnique({
    where: { id: blobberId },
    include: {
      _count: {
        select: {
          stickers: {
            where: {
              moderationStatus: MODERATION_STATUS.approved,
              visibility: VISIBILITY.public,
              processingStatus: PROCESSING_STATUS.ready,
            },
          },
        },
      },
    },
  });
  if (!b) return null;
  return {
    id: b.id.toString(),
    displayName: b.displayName,
    slug: b.slug,
    bio: b.description ?? "",
    stickerCount: b._count.stickers,
    previewUrl: blobberMediaUrl(b.avatarGlassObjectId) ?? "",
  };
}
