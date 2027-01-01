import Link from "next/link";
import { LibraryModerationList } from "@/components/library-moderation-list";
import { SearchMetaModerationList } from "@/components/search-meta-moderation-list";
import { StickerModerationList } from "@/components/sticker-moderation-list";
import { canManageUsers } from "@/lib/capabilities";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/require-user";
import { ENRICH_SUBJECTS } from "@/lib/search/meta-store";
import { loadSearchMetaReview } from "@/lib/search/review-queue";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";
import { MEDIA_KIND } from "@/lib/stickers";

function typeFromMedia(kinds: string[]): string {
  if (kinds.includes(MEDIA_KIND.video)) return "VIDEO";
  if (kinds.includes(MEDIA_KIND.gif)) return "GIF";
  return "IMAGE";
}

const SUBJECT_LABEL: Record<EnrichSubject, string> = {
  sticker: "Stickers",
  poster: "Posters",
  clip: "Clips",
  post: "Posts",
};

export default async function ProfilePendingPage({
  searchParams,
}: {
  searchParams: Promise<{ meta?: string; page?: string }>;
}) {
  const { user } = await requireSessionUser();
  const isAdmin = canManageUsers({
    role: user.role,
    accountStatus: user.accountStatus,
  });

  const pendingWhere = {
    moderationStatus: MODERATION_STATUS.pendingReview,
    ...(isAdmin ? {} : { uploadedById: user.id }),
  };
  const [stickers, posters, clips, posts] = await Promise.all([
    prisma.sticker.findMany({
      where: pendingWhere,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        uploadedBy: { select: { displayName: true, username: true } },
        media: { select: { kind: true } },
      },
    }),
    prisma.poster.findMany({
      where: pendingWhere,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { uploadedBy: { select: { displayName: true, username: true } } },
    }),
    prisma.clip.findMany({
      where: pendingWhere,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { uploadedBy: { select: { displayName: true, username: true } } },
    }),
    prisma.post.findMany({
      where: pendingWhere,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        uploadedBy: { select: { displayName: true, username: true } },
        slides: { orderBy: { sortOrder: "asc" }, take: 1 },
      },
    }),
  ]);

  const review = isAdmin ? await loadSearchMetaReview(await searchParams) : null;

  return (
    <div>
      <h1 className="section-title">
        {isAdmin ? "Pending approval" : "Your pending uploads"}
      </h1>
      <p className="mt-1 text-sm text-secondary">
        {isAdmin
          ? "Review still previews (previous vs current when edited). History keeps notes only after approve."
          : "Waiting for an admin to review."}
      </p>
      <div className="mt-8">
        <StickerModerationList
          canModerate={isAdmin}
          items={stickers.map((s) => {
            const kinds = s.media.map((m) => m.kind);
            return {
              id: s.id.toString(),
              title: s.title,
              slug: s.slug,
              author: s.uploadedBy.displayName || s.uploadedBy.username,
              type: typeFromMedia(kinds),
              status: s.moderationStatus,
              processingStatus: s.processingStatus,
              processingError: s.processingError,
              thumbUrl: `/api/stickers/${s.id}/media/thumbnail`,
              prevThumbUrl: kinds.includes(MEDIA_KIND.prevThumbnail)
                ? `/api/stickers/${s.id}/media/${MEDIA_KIND.prevThumbnail}`
                : null,
              wasPublished: s.publishedAt != null,
              createdAt: s.createdAt.toISOString(),
            };
          })}
        />
      </div>

      <LibraryModerationList
        canModerate={isAdmin}
        items={[
          ...posters.map((p) => ({
            id: p.id.toString(),
            kind: "poster" as const,
            title: p.title,
            href: `/posters/${p.slug}`,
            thumbUrl: `/api/posters/${p.id}/media/thumbnail`,
            author: p.uploadedBy.displayName || p.uploadedBy.username,
            status: p.moderationStatus,
            processingStatus: p.processingStatus,
          })),
          ...clips.map((c) => ({
            id: c.id.toString(),
            kind: "clip" as const,
            title: c.title,
            href: `/clips/${c.slug}`,
            thumbUrl: `/api/clips/${c.id}/media/thumbnail`,
            author: c.uploadedBy.displayName || c.uploadedBy.username,
            status: c.moderationStatus,
            processingStatus: c.processingStatus,
          })),
          ...posts.map((p) => ({
            id: p.id.toString(),
            kind: "post" as const,
            title: p.title,
            href: `/posts/${p.slug}`,
            thumbUrl: p.slides[0]
              ? `/api/posts/${p.id}/slides/${p.slides[0].id}/media/thumbnail`
              : null,
            author: p.uploadedBy.displayName || p.uploadedBy.username,
            status: p.moderationStatus,
            processingStatus: p.processingStatus,
          })),
        ]}
      />

      {review ? (
        <div className="mt-14" id="search-meta">
          <h2 className="text-3xl font-light tracking-tight">
            Search meta review
          </h2>
          <p className="mt-1 text-sm text-secondary">
            These items are already searchable by their own text. Approve an AI
            draft to add it to search.
          </p>
          <nav className="mt-4 flex flex-wrap gap-2" aria-label="Content type">
            {ENRICH_SUBJECTS.map((s) => (
              <Link
                key={s}
                href={`/profile/pending?meta=${s}#search-meta`}
                aria-current={s === review.subject ? "page" : undefined}
                className={
                  s === review.subject ? "btn btn-accent" : "btn btn-quiet"
                }
              >
                {SUBJECT_LABEL[s]} ({review.counts[s]})
              </Link>
            ))}
          </nav>
          <div className="mt-6">
            <SearchMetaModerationList
              key={`${review.subject}-${review.page}`}
              items={review.items}
            />
          </div>
          {review.pages > 1 ? (
            <nav
              className="mt-6 flex items-center gap-3 text-sm text-secondary"
              aria-label="Review pages"
            >
              {review.page > 1 ? (
                <Link
                  className="btn btn-quiet"
                  href={`/profile/pending?meta=${review.subject}&page=${review.page - 1}#search-meta`}
                >
                  Previous
                </Link>
              ) : null}
              <span>
                Page {review.page} of {review.pages}
              </span>
              {review.page < review.pages ? (
                <Link
                  className="btn btn-quiet"
                  href={`/profile/pending?meta=${review.subject}&page=${review.page + 1}#search-meta`}
                >
                  Next
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
