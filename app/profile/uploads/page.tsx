import { LibraryGrid } from "@/components/library-grid";
import { StickerGrid } from "@/components/sticker-grid";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/require-user";
import { blobberPublicHref } from "@/lib/blobbers";
import {
  PROCESSING_STATUS,
  stickerPreviewUrl,
  stickerTypeFromKinds,
  videoHasAudio,
} from "@/lib/stickers";

export default async function ProfileUploadsPage() {
  const { user } = await requireSessionUser();

  const [stickers, posters, clips, posts] = await Promise.all([
    prisma.sticker.findMany({
      where: { uploadedById: user.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        createdBy: { select: { displayName: true, username: true } },
        blobber: { select: { id: true, displayName: true, slug: true } },
        media: { select: { kind: true, status: true, hasAudio: true, mimeType: true } },
      },
    }),
    prisma.poster.findMany({
      where: { uploadedById: user.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { blobber: { select: { id: true, displayName: true, slug: true } } },
    }),
    prisma.clip.findMany({
      where: { uploadedById: user.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { blobber: { select: { id: true, displayName: true, slug: true } } },
    }),
    prisma.post.findMany({
      where: { uploadedById: user.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        blobber: { select: { id: true, displayName: true, slug: true } },
        slides: { orderBy: { sortOrder: "asc" }, take: 1 },
      },
    }),
  ]);

  return (
    <div>
      <h1 className="section-title">Your uploads</h1>
      <p className="mt-1 text-sm text-secondary">
        Everything you&apos;ve uploaded — all statuses.
      </p>
      <h2 className="mt-10 text-sm font-semibold text-secondary">Stickers</h2>
      <div className="mt-4">
        <StickerGrid
          items={stickers.map((s) => ({
            title: s.title,
            author: s.blobber?.displayName ?? "",
            sourceUrl: s.sourceUrl,
            blobberHref: s.blobber ? blobberPublicHref(s.blobber) : null,
            type: stickerTypeFromKinds(s.media.map((m) => m.kind)),
            href: `/stickers/${s.slug}`,
            thumbUrl: stickerPreviewUrl(s.id, s.media),
            hasAudio: videoHasAudio(s.media),
            remixHref: `/stickers/${s.slug}/remix`,
            status: `${s.moderationStatus}${s.processingStatus !== PROCESSING_STATUS.ready ? ` · ${s.processingStatus}` : ""}`,
          }))}
        />
      </div>
      <h2 className="mt-10 text-sm font-semibold text-secondary">Posters</h2>
      <div className="mt-4">
        <LibraryGrid
          empty="No posters yet."
          items={posters.map((p) => ({
            id: p.id.toString(),
            title: p.title,
            href: `/posters/${p.slug}`,
            thumbUrl: `/api/posters/${p.id}/media/thumbnail`,
            author: p.moderationStatus,
            subjectType: FAVORITE_SUBJECT.poster,
          }))}
        />
      </div>
      <h2 className="mt-10 text-sm font-semibold text-secondary">Clips</h2>
      <div className="mt-4">
        <LibraryGrid
          empty="No clips yet."
          items={[
            ...clips.map((c) => ({
              id: c.id.toString(),
              title: c.title,
              href: `/clips/${c.slug}`,
              thumbUrl: `/api/clips/${c.id}/media/thumbnail`,
              author: c.moderationStatus,
              subjectType: FAVORITE_SUBJECT.clip,
              kindLabel: "Video",
            })),
            ...posts.map((p) => ({
              id: p.id.toString(),
              title: p.title,
              href: `/posts/${p.slug}`,
              thumbUrl: p.slides[0]
                ? `/api/posts/${p.id}/slides/${p.slides[0].id}/media/thumbnail`
                : null,
              author: p.moderationStatus,
              subjectType: FAVORITE_SUBJECT.post,
              kindLabel: "Post",
            })),
          ]}
        />
      </div>
    </div>
  );
}
