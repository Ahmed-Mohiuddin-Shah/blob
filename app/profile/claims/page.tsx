import { AttributionClaimsList } from "@/components/attribution-claims-list";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-user";

export default async function ProfileClaimsPage() {
  await requireAdmin();

  const claims = await prisma.attributionClaim.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      claimant: { select: { username: true, displayName: true } },
      sticker: { select: { id: true, title: true, slug: true } },
      poster: { select: { id: true, title: true, slug: true } },
      clip: { select: { id: true, title: true, slug: true } },
      post: {
        select: {
          id: true,
          title: true,
          slug: true,
          slides: { orderBy: { sortOrder: "asc" }, take: 1 },
        },
      },
      proposedBlobber: { select: { id: true, displayName: true } },
    },
  });

  return (
    <div>
      <h1 className="section-title">Attribution claims</h1>
      <p className="mt-1 text-sm text-secondary">
        Approve applies the proposed Blobber credit. Note required either way.
      </p>
      <div className="mt-8">
        <AttributionClaimsList
          items={claims.flatMap((c) => {
            const subject = c.sticker
              ? {
                  id: c.sticker.id.toString(),
                  title: c.sticker.title,
                  slug: c.sticker.slug,
                  href: `/stickers/${c.sticker.slug}`,
                  thumbUrl: `/api/stickers/${c.sticker.id}/media/thumbnail`,
                }
              : c.poster
                ? {
                    id: c.poster.id.toString(),
                    title: c.poster.title,
                    slug: c.poster.slug,
                    href: `/posters/${c.poster.slug}`,
                    thumbUrl: `/api/posters/${c.poster.id}/media/thumbnail`,
                  }
                : c.clip
                  ? {
                      id: c.clip.id.toString(),
                      title: c.clip.title,
                      slug: c.clip.slug,
                      href: `/clips/${c.clip.slug}`,
                      thumbUrl: `/api/clips/${c.clip.id}/media/thumbnail`,
                    }
                  : c.post
                    ? {
                        id: c.post.id.toString(),
                        title: c.post.title,
                        slug: c.post.slug,
                        href: `/posts/${c.post.slug}`,
                        thumbUrl: c.post.slides[0]
                          ? `/api/posts/${c.post.id}/slides/${c.post.slides[0].id}/media/thumbnail`
                          : "",
                      }
                    : null;
            if (!subject) return [];
            return [
              {
                id: c.id.toString(),
                reason: c.reason,
                status: c.status,
                contactName: c.contactName,
                contactEmail: c.contactEmail,
                message: c.message,
                proposedBlobberLabel:
                  c.proposedBlobber?.displayName ||
                  c.proposedBlobberDisplayName ||
                  "—",
                proposedSourceUrl: c.proposedSourceUrl,
                createdAt: c.createdAt.toISOString(),
                sticker: subject,
                claimant: c.claimant,
              },
            ];
          })}
        />
      </div>
    </div>
  );
}
